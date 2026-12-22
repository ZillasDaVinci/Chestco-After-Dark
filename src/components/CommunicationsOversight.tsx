import React,{useEffect,useRef,useState} from 'react';
import type {User} from 'firebase/auth';
import {Shield, Lock, RefreshCw, AlertTriangle, MessageSquare, Search} from 'lucide-react';
import {isVerifiedAdminEmail} from '../lib/firebase';
import {
  adminPage, roomPage, openOversight, closeOversight, suspendMessaging, resolveReport,
  getMessage, dmError, formatDmDate, type DirectMessage, type Report, type Audit, type RoomMessage,
  type Cursor, type Page,
} from '../lib/directMessages';

import {MessageContent} from './ChatMediaControls';

type Mode='direct'|'community'|'reports'|'audit';
const modes=[['direct','Direct messages'],['community','LIVE! Chat'],['reports','Reports'],['audit','Oversight audit']] as const;
const rooms=['general','hauntings','investigations','evidence','research'];
const button='min-h-[42px] px-3 py-2 rounded-sm border border-[#9B8050]/35 text-xs font-medium text-[#D8C7A3] hover:bg-[#9B8050]/15 disabled:opacity-45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D8C7A3]';
const primary='min-h-[42px] px-4 py-2 rounded-sm bg-[#8B0000] hover:bg-[#B32632] text-sm font-medium text-white disabled:opacity-45';
const field='w-full min-w-0 rounded-sm border border-[#9B8050]/35 bg-[#08090B] px-3 py-2.5 text-sm text-[#E5E5E5] focus:outline-none focus:ring-1 focus:ring-[#D8C7A3]';
type Row=DirectMessage|Report|Audit|RoomMessage;

export const CommunicationsOversight:React.FC<{user:User}>=({user})=>{
  const lead=isVerifiedAdminEmail(user.email,user.emailVerified);
  const [reason,setReason]=useState('');
  const [deadline,setDeadline]=useState(0);
  const [mode,setMode]=useState<Mode>('direct');
  const [room,setRoom]=useState('general');
  const [rows,setRows]=useState<Row[]>([]);
  const [cursor,setCursor]=useState<Cursor|null>(null);
  const [more,setMore]=useState(false);
  const [queryText,setQueryText]=useState('');
  const [day,setDay]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [status,setStatus]=useState('');
  const [selectedReport,setSelectedReport]=useState<DirectMessage|null>(null);
  const [moderation,setModeration]=useState<{kind:'suspend'|'restore'|'resolve';id:string;name:string}|null>(null);
  const [moderationReason,setModerationReason]=useState('');
  const live=useRef(true),epoch=useRef(0),gate=useRef(false),deadlineRef=useRef(0);
  function clear(){
    epoch.current++;deadlineRef.current=0;setDeadline(0);setRows([]);setCursor(null);setMore(false);setSelectedReport(null);setModeration(null);setModerationReason('');setReason('');setQueryText('');setDay('');
  }
  async function lock(){
    clear();try{await closeOversight(user);}catch{/* Server-side expiry remains enforced even if offline. */}
  }
  useEffect(()=>{
    live.current=true;
    return ()=>{live.current=false;epoch.current++;if(deadlineRef.current){deadlineRef.current=0;void closeOversight(user).catch(()=>{});}};
  },[user]);
  useEffect(()=>{
    if(!deadline)return;
    const remaining=Math.max(0,deadline-Date.now());
    const timer=window.setTimeout(()=>{void lock();setStatus('Oversight session expired. Enter a new reason to reopen.');},remaining);
    return ()=>window.clearTimeout(timer);
  },[deadline]);
  async function run(fn:()=>Promise<void>){
    if(gate.current)return;gate.current=true;setBusy(true);setError('');setStatus('');
    try{await fn();}catch(e){if(live.current)setError(dmError(e));}finally{gate.current=false;if(live.current)setBusy(false);}
  }
  async function load(next:Mode=mode,nextRoom:string=room,append=false,after:Cursor|null=cursor){
    if(!deadlineRef.current || Date.now()>=deadlineRef.current)throw Error('Open a new oversight session first.');
    const token=++epoch.current;
    let p:Page<Row>;
    if(next==='direct')p=await adminPage<DirectMessage>('directMessages',append?after:null);
    else if(next==='reports')p=await adminPage<Report>('dmReports',append?after:null);
    else if(next==='audit')p=await adminPage<Audit>('dmOversightAudit',append?after:null);
    else p=await roomPage(nextRoom,append?after:null);
    if(!live.current||token!==epoch.current||Date.now()>=deadlineRef.current)return;
    setRows(previous=>append?[...previous,...p.rows.filter(r=>!previous.some(x=>x.id===r.id))]:p.rows);setCursor(p.cursor);setMore(p.more);
  }
  async function unlock(){
    await openOversight(user,reason);
    if(!live.current){void closeOversight(user).catch(()=>{});return;}
    // Client clears the screen before the server-side five-minute window ends.
    const end=Date.now()+4*60*1000+50*1000;deadlineRef.current=end;setDeadline(end);setReason('');
    setMode('direct');setRows([]);setCursor(null);setMore(false);await load('direct',room,false,null);
  }
  const choose=(next:Mode,nextRoom=room)=>{setMode(next);setRoom(nextRoom);setRows([]);setMore(false);setCursor(null);setSelectedReport(null);setModeration(null);setQueryText('');setDay('');void run(()=>load(next,nextRoom,false,null));};
  function startModeration(kind:'suspend'|'restore'|'resolve',id:string,name:string){setModeration({kind,id,name});setModerationReason('');}
  async function finishModeration(){
    if(!moderation)return;
    if(moderation.kind==='resolve')await resolveReport(user,moderation.id,moderationReason);
    else await suspendMessaging(user,moderation.id,moderation.kind==='suspend',moderationReason);
    if(!deadlineRef.current||Date.now()>=deadlineRef.current)return;
    setModeration(null);setModerationReason('');setStatus('Moderation action recorded.');
    await load(mode,room,false,null);
  }
  const filtered=rows.filter(row=>{
    const value=queryText.trim().toLowerCase();
    const values='fromUid' in row?[row.fromUid,row.toUid,row.fromName,row.toName,row.subject]:
      'reporterUid' in row?[row.reporterUid,row.messageId,row.status]:
      'actorUid' in row?[row.actorUid,row.action,row.targetId]:[row.uid,row.username];
    const match=!value||values.some(v=>String(v).toLowerCase().includes(value));
    if(!day)return match;
    const d=row.createdAt?.toDate();if(!d)return false;
    const local=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
    return match&&local===day;
  });
  if(!lead)return <p role="alert" className="text-sm text-[#F2A6AC]">Lead Investigator authorization required.</p>;
  return <section className="space-y-4" aria-label="Communications Oversight">
    <header className="rounded-lg border border-[#9B8050]/30 bg-gradient-to-br from-[#25241F] via-[#17191D] to-[#101214] p-5 sm:p-7">
      <h3 className="flex items-center gap-2 font-editorial text-3xl sm:text-4xl text-[#E4D5B4]"><Shield className="text-[#C0A36A]" size={24}/>Communications Oversight</h3>
      <p className="mt-2 text-sm text-white/65">Lead Investigator only. Review retained sent messages and reports for legitimate safety or moderation purposes. Unsent drafts and personal folder state are excluded.</p>
    </header>
    {error&&<p role="alert" className="rounded-sm border border-[#B32632]/45 bg-[#8B0000]/15 p-3 text-sm text-[#F2A6AC]">{error}</p>}
    {status&&<p role="status" className="text-sm text-[#E4D5B4]">{status}</p>}
    {!deadline ? <div className="rounded-sm border border-[#9B8050]/30 bg-[#15171B] p-4 space-y-3">
      <h4 className="text-[#E4D5B4] flex items-center gap-2"><Lock size={16}/>Start a logged oversight session</h4>
      <p className="text-xs text-white/65">Your verified ID, reason and timestamp are recorded in an immutable access journal. Sessions expire after five minutes. Review only records needed for your administrative duties.</p>
      <label className="block text-xs text-white/75">Moderation / review reason<textarea className={field+' mt-1'} value={reason} maxLength={500} onChange={e=>setReason(e.target.value)}/></label>
      <button className={primary} type="button" disabled={busy||reason.trim().length<5} onClick={()=>void run(unlock)}>Open oversight session</button>
    </div>:<>
      <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-[#C0A36A] flex-1">Logged session active · Expires automatically</span><button type="button" className={button} onClick={()=>void lock()}><Lock className="inline h-3.5 w-3.5 mr-1"/>Lock center</button></div>
      <nav className="flex flex-wrap gap-2" aria-label="Communication log categories">{modes.map(([id,label])=><button type="button" key={id} className={button+(mode===id?' bg-[#9B8050]/20':'')} aria-pressed={mode===id} disabled={busy} onClick={()=>choose(id)}>{label}</button>)}</nav>
      {mode==='community'&&<label className="block text-xs text-white/75">Public room<select className={field+' mt-1'} value={room} disabled={busy} onChange={e=>choose('community',e.target.value)}>{rooms.map(r=><option key={r}>{r}</option>)}</select></label>}
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_180px_auto] gap-2 items-end">
        <label className="text-xs text-white/75">Filter loaded records <span className="text-white/45">(username, ID or subject)</span><div className="relative mt-1"><Search className="absolute top-3 left-2 text-white/40" size={15}/><input className={field+' pl-8'} type="search" value={queryText} onChange={e=>setQueryText(e.target.value)}/></div></label>
        <label className="text-xs text-white/75">Filter by local date<input className={field+' mt-1'} type="date" value={day} onChange={e=>setDay(e.target.value)}/></label>
        <button type="button" className={button} disabled={busy} onClick={()=>void run(()=>load(mode,room,false,null))}><RefreshCw className="inline h-4 w-4 mr-1"/>Refresh</button>
      </div>
      <p className="text-xs text-white/60">{filtered.length} matching · {rows.length} loaded. Load older records to extend the search. Previously purged community messages cannot be recovered.</p>
      {moderation&&<div className="rounded-sm border border-[#B32632]/50 bg-[#8B0000]/10 p-4 space-y-3">
        <p className="text-sm text-[#E4D5B4]"><AlertTriangle className="inline h-4 w-4 mr-1"/>{moderation.kind==='resolve'?'Resolve report':moderation.kind==='suspend'?'Suspend direct messaging':'Restore direct messaging'} — {moderation.name}</p>
        <label className="block text-xs text-white/75">Reason<textarea className={field+' mt-1'} maxLength={500} value={moderationReason} onChange={e=>setModerationReason(e.target.value)}/></label>
        <div className="flex gap-2 flex-wrap"><button className={primary} type="button" disabled={busy||moderationReason.trim().length<5} onClick={()=>void run(finishModeration)}>Confirm & record action</button><button className={button} type="button" onClick={()=>setModeration(null)}>Cancel</button></div>
      </div>}
      {selectedReport&&<div className="rounded-sm border border-[#9B8050]/35 p-4 space-y-2"><div className="flex justify-between items-center"><h4 className="text-[#E4D5B4]">Reported message</h4><button className={button} type="button" onClick={()=>setSelectedReport(null)}>Close</button></div><p className="text-xs text-white/65">@{selectedReport.fromName} → @{selectedReport.toName} · {formatDmDate(selectedReport.createdAt)}</p><MessageContent body={selectedReport.body} className="text-sm break-words whitespace-pre-wrap text-white/85"/><button className={button} type="button" onClick={()=>startModeration('suspend',selectedReport.fromUid,'@'+selectedReport.fromName)}>Suspend sender</button></div>}
      <div className="space-y-2">
        {!filtered.length&&<p role="status" className="p-4 text-sm text-white/60">{busy?'Loading records…':'No matching records in the loaded page.'}</p>}
        {filtered.map(row=><article key={row.id} className="rounded-sm border border-[#9B8050]/20 bg-[#15171B] p-3 space-y-2 min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-2"><span className="text-[10px] font-mono text-[#9B8050] break-all">{row.id}</span><time className="text-[10px] text-white/60">{formatDmDate(row.createdAt)}</time></div>
          {'fromUid' in row?<><h4 className="text-sm text-[#E4D5B4] break-all">@{row.fromName} → @{row.toName}</h4><p className="text-[11px] text-white/50 break-all">{row.fromUid} → {row.toUid}</p><p className="text-sm font-medium text-white/80 break-words">{row.subject||'(No subject)'}</p><MessageContent body={row.body} className="text-sm whitespace-pre-wrap break-words text-white/80"/>
            <div className="flex flex-wrap gap-2">{row.fromUid!==user.uid&&<><button type="button" className={button} onClick={()=>startModeration('suspend',row.fromUid,'@'+row.fromName)}>Suspend sender</button><button type="button" className={button} onClick={()=>startModeration('restore',row.fromUid,'@'+row.fromName)}>Restore sender</button></>}</div></>
            :'reporterUid' in row?<><p className="text-sm text-[#E4D5B4]">Report · {row.status}</p><p className="text-xs text-white/65 break-all">Reporter: {row.reporterUid}</p><p className="text-sm text-white/80 break-words whitespace-pre-wrap">{row.reason}</p><div className="flex flex-wrap gap-2"><button className={button} type="button" disabled={busy} onClick={()=>void run(async()=>{const m=await getMessage(row.messageId);if(deadlineRef.current&&Date.now()<deadlineRef.current)setSelectedReport(m);})}>Review message</button>{row.status==='open'&&<button className={button} type="button" onClick={()=>startModeration('resolve',row.id,'report '+row.id)}>Resolve report</button>}</div></>
            :'actorUid' in row?<><p className="text-sm text-[#E4D5B4]">{row.action.replaceAll('_',' ')}</p><p className="text-xs text-white/60 break-all">Actor: {row.actorUid} · Target: {row.targetId}</p><p className="text-sm text-white/80 whitespace-pre-wrap break-words">{row.reason}</p></>
            :<><p className="text-sm text-[#E4D5B4] flex items-center gap-1 break-all"><MessageSquare size={14}/>@{row.username}</p><p className="text-xs text-white/50 break-all">{row.uid}</p><MessageContent body={row.body} className="text-sm text-white/80 break-words whitespace-pre-wrap"/></>}
        </article>)}
      </div>
      {more&&<button type="button" className={button} disabled={busy} onClick={()=>void run(()=>load(mode,room,true,cursor))}>Load older records</button>}
    </>}
  </section>;
};
