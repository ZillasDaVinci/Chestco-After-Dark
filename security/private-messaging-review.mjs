import fs from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, limit, query, setDoc, updateDoc, deleteDoc, serverTimestamp, writeBatch, Timestamp } from 'firebase/firestore';
const rules=fs.readFileSync('firestore.rules','utf8');
const ownerEmail=rules.match(/function chatLead\(\)\s*\{[\s\S]*?request\.auth\.token\.email == '([^']+)'/)?.[1];
if(!ownerEmail)throw Error('Lead Investigator identity rule missing');
const env=await initializeTestEnvironment({projectId:'demo-chestco-messaging',firestore:{rules}});
const alice='test-alice',bob='test-bob',charlie='test-charlie',owner='test-owner',otherAdmin='test-other-admin';
const verified=(uid,email=uid+'@example.invalid')=>env.authenticatedContext(uid,{email,email_verified:true}).firestore();
const A=verified(alice),B=verified(bob),C=verified(charlie),O=verified(owner,ownerEmail),X=verified(otherAdmin);
const U=env.authenticatedContext('unverified',{email:'unverified@example.invalid',email_verified:false}).firestore(), G=env.unauthenticatedContext().firestore();
const profile=(uid,name,email=uid+'@example.invalid')=>({uid,username:name,displayName:name,email,avatarUrl:'',createdAt:Timestamp.now(),updatedAt:Timestamp.now()});
const enroll=(db,uid,name,lead=false)=>setDoc(doc(db,'dmDirectory',uid),{uid,username:name,usernameLower:name.toLowerCase(),avatarUrl:'',lead,badges:['Archive Initiate'],policyVersion:1,updatedAt:serverTimestamp()});
function send(db,id,from,to,fromName,toName,withEnvelope=true){
  const batch=writeBatch(db);
  batch.set(doc(db,'directMessages',id),{fromUid:from,toUid:to,fromName,toName,subject:'Synthetic test',body:'Synthetic message only',createdAt:serverTimestamp()});
  const envelope=(peerUid,peerName,direction,read)=>({peerUid,peerName,subject:'Synthetic test',direction,folder:'active',read,starred:false,createdAt:serverTimestamp()});
  batch.set(doc(db,'dmAccounts',from,'mail',id),envelope(to,toName,'sent',true));
  if(withEnvelope)batch.set(doc(db,'dmAccounts',to,'mail',id),envelope(from,fromName,'inbox',false));
  batch.set(doc(db,'dmRate',from),{lastAt:serverTimestamp()});
  return batch.commit();
}
async function resetRate(uid){await env.withSecurityRulesDisabled(async ctx=>{await deleteDoc(doc(ctx.firestore(),'dmRate',uid));});}
function session(db,uid,id,withAudit=true){
  const batch=writeBatch(db);
  if(withAudit)batch.set(doc(db,'dmOversightAudit',id),{actorUid:uid,action:'access',targetId:uid,reason:'Synthetic moderator security review',createdAt:serverTimestamp()});
  batch.set(doc(db,'dmOversightSessions',uid),{auditId:id,startedAt:serverTimestamp()});
  return batch.commit();
}
try{
  await env.withSecurityRulesDisabled(async ctx=>{
    const db=ctx.firestore();
    for(const [uid,name,email] of [[alice,'Alice'],[bob,'Bob'],[charlie,'Charlie'],[owner,'Lead',ownerEmail],[otherAdmin,'Other']]){
      await setDoc(doc(db,'users',uid),profile(uid,name,email));
    }
    await setDoc(doc(db,'admins',otherAdmin),{role:'admin'});
  });
  await assertFails(enroll(G,alice,'Alice'));
  await assertFails(enroll(U,'unverified','Unverified'));
  await assertFails(enroll(A,alice,'Impersonating-Bob'));
  await assertFails(enroll(A,alice,'Alice',true));
  await assertSucceeds(enroll(A,alice,'Alice'));
  await assertSucceeds(enroll(B,bob,'Bob'));
  await assertSucceeds(enroll(C,charlie,'Charlie'));
  await assertSucceeds(enroll(O,owner,'Lead',true));
  await assertFails(getDocs(query(collection(G,'dmDirectory'),limit(30))));
  await assertSucceeds(getDocs(query(collection(A,'dmDirectory'),limit(30))));
  await assertFails(getDoc(doc(A,'users',bob)));
  await assertFails(send(A,'forged',bob,alice,'Bob','Alice'));
  await assertFails(send(A,'wrong-name',alice,bob,'Alice','Charlie'));
  await assertFails(send(A,'partial',alice,bob,'Alice','Bob',false));
  await assertSucceeds(send(A,'valid',alice,bob,'Alice','Bob'));
  await assertFails(send(A,'rate-limit',alice,bob,'Alice','Bob'));
  const msg=db=>doc(db,'directMessages','valid');
  await assertSucceeds(getDoc(msg(A)));
  await assertSucceeds(getDoc(msg(B)));
  await assertFails(getDoc(msg(C)));
  await assertFails(getDoc(msg(G)));
  await assertFails(getDocs(query(collection(A,'directMessages'),limit(100))));
  await assertFails(getDoc(msg(O)));
  await assertFails(getDoc(msg(X)));
  await assertFails(updateDoc(msg(A),{body:'altered'}));
  await assertFails(deleteDoc(msg(B)));
  await assertSucceeds(getDocs(query(collection(A,'dmAccounts',alice,'mail'),limit(50))));
  await assertFails(getDocs(query(collection(C,'dmAccounts',alice,'mail'),limit(50))));
  await assertFails(getDoc(doc(O,'dmAccounts',alice,'mail','valid')));
  await assertSucceeds(updateDoc(doc(B,'dmAccounts',bob,'mail','valid'),{folder:'archived',read:true,starred:true}));
  await assertFails(updateDoc(doc(A,'dmAccounts',bob,'mail','valid'),{folder:'trash'}));
  await assertFails(updateDoc(doc(B,'dmAccounts',bob,'mail','valid'),{peerUid:charlie}));
  await assertFails(deleteDoc(doc(B,'dmAccounts',bob,'mail','valid')));
  const draft=db=>doc(db,'dmAccounts',alice,'drafts','draft1');
  await assertSucceeds(setDoc(draft(A),{toUid:bob,toName:'Bob',subject:'Draft',body:'Unsent text',updatedAt:serverTimestamp()}));
  await assertFails(getDoc(draft(B)));
  await assertFails(getDoc(draft(O)));
  await assertSucceeds(setDoc(doc(B,'dmAccounts',bob,'blocks',alice),{peerName:'Alice',createdAt:serverTimestamp()}));
  await resetRate(alice);await assertFails(send(A,'blocked',alice,bob,'Alice','Bob'));
  await assertSucceeds(deleteDoc(doc(B,'dmAccounts',bob,'blocks',alice)));
  await assertSucceeds(setDoc(doc(B,'dmReports','valid_'+bob),{reporterUid:bob,messageId:'valid',reason:'Synthetic report reason',status:'open',createdAt:serverTimestamp()}));
  await assertFails(setDoc(doc(C,'dmReports','valid_'+charlie),{reporterUid:charlie,messageId:'valid',reason:'Synthetic report reason',status:'open',createdAt:serverTimestamp()}));
  await assertFails(session(O,owner,'missing-audit',false));
  await assertFails(session(X,otherAdmin,'unauthorized-session'));
  await assertSucceeds(session(O,owner,'access1'));
  await assertSucceeds(getDoc(msg(O)));
  await assertSucceeds(getDocs(query(collection(O,'directMessages'),limit(100))));
  await assertFails(getDocs(collection(O,'directMessages')));
  await assertFails(getDoc(draft(O)));
  await assertFails(getDoc(doc(O,'dmAccounts',alice,'mail','valid')));
  await assertFails(updateDoc(doc(O,'dmOversightAudit','access1'),{reason:'Edited'}));
  await assertFails(deleteDoc(doc(O,'dmOversightAudit','access1')));
  const action=writeBatch(O);
  action.set(doc(O,'dmOversightAudit','action1'),{actorUid:owner,action:'suspend',targetId:alice,reason:'Synthetic moderation',createdAt:serverTimestamp()});
  action.set(doc(O,'dmSuspensions',alice),{active:true,reason:'Synthetic moderation',auditId:'action1',updatedAt:serverTimestamp()});
  await assertSucceeds(action.commit());
  await assertFails(send(A,'suspended',alice,bob,'Alice','Bob'));
  const resolution=writeBatch(O);
  resolution.set(doc(O,'dmOversightAudit','action2'),{actorUid:owner,action:'resolve_report',targetId:'valid_'+bob,reason:'Synthetic review complete',createdAt:serverTimestamp()});
  resolution.update(doc(O,'dmReports','valid_'+bob),{status:'resolved',auditId:'action2',resolvedAt:serverTimestamp()});
  await assertSucceeds(resolution.commit());
  await assertSucceeds(deleteDoc(doc(O,'dmOversightSessions',owner)));
  await assertFails(getDoc(msg(O)));
  await assertFails(getDocs(query(collection(O,'directMessages'),limit(100))));
  await assertSucceeds(deleteDoc(doc(B,'dmDirectory',bob)));
  await resetRate(charlie);await assertFails(send(C,'optedout',charlie,bob,'Charlie','Bob'));
  await assertSucceeds(getDoc(msg(B)));
  console.log('PASS: private messaging rule assertions (identity, atomic send, rate limit, participant access, folder isolation, private drafts, blocking, reports, audited lead-only access, suspension, opt-out).');
}finally{await env.cleanup();}
