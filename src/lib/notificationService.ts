import {collection,deleteDoc,doc,getDocFromServer,getDocsFromServer,limit,orderBy,query,setDoc,where} from 'firebase/firestore';
import type {User} from 'firebase/auth';
import {auth,db,isVerifiedAdminEmail} from './firebase';
import {summarizeCommunity,type CommunityMetrics} from './investigatorProgression';
import {ANNOUNCEMENT_REFERENCE,SUBMISSION_LIMIT,PUBLIC_LIMIT,MAIL_LIMIT,approvalNotices,announcementNotices,eventNotices,mailNotices,type Preferences,type Notice} from './notifications';
import {summarizeSubmissions,upcomingEvents,type SubmissionOverview,type EventSummary} from './investigatorDashboard';
export type RemoteNotices={approvals:Notice[];announcements:Notice[];events:Notice[];messages:Notice[];community:CommunityMetrics|null;submissions:SubmissionOverview|null;upcoming:EventSummary[]|null;eventsLimited:boolean;errors:string[];limited:boolean};
export const emptyRemote=():RemoteNotices=>({approvals:[],announcements:[],events:[],messages:[],community:null,submissions:null,upcoming:null,eventsLimited:false,errors:[],limited:false});
function assertAccount(user:User){
 if(!user.emailVerified||user.isAnonymous||auth.currentUser?.uid!==user.uid)throw Error('Verified account required.');
}
function assertAdmin(user:User){assertAccount(user);if(!isVerifiedAdminEmail(user.email,user.emailVerified))throw Error('Administrator access required.');}
export async function fetchNotifications(user:User,prefs:Preferences,includeDashboard=false):Promise<RemoteNotices>{
 assertAccount(user);
 const result=emptyRemote();const uid=user.uid;
 const attempt=async(label:string,f:()=>Promise<void>)=>{try{await f();}catch{result.errors.push(label);}};
 const tasks:Promise<void>[]=[];
 if(prefs.moderation||prefs.achievements||includeDashboard)tasks.push(attempt('Investigation approvals',async()=>{
  const snap=await getDocsFromServer(query(collection(db,'communityEntries'),where('uid','==',uid),limit(SUBMISSION_LIMIT)));
  const rows=snap.docs.map(d=>{const row=d.data();return {id:d.id,kind:row.kind,status:row.status,title:row.title,reference:row.reference};});
  result.community=summarizeCommunity(rows);result.submissions=summarizeSubmissions(rows,snap.size===SUBMISSION_LIMIT);result.approvals=approvalNotices(rows);result.limited||=snap.size===SUBMISSION_LIMIT;
 }));
 if(prefs.announcements)tasks.push(attempt('Administrator announcements',async()=>{
  const snap=await getDocsFromServer(query(collection(db,'communityPublished'),where('reference','==',ANNOUNCEMENT_REFERENCE),limit(PUBLIC_LIMIT)));
  result.announcements=announcementNotices(snap.docs.map(d=>{const row=d.data();return {id:d.id,kind:row.kind,reference:row.reference,title:row.title,description:row.description};}));result.limited||=snap.size===PUBLIC_LIMIT;
 }));
 if(prefs.events||includeDashboard)tasks.push(attempt('Community events',async()=>{
  const snap=await getDocsFromServer(query(collection(db,'communityPublished'),where('kind','==','event'),limit(PUBLIC_LIMIT)));
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const today=['year','month','day'].map(p=>parts.find(part=>part.type===p)?.value).join('-');
  const rows=snap.docs.map(d=>{const row=d.data();return {id:d.id,kind:row.kind,date:row.date,title:row.title};});
  result.events=eventNotices(rows,today);result.upcoming=upcomingEvents(rows,today);result.eventsLimited=snap.size===PUBLIC_LIMIT;result.limited||=result.eventsLimited;
 }));
 if(prefs.messages)tasks.push(attempt('Private message alerts (messaging may not be enabled)',async()=>{
  const directory=await getDocFromServer(doc(db,'dmDirectory',uid));
  if(!directory.exists())throw Error('Messaging profile unavailable.');
  assertAccount(user);
  const snap=await getDocsFromServer(query(collection(db,'dmAccounts',uid,'mail'),orderBy('createdAt','desc'),limit(MAIL_LIMIT)));
  result.messages=mailNotices(snap.docs.map(d=>{const row=d.data();return {id:d.id,direction:row.direction,folder:row.folder,read:row.read};}));result.limited||=snap.size===MAIL_LIMIT;
 }));
 await Promise.all(tasks);assertAccount(user);return result;
}
export async function publishAnnouncement(user:User,title:string,description:string){
 assertAdmin(user);const t=title.trim(),d=description.trim();
 if(!t||t.length>200||!d||d.length>1500)throw Error('Enter a title and announcement (up to 1,500 characters).');
 await setDoc(doc(collection(db,'communityPublished')),{kind:'newsletter',title:t,description:d,reference:ANNOUNCEMENT_REFERENCE,date:new Date().toISOString().slice(0,10)});
}
export async function retractAnnouncement(user:User,id:string){
 assertAdmin(user);const ref=doc(db,'communityPublished',id);const snap=await getDocFromServer(ref);
 if(!snap.exists()||snap.data().kind!=='newsletter'||snap.data().reference!==ANNOUNCEMENT_REFERENCE)throw Error('This record is not an announcement.');
 assertAdmin(user);await deleteDoc(ref);
}
