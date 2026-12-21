import type {CaseFile,SavedCaseEntry} from '../types';
import type {AccountCollections,CommunityMetrics,HistoryEntry} from './investigatorProgression';
import type {Workspace,Investigation} from './investigatorWorkspace';
export type SubmissionSummary={id:string;kind:string;title:string;status:string};
export type SubmissionOverview={rows:SubmissionSummary[];limited:boolean;pending:number;approved:number;rejected:number;payment:number;other:number};
export type EventSummary={id:string;title:string;date:string};
export type DashboardCommunity={uid:string;checkedAt:string;loading:boolean;error?:string;community:CommunityMetrics|null;submissions:SubmissionOverview|null;events:EventSummary[]|null;eventsLimited:boolean};
export type DashboardSection='messaging'|'progression'|'workspace'|'saved';
export type Activity={id:string;label:string;detail:string;at:number;caseId?:string};
export type Recommendation={caseFile:CaseFile;reason:string};
export const DASHBOARD_SECTIONS:DashboardSection[]=['messaging','progression','workspace','saved'];
const text=(v:unknown,max=200)=>typeof v==='string'?v.trim().slice(0,max):'';
export function epoch(value:unknown):number|null{
 try{
  let time:number;
  if(typeof value==='number')time=value;
  else if(typeof value==='string')time=Date.parse(value);
  else if(value&&typeof value==='object'&&'toMillis' in value&&typeof value.toMillis==='function')time=value.toMillis();
  else if(value&&typeof value==='object'&&'seconds' in value&&typeof value.seconds==='number')time=value.seconds*1000;
  else return null;
  return Number.isFinite(time)&&Math.abs(time)<=8640000000000000?time:null;
 }catch{return null;}
}
export function orderHistory(rows:readonly SavedCaseEntry[]):SavedCaseEntry[]{
 const seen=new Set<string>();
 return [...rows].filter(r=>typeof r.caseId==='string'&&r.caseId.trim()).sort((a,b)=>(epoch(b.createdAt)??-Infinity)-(epoch(a.createdAt)??-Infinity)||a.caseId.localeCompare(b.caseId)).filter(r=>{if(!r.caseId||seen.has(r.caseId))return false;seen.add(r.caseId);return true;});
}
export function scopeDashboardAccount(uid:string,account:AccountCollections|null):AccountCollections|null{
 if(!account||account.uid!==uid)return null;
 return {...account,saved:account.saved.filter(r=>r.userId===uid),history:account.history.filter(r=>r.userId===uid)};
}
export function scopeDashboardCommunity(uid:string,community:DashboardCommunity|null):DashboardCommunity|null{
 return community?.uid===uid?community:null;
}
export function recommendCases(cases:readonly CaseFile[],account:AccountCollections|null,max=4):Recommendation[]{
 const seen=new Set(account?.history.map(r=>r.caseId)??[]);
 const seeds=[...orderHistory(account?.saved??[]).slice(0,8),...orderHistory(account?.history??[]).slice(0,8)];
 const matches=[...new Set(seeds.map(s=>s.caseId))].map(id=>cases.find(c=>c.id===id)).filter((c):c is CaseFile=>!!c);
 const saved=new Set(account?.saved.map(r=>r.caseId)??[]);
 const results=cases.filter(c=>!seen.has(c.id)).map(c=>{
  let score=0,reason=account?'Not in your available reading history':'Explore an archive case';
  for(const seed of matches){
   const related=seed.relatedCaseIds?.includes(c.id)||c.relatedCaseIds?.includes(seed.id);
   const sameMunicipality=Boolean(c.municipality&&c.municipality===seed.municipality);
   const sameCategory=Boolean(c.category&&c.category===seed.category);
   const candidate=(related?10:0)+(sameMunicipality?5:0)+(sameCategory?3:0);
   if(candidate>score){score=candidate;reason=related?'Related to a case in your research':sameMunicipality?'Same municipality as one of your cases':'Matches a category you have explored or saved';}
  }
  if(saved.has(c.id)){score+=12;reason='Saved for your future research';}
  if(score===0&&c.featured){score=1;reason='Featured archive case';}
  return {caseFile:c,score,reason};
 });
 return results.sort((a,b)=>b.score-a.score||a.caseFile.caseNumber.localeCompare(b.caseFile.caseNumber)).slice(0,max).map(({caseFile,reason})=>({caseFile,reason}));
}
export function summarizeSubmissions(rows:readonly {id:string;kind?:unknown;title?:unknown;status?:unknown}[],limited:boolean):SubmissionOverview{
 const cleaned=rows.map(r=>({id:r.id,kind:text(r.kind,50)||'Submission',title:text(r.title)||'Untitled submission',status:text(r.status,50)||'Unknown'}));
 return {rows:cleaned,limited,pending:cleaned.filter(r=>r.status==='Pending').length,approved:cleaned.filter(r=>r.status==='Approved').length,rejected:cleaned.filter(r=>r.status==='Rejected').length,payment:cleaned.filter(r=>r.status==='Awaiting Payment'||r.status==='Paid').length,other:cleaned.filter(r=>!['Pending','Approved','Rejected','Awaiting Payment','Paid'].includes(r.status)).length};
}
export function upcomingEvents(rows:readonly {id:string;kind?:unknown;title?:unknown;date?:unknown}[],today:string):EventSummary[]{
 return rows.filter(r=>r.kind==='event'&&typeof r.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&r.date>=today).map(r=>({id:r.id,title:text(r.title)||'Community event',date:r.date as string})).sort((a,b)=>a.date.localeCompare(b.date)||a.title.localeCompare(b.title));
}
export function plannerRows(workspace:Workspace|null,cases:readonly CaseFile[],progress:(r:Investigation)=>number,updated:(r:Investigation,c:CaseFile|undefined)=>boolean,checks:readonly {id:string;label:string}[]){
 const records=workspace?.records??[];
 return records.map(r=>{
  const cf=cases.find(c=>c.id===r.caseId);
  const percentage=progress(r);
  const complete=r.status==='Completed'&&percentage===100;
  return {caseId:r.caseId,title:cf?.title??r.title,caseNumber:cf?.caseNumber??r.caseNumber,current:!!cf,status:r.status,percentage,complete,watched:r.watch,updated:updated(r,cf),next:checks.find(c=>!r.checks.includes(c.id as Investigation['checks'][number]))?.label??(complete?'Research complete':'Review findings and mark completed'),at:epoch(r.updatedAt)??0};
 }).sort((a,b)=>b.at-a.at||a.caseNumber.localeCompare(b.caseNumber));
}
export function buildActivity(account:AccountCollections|null,workspace:Workspace|null,history:readonly HistoryEntry[],badgeTitle:(id:string)=>string|undefined,max=10):Activity[]{
 const events:Activity[]=[];
 const add=(id:string,label:string,detail:string,time:unknown,caseId?:string)=>{const at=epoch(time);if(at!==null)events.push({id,label,detail,at,caseId});};
 for(const r of orderHistory(account?.history??[]))add('view:'+r.caseId,'Viewed case',r.title,r.createdAt,r.caseId);
 for(const r of orderHistory(account?.saved??[]))add('saved:'+r.caseId,'Saved case',r.title,r.createdAt,r.caseId);
 for(const r of workspace?.records??[]){add('workspace-created:'+r.caseId,'Started investigation',r.title,r.createdAt,r.caseId);if(r.updatedAt!==r.createdAt)add('workspace-updated:'+r.caseId,'Updated investigation',r.title,r.updatedAt,r.caseId);}
 for(const h of history){const title=badgeTitle(h.id);if(title)add('achievement:'+h.id,'Achievement first observed',title,h.firstObserved);}
 return events.sort((a,b)=>b.at-a.at||a.id.localeCompare(b.id)).slice(0,max);
}
