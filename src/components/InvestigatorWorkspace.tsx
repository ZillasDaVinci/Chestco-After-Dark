import {WORKSPACE_CHANGE} from '../lib/investigatorProgression';
import React,{useEffect,useState} from 'react';
import type {User} from 'firebase/auth';
import type {CaseFile} from '../types';
import {BookOpen,Bookmark,ClipboardList,Download,Eye,FolderOpen,LockKeyhole,Plus,Search,Trash2} from 'lucide-react';
import {CHECKS,STATUSES,ENTRY_TYPES,MAX_JOURNAL,MAX_BOOKMARKS,MAX_TEXT,keyFor,loadWorkspace,commitWorkspace,makeInvestigation,makeBookmark,replaceRecord,progress,hasCaseUpdate,acknowledge,newEntry,safeSourceUrl,formatReport,emptyWorkspace,type Workspace,type Investigation,type EntryType,type ResearchStatus,type Entry} from '../lib/investigatorWorkspace';
import {CockpitLedBar,useAdminCockpit} from './CockpitGauges';

const button='min-h-[42px] rounded-sm border border-[#9B8050]/40 px-3 py-2 text-xs font-medium text-[#D8C7A3] hover:bg-[#9B8050]/15 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D8C7A3]';
const primary='min-h-[42px] rounded-sm bg-[#8B0000] px-4 py-2 text-sm font-medium text-white hover:bg-[#B32632] disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D8C7A3]';
const field='w-full min-w-0 rounded-sm border border-[#9B8050]/35 bg-[#08090B] px-3 py-2.5 text-base text-[#E5E5E5] focus:outline-none focus:ring-1 focus:ring-[#D8C7A3]';
const panel='rounded border border-[#9B8050]/25 bg-[#101214] p-3 sm:p-4';
const formatDate=(v:string)=>new Date(v).toLocaleString();
type Props={openRequest?:number;user:User|null;cases:CaseFile[];requestedCaseId?:string;onOpenCase:(c:CaseFile)=>void;cockpitTheme?:boolean};
function download(filename:string,content:string,type='text/plain;charset=utf-8'){
 const blob=new Blob([content],{type});const url=URL.createObjectURL(blob);
 const a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();
 window.setTimeout(()=>URL.revokeObjectURL(url),1500);
}
export function InvestigatorWorkspace({user,cases,requestedCaseId,onOpenCase,openRequest=0,cockpitTheme}:Props){
 const cockpit=useAdminCockpit(cockpitTheme);
 const [open,setOpen]=useState(Boolean(requestedCaseId)||openRequest>0);
 useEffect(()=>{if(openRequest>0)setOpen(true);},[openRequest]);
 const verified=Boolean(user?.uid&&user.emailVerified&&!user.isAnonymous);
 const primaryBtn=cockpit?'min-h-[42px] rounded-[2px] border border-[#34D8F8] bg-[#0B2A38] hover:bg-[#103D52] px-4 py-2 font-mono text-xs uppercase tracking-wider text-[#EAF7FF] disabled:opacity-50 cursor-pointer transition-colors':primary;
 return <section aria-label="Investigator Workspace" className={cockpit?'rounded-sm border border-[#1E3B4D] bg-gradient-to-br from-[#0B151F] via-[#080F17] to-[#05090E] p-4 sm:p-6 space-y-4':'rounded border border-[#9B8050]/35 bg-gradient-to-br from-[#1A1A20] to-[#101214] p-4 sm:p-6 space-y-4'}>
   <div className={`flex flex-wrap justify-between items-start gap-3 ${cockpit?'border-b border-[#163142] pb-3.5':''}`}><div><div className={`flex gap-2 items-center ${cockpit?'text-[10px] font-mono uppercase tracking-[0.2em] text-[#34D8F8]':'text-xs text-[#C0A36A]'}`}><FolderOpen size={15}/> {cockpit?'Personal Field Dossier Bench':'Personal research'}</div><h3 className={`mt-1 font-editorial text-2xl sm:text-3xl ${cockpit?'text-[#EAF7FF]':'text-[#E4D5B4]'}`}>Investigator Workspace</h3><p className={`mt-1 ${cockpit?'text-xs font-mono text-[#8FB1C6]':'text-sm text-[#E5E5E5]/75'}`}>Your research journal, case watchlist, notes and historical source bookmarks.</p></div>
   {verified&&!open&&<button type="button" className={primaryBtn} onClick={()=>setOpen(true)}>Open workspace</button>}</div>
   {!verified?<p className={cockpit?'text-xs font-mono text-[#8FB1C6]':'text-sm text-[#D8C7A3]'}>Sign in with a verified ChestCo. profile to open your personal investigator workspace.</p>:open&&user?<WorkspacePanel key={user.uid} uid={user.uid} cases={cases} requestedCaseId={requestedCaseId} onOpenCase={onOpenCase} onClose={()=>setOpen(false)} cockpit={cockpit}/>:<p className={`flex items-center gap-2 text-xs ${cockpit?'font-mono text-[#6E92A8]':'text-[#D8C7A3]/80'}`}><LockKeyhole size={14}/> Stored only on this device and browser; not synced to the cloud.</p>}
 </section>;
}
function WorkspacePanel({uid,cases,requestedCaseId,onOpenCase,onClose,cockpit}:{uid:string;cases:CaseFile[];requestedCaseId?:string;onOpenCase:(c:CaseFile)=>void;onClose:()=>void;cockpit:boolean}){
 const btnCls=cockpit?'min-h-[40px] rounded-[2px] border border-[#25546D] bg-[#04080D] hover:border-[#34D8F8] hover:bg-[#0D2130] px-3 py-2 font-mono text-xs uppercase tracking-wider text-[#7CEBFF] disabled:opacity-50 cursor-pointer transition-colors':button;
 const primCls=cockpit?'min-h-[42px] rounded-[2px] border border-[#34D8F8] bg-[#0B2A38] hover:bg-[#103D52] px-4 py-2 font-mono text-xs uppercase tracking-wider text-[#EAF7FF] disabled:opacity-50 cursor-pointer transition-colors':primary;
 const fieldCls=cockpit?'w-full min-w-0 rounded-[2px] border border-[#25546D] bg-[#04080D] px-3 py-2.5 font-mono text-sm text-[#EAF7FF] placeholder:text-[#5B8196] focus:outline-none focus:border-[#34D8F8]':field;
 const panelCls=cockpit?'rounded-[2px] border border-[#193446] bg-[#070E16] p-3.5 sm:p-4':panel;
 const headingCls=cockpit?'font-mono text-xs uppercase tracking-[0.18em] text-[#6EE7FF]':'font-editorial text-xl text-[#E4D5B4]';
 const labelCls=cockpit?'block font-mono text-[11px] uppercase tracking-wider text-[#7EA3B8]':'block text-xs text-[#D8C7A3]';
 const [initial]=useState(()=>{try{return {workspace:loadWorkspace(localStorage,uid),error:''};}catch(e){return {workspace:emptyWorkspace(),error:e instanceof Error?e.message:'Browser storage unavailable.'};}});
 const [workspace,setWorkspace]=useState<Workspace>(initial.workspace);
 const [loadError,setLoadError]=useState(initial.error);
 const [error,setError]=useState('');
 const [status,setStatus]=useState('');
 const [selectedId,setSelectedId]=useState(requestedCaseId||initial.workspace.records[0]?.caseId||'');
 const [picker,setPicker]=useState(requestedCaseId||'');
 const [filter,setFilter]=useState<'all'|'watch'|'updates'>('all');
 const [search,setSearch]=useState('');
 const [notesEdit,setNotesEdit]=useState<string|null>(null);
 const [journalText,setJournalText]=useState('');
 const [journalType,setJournalType]=useState<EntryType>('Research note');
 const [editingId,setEditingId]=useState('');
 const [sourcePicker,setSourcePicker]=useState('');
 const [stale,setStale]=useState(false);
 const current=workspace.records.find(r=>r.caseId===selectedId);
 const archive=cases.find(c=>c.id===selectedId);
 const dirty=Boolean(notesEdit!==null&&notesEdit!==(current?.notes||'')||journalText.trim()||editingId);
 const updates=workspace.records.filter(r=>hasCaseUpdate(r,cases.find(c=>c.id===r.caseId))).length;
 const allowWrite=!loadError&&!stale;
 useEffect(()=>{
   const handle=(event:StorageEvent)=>{if(event.key===keyFor(uid)||event.key===null){setStale(true);setStatus('');setError('Workspace may have changed in another tab. Reload before saving.');}};
   window.addEventListener('storage',handle);return()=>window.removeEventListener('storage',handle);
 },[uid]);
 useEffect(()=>{
   if(!dirty)return;
   const handle=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};
   window.addEventListener('beforeunload',handle);return()=>window.removeEventListener('beforeunload',handle);
 },[dirty]);
 function discardOkay(){return !dirty||window.confirm('You have unsaved private notes or a journal draft. Discard those unsaved changes?');}
 function resetEdits(){setNotesEdit(null);setJournalText('');setEditingId('');setJournalType('Research note');setSourcePicker('');}
 function select(id:string){
   if(id===selectedId)return;
   if(!discardOkay())return;
   setSelectedId(id);resetEdits();setStatus('');setError('');
 }
 function commit(records:Investigation[],message:string):boolean{
   if(!allowWrite)return false;
   try{const next=commitWorkspace(localStorage,uid,workspace.revision,records);setWorkspace(next);window.dispatchEvent(new Event(WORKSPACE_CHANGE));setError('');setStatus(message);return true;}
   catch(e){const text=e instanceof Error?e.message:'Browser storage write failed.';setError(text+' Your edits were not marked saved.');setStatus('');if(text.includes('another tab'))setStale(true);return false;}
 }
 function change(update:Partial<Investigation>,message:string){
   if(!current)return false;
   return commit(replaceRecord(workspace.records,{...current,...update,updatedAt:new Date().toISOString()}),message);
 }
 function startCase(id:string){
   if(!id||!discardOkay())return;
   const item=cases.find(c=>c.id===id);
   if(!item){setError('This case is no longer in the current archive.');return;}
   if(workspace.records.some(r=>r.caseId===id)){setSelectedId(id);resetEdits();setStatus('Investigation already exists.');return;}
   try{
     if(commit(replaceRecord(workspace.records,makeInvestigation(item)),'Investigation created and added to your watchlist.')){setSelectedId(id);resetEdits();setPicker('');}
   }catch(e){setError(e instanceof Error?e.message:'Could not create investigation.');}
 }
 function reload(){
   if(!discardOkay())return;
   try{const next=loadWorkspace(localStorage,uid);setWorkspace(next);setLoadError('');setStale(false);setError('');setStatus('Workspace reloaded from this browser.');resetEdits();}
   catch(e){setLoadError(e instanceof Error?e.message:'Workspace unavailable.');}
 }
 function removeRecord(){
   if(!current||!window.confirm('Permanently delete this local investigation, including its notes, bookmarks and journal? Export it first if needed.'))return;
   if(commit(workspace.records.filter(r=>r.caseId!==selectedId),'Investigation deleted from this browser.')){setSelectedId('');resetEdits();}
 }
 function exportRecords(records:Investigation[]){
   if(!records.length)return;
   const name=records.length===1?records[0].caseNumber.replace(/[^a-zA-Z0-9_-]/g,'-').slice(0,80)+'-investigation.txt':'ChestCo-investigator-report.txt';
   download(name,formatReport(records));
   setStatus('Report download requested. It contains saved private research; protect the exported file.');
 }
 function saveEntry(){
   if(!current)return;
   try{
     if(!editingId&&current.journal.length>=MAX_JOURNAL)throw Error('Journal limit reached. Export a report and remove an unneeded entry.');
     const existing=current.journal.find(e=>e.id===editingId);
     if(editingId&&!existing)throw Error('Journal entry is no longer available.');
     const next=newEntry(journalType,journalText);
     const journal=existing?current.journal.map(e=>e.id===existing.id?{...e,kind:journalType,text:next.text,updatedAt:next.updatedAt}:e):[next,...current.journal];
     if(change({journal},existing?'Journal entry updated.':'Journal entry saved.')){setEditingId('');setJournalText('');setJournalType('Research note');}
   }catch(e){setError(e instanceof Error?e.message:'Could not save journal entry.');}
 }
 function editEntry(e:Entry){
   if(journalText.trim()&&!window.confirm('Discard the current unsaved journal draft?'))return;
   setEditingId(e.id);setJournalType(e.kind);setJournalText(e.text);
 }
 function addSource(){
   if(!current||!archive)return;
   const source=archive.sources.find(s=>s.id===sourcePicker);
   if(!source)return;
   if(current.bookmarks.some(s=>s.id===source.id)){setStatus('Source is already bookmarked.');return;}
   if(current.bookmarks.length>=MAX_BOOKMARKS){setError('Source bookmark limit reached.');return;}
   if(change({bookmarks:[...current.bookmarks,makeBookmark(source)]},'Historical source bookmarked.'))setSourcePicker('');
 }
 const visible=workspace.records.filter(r=>{
   if(filter==='watch'&&!r.watch)return false;
   if(filter==='updates'&&!hasCaseUpdate(r,cases.find(c=>c.id===r.caseId)))return false;
   return (r.title+' '+r.caseNumber+' '+r.municipality).toLowerCase().includes(search.trim().toLowerCase());
 }).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
 return <div className="space-y-4">
   <div className={cockpit?'flex gap-2 items-start border border-[#193446] bg-[#04080D] rounded-[2px] p-3 font-mono text-xs text-[#8FB1C6]':'flex gap-2 items-start border border-[#9B8050]/30 bg-[#08090B] rounded p-3 text-xs text-[#D8C7A3]'}><LockKeyhole className={`shrink-0 ${cockpit?'text-[#34D8F8]':''}`} size={17}/><div><strong className={cockpit?'text-[#EAF7FF]':''}>Device-local privacy.</strong> This workspace is separated by signed-in account in this browser. It is not encrypted or cloud-synced; anyone with access to this device or browser storage may be able to read it. Clearing app/browser data can erase it. Sign out on shared devices and export important records. Nothing entered here is shared with the administrator or community. Exports contain saved data only.</div></div>
   <div className="flex flex-wrap gap-2"><button className={btnCls} type="button" onClick={()=>{if(discardOkay())onClose();}}>Close workspace</button><button type="button" className={btnCls} onClick={reload}>Reload workspace</button><button className={btnCls} type="button" onClick={()=>exportRecords(workspace.records)} disabled={!workspace.records.length||Boolean(loadError)}><Download size={14} className="inline mr-1"/> Export all saved investigations</button></div>
   {loadError&&<div role="alert" className="rounded border border-amber-500/40 p-3 text-sm text-amber-200"><p>{loadError}</p><p className="mt-2 text-xs">No changes will be written while the workspace is unreadable. You can request a raw local backup if storage is available.</p><button type="button" className={btnCls+' mt-2'} onClick={()=>{try{const raw=localStorage.getItem(keyFor(uid));if(raw!==null){download('ChestCo-workspace-local-backup.json',raw,'application/json');setStatus('Raw backup download requested.');}else setError('No raw workspace record is available.');}catch{setError('Browser storage cannot be accessed.');}}}>Export raw local backup</button><button type="button" className={btnCls+' mt-2 ml-2 border-red-500/40 text-red-300'} onClick={()=>{if(!window.confirm('Permanently remove this unreadable local workspace? Export a raw backup first. This cannot be undone.'))return;try{localStorage.removeItem(keyFor(uid));window.dispatchEvent(new Event(WORKSPACE_CHANGE));setWorkspace(emptyWorkspace());setLoadError('');setError('');setStale(false);setStatus('Unreadable local workspace cleared.');resetEdits();}catch{setError('Browser storage cannot be accessed.');}}}>Clear unreadable workspace</button></div>}
   {error&&<p role="alert" className="text-sm text-amber-200">{error}</p>}
   {status&&<p role="status" className={cockpit?'text-xs font-mono text-[#2EF2A8]':'text-sm text-emerald-300'}>{status}</p>}
   {dirty&&<p role="status" className="text-xs text-amber-200">Unsaved research edits — save before leaving this screen.</p>}
   <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{[[workspace.records.length,'Investigations'],[workspace.records.filter(r=>r.watch).length,'Watching'],[workspace.records.filter(r=>r.status==='Completed').length,'Completed'],[updates,'Archive updates']].map(([n,label])=><div key={label} className={cockpit?'rounded-[2px] border border-[#193446] bg-[#04080D] p-3':'rounded border border-[#9B8050]/25 bg-[#08090B]/75 p-3'}><p className={cockpit?'font-mono text-[10px] uppercase tracking-wider text-[#6FA1BC]':'text-xs text-[#D8C7A3]/75'}>{label}</p><p className={cockpit?'font-mono text-2xl font-bold text-[#6EE7FF] tabular-nums mt-0.5':'font-editorial text-2xl text-[#E4D5B4]'}>{n}</p></div>)}</div>
   <div className={panelCls+' space-y-3'}>
     <h4 className={headingCls}>Start a case investigation</h4>
     <label className={labelCls}>Archive case<select aria-label="Archive case" className={fieldCls+' mt-1'} value={picker} onChange={e=>setPicker(e.target.value)}><option value="">Choose a case from the archive</option>{cases.map(c=><option key={c.id} value={c.id}>{c.caseNumber} — {c.title}</option>)}</select></label>
     <button className={primCls} type="button" disabled={!picker||!allowWrite} onClick={()=>startCase(picker)}><Plus size={16} className="inline mr-1"/> {workspace.records.some(r=>r.caseId===picker)?'Open investigation':'Create investigation'}</button>
   </div>
   <div className={panelCls+' space-y-3'}>
     <h4 className={headingCls}>My investigations</h4>
     <div className="flex flex-wrap gap-2">{([{id:'all',name:'All'},{id:'watch',name:'Watchlist'},{id:'updates',name:'Archive updates'}] as const).map(f=><button className={btnCls+(filter===f.id?(cockpit?' !bg-[#0B2A38] !border-[#34D8F8] !text-[#EAF7FF]':' bg-[#9B8050]/20 border-[#C0A36A]'):'')} key={f.id} aria-pressed={filter===f.id} onClick={()=>setFilter(f.id)} type="button">{f.name}</button>)}</div>
     <label className={labelCls}><Search size={13} className="inline mr-1"/>Search your cases<input aria-label="Search your cases" className={fieldCls+' mt-1'} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Case number, title or municipality"/></label>
     {visible.length===0?<p className={cockpit?'text-xs font-mono text-[#7EA3B8]':'text-sm text-[#E5E5E5]/65'}>{workspace.records.length?'No investigations match this filter.':'No personal investigations yet. Choose a case to start.'}</p>:<div className="grid gap-2 sm:grid-cols-2 max-h-[24rem] overflow-y-auto">{visible.map(r=><button key={r.caseId} type="button" aria-pressed={selectedId===r.caseId} className={'text-left min-w-0 rounded-[2px] border p-3 cursor-pointer '+(r.caseId===selectedId?(cockpit?'border-[#34D8F8] bg-[#0B2333]':'border-[#C0A36A] bg-[#9B8050]/15'):(cockpit?'border-[#193446] bg-[#04080D] hover:border-[#34D8F8]/70':'border-[#9B8050]/25 bg-[#08090B] hover:border-[#C0A36A]'))} onClick={()=>select(r.caseId)}><div className={`flex flex-wrap gap-2 items-center text-xs font-mono ${cockpit?'text-[#6EE7FF]':'text-[#C0A36A]'}`}><span>{r.caseNumber}</span>{r.watch&&<Eye size={13} aria-label="Watching"/>}{hasCaseUpdate(r,cases.find(c=>c.id===r.caseId))&&<span className="text-amber-200">Archive updated</span>}</div><p className={`mt-1 break-words text-sm font-medium ${cockpit?'text-[#EAF7FF]':'text-[#E4D5B4]'}`}>{r.title}</p><p className={`mt-1 text-xs font-mono ${cockpit?'text-[#7EA3B8]':'text-[#D8C7A3]/80'}`}>{r.status} · {progress(r)}% checklist</p></button>)}</div>}
   </div>
   {current&&<article aria-label="Selected investigation" className="space-y-3">
     <div className={panelCls+' space-y-3'}>
       <p className={`font-mono text-xs ${cockpit?'text-[#6EE7FF]':'text-[#C0A36A]'}`}>{current.caseNumber} · {current.municipality}</p>
       <h4 className={`font-editorial text-2xl break-words ${cockpit?'text-[#EAF7FF]':'text-[#E4D5B4]'}`}>{archive?.title||current.title}</h4>
       <p className={`text-xs font-mono ${cockpit?'text-[#7EA3B8]':'text-[#D8C7A3]/75'}`}>Last local edit: {formatDate(current.updatedAt)}</p>
       {!archive&&<p role="status" className="text-sm text-amber-200">This case is no longer in the current archive. Your locally saved records remain available.</p>}
       {archive&&<><p className={`text-xs font-mono ${cockpit?'text-[#8FB1C6]':'text-[#D8C7A3]/85'}`}>Archive review: {archive.dateLastReviewed||'Unknown'} · Access: {archive.accessStatus}</p><p className={`text-xs ${cockpit?'font-mono text-[#6E92A8]':'text-[#E5E5E5]/65'}`}>Respect posted access restrictions and private property. A case in the archive is not permission to enter.</p></>}
       {hasCaseUpdate(current,archive)&&<div className="rounded border border-amber-500/40 bg-amber-950/25 p-3 text-sm text-amber-200">This dossier's bundled historical or source content has changed since your last acknowledged version. Review the dossier, then mark it reviewed.</div>}
       <div className="flex flex-wrap gap-2"><button className={btnCls} type="button" aria-pressed={current.watch} disabled={!allowWrite} onClick={()=>change({watch:!current.watch},current.watch?'Removed from watchlist.':'Added to watchlist.')}><Eye size={14} className="inline mr-1"/>{current.watch?'Watching':'Watch case'}</button>{archive&&<><button className={btnCls} type="button" onClick={()=>{if(discardOkay())onOpenCase(archive);}}><BookOpen size={14} className="inline mr-1"/> Open dossier</button><button className={btnCls} type="button" disabled={!allowWrite} onClick={()=>commit(replaceRecord(workspace.records,acknowledge(current,archive)),'Archive version marked reviewed.')}>Mark reviewed</button></>}<button className={btnCls} type="button" onClick={()=>exportRecords([current])}><Download size={14} className="inline mr-1"/>Export case report</button></div>
       <label className={labelCls}>Investigation status<select aria-label="Investigation status" className={fieldCls+' mt-1'} value={current.status} disabled={!allowWrite} onChange={e=>change({status:e.target.value as ResearchStatus},'Investigation status updated.')}>{STATUSES.map(s=><option key={s}>{s}</option>)}</select></label>
     </div>
     <div className={panelCls+' space-y-3'}><h4 className={headingCls+' flex gap-2 items-center'}><ClipboardList size={16}/> Research checklist</h4>
       {cockpit?(
        <div className="space-y-1.5" role="progressbar" aria-label="Research checklist completion" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress(current)}>
         <div className="flex justify-between font-mono text-[11px] uppercase tracking-wider text-[#7EA3B8]"><span>Personal research progress</span><strong className="text-[#6EE7FF] tabular-nums">{progress(current)}%</strong></div>
         <CockpitLedBar ratio={progress(current)/100} segments={20} tone={progress(current)===100?'emerald':'cyan'}/>
        </div>
       ):(
        <>
         <div className="flex justify-between text-sm text-[#D8C7A3]"><span>Personal research progress</span><strong>{progress(current)}%</strong></div><div className="h-2 rounded bg-[#292930] overflow-hidden" role="progressbar" aria-label="Research checklist completion" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress(current)}><div className="h-full bg-[#C0A36A]" style={{width:progress(current)+'%'}}/></div>
        </>
       )}
       {CHECKS.map(c=><label className="flex items-start gap-3 text-sm text-[#E5E5E5] py-1.5" key={c.id}><input className={`mt-1 h-5 w-5 ${cockpit?'accent-[#34D8F8]':'accent-[#9B8050]'}`} type="checkbox" checked={current.checks.includes(c.id)} disabled={!allowWrite} onChange={e=>change({checks:e.target.checked?[...current.checks,c.id]:current.checks.filter(id=>id!==c.id)},'Checklist updated.')}/><span>{c.label}</span></label>)}
       <p className={`text-xs ${cockpit?'font-mono text-[#6E92A8]':'text-[#E5E5E5]/60'}`}>Completion reflects your checklist, not independent proof of a paranormal claim.</p></div>
     <div className={panelCls+' space-y-3'}><h4 className={headingCls}>Private case notes</h4><label className={labelCls}>Your research notes<textarea aria-label="Your research notes" className={fieldCls+' mt-1 min-h-[120px]'} maxLength={MAX_TEXT} value={notesEdit??current.notes} onChange={e=>setNotesEdit(e.target.value)} placeholder="Record hypotheses, questions and corroborating evidence."/></label><p className={`text-xs font-mono ${cockpit?'text-[#6E92A8]':'text-[#D8C7A3]/65'}`}>{(notesEdit??current.notes).length} / {MAX_TEXT} characters</p><button type="button" className={primCls} disabled={!allowWrite||notesEdit===null||notesEdit===current.notes} onClick={()=>{if(change({notes:notesEdit??current.notes},'Private notes saved to this browser.'))setNotesEdit(null);}}>Save notes</button></div>
     <div className={panelCls+' space-y-3'}>
       <h4 className={headingCls+' flex gap-2 items-center'}><Bookmark size={16}/> Bookmarked historical sources</h4>
       {archive&&<div className="space-y-2"><label className={labelCls}>Sources from this case<select aria-label="Sources from this case" className={fieldCls+' mt-1'} value={sourcePicker} onChange={e=>setSourcePicker(e.target.value)}><option value="">Choose a published citation</option>{archive.sources.map(s=><option value={s.id} key={s.id}>{s.title} — {s.publisher}</option>)}</select></label><button className={btnCls} type="button" disabled={!allowWrite||!sourcePicker} onClick={addSource}>Bookmark source</button></div>}
       {!current.bookmarks.length&&<p className={cockpit?'text-xs font-mono text-[#7EA3B8]':'text-sm text-[#E5E5E5]/60'}>No bookmarked citations for this investigation.</p>}
       {current.bookmarks.map(b=><div key={b.id} className={cockpit?'rounded-[2px] border border-[#193446] bg-[#04080D] p-3 space-y-2':'rounded border border-[#9B8050]/20 bg-[#08090B] p-3 space-y-2'}><p className={`text-sm break-words ${cockpit?'text-[#EAF7FF]':'text-[#E4D5B4]'}`}>{b.title}</p><p className={`text-xs break-words ${cockpit?'font-mono text-[#7EA3B8]':'text-[#D8C7A3]/75'}`}>{b.publisher}</p><div className="flex flex-wrap gap-2">{safeSourceUrl(b.url)&&<a className={btnCls} href={safeSourceUrl(b.url)} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Open source</a>}<button className={btnCls} type="button" disabled={!allowWrite} onClick={()=>change({bookmarks:current.bookmarks.filter(x=>x.id!==b.id)},'Source bookmark removed.')}>Remove bookmark</button></div></div>)}
     </div>
     <div className={panelCls+' space-y-3'}><h4 className={headingCls}>Investigation journal</h4>
       <p className={`text-xs ${cockpit?'font-mono text-[#6E92A8]':'text-[#E5E5E5]/65'}`}>Date-stamped personal entries are private to this browser, not submitted to the archive.</p>
       <label className={labelCls}>Entry type<select aria-label="Entry type" className={fieldCls+' mt-1'} value={journalType} onChange={e=>setJournalType(e.target.value as EntryType)}>{ENTRY_TYPES.map(k=><option key={k}>{k}</option>)}</select></label>
       <label className={labelCls}>{editingId?'Edit journal entry':'Journal entry'}<textarea aria-label={editingId?'Edit journal entry':'Journal entry'} className={fieldCls+' mt-1 min-h-[100px]'} value={journalText} maxLength={MAX_TEXT} onChange={e=>setJournalText(e.target.value)} placeholder="Document your personal research or observation."/></label>
       <div className="flex flex-wrap gap-2"><button className={primCls} type="button" disabled={!allowWrite||!journalText.trim()} onClick={saveEntry}>{editingId?'Save journal changes':'Add journal entry'}</button>{editingId&&<button className={btnCls} type="button" onClick={()=>{setEditingId('');setJournalText('');}}>Cancel edit</button>}</div>
       {current.journal.length===0?<p className={cockpit?'text-xs font-mono text-[#7EA3B8]':'text-sm text-[#E5E5E5]/60'}>No journal entries yet.</p>:<div className="space-y-2">{current.journal.map(e=><div className={cockpit?'rounded-[2px] border border-[#193446] bg-[#04080D] p-3 space-y-2':'rounded border border-[#9B8050]/20 bg-[#08090B] p-3 space-y-2'} key={e.id}><p className={`text-xs font-mono ${cockpit?'text-[#6EE7FF]':'text-[#C0A36A]'}`}>{e.kind} · {formatDate(e.createdAt)}{e.updatedAt!==e.createdAt?' · Edited':''}</p><p className="whitespace-pre-wrap break-words text-sm text-[#E5E5E5]">{e.text}</p><div className="flex flex-wrap gap-2"><button className={btnCls} type="button" onClick={()=>editEntry(e)} disabled={!allowWrite}>Edit entry</button><button className={btnCls} type="button" disabled={!allowWrite} onClick={()=>{if(window.confirm('Permanently delete this local journal entry?')&&change({journal:current.journal.filter(x=>x.id!==e.id)},'Journal entry removed.')){if(editingId===e.id){setEditingId('');setJournalText('');}}}}>Delete entry</button></div></div>)}</div>}
     </div>
     <button type="button" className={btnCls+' !border-red-500/50 !text-red-300'} disabled={!allowWrite} onClick={removeRecord}><Trash2 size={14} className="inline mr-1"/> Delete local investigation</button>
   </article>}
   <p className={`text-xs ${cockpit?'font-mono text-[#6E92A8]':'text-[#D8C7A3]/65'}`}>Watchlist updates are detected by comparing the current bundled archive to your last acknowledged version when you open the workspace. No background push notifications or cross-device synchronization. Save all edits before navigating away.</p>
 </div>;
}

