import type {CaseFile} from '../types';
import type {Workspace} from './investigatorWorkspace';
export const ANNOUNCEMENT_REFERENCE='chestco:announcement';
export const NOTICE_CATEGORIES=[
 {id:'moderation',label:'Investigation approvals'},
 {id:'achievements',label:'Badges and ranks'},
 {id:'watchlist',label:'Followed case updates'},
 {id:'events',label:'Community events'},
 {id:'announcements',label:'Administrator announcements'},
 {id:'messages',label:'Private message alerts'}
] as const;
export type Category=typeof NOTICE_CATEGORIES[number]['id'];
export type Preferences=Record<Category,boolean>;
export type Disposition='unread'|'read'|'archived';
export type Notice={id:string;category:Category;title:string;description:string;action:'profile'|'community'|'case';caseId?:string;sourceId?:string};
export type Receipt={id:string;category:Category;firstObserved:string;status:Disposition};
export type NoticeState={version:1;preferences:Preferences;receipts:Receipt[]};
export const MAX_RECEIPTS=400, SUBMISSION_LIMIT=50, PUBLIC_LIMIT=25, MAIL_LIMIT=50, REFRESH_INTERVAL_MS=10*60*1000;
export const CATEGORIES=new Set<string>(NOTICE_CATEGORIES.map(c=>c.id));
export const DM_UNREAD_EVENT='chestco:dm-unread';
export const defaultPreferences=():Preferences=>({moderation:true,achievements:true,watchlist:true,events:true,announcements:true,messages:true});
export const emptyNoticeState=():NoticeState=>({version:1,preferences:defaultPreferences(),receipts:[]});
export function noticeKey(uid:string){if(!uid||uid.length>128)throw Error('Verified account required.');return 'chestco-notifications-v1:'+encodeURIComponent(uid);}
const validId=(id:unknown):id is string=>typeof id==='string'&&id.length>0&&id.length<=350;
export function parseNoticeState(raw:string|null):NoticeState{
 if(raw===null)return emptyNoticeState();
 if(raw.length>200000)throw Error('Notification history too large.');
 const data=JSON.parse(raw) as NoticeState;
 if(!data||data.version!==1||!data.preferences||!NOTICE_CATEGORIES.every(c=>typeof data.preferences[c.id]==='boolean')||!Array.isArray(data.receipts)||data.receipts.length>MAX_RECEIPTS)throw Error('Invalid notification history.');
 const seen=new Set<string>();
 for(const r of data.receipts){
  if(!r||!validId(r.id)||seen.has(r.id)||!CATEGORIES.has(r.category)||!['unread','read','archived'].includes(r.status)||typeof r.firstObserved!=='string'||!Number.isFinite(Date.parse(r.firstObserved)))throw Error('Invalid notification record.');
  seen.add(r.id);
 }
 const preferences=defaultPreferences();for(const c of NOTICE_CATEGORIES)preferences[c.id]=data.preferences[c.id];
 return {version:1,preferences,receipts:data.receipts.map(r=>({id:r.id,category:r.category,firstObserved:r.firstObserved,status:r.status}))};
}
export function observeNotices(state:NoticeState,notices:readonly Notice[],now:string):NoticeState{
 const seen=new Set(state.receipts.map(r=>r.id));const added:Receipt[]=[];
 for(const n of notices)if(state.preferences[n.category]&&validId(n.id)&&!seen.has(n.id)){added.push({id:n.id,category:n.category,firstObserved:now,status:'unread'});seen.add(n.id);}
 return added.length?{...state,receipts:[...state.receipts,...added].slice(-MAX_RECEIPTS)}:state;
}
export function changeDisposition(state:NoticeState,ids:readonly string[],status:Disposition):NoticeState{
 const wanted=new Set(ids);return {...state,receipts:state.receipts.map(r=>wanted.has(r.id)?{...r,status}:r)};
}
export function changePreference(state:NoticeState,category:Category,enabled:boolean):NoticeState{
 return {...state,preferences:{...state.preferences,[category]:enabled}};
}
export function currentNotices(state:NoticeState,notices:readonly Notice[]){return notices.filter(n=>state.preferences[n.category]);}
export function unreadNotices(state:NoticeState,notices:readonly Notice[]){
 const statuses=new Map(state.receipts.map(r=>[r.id,r.status]));
 return currentNotices(state,notices).filter(n=>(statuses.get(n.id)??'unread')==='unread');
}
export function displayRows(state:NoticeState,notices:readonly Notice[],box:'all'|'unread'|'archived'){
 const current=new Map(currentNotices(state,notices).map(n=>[n.id,n]));const receipts=new Map(state.receipts.map(r=>[r.id,r]));
 const rows=box==='archived'?state.receipts.filter(r=>r.status==='archived'&&state.preferences[r.category]).map(r=>({receipt:r,notice:current.get(r.id)??null})):
  [...current.values()].filter(n=>box==='unread'?(receipts.get(n.id)?.status??'unread')==='unread':receipts.get(n.id)?.status!=='archived').map(n=>({notice:n,receipt:receipts.get(n.id)??{id:n.id,category:n.category,firstObserved:'',status:'unread' as const}}));
 return rows.sort((a,b)=>b.receipt.firstObserved.localeCompare(a.receipt.firstObserved));
}
const short=(x:unknown,max=200)=>typeof x==='string'?x.trim().slice(0,max):'';
type SourceRow={id:string;kind?:unknown;status?:unknown;title?:unknown;description?:unknown;reference?:unknown;date?:unknown;direction?:unknown;folder?:unknown;read?:unknown};
export function approvalNotices(rows:readonly SourceRow[]):Notice[]{
 return rows.filter(r=>r.kind==='investigation'&&r.status==='Approved').map(r=>({id:'approval:'+r.id,category:'moderation',title:'Investigation approved',description:short(r.title)||'Your investigation was approved for the archive.',action:'community'}));
}
export function announcementNotices(rows:readonly SourceRow[]):Notice[]{
 return rows.filter(r=>r.kind==='newsletter'&&r.reference===ANNOUNCEMENT_REFERENCE).map(r=>({id:'announcement:'+r.id,category:'announcements',title:short(r.title)||'Administrator announcement',description:short(r.description,1500),action:'community',sourceId:r.id}));
}
export function eventNotices(rows:readonly SourceRow[],today:string):Notice[]{
 return rows.filter(r=>r.kind==='event'&&typeof r.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&r.date>=today).map(r=>({id:'event:'+r.id+':'+r.date,category:'events',title:short(r.title)||'Community event',description:'Event date: '+r.date,action:'community'}));
}
export function mailNotices(rows:readonly SourceRow[]):Notice[]{
 // Never persist or display private subject, body, participant, or conversation contents.
 return rows.filter(r=>r.direction==='inbox'&&r.folder==='active'&&r.read===false).map(r=>({id:'mail:'+r.id,category:'messages',title:'Unread direct message',description:'Open the profile messaging center to view your inbox.',action:'profile'}));
}
export function watchNotices<T extends Pick<CaseFile,'id'|'title'>>(workspace:Workspace,cases:readonly T[],revision:(c:T)=>string):Notice[]{
 const result:Notice[]=[];
 for(const record of workspace.records){
  const current=cases.find(c=>c.id===record.caseId);
  if(!record.watch||!current)continue;
  const version=revision(current);
  if(record.seenRevision===version)continue;
  result.push({id:'watch:'+record.caseId+':'+version,category:'watchlist',title:'Followed case updated',description:short(current.title),action:'case',caseId:current.id});
 }return result;
}
export function achievementNotices(result:{unlocks:readonly {id:string;title:string}[];rank:{title:string}}|null):Notice[]{
 if(!result)return [];
 const rows:Notice[]=result.unlocks.map(u=>({id:'achievement:'+u.id,category:'achievements',title:'Achievement unlocked',description:u.title,action:'profile'}));
 if(result.rank.title!=='Archive Recruit')rows.push({id:'rank:'+result.rank.title,category:'achievements',title:'Investigator level reached',description:result.rank.title,action:'profile'});
 return rows;
}
export function combineNotices(...lists:readonly Notice[][]):Notice[]{
 const entries=new Map<string,Notice>();
 for(const list of lists)for(const n of list)if(validId(n.id)&&CATEGORIES.has(n.category))entries.set(n.id,n);
 return [...entries.values()];
}
