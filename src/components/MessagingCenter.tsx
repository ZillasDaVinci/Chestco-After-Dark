import React, {useEffect, useRef, useState} from 'react';
import type {User} from 'firebase/auth';
import {Archive, ArrowLeft, Bell, Inbox, Mail, MailPlus, RefreshCw, Send, Star, Trash2, FilePenLine, Shield, Ban, Search, UserRound, X} from 'lucide-react';
import type {UserProfileData} from '../types';
import {
  DM_NOTICE, PAGE_SIZE, dmError, formatDmDate, watchDirectory, enableDirectory, disableDirectory,
  getDirectory, findInvestigators, watchMail, refreshMail, olderMail, watchDrafts, watchBlocks, saveDraft,
  deleteDraft, sendMessage, getMessage, updateMail, blockPeer, unblockPeer, reportMessage,
  type DirectoryEntry, type MailItem, type Draft, type DirectMessage, type Block, type Cursor,
} from '../lib/directMessages';
import {DM_UNREAD_EVENT} from '../lib/notifications';

type Box = 'inbox'|'sent'|'drafts'|'archived'|'starred'|'trash'|'blocked';
const boxes = [
  {id:'inbox',label:'Inbox',Icon:Inbox},{id:'sent',label:'Sent',Icon:Send},{id:'drafts',label:'Drafts',Icon:FilePenLine},
  {id:'archived',label:'Archive',Icon:Archive},{id:'starred',label:'Starred',Icon:Star},{id:'trash',label:'Trash',Icon:Trash2},{id:'blocked',label:'Blocked',Icon:Ban},
] as const;
const button='min-h-[42px] px-3 py-2 rounded-sm border border-[#9B8050]/35 text-xs font-medium text-[#D8C7A3] hover:bg-[#9B8050]/15 disabled:opacity-45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D8C7A3]';
const primary='min-h-[42px] px-4 py-2 rounded-sm bg-[#8B0000] hover:bg-[#B32632] text-sm font-medium text-white disabled:opacity-45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D8C7A3]';
const field='w-full min-w-0 rounded-sm border border-[#9B8050]/35 bg-[#08090B] px-3 py-2.5 text-sm text-[#E5E5E5] focus:outline-none focus:ring-1 focus:ring-[#D8C7A3]';
const blank={toUid:'',toName:'',subject:'',body:''};
function Avatar({entry}:{entry?:DirectoryEntry|null}){
  return entry?.avatarUrl && /^(https:\/\/|data:image\/(?:jpeg|png|webp);base64,)/.test(entry.avatarUrl)
    ? <img src={entry.avatarUrl} alt="" referrerPolicy="no-referrer" className="h-9 w-9 rounded-full object-cover border border-[#9B8050]/40"/>
    : <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[#9B8050]/40 text-[#9B8050]"><UserRound size={17}/></span>;
}
function Identity({entry,name}:{entry?:DirectoryEntry|null;name:string}){
  return <div className="flex min-w-0 items-center gap-2"><Avatar entry={entry}/><div className="min-w-0">
    <p className="text-sm text-[#E5E5E5] font-medium break-all">@{entry?.username||name}</p>
    {entry && <p className="text-[10px] text-[#C0A36A]">{entry.lead?'Lead Investigator · Administrator':'Verified Investigator'}{entry.badges?.length?' · '+entry.badges.join(' · '):''}</p>}
  </div></div>;
}
export const MessagingCenter:React.FC<{user:User|null;profile:UserProfileData;openRequest?:number}>=({user,profile,openRequest=0})=>{
  const uid=user?.uid||'';
  const verified=Boolean(user?.emailVerified&&!user?.isAnonymous);
  const [directory,setDirectory]=useState<DirectoryEntry|null>(null);
  const [ready,setReady]=useState(false);
  const [connected,setConnected]=useState(false);
  const [retry,setRetry]=useState(0);
  const [connectionError,setConnectionError]=useState('');
  const [delayed,setDelayed]=useState(false);
  const [open,setOpen]=useState(false);
  const [box,setBox]=useState<Box>('inbox');
  const [recent,setRecent]=useState<MailItem[]>([]);
  const [older,setOlder]=useState<MailItem[]>([]);
  const [latestCursor,setLatestCursor]=useState<Cursor|null>(null);
  const [olderCursor,setOlderCursor]=useState<Cursor|null>(null);
  const [moreRecent,setMoreRecent]=useState(false);
  const [moreOlder,setMoreOlder]=useState(false);
  const [drafts,setDrafts]=useState<Draft[]>([]);
  const [blocks,setBlocks]=useState<Block[]>([]);
  const [busy,setBusy]=useState(false);
  const [refreshing,setRefreshing]=useState(false);
  const [lastRefreshed,setLastRefreshed]=useState('');
  const [error,setError]=useState('');
  const [status,setStatus]=useState('');
  const [view,setView]=useState<DirectMessage|null>(null);
  const [peer,setPeer]=useState<DirectoryEntry|null>(null);
  const [viewId,setViewId]=useState('');
  const [compose,setCompose]=useState(false);
  const [draftId,setDraftId]=useState<string|undefined>();
  const [form,setForm]=useState(blank);
  const [lookup,setLookup]=useState('');
  const [results,setResults]=useState<DirectoryEntry[]>([]);
  const [searched,setSearched]=useState(false);
  const [reporting,setReporting]=useState(false);
  const [reason,setReason]=useState('');
  const [consent,setConsent]=useState(false);
  const seq=useRef(0),syncKey=useRef('');
  const request=useRef(false);

  useEffect(()=>{
    setReady(false);setDirectory(null);setRecent([]);setOlder([]);setDrafts([]);setBlocks([]);setView(null);
    setViewId('');setCompose(false);setForm(blank);setDraftId(undefined);setError('');setStatus('');setConsent(false);
    setLatestCursor(null);setOlderCursor(null);setMoreOlder(false);setMoreRecent(false);setOpen(false);
    syncKey.current='';seq.current++;
    if(!verified||!uid)return;
  },[uid,verified]);

  // Keep an unsent form intact across reconnects. Account changes reset it above.
  useEffect(()=>{
    if(!verified||!uid)return;
    setConnectionError('');setDelayed(false);setConnected(false);setReady(false);
    let current=true,hasDirectory=false,hasMail=false;
    const timer=window.setTimeout(()=>{if(current)setDelayed(true);},12000);
    const check=()=>{
      if(hasDirectory&&hasMail){window.clearTimeout(timer);setDelayed(false);setReady(true);setConnected(true);}
    };
    const fail=(e:unknown)=>{
      if(!current)return;
      current=false;window.clearTimeout(timer);setConnected(false);
      setConnectionError((e as {code?:string})?.code==='permission-denied'
        ? 'Firebase denied inbox access. Check that messaging is enabled for this database.'
        : dmError(e));
    };
    const stopDirectory=watchDirectory(uid,entry=>{
      if(!current)return;
      setDirectory(entry);hasDirectory=true;check();
    },fail);
    const stopMail=watchMail(uid,p=>{
      if(!current)return;
      setRecent(p.rows);setLatestCursor(p.cursor);setMoreRecent(p.more);hasMail=true;check();
    },fail);
    return ()=>{current=false;window.clearTimeout(timer);stopDirectory();stopMail();};
  },[uid,verified,retry]);
  useEffect(()=>{
    if(!verified||!user||!directory||!profile.username)return;
    if(directory.username===profile.username&&directory.avatarUrl===(profile.avatarUrl||''))return;
    const key=uid+'|'+profile.username+'|'+(profile.avatarUrl||'');
    if(syncKey.current===key)return;
    syncKey.current=key;
    void enableDirectory(user).catch(()=>setError('Your messaging profile could not be synchronized. Save your profile and use Sync identity.'));
  },[directory,user,uid,verified,profile.username,profile.avatarUrl]);
  useEffect(()=>{
    if(!open||!ready||!connected||!verified||!uid)return;
    const one=watchDrafts(uid,setDrafts,e=>setError(dmError(e)));
    const two=watchBlocks(uid,setBlocks,e=>setError(dmError(e)));
    return ()=>{one();two();};
  },[open,uid,verified,ready,connected]);
  useEffect(()=>{if(openRequest>0&&verified&&ready)setOpen(true);},[openRequest,verified,ready]);
  // Broadcast strictly anonymous mail status (no subject, body, or sender) so Notification Center stays live.
  useEffect(()=>{
    if(!verified||!uid||!ready)return;
    const rows=recent.map(m=>({id:m.id,direction:m.direction,folder:m.folder,read:m.read}));
    window.dispatchEvent(new CustomEvent(DM_UNREAD_EVENT,{detail:{uid,rows}}));
  },[recent,uid,verified,ready]);
  const all=[...recent,...older.filter(x=>!recent.some(r=>r.id===x.id))];
  const unread=all.filter(m=>m.direction==='inbox'&&m.folder==='active'&&!m.read).length;
  const rows=all.filter(m=>box==='inbox'||box==='sent'?m.folder==='active'&&m.direction===box:box==='starred'?m.starred&&m.folder!=='trash':m.folder===box);
  const current=all.find(x=>x.id===viewId);
  async function run(fn:()=>Promise<void>) {
    if(request.current)return;
    request.current=true;setBusy(true);setError('');setStatus('');
    try{await fn();}catch(e){setError(dmError(e));}finally{request.current=false;setBusy(false);}
  }
  const leaveView=()=>{seq.current++;setView(null);setViewId('');setPeer(null);setReporting(false);setReason('');};
  const goBox=(next:Box)=>{leaveView();setCompose(false);setBox(next);};
  const startCompose=(target?:{uid:string;name:string;subject?:string})=>{
    leaveView();setCompose(true);setDraftId(undefined);setForm(target?{...blank,toUid:target.uid,toName:target.name,subject:target.subject||''}:blank);
    setLookup('');setResults([]);setSearched(false);
  };
  const openMail=(item:MailItem)=>void run(async()=>{
    const n=++seq.current;setCompose(false);setView(null);setViewId(item.id);setPeer(null);setReporting(false);setReason('');
    const m=await getMessage(item.id);if(n!==seq.current)return;
    setView(m);
    if(!item.read){await updateMail(uid,item.id,{read:true});setOlder(o=>o.map(x=>x.id===item.id?{...x,read:true}:x));}
    try{if(directory){const person=await getDirectory(item.peerUid);if(n===seq.current)setPeer(person);}}catch{/* an opted-out investigator remains a valid historical correspondent */}
  });
  const editDraft=(d:Draft)=>{leaveView();setCompose(true);setDraftId(d.id);setForm({toUid:d.toUid,toName:d.toName,subject:d.subject,body:d.body});setLookup('');setResults([]);setSearched(false);};
  const changeMail=(item:MailItem,changes:Partial<Pick<MailItem,'folder'|'read'|'starred'>>)=>void run(async()=>{
    await updateMail(uid,item.id,changes);
    setOlder(o=>o.map(x=>x.id===item.id?{...x,...changes}:x));
    if(changes.folder){leaveView();setStatus(changes.folder==='active'?'Message restored.':changes.folder==='archived'?'Message archived.':'Message moved to your Trash.');}
  });
  const loadMore=()=>void run(async()=>{
    const cursor=olderCursor||latestCursor;if(!cursor)return;
    const p=await olderMail(uid,cursor);
    setOlder(o=>[...o,...p.rows.filter(x=>!o.some(i=>i.id===x.id))]);setOlderCursor(p.cursor);setMoreOlder(p.more);
  });
  const search=()=>void run(async()=>{setResults([]);setSearched(false);const r=await findInvestigators(lookup,uid);setResults(r);setSearched(true);});
  const save=()=>void run(async()=>{const id=await saveDraft(uid,form,draftId);setDraftId(id);setStatus('Draft saved privately to your account.');goBox('drafts');});
  const send=()=>void run(async()=>{if(!user)return;await sendMessage(user,form.toUid,form.subject,form.body,draftId);setForm(blank);setDraftId(undefined);goBox('sent');setStatus('Message sent.');});
  const refreshInbox=async()=>{
    if(!verified||!uid||refreshing)return;
    setRefreshing(true);setError('');setStatus('');
    try{
      const [dir,p]=await Promise.all([getDirectory(uid),refreshMail(uid)]);
      setDirectory(dir);setRecent(p.rows);setLatestCursor(p.cursor);setMoreRecent(p.more);
      const stamp=new Date().toLocaleTimeString();setLastRefreshed(stamp);
      setStatus('Inbox refreshed at '+stamp+'.');
    }catch(e){
      setError(dmError(e));
    }finally{
      setRefreshing(false);
    }
  };
  const toggleDirectory=(enabled:boolean)=>void run(async()=>{
    if(!user)return;
    if(enabled){if(!consent&&!directory)throw Error('Acknowledge the messaging privacy notice first.');await enableDirectory(user);setStatus('Messaging enabled.');}
    else{await disableDirectory(uid);setCompose(false);setStatus('Messaging disabled. Your existing messages remain accessible.');}
  });

  return <section className="rounded-lg border border-[#9B8050]/25 bg-[#15171B] overflow-hidden" aria-label="Investigator Messenger">
    <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 border-b border-[#9B8050]/15">
      <div className="flex gap-3 items-center min-w-0"><span className="grid h-10 w-10 place-items-center shrink-0 rounded-md bg-[#8B0000]/25 border border-[#B32632]/35 text-[#E4D5B4]"><Mail size={20}/></span>
        <div><h3 className="font-editorial text-2xl text-[#E4D5B4]">Investigator Messenger</h3>
          <p className="text-xs text-white/65 mt-0.5">{verified&&user?.email?`Inbox for ${directory?`@${directory.username} · `:''}${user.email}`:'Direct messages between verified investigators'}</p></div></div>
      {verified&&ready&&connected&& <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={button+' inline-flex items-center gap-1.5'} disabled={refreshing} onClick={()=>void refreshInbox()} title={lastRefreshed?'Last refreshed '+lastRefreshed:'Refresh inbox from server'}>
          <RefreshCw size={14} className={refreshing?'animate-spin':''}/>{refreshing?'Refreshing…':'Refresh'}
        </button>
        <button type="button" className={primary} aria-expanded={open} onClick={()=>setOpen(v=>!v)}>
          {open?'Close inbox':'Open inbox'} {unread>0&&<span aria-label={unread+' unread messages'} className="ml-2 inline-flex items-center gap-1 border-l border-white/25 pl-2 text-xs font-mono tabular-nums text-[#F0E4CC]"><Bell className="inline h-3 w-3"/>{unread}{all.length>=PAGE_SIZE?'+':''}</span>}
        </button>
      </div>}
    </div>
    {!verified&&<p className="p-4 text-sm text-[#D8C7A3]/85">Sign in with a verified ChestCo. profile to access your private inbox.</p>}
    {verified&&!connected&&<div className="p-4 text-sm text-[#D8C7A3]/85 space-y-2">
      <p role="status">{connectionError||(delayed?'Waiting for Firebase. Check your connection and retry.':'Connecting to your inbox…')}</p>
      {(connectionError||delayed)&&<button type="button" className={button} onClick={()=>setRetry(n=>n+1)}>Reconnect inbox</button>}
    </div>}
    {verified&&ready&&connected&&open&&<div className="p-4 sm:p-5 space-y-4">
      <div className="rounded-sm bg-[#08090B]/55 border border-[#9B8050]/20 p-3 flex gap-2"><Shield size={17} className="shrink-0 text-[#C0A36A] mt-0.5"/><p className="text-xs leading-relaxed text-white/75">{DM_NOTICE}</p></div>
      {!directory ? <div className="rounded-sm border border-[#9B8050]/35 p-4 space-y-3">
        <h4 className="font-medium text-[#E4D5B4]">Enable direct messaging</h4>
        <p className="text-xs leading-relaxed text-white/70">Your username and avatar will be discoverable by other enabled, verified members. Your email address is never included in the directory. Disable messaging at any time to stop receiving new messages.</p>
        {!profile.username&&<p className="text-sm text-amber-200">Save a username in your profile above before enabling messaging.</p>}
        <label className="flex items-start gap-2 text-sm text-white/80"><input className="mt-1" type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>I understand the privacy and moderation notice.</label>
        <button type="button" className={primary} disabled={busy||!consent} onClick={()=>toggleDirectory(true)}>Enable messaging</button>
      </div> : <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-[#D8C7A3] flex-1">Messaging enabled · @{directory.username}</span>
        <button type="button" className={button} disabled={busy} onClick={()=>toggleDirectory(true)}>Sync identity</button>
        <button type="button" className={button} disabled={busy} onClick={()=>toggleDirectory(false)}>Disable messaging</button></div>}
      {error&&<p role="alert" className="rounded-sm border border-[#B32632]/45 bg-[#8B0000]/15 p-3 text-sm text-[#F2A6AC]">{error}</p>}
      {status&&<p role="status" className="text-sm text-[#E4D5B4]">{status}</p>}
      <div className="flex flex-wrap gap-2 items-center"><button type="button" className={primary} disabled={!directory||busy} onClick={()=>startCompose()}><MailPlus className="inline h-4 w-4 mr-1"/>New message</button>
        <button type="button" className={button+' inline-flex items-center gap-1.5'} disabled={refreshing||busy} onClick={()=>void refreshInbox()}><RefreshCw className={'h-3.5 w-3.5 '+(refreshing?'animate-spin':'')}/>Refresh</button>
        {boxes.map(({id,label,Icon})=><button key={id} type="button" className={button+' '+(box===id&&!compose?'bg-[#9B8050]/20 text-white':'')} aria-pressed={box===id&&!compose} onClick={()=>goBox(id)}><Icon className="inline h-3.5 w-3.5 mr-1"/>{label}{id==='inbox'&&unread?' ('+unread+')':''}</button>)}
        {lastRefreshed&&<span className="ml-auto text-[11px] font-mono text-white/45">Updated {lastRefreshed}</span>}</div>
      {compose ? <form className="space-y-3 rounded-sm border border-[#9B8050]/30 p-3 sm:p-4" onSubmit={e=>{e.preventDefault();send();}}>
        <div className="flex items-center justify-between"><h4 className="font-editorial text-xl text-[#E4D5B4]">New direct message</h4><button className={button} type="button" onClick={()=>{setCompose(false);setForm(blank);}}>Close <X className="inline h-3 w-3"/></button></div>
        {form.toUid?<div className="flex items-center justify-between gap-2"><p className="text-sm text-[#D8C7A3]">To: @{form.toName}</p><button className={button} type="button" onClick={()=>setForm(f=>({...f,toUid:'',toName:''}))}>Change</button></div>:
          <div className="space-y-2"><label className="block text-xs text-white/75" htmlFor="dm-search">Find an investigator</label><div className="flex gap-2"><input id="dm-search" className={field} type="search" placeholder="Search username (min 2 chars)" value={lookup} maxLength={32} onChange={e=>setLookup(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();if(!busy&&directory)search();}}}/><button type="button" className={button} onClick={search} disabled={busy||!directory}><Search size={16}/><span className="sr-only">Search investigators</span></button></div>
            {searched&&!results.length&&<p className="text-xs text-white/65">No matching enabled investigators found.</p>}
            {results.map(r=><button type="button" className="w-full p-2 border border-[#9B8050]/20 rounded-sm text-left hover:bg-[#9B8050]/10" key={r.uid} onClick={()=>{setForm(f=>({...f,toUid:r.uid,toName:r.username}));setResults([]);}}><Identity entry={r} name={r.username}/></button>)}</div>}
        <label className="block text-xs text-white/75">Subject (optional)<input className={field+' mt-1'} value={form.subject} maxLength={100} onChange={e=>setForm(f=>({...f,subject:e.target.value}))}/></label>
        <label className="block text-xs text-white/75">Message<textarea className={field+' mt-1 min-h-[145px] resize-y'} value={form.body} maxLength={2000} onChange={e=>setForm(f=>({...f,body:e.target.value}))}/></label>
        <div className="flex justify-between items-center flex-wrap gap-2"><span className="text-xs text-white/55">{form.body.length}/2000 characters</span><div className="flex flex-wrap gap-2">
          <button type="button" className={button} disabled={busy||(!form.body&&!form.subject&&!form.toUid)} onClick={save}>Save draft</button>
          <button type="submit" className={primary} disabled={busy||!directory||!form.toUid||!form.body.trim()}><Send className="inline h-4 w-4 mr-1"/>Send message</button></div></div>
      </form> : viewId ? <div className="rounded-sm border border-[#9B8050]/30 p-4 space-y-4">
        <button className={button} type="button" onClick={leaveView}><ArrowLeft className="inline h-4 w-4 mr-1"/>Back to {box}</button>
        {view&&current?<><Identity entry={peer} name={current.peerName}/><h4 className="font-editorial text-xl text-[#E4D5B4] break-words">{view.subject||'(No subject)'}</h4>
          <p className="text-xs text-white/55">{current.direction==='inbox'?'Received':'Sent'} · {formatDmDate(view.createdAt)}</p>
          <p className="text-sm whitespace-pre-wrap break-words text-[#E5E5E5]">{view.body}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primary} disabled={!directory||busy} onClick={()=>startCompose({uid:current.peerUid,name:current.peerName,subject:(view.subject.startsWith('Re: ')?view.subject:'Re: '+view.subject).slice(0,100)})}>Reply</button>
            <button type="button" className={button} disabled={busy} onClick={()=>changeMail(current,{starred:!current.starred})}>{current.starred?'Unstar':'Star'}</button>
            <button type="button" className={button} disabled={busy} onClick={()=>changeMail(current,{folder:current.folder==='archived'?'active':'archived'})}>{current.folder==='archived'?'Restore':'Archive'}</button>
            <button type="button" className={button} disabled={busy} onClick={()=>changeMail(current,{folder:current.folder==='trash'?'active':'trash'})}>{current.folder==='trash'?'Restore from Trash':'Move to Trash'}</button>
            {current.direction==='inbox'&&<button type="button" className={button} disabled={busy} onClick={()=>changeMail(current,{read:false})}>Mark unread</button>}
            <button type="button" className={button} disabled={busy||blocks.some(x=>x.id===current.peerUid)} onClick={()=>void run(async()=>{await blockPeer(uid,current.peerUid,current.peerName);setStatus('Investigator blocked.');})}>Block investigator</button>
            <button type="button" className={button} onClick={()=>setReporting(v=>!v)}>Report message</button></div>
          {reporting&&<div className="space-y-2"><label className="text-xs text-white/75 block">Reason for report<textarea className={field+' mt-1'} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label><button type="button" className={primary} disabled={busy||reason.trim().length<5} onClick={()=>void run(async()=>{if(!user)return;await reportMessage(user,view.id,reason);setReporting(false);setReason('');setStatus('Report sent for administrator review.');})}>Submit report</button></div>}
        </>:<p role="status" className="text-sm text-white/70">Loading message…</p>}
      </div> : box==='drafts' ? <div className="divide-y divide-[#9B8050]/15">
        {!drafts.length&&<p className="p-3 text-sm text-white/65">No saved drafts.</p>}
        {drafts.map(d=><div className="flex gap-2 items-center py-2" key={d.id}><button className="flex-1 min-w-0 text-left p-2 hover:bg-[#9B8050]/10" type="button" onClick={()=>editDraft(d)}><div className="text-sm text-white break-words">{d.subject||'(No subject)'}</div><p className="text-xs text-white/55">To: {d.toName?'@'+d.toName:'Not selected'} · {formatDmDate(d.updatedAt)}</p></button><button className={button} type="button" onClick={()=>void run(async()=>{await deleteDraft(uid,d.id);setStatus('Draft deleted.');})}>Delete draft</button></div>)}
      </div> : box==='blocked' ? <div className="space-y-2">{!blocks.length&&<p className="p-3 text-sm text-white/65">No blocked investigators.</p>}
        {blocks.map(b=><div className="flex justify-between items-center gap-2 p-2 border border-[#9B8050]/15" key={b.id}><span className="text-sm text-white break-all">@{b.peerName}</span><button className={button} type="button" onClick={()=>void run(async()=>{await unblockPeer(uid,b.id);setStatus('Investigator unblocked.');})}>Unblock</button></div>)}</div>
      : <div className="space-y-2"><h4 className="font-editorial text-xl text-[#E4D5B4]">{boxes.find(b=>b.id===box)?.label}</h4>{!rows.length&&<p className="p-3 text-sm text-white/65">No messages in this folder among the loaded records.</p>}
        {rows.map(m=><button key={m.id} type="button" className={'w-full text-left rounded-sm p-3 border border-[#9B8050]/20 hover:border-[#9B8050]/65 '+(!m.read&&m.direction==='inbox'?'bg-[#8B0000]/15':'bg-[#08090B]/40')} onClick={()=>openMail(m)}>
          <div className="flex flex-wrap justify-between gap-2"><span className="text-sm text-[#E4D5B4] font-medium break-all">{m.direction==='sent'?'To: ':'From: '}@{m.peerName}</span><span className="text-[10px] text-white/55">{formatDmDate(m.createdAt)}</span></div>
          <p className="text-sm text-white/80 break-words">{m.starred&&<Star className="inline h-3.5 w-3.5 mr-1 text-[#C0A36A]"/>}{m.subject||'(No subject)'} {!m.read&&m.direction==='inbox'&&<span className="text-xs text-[#D8C7A3]"> · Unread</span>}</p></button>)}
        {(olderCursor?moreOlder:moreRecent)&&<button type="button" className={button} disabled={busy} onClick={loadMore}>Load older messages</button>}</div>}
    </div>}
  </section>;
};
