// Progress is calculated, never used for authentication or authorization.
import type {SavedCaseEntry} from '../types';
import type {Workspace} from './investigatorWorkspace';

export type AccountCollections={uid:string;saved:SavedCaseEntry[];history:SavedCaseEntry[];cached:boolean};
export type CommunityMetrics={approved:number;evidence:number;limited:boolean};
export type LocalMetrics={started:number;completed:number;sources:number;journalCases:number};
export const COMMUNITY_LIMIT=50;
export const WORKSPACE_CHANGE='chestco-workspace-change';
export const PROGRESSION_HISTORY_CHANGE='chestco-progression-history-change';
export const BADGES=[
 {id:'initiate',title:'Archive Initiate',description:'Join with a verified account.'},
 {id:'researcher',title:'Historical Researcher',description:'Read ten different case files.'},
 {id:'field',title:'Field Investigator',description:'Have an investigation approved.'},
 {id:'evidence',title:'Evidence Collector',description:'Have an approved investigation with a supporting reference.'}
] as const;
export const REFERRAL_BADGES=[
 {id:'ambassador',title:'Archive Ambassador',threshold:1,description:'Invite one new verified investigator.'},
 {id:'recruiter',title:'Community Recruiter',threshold:5,description:'Invite five new verified investigators.'},
 {id:'pathfinder',title:'Investigator Pathfinder',threshold:10,description:'Invite ten new verified investigators.'},
] as const;
export const RANKS=[
 {title:'Archive Recruit',xp:0,visits:0,approved:0},
 {title:'Junior Researcher',xp:100,visits:0,approved:0},
 {title:'Archive Researcher',xp:250,visits:10,approved:0},
 {title:'Research Specialist',xp:500,visits:10,approved:1},
 {title:'Senior Research Specialist',xp:1000,visits:10,approved:1},
] as const;
export const uniqueCaseCount=(entries:readonly {caseId?:unknown}[])=>new Set(entries.map(e=>e.caseId).filter(id=>typeof id==='string'&&id.trim())).size;
export function summarizeCommunity(rows:readonly {kind?:unknown;status?:unknown;reference?:unknown}[]):CommunityMetrics{
 const approved=rows.filter(r=>r.kind==='investigation'&&r.status==='Approved');
 return {approved:approved.length,evidence:approved.filter(r=>typeof r.reference==='string'&&r.reference.trim()).length,limited:rows.length>=COMMUNITY_LIMIT};
}
export function summarizeWorkspace(w:Workspace):LocalMetrics{
 const records=w.records;
 return {started:records.length,completed:records.filter(r=>r.checks.length===5&&r.status==='Completed').length,sources:records.reduce((total,r)=>total+new Set(r.bookmarks.map(b=>b.id)).size,0),journalCases:records.filter(r=>r.journal.length>0).length};
}
export function deriveProgression(account:AccountCollections|null,community:CommunityMetrics|null,local:LocalMetrics|null,referrals?:number|null){
 const visits=account?uniqueCaseCount(account.history):null;
 const saves=account?uniqueCaseCount(account.saved):null;
 const xp=25+5*(visits??0)+5*(saves??0)+100*(community?.approved??0)+50*(community?.evidence??0)+10*(local?.started??0)+30*(local?.completed??0)+5*Math.min(local?.sources??0,50)+10*(local?.journalCases??0);
 const eligible=RANKS.filter(r=>xp>=r.xp&&(visits??0)>=r.visits&&(community?.approved??0)>=r.approved);
 const rank=eligible[eligible.length-1];
 const next=RANKS[RANKS.indexOf(rank)+1]??null;
 const communityBadges=BADGES.map(b=>({...b,state:b.id==='initiate'?'earned':b.id==='researcher'?(visits===null||account?.cached?'unknown':visits>=10?'earned':'locked'):community===null?'unknown':(b.id==='field'?community.approved:community.evidence)>0?'earned':community.limited?'unknown':'locked'}));
 const referralBadges=referrals===undefined?[]:REFERRAL_BADGES.map(b=>({
   ...b,state:referrals===null?'unknown':referrals>=b.threshold?'earned':'locked'
 }));
 const badges=[...communityBadges,...referralBadges];
 const milestones=[
 {id:'cases-3',title:'Investigation starter',description:'Start 3 personal investigations.',value:local?.started??null,target:3},
 {id:'checklist-1',title:'Thorough researcher',description:'Complete every checklist item and mark one investigation completed.',value:local?.completed??null,target:1},
 {id:'sources-3',title:'Source detective',description:'Bookmark 3 different case-source pairs.',value:local?.sources??null,target:3},
 {id:'journal-3',title:'Research journaler',description:'Maintain journals on 3 investigations.',value:local?.journalCases??null,target:3},
 ];
 const unlocks=[...badges.filter(b=>b.state==='earned').map(b=>({id:b.id,title:b.title})),...milestones.filter(m=>m.value!==null&&m.value>=m.target).map(m=>({id:m.id,title:m.title}))];
 return {visits,saves,xp,rank,next,badges,milestones,unlocks,incomplete:!account||account.cached||!community||community.limited||!local};
}
export type HistoryEntry={id:string;firstObserved:string};
const HISTORY_IDS=new Set<string>([...BADGES.map(b=>b.id),...REFERRAL_BADGES.map(b=>b.id),'cases-3','checklist-1','sources-3','journal-3']);
export const historyKey=(uid:string)=>'chestco-progression-v1:'+encodeURIComponent(uid);
export function readHistory(raw:string|null):HistoryEntry[]{
 if(!raw)return [];
 const data:unknown=JSON.parse(raw);
 if(!Array.isArray(data)||data.length>HISTORY_IDS.size)throw Error('Invalid achievement history');
 const ids=new Set<string>();
 for(const e of data){if(!e||!HISTORY_IDS.has(e.id)||ids.has(e.id)||typeof e.firstObserved!=='string'||!Number.isFinite(Date.parse(e.firstObserved)))throw Error('Invalid achievement history');ids.add(e.id);}
 return data.map(e=>({id:e.id,firstObserved:e.firstObserved}));
}
export function recordUnlocks(history:HistoryEntry[],unlocks:readonly {id:string}[],now:string):HistoryEntry[]{
 const seen=new Set(history.map(e=>e.id));
 const next=[...history];
 for(const {id} of unlocks)if(HISTORY_IDS.has(id)&&!seen.has(id)){next.push({id,firstObserved:now});seen.add(id);}
 return next;
}
