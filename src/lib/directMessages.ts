import {withMessageQuotaGuard} from './messageQuotaGuard';
import type { User } from 'firebase/auth';
import {
  collection, deleteDoc, doc, endAt, getDocFromServer, getDocsFromServer,
  limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, startAfter, startAt,
  updateDoc, where, writeBatch,
  type DocumentData, type QueryDocumentSnapshot, type Timestamp,
} from 'firebase/firestore';
import {db, isVerifiedAdminEmail} from './firebase';

export const DM_NOTICE = 'Direct messages are visible to the sender and recipient. The verified Lead Investigator can review sent messages for safety and moderation; access sessions are logged. Messages are not end-to-end encrypted. Drafts are visible only to your account. Trash only hides your copy; it does not erase the sent record.';
export const PAGE_SIZE = 50;
export type DirectoryEntry = {uid:string; username:string; usernameLower:string; avatarUrl:string; lead:boolean; badges:string[]; policyVersion:number};
export type MailItem = {id:string; peerUid:string; peerName:string; subject:string; direction:'inbox'|'sent'; folder:'active'|'archived'|'trash'; read:boolean; starred:boolean; createdAt?:Timestamp};
export type DirectMessage = {id:string; fromUid:string; toUid:string; fromName:string; toName:string; subject:string; body:string; createdAt?:Timestamp};
export type Draft = {id:string; toUid:string; toName:string; subject:string; body:string; updatedAt?:Timestamp};
export type Block = {id:string; peerName:string; createdAt?:Timestamp};
export type Report = {id:string; reporterUid:string; messageId:string; reason:string; status:'open'|'resolved'; createdAt?:Timestamp};
export type Audit = {id:string; actorUid:string; action:string; targetId:string; reason:string; createdAt?:Timestamp};
export type Cursor = QueryDocumentSnapshot<DocumentData>;
export type Page<T> = {rows:T[]; cursor:Cursor | null; more:boolean};
const accounts=(uid:string,folder:string)=>collection(db,'dmAccounts',uid,folder);
const mapRows=<T,>(docs:Cursor[]):T[]=>docs.map(d=>({...d.data(),id:d.id} as T));
function page<T>(docs:Cursor[], size:number):Page<T>{
  return {rows:mapRows<T>(docs),cursor:docs.at(-1)||null,more:docs.length===size};
}
function verified(user:User) {
  if(!user.emailVerified || user.isAnonymous)throw Error('A verified ChestCo. account is required.');
}
function owner(user:User) {
  verified(user);
  if(!isVerifiedAdminEmail(user.email,user.emailVerified))throw Error('Lead Investigator access required.');
}
export function dmError(e:unknown):string {
  const code=typeof e==='object' && e && 'code' in e ? String(e.code) : '';
  if(code.includes('permission-denied'))return 'Access denied or messaging is not activated yet. Check your verified profile, recipient availability, blocking, moderation status, or wait 3 seconds between messages.';
  if(code.includes('unavailable')||code.includes('failed-precondition'))return 'Messaging service is unavailable. Reconnect and try again.';
  if(code.includes('resource-exhausted'))return 'Messaging capacity has temporarily been reached. Please try again later.';
  return e instanceof Error && !code ? e.message : 'Messaging request failed. Please try again.';
}
export function formatDmDate(t?:Timestamp) {
  if(!t || typeof t.toDate!=='function')return 'Pending';
  return t.toDate().toLocaleString();
}
export function watchDirectory(uid:string,next:(entry:DirectoryEntry|null)=>void,error:(e:unknown)=>void) {
  return onSnapshot(doc(db,'dmDirectory',uid),{includeMetadataChanges:true},s=>{
    if(!s.metadata.fromCache && !s.metadata.hasPendingWrites)next(s.exists()?s.data() as DirectoryEntry:null);
  },error);
}
export async function enableDirectory(user:User) {
  verified(user);
  const profile=await getDocFromServer(doc(db,'users',user.uid));
  const data=profile.data();
  const name=String(data?.username||'');
  if(!/^[a-zA-Z0-9_.-]{2,32}$/.test(name))throw Error('Save a valid username in your ChestCo. profile first.');
  const badges=['Archive Initiate'];
  try {
    const [history,entries]=await Promise.all([
      getDocsFromServer(query(collection(db,'users',user.uid,'history'),limit(15))),
      getDocsFromServer(query(collection(db,'communityEntries'),where('uid','==',user.uid),limit(50))),
    ]);
    if(history.size>=10)badges.push('Historical Researcher');
    const approved=entries.docs.filter(d=>d.data().kind==='investigation'&&d.data().status==='Approved');
    if(approved.length)badges.push('Field Investigator');
    if(approved.some(d=>d.data().reference))badges.push('Evidence Collector');
  } catch { /* Badges are cosmetic; messaging does not depend on optional community reads. */ }
  await setDoc(doc(db,'dmDirectory',user.uid),{uid:user.uid,username:name,usernameLower:name.toLowerCase(),avatarUrl:String(data?.avatarUrl||''),lead:isVerifiedAdminEmail(user.email,user.emailVerified),badges,policyVersion:1,updatedAt:serverTimestamp()});
}
export async function disableDirectory(uid:string) {
  await deleteDoc(doc(db,'dmDirectory',uid));
}
export async function getDirectory(uid:string):Promise<DirectoryEntry|null> {
  const s=await getDocFromServer(doc(db,'dmDirectory',uid));
  return s.exists()?s.data() as DirectoryEntry:null;
}
export async function findInvestigators(prefix:string,uid:string) {
  const value=prefix.trim().replace(/^@/,'').toLowerCase();
  if(!/^[a-z0-9_.-]{2,32}$/.test(value))throw Error('Enter at least two username characters.');
  const q=query(collection(db,'dmDirectory'),orderBy('usernameLower'),startAt(value),endAt(value+'\uf8ff'),limit(30));
  const result=await getDocsFromServer(q);
  return result.docs.map(d=>d.data() as DirectoryEntry).filter(x=>x.uid!==uid);
}
export function watchMail(uid:string,next:(p:Page<MailItem>)=>void,error:(e:unknown)=>void) {
  return onSnapshot(query(accounts(uid,'mail'),orderBy('createdAt','desc'),limit(PAGE_SIZE)),{includeMetadataChanges:true},s=>{
    if(!s.metadata.fromCache && !s.metadata.hasPendingWrites)next(page<MailItem>(s.docs,PAGE_SIZE));
  },error);
}
export async function refreshMail(uid:string) {
  const s=await getDocsFromServer(query(accounts(uid,'mail'),orderBy('createdAt','desc'),limit(PAGE_SIZE)));
  return page<MailItem>(s.docs,PAGE_SIZE);
}
export async function olderMail(uid:string,cursor:Cursor) {
  const s=await getDocsFromServer(query(accounts(uid,'mail'),orderBy('createdAt','desc'),startAfter(cursor),limit(PAGE_SIZE)));
  return page<MailItem>(s.docs,PAGE_SIZE);
}
export function watchDrafts(uid:string,next:(p:Draft[])=>void,error:(e:unknown)=>void) {
  return onSnapshot(query(accounts(uid,'drafts'),orderBy('updatedAt','desc'),limit(100)),s=>next(mapRows<Draft>(s.docs)),error);
}
export function watchBlocks(uid:string,next:(p:Block[])=>void,error:(e:unknown)=>void) {
  return onSnapshot(query(accounts(uid,'blocks'),orderBy('createdAt','desc'),limit(100)),s=>next(mapRows<Block>(s.docs)),error);
}
export async function saveDraft(uid:string,draft:Omit<Draft,'id'|'updatedAt'>,id?:string) {
  const ref=id?doc(accounts(uid,'drafts'),id):doc(accounts(uid,'drafts'));
  await setDoc(ref,{toUid:draft.toUid,toName:draft.toName,subject:draft.subject,body:draft.body,updatedAt:serverTimestamp()});
  return ref.id;
}
export async function deleteDraft(uid:string,id:string) { await deleteDoc(doc(accounts(uid,'drafts'),id)); }
export async function getMessage(id:string):Promise<DirectMessage> {
  const s=await getDocFromServer(doc(db,'directMessages',id));
  if(!s.exists())throw Error('Message is unavailable.');
  return {...s.data(),id:s.id} as DirectMessage;
}
export async function updateMail(uid:string,id:string,changes:Partial<Pick<MailItem,'folder'|'read'|'starred'>>) {
  await updateDoc(doc(accounts(uid,'mail'),id),changes);
}
export async function sendMessage(user:User,toUid:string,subject:string,body:string,draftId?:string){
  verified(user);
  if(user.uid===toUid || !toUid || !body.trim() || body.length>2000 || subject.length>100)throw Error('Choose another investigator and enter a valid message.');
  return withMessageQuotaGuard(async()=>{
  const [from,to]=await Promise.all([getDirectory(user.uid),getDirectory(toUid)]);
  if(!from||!to)throw Error('Both investigators must have messaging enabled.');
  const ref=doc(collection(db,'directMessages'));
  const batch=writeBatch(db);
  const finalSubject=subject.trim();
  batch.set(ref,{fromUid:user.uid,toUid,fromName:from.username,toName:to.username,subject:finalSubject,body:body.trim(),createdAt:serverTimestamp()});
  batch.set(doc(accounts(user.uid,'mail'),ref.id),{peerUid:toUid,peerName:to.username,subject:finalSubject,direction:'sent',folder:'active',read:true,starred:false,createdAt:serverTimestamp()});
  batch.set(doc(accounts(toUid,'mail'),ref.id),{peerUid:user.uid,peerName:from.username,subject:finalSubject,direction:'inbox',folder:'active',read:false,starred:false,createdAt:serverTimestamp()});
  batch.set(doc(db,'dmRate',user.uid),{lastAt:serverTimestamp()});
  if(draftId)batch.delete(doc(accounts(user.uid,'drafts'),draftId));
  await batch.commit();
  return ref.id;
  });
}
export async function blockPeer(uid:string,peerUid:string,peerName:string) {
  await setDoc(doc(accounts(uid,'blocks'),peerUid),{peerName,createdAt:serverTimestamp()});
}
export async function unblockPeer(uid:string,peerUid:string) {
  await deleteDoc(doc(accounts(uid,'blocks'),peerUid));
}
export async function reportMessage(user:User,messageId:string,reason:string) {
  verified(user);
  if(reason.trim().length<5 || reason.length>500)throw Error('Enter a reason of 5–500 characters.');
  await setDoc(doc(db,'dmReports',messageId+'_'+user.uid),{reporterUid:user.uid,messageId,reason:reason.trim(),status:'open',createdAt:serverTimestamp()});
}
function auditRecord(user:User,action:string,targetId:string,reason:string){
  owner(user);
  const value=reason.trim();
  if(value.length<5 || value.length>500)throw Error('A moderation reason of 5–500 characters is required.');
  return {actorUid:user.uid,action,targetId,reason:value,createdAt:serverTimestamp()};
}
export async function openOversight(user:User,reason:string) {
  const audit=doc(collection(db,'dmOversightAudit'));
  const batch=writeBatch(db);
  batch.set(audit,auditRecord(user,'access',user.uid,reason));
  batch.set(doc(db,'dmOversightSessions',user.uid),{auditId:audit.id,startedAt:serverTimestamp()});
  await batch.commit();
}
export async function closeOversight(user:User) {
  owner(user);await deleteDoc(doc(db,'dmOversightSessions',user.uid));
}
export async function adminPage<T>(path:'directMessages'|'dmReports'|'dmOversightAudit',cursor?:Cursor|null):Promise<Page<T>> {
  const ref=collection(db,path);
  const params=[orderBy('createdAt','desc'),...(cursor?[startAfter(cursor)]:[]),limit(PAGE_SIZE)];
  const s=await getDocsFromServer(query(ref,...params));
  return page<T>(s.docs,PAGE_SIZE);
}
export type RoomMessage={id:string;username:string;uid:string;body:string;createdAt?:Timestamp};
export async function roomPage(room:string,cursor?:Cursor|null):Promise<Page<RoomMessage>>{
  const ref=collection(db,'chatRooms',room,'messages');
  const s=await getDocsFromServer(query(ref,orderBy('createdAt','desc'),...(cursor?[startAfter(cursor)]:[]),limit(PAGE_SIZE)));
  return page<RoomMessage>(s.docs,PAGE_SIZE);
}
export async function suspendMessaging(user:User,targetUid:string,active:boolean,reason:string) {
  const audit=doc(collection(db,'dmOversightAudit'));const batch=writeBatch(db);
  batch.set(audit,auditRecord(user,active?'suspend':'restore',targetUid,reason));
  batch.set(doc(db,'dmSuspensions',targetUid),{active,reason:reason.trim(),auditId:audit.id,updatedAt:serverTimestamp()});
  await batch.commit();
}
export async function resolveReport(user:User,reportId:string,reason:string) {
  const audit=doc(collection(db,'dmOversightAudit'));const batch=writeBatch(db);
  batch.set(audit,auditRecord(user,'resolve_report',reportId,reason));
  batch.update(doc(db,'dmReports',reportId),{status:'resolved',auditId:audit.id,resolvedAt:serverTimestamp()});
  await batch.commit();
}
export async function markDmRead(uid:string,peerUid:string) {
  if(!uid||!peerUid||uid===peerUid)return;
  await setDoc(doc(db,'dmReadReceipts',uid+'_'+peerUid),{readerUid:uid,peerUid,lastReadAt:serverTimestamp()});
}
export function watchDmReadReceipt(uid:string,peerUid:string,next:(ms:number)=>void) {
  return onSnapshot(doc(db,'dmReadReceipts',peerUid+'_'+uid),s=>{
    const ts=s.exists()?(s.data().lastReadAt as Timestamp|undefined):undefined;
    next(ts&&typeof ts.toMillis==='function'?ts.toMillis():0);
  },()=>{/* Read receipts are optional UI feedback. */});
}
export function dmThreadKey(uid:string,peerUid:string) {
  return uid<peerUid?uid+'_'+peerUid:peerUid+'_'+uid;
}
export type DmReactionItem={id:string;messageId:string;uid:string;emoji:string};
export function watchDmReactions(uid:string,peerUid:string,next:(rows:DmReactionItem[])=>void) {
  const key=dmThreadKey(uid,peerUid);
  return onSnapshot(query(collection(db,'dmThreads',key,'reactions'),limit(100)),s=>{
    next(s.docs.map(d=>({id:d.id,messageId:String(d.data().messageId||''),uid:String(d.data().uid||''),emoji:String(d.data().emoji||'')})));
  },()=>{/* Reactions are optional UI feedback. */});
}
export async function toggleDmReaction(uid:string,peerUid:string,messageId:string,emoji:string,currentMine:string|null) {
  if(!uid||!peerUid||!messageId)return;
  const key=dmThreadKey(uid,peerUid);
  const ref=doc(db,'dmThreads',key,'reactions',messageId+'_'+uid);
  if(currentMine===emoji){
    await deleteDoc(ref);
  }else{
    await setDoc(ref,{messageId,uid,emoji,updatedAt:serverTimestamp()});
  }
}
export async function setDmTyping(uid:string,peerUid:string) {
  if(!uid||!peerUid||uid===peerUid)return;
  await setDoc(doc(db,'dmTyping',uid+'_'+peerUid),{senderUid:uid,peerUid,typingAt:serverTimestamp()});
}
export async function clearDmTyping(uid:string,peerUid:string) {
  if(!uid||!peerUid||uid===peerUid)return;
  await deleteDoc(doc(db,'dmTyping',uid+'_'+peerUid));
}
export function watchDmTyping(uid:string,peerUid:string,next:(ms:number)=>void) {
  return onSnapshot(doc(db,'dmTyping',peerUid+'_'+uid),s=>{
    const ts=s.exists()?(s.data().typingAt as Timestamp|undefined):undefined;
    next(ts&&typeof ts.toMillis==='function'?ts.toMillis():0);
  },()=>{/* Typing indicators are optional UI feedback. */});
}

