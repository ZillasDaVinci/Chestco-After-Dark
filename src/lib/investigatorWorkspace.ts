import type {CaseFile,ArchivalSource} from '../types';

export const CHECKS=[
 {id:'dossier',label:'Read case dossier'},
 {id:'sources',label:'Review historical sources'},
 {id:'claims',label:'Separate documented facts from folklore'},
 {id:'access',label:'Review access and property restrictions'},
 {id:'findings',label:'Record research findings'},
] as const;
export type CheckId=typeof CHECKS[number]['id'];
export const STATUSES=['Planned','Researching','Reviewing evidence','Completed'] as const;
export type ResearchStatus=typeof STATUSES[number];
export const ENTRY_TYPES=['Research note','Source finding','Observation'] as const;
export type EntryType=typeof ENTRY_TYPES[number];
export type Bookmark={id:string;title:string;publisher:string;url?:string;addedAt:string};
export type Entry={id:string;kind:EntryType;text:string;createdAt:string;updatedAt:string};
export type Investigation={caseId:string;caseNumber:string;title:string;municipality:string;createdAt:string;updatedAt:string;watch:boolean;seenRevision:string;reviewedDate:string;status:ResearchStatus;notes:string;checks:CheckId[];bookmarks:Bookmark[];journal:Entry[]};
export type Workspace={version:1;revision:string;records:Investigation[]};
export type StorageLike=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
export const MAX_RECORDS=100,MAX_JOURNAL=100,MAX_BOOKMARKS=80,MAX_TEXT=4000,MAX_STORAGE_CHARS=900000;
export const emptyWorkspace=():Workspace=>({version:1,revision:'initial',records:[]});
export function keyFor(uid:string){
 if(typeof uid!=='string'||!uid.trim()||uid.length>128)throw Error('A valid signed-in account is required.');
 return 'chestco-investigator-workspace-v1:'+encodeURIComponent(uid);
}
function text(value:unknown,max:number):value is string{return typeof value==='string'&&value.length<=max;}
function date(value:unknown):value is string{return text(value,50)&&Number.isFinite(Date.parse(value));}
function itemId(v:unknown):v is string{return text(v,160)&&v.length>0;}
export function safeSourceUrl(input:unknown):string|undefined{
 if(typeof input!=='string'||input.length>2048)return;
 try{const url=new URL(input);if(!['http:','https:'].includes(url.protocol)||url.username||url.password)return;return url.href;}catch{return;}
}
export function caseRevision(c:CaseFile):string{
 // Hash substantive archive fields, not UI assets or private data. This is a change indicator, not a cryptographic signature.
 const content=JSON.stringify([c.id,c.title,c.municipality,c.dateLastReviewed,c.summary,c.accessStatus,c.accessNote,c.historicalRecord,c.legend,c.reportedActivity,c.factVsFolklore,c.alternativeExplanations,c.timeline,c.sources]);
 let hash=2166136261;
 for(let i=0;i<content.length;i++){hash^=content.charCodeAt(i);hash=Math.imul(hash,16777619);}
 return String(c.dateLastReviewed||'')+':'+(hash>>>0).toString(16);
}
export function makeInvestigation(c:CaseFile,now=new Date().toISOString()):Investigation{
 return {caseId:c.id,caseNumber:c.caseNumber,title:c.title.slice(0,240),municipality:c.municipality.slice(0,120),createdAt:now,updatedAt:now,watch:true,seenRevision:caseRevision(c),reviewedDate:c.dateLastReviewed,status:'Planned',notes:'',checks:[],bookmarks:[],journal:[]};
}
export function makeBookmark(s:ArchivalSource,now=new Date().toISOString()):Bookmark{
 return {id:s.id,title:s.title.slice(0,240),publisher:s.publisher.slice(0,240),url:safeSourceUrl(s.url),addedAt:now};
}
export function uniqueId():string{
 return typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function'?crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12);
}
export function progress(record:Investigation):number{return Math.round(100*new Set(record.checks).size/CHECKS.length);}
export function hasCaseUpdate(record:Investigation,current:CaseFile|undefined):boolean{return Boolean(record.watch&&current&&record.seenRevision!==caseRevision(current));}
export function acknowledge(record:Investigation,current:CaseFile,now=new Date().toISOString()):Investigation{
 return {...record,caseNumber:current.caseNumber,title:current.title.slice(0,240),municipality:current.municipality.slice(0,120),seenRevision:caseRevision(current),reviewedDate:current.dateLastReviewed,updatedAt:now};
}
export function newEntry(kind:EntryType,body:string,now=new Date().toISOString(),id=uniqueId()):Entry{
 const value=body.trim();if(!ENTRY_TYPES.includes(kind)||!value||value.length>MAX_TEXT)throw Error('Enter a journal entry of 1–4,000 characters.');
 return {id,kind,text:value,createdAt:now,updatedAt:now};
}
function validBookmark(v:unknown):v is Bookmark{
 const x=v as Bookmark;
 return Boolean(x&&typeof x==='object'&&itemId(x.id)&&text(x.title,240)&&text(x.publisher,240)&&date(x.addedAt)&&(x.url===undefined||safeSourceUrl(x.url)===x.url));
}
function validEntry(v:unknown):v is Entry{
 const x=v as Entry;
 return Boolean(x&&typeof x==='object'&&itemId(x.id)&&ENTRY_TYPES.includes(x.kind)&&text(x.text,MAX_TEXT)&&x.text.trim()&&date(x.createdAt)&&date(x.updatedAt));
}
function unique<T>(entries:T[],get:(x:T)=>string){return new Set(entries.map(get)).size===entries.length;}
function validRecord(v:unknown):v is Investigation{
 const x=v as Investigation;
 return Boolean(x&&typeof x==='object'&&itemId(x.caseId)&&text(x.caseNumber,80)&&text(x.title,240)&&text(x.municipality,120)&&date(x.createdAt)&&date(x.updatedAt)&&typeof x.watch==='boolean'&&text(x.seenRevision,160)&&text(x.reviewedDate,60)&&STATUSES.includes(x.status)&&text(x.notes,MAX_TEXT)&&Array.isArray(x.checks)&&x.checks.length<=CHECKS.length&&x.checks.every(id=>CHECKS.some(c=>c.id===id))&&unique(x.checks,id=>id)&&Array.isArray(x.bookmarks)&&x.bookmarks.length<=MAX_BOOKMARKS&&x.bookmarks.every(validBookmark)&&unique(x.bookmarks,b=>b.id)&&Array.isArray(x.journal)&&x.journal.length<=MAX_JOURNAL&&x.journal.every(validEntry)&&unique(x.journal,e=>e.id));
}
export function parseWorkspace(raw:string|null):Workspace{
 if(raw===null)return emptyWorkspace();
 if(raw.length>MAX_STORAGE_CHARS)throw Error('Workspace exceeds the local storage safety limit. Existing data was not changed.');
 try{
   const x=JSON.parse(raw) as Workspace;
   if(!x||x.version!==1||!itemId(x.revision)||!Array.isArray(x.records)||x.records.length>MAX_RECORDS||!x.records.every(validRecord)||!unique(x.records,r=>r.caseId))throw Error();
   return x;
 }catch{throw Error('Saved workspace could not be read. It has not been overwritten. Export its raw backup before clearing browser data.');}
}
export function loadWorkspace(storage:StorageLike,uid:string):Workspace{return parseWorkspace(storage.getItem(keyFor(uid)));}
export function commitWorkspace(storage:StorageLike,uid:string,expectedRevision:string,records:Investigation[]):Workspace{
 const current=loadWorkspace(storage,uid);
 if(current.revision!==expectedRevision)throw Error('Workspace changed in another tab. Reload the workspace before saving; your current edits have not been stored.');
 const next:Workspace={version:1,revision:uniqueId(),records};
 const serialized=JSON.stringify(next);
 if(serialized.length>MAX_STORAGE_CHARS)throw Error('Workspace storage limit reached. Export a report and remove unneeded entries before saving.');
 parseWorkspace(serialized);
 storage.setItem(keyFor(uid),serialized);
 return next;
}
export function replaceRecord(records:Investigation[],record:Investigation):Investigation[]{
 const existing=records.findIndex(r=>r.caseId===record.caseId);
 if(existing<0){if(records.length>=MAX_RECORDS)throw Error('Workspace case limit reached. Remove an unneeded investigation first.');return [...records,record];}
 return records.map(r=>r.caseId===record.caseId?record:r);
}
export function formatReport(records:Investigation[],now=new Date().toISOString()):string{
 const lines=['CHESTCO. AFTER DARK — PERSONAL INVESTIGATION REPORT','Exported: '+now,'Private device-local research. Personal observations and notes are not verified claims.',''];
 for(const r of records){
   lines.push('='.repeat(52),r.caseNumber+' — '+r.title,'Municipality: '+r.municipality,'Status: '+r.status,'Checklist: '+progress(r)+'% complete','Watching: '+(r.watch?'Yes':'No'),'Last reviewed archive date: '+(r.reviewedDate||'Unknown'),'Created: '+r.createdAt,'Updated: '+r.updatedAt,'','Research checklist:',...CHECKS.map(c=>(r.checks.includes(c.id)?'[x] ':'[ ] ')+c.label),'','Private notes:',r.notes||'(None)','','Bookmarked historical sources:');
   if(!r.bookmarks.length)lines.push('(None)');
   for(const b of r.bookmarks)lines.push('- '+b.title+' — '+b.publisher+(b.url?' | '+b.url:''));
   lines.push('','Investigation journal:');
   if(!r.journal.length)lines.push('(None)');
   for(const e of r.journal)lines.push(e.createdAt+' · '+e.kind+(e.updatedAt!==e.createdAt?' · Edited '+e.updatedAt:''),e.text,'');
   lines.push('');
 }
 return lines.join('\n')+'\n';
}
