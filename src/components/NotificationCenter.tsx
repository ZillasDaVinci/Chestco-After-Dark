import {InviteContext} from '../lib/referrals';
import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import type {User} from 'firebase/auth';
import {collection,getDocs,limit,query,where} from 'firebase/firestore';
import {Bell,BellRing,Archive,Check,ExternalLink,RefreshCw,Settings,Shield,X} from 'lucide-react';
import {auth,db,isVerifiedAdminEmail} from '../lib/firebase';
import type {CaseCard} from '../data/caseCatalog';
import {keyFor,loadWorkspace,type Workspace} from '../lib/investigatorWorkspace';
import {deriveProgression,summarizeWorkspace,WORKSPACE_CHANGE,type AccountCollections} from '../lib/investigatorProgression';
import {NOTICE_CATEGORIES,DM_UNREAD_EVENT,MAX_RECEIPTS,REFRESH_INTERVAL_MS,noticeKey,parseNoticeState,emptyNoticeState,observeNotices,changeDisposition,changePreference,displayRows,unreadNotices,achievementNotices,watchNotices,mailNotices,combineNotices,type Notice,type NoticeState,type Category,type Disposition} from '../lib/notifications';
import {emptyRemote,fetchNotifications,publishAnnouncement,retractAnnouncement} from '../lib/notificationService';
import {getPushOptInGuidance,optInToPushAlerts,optOutOfPushAlerts,PUSH_PERMISSION_EVENT,requestBrowserPushPermission,type PushCampaignRecord} from '../lib/pushNotifications';

import type {DashboardCommunity} from '../lib/investigatorDashboard';

type Props={
 dashboardRequest?:number;
 onDashboardSummary?:(summary:DashboardCommunity)=>void;
 user:User|null;
 cases:CaseCard[];
 accountCollections:AccountCollections|null;
 open:boolean;
 onOpen:()=>void;
 onClose:()=>void;
 onNavigate:(action:Notice['action'],caseId?:string,category?:Category)=>void;
 highlightedCampaignId?:string|null;
 onOpenPushUrl?:(url:string)=>void;
};

const button='min-h-[44px] rounded border border-[#9B8050]/45 px-3 py-2 text-sm text-[#D8C7A3] hover:bg-[#9B8050]/15 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 cursor-pointer';
const input='w-full rounded border border-[#9B8050]/45 bg-[#08090B] p-3 text-sm text-[#E5E5E5]';
const bellStyle='relative shrink-0 w-10 h-11 flex items-center justify-center text-[#D8C7A3] hover:text-white focus-visible:outline focus-visible:outline-2 cursor-pointer';

function toPushMs(value:unknown):number{
 if(!value)return 0;
 if(typeof value==='number')return value;
 if(typeof value==='string'){const p=Date.parse(value);return Number.isNaN(p)?0:p;}
 if(typeof value==='object'&&value!==null){
  const rec=value as {toMillis?:()=>number;seconds?:number};
  if(typeof rec.toMillis==='function')return rec.toMillis();
  if(typeof rec.seconds==='number')return rec.seconds*1000;
 }
 return 0;
}

function Dialog({open,onClose,children}:{open:boolean;onClose:()=>void;children:React.ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const d=ref.current;if(!d)return;if(open&&!d.open)d.showModal();else if(!open&&d.open)d.close();},[open]);
 return <dialog ref={ref} aria-labelledby="notifications-title" onCancel={e=>{e.preventDefault();onClose();}} className="m-auto w-[calc(100%_-_1rem)] max-w-xl max-h-[85dvh] sm:max-h-[90dvh] overflow-y-auto overscroll-contain rounded-lg border border-[#9B8050]/50 bg-[#15171B] p-0 text-[#E5E5E5] shadow-2xl backdrop:bg-black/75">
  <header className="sticky top-0 z-10 flex justify-between items-center gap-2 border-b border-[#9B8050]/30 bg-[#15171B] p-4"><h2 id="notifications-title" className="font-editorial text-2xl text-[#D8C7A3] flex items-center gap-2"><Bell size={20}/>Notification Center</h2><button type="button" className={button} aria-label="Close notifications" onClick={onClose}><X size={20}/></button></header>
  <div className="p-4 space-y-4">{children}</div>
 </dialog>;
}

function PushAlertOptControl(){
 const [state,setState]=useState(()=>getPushOptInGuidance());
 const [busy,setBusy]=useState(false);
 useEffect(()=>{
  const onChange=()=>setState(getPushOptInGuidance());
  window.addEventListener(PUSH_PERMISSION_EVENT,onChange);
  window.addEventListener('storage',onChange);
  return()=>{window.removeEventListener(PUSH_PERMISSION_EVENT,onChange);window.removeEventListener('storage',onChange);};
 },[]);
 return <div className="rounded border border-[#9B8050]/35 bg-[#0D0F12] p-3 flex flex-wrap items-center justify-between gap-2">
  <div className="text-xs text-[#E5E5E5]/80 space-y-0.5 max-w-sm">
   <span className="font-mono uppercase tracking-wider text-[#D8C7A3] block">Device Push Alerts · {state.optedOut?'Opted Out':state.permission==='granted'?'Opted In (OS Push Active)':'Opted In (Live Banner)'}</span>
   <p>{state.optedOut?'You are opted out of live push dispatches on this device. You can opt back in anytime.':state.permission==='granted'?'Push notifications are active on this device.':state.permission==='denied'?'Browser push is blocked in site settings, but in-app alerts remain active unless you opt out.':state.needsIosHomeScreen?'In-app live alerts are active. Add to your iPhone Home Screen to also allow OS push alerts.':'Receive live alerts when new Chester County dispatches drop.'}</p>
  </div>
  <div className="flex flex-wrap items-center gap-2">
   {state.optedOut?(
    <button type="button" disabled={busy} className={button} onClick={async()=>{setBusy(true);try{await optInToPushAlerts();setState(getPushOptInGuidance());}finally{setBusy(false);}}}>{busy?'Updating…':'Opt In to Alerts'}</button>
   ):(
    <>
     {state.permission==='default'&&<button type="button" disabled={busy} className={button} onClick={async()=>{setBusy(true);try{await requestBrowserPushPermission();setState(getPushOptInGuidance());}finally{setBusy(false);}}}>{busy?'Enabling…':'Allow OS Push'}</button>}
     <button type="button" disabled={busy} className={button+' text-red-300 border-red-500/40 hover:bg-red-950/30'} onClick={async()=>{setBusy(true);try{await optOutOfPushAlerts();setState(getPushOptInGuidance());}finally{setBusy(false);}}}>{busy?'Updating…':'Opt Out'}</button>
    </>
   )}
  </div>
 </div>;
}

function LivePushDispatchesSection({
 open,
 highlightedCampaignId,
 onOpenCase,
 onOpenUrl,
}:{
 open:boolean;
 highlightedCampaignId?:string|null;
 onOpenCase:(caseId:string)=>void;
 onOpenUrl:(url:string)=>void;
}){
 const [dispatches,setDispatches]=useState<PushCampaignRecord[]>([]);
 const [loading,setLoading]=useState(false);

 useEffect(()=>{
  if(!open)return;
  let cancelled=false;
  setLoading(true);
  void getDocs(query(collection(db,'pushCampaigns'),where('status','==','live'),limit(10)))
   .then(snap=>{
    if(cancelled)return;
    const rows=snap.docs
     .map(d=>({id:d.id,...(d.data() as Omit<PushCampaignRecord,'id'>)}))
     .filter(c=>Array.isArray(c.channels)&&c.channels.includes('push'))
     .sort((a,b)=>(toPushMs(b.sentAt)||toPushMs(b.updatedAt)||toPushMs(b.createdAt))-(toPushMs(a.sentAt)||toPushMs(a.updatedAt)||toPushMs(a.createdAt)));
    setDispatches(rows);
   })
   .catch(()=>{if(!cancelled)setDispatches([]);})
   .finally(()=>{if(!cancelled)setLoading(false);});
  return()=>{cancelled=true;};
 },[open,highlightedCampaignId]);

 if(!loading&&dispatches.length===0)return null;

 return <section aria-label="Live push dispatches" className="space-y-2">
  <div className="flex items-center justify-between gap-2">
   <h3 className="text-xs font-mono uppercase tracking-[0.2em] text-[#D8C7A3] flex items-center gap-1.5"><BellRing size={14} className="text-[#9B8050]"/>Live Archive Push Dispatches</h3>
   <span className="text-[11px] font-mono text-[#E5E5E5]/60">{dispatches.length} active</span>
  </div>
  {loading&&dispatches.length===0?<p className="text-xs text-[#E5E5E5]/65">Loading recent push dispatches…</p>:
  <ul className="space-y-2">{dispatches.map(d=>{
   const isHighlighted=Boolean(highlightedCampaignId&&d.id===highlightedCampaignId);
   const isBreaking=d.priority==='breaking';
   const sentMs=toPushMs(d.sentAt)||toPushMs(d.updatedAt)||toPushMs(d.createdAt);
   return <li key={d.id} className={'rounded border p-3 space-y-2 '+(isHighlighted?'border-[#34D8F8] bg-[#0B1B26] shadow-[0_0_18px_rgba(52,216,248,0.18)]':isBreaking?'border-[#B32632]/70 bg-[#1B0C0E]':'border-[#9B8050]/40 bg-[#0D0F12]')}>
    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-mono">
     <span className={isBreaking?'text-[#FF8A8A] uppercase':'text-[#D8C7A3] uppercase'}>{isBreaking?'Breaking Push Dispatch':'Push Dispatch'}{isHighlighted?' · Selected':''}</span>
     {sentMs>0&&<span className="text-[#E5E5E5]/60">{new Date(sentMs).toLocaleString()}</span>}
    </div>
    <h4 className="font-editorial text-xl text-white break-words">{d.title}</h4>
    <p className="text-sm text-[#E5E5E5]/85 whitespace-pre-wrap break-words">{d.body}</p>
    {(d.caseId||d.targetUrl)&&<div className="pt-1">
     <button type="button" className={button+' inline-flex items-center gap-1.5'} onClick={()=>{
      if(d.caseId)onOpenCase(d.caseId);
      else if(d.targetUrl)onOpenUrl(d.targetUrl);
     }}>
      <span>{d.caseId?'Open Linked Case File':'Open Destination'}</span>
      <ExternalLink size={14}/>
     </button>
    </div>}
   </li>;
  })}</ul>}
 </section>;
}

export function NotificationCenter(props:Props){
 const {user,open,onOpen,onClose,onNavigate,highlightedCampaignId,onOpenPushUrl}=props;
 if(!user?.uid||!user.emailVerified||user.isAnonymous){
  return <>
   <button type="button" aria-label="Notification Center" aria-haspopup="dialog" aria-expanded={open} title="Notifications" className={bellStyle} onClick={onOpen}><Bell size={19}/></button>
   <Dialog open={open} onClose={onClose}>
    <PushAlertOptControl/>
    <LivePushDispatchesSection
     open={open}
     highlightedCampaignId={highlightedCampaignId}
     onOpenCase={caseId=>{onClose();onNavigate('case',caseId);}}
     onOpenUrl={url=>{onClose();onOpenPushUrl?.(url);}}
    />
    <div className="rounded border border-[#9B8050]/25 bg-[#0D0F12] p-3 space-y-2">
     <p className="text-xs text-[#E5E5E5]/75">Sign in with a verified account to also view your personal account messages, submission updates, and saved-case watches.</p>
     <button type="button" className={button} onClick={()=>{onClose();onNavigate('profile');}}>Open Profile / Sign In</button>
    </div>
   </Dialog>
  </>;
 }
 return <SignedNotificationCenter key={user.uid} {...props} user={user} accountCollections={props.accountCollections?.uid===user.uid?props.accountCollections:null}/>;
}

function SignedNotificationCenter({user,cases,accountCollections,open,onOpen,onClose,onNavigate,highlightedCampaignId,onOpenPushUrl,dashboardRequest=0,onDashboardSummary}:Props&{user:User}){
 const uid=user.uid;
 const [initial]=useState(()=>{try{return {state:parseNoticeState(localStorage.getItem(noticeKey(uid))),error:false};}catch{return {state:emptyNoticeState(),error:true};}});
 const [state,setState]=useState(initial.state);const latest=useRef(initial.state);
 const [storageError,setStorageError]=useState(initial.error);
 const [workspace,setWorkspace]=useState<Workspace|null>(null);
 const [remote,setRemote]=useState(emptyRemote);
 const [box,setBox]=useState<'all'|'unread'|'archived'>('all');
 const [settings,setSettings]=useState(false);
 const [loading,setLoading]=useState(false);
 const [lastChecked,setLastChecked]=useState('');
 const [requestError,setRequestError]=useState('');
 const [adminBusy,setAdminBusy]=useState(false);
 const [adminStatus,setAdminStatus]=useState('');
 const [announcementTitle,setAnnouncementTitle]=useState('');
 const [announcementText,setAnnouncementText]=useState('');
 const lastAttempt=useRef(0);const active=useRef(false);const sequence=useRef(0);const inFlight=useRef(false);
 const dashboardSnapshot=useRef<DashboardCommunity>({uid,checkedAt:'',loading:false,community:null,submissions:null,events:null,eventsLimited:false});
 const lastDashboardAttempt=useRef(0);
 const admin=isVerifiedAdminEmail(user.email,user.emailVerified);
 const prefs=state.preferences;
 const prefsKey=NOTICE_CATEGORIES.map(c=>prefs[c.id]?'1':'0').join('');
 const invite=React.useContext(InviteContext);
 const referrals=invite?.uid===uid?invite.count:null;
 const progression=useMemo(()=>deriveProgression(accountCollections?.cached?null:accountCollections,remote.community,workspace?summarizeWorkspace(workspace):null,referrals),[accountCollections,remote.community,workspace,referrals]);
 const notices=useMemo(()=>combineNotices(remote.approvals,remote.announcements,remote.events,remote.messages,workspace?watchNotices(workspace,cases,c=>c.revision):[],achievementNotices(progression)),[remote,workspace,cases,progression]);
 const unread=unreadNotices(state,notices);
 const rows=displayRows(state,notices,box);
 const updateState=useCallback((mutate:(before:NoticeState)=>NoticeState)=>{
  try{
   const current=parseNoticeState(localStorage.getItem(noticeKey(uid)));
   const next=mutate(current);
   if(next!==current)localStorage.setItem(noticeKey(uid),JSON.stringify(next));
   latest.current=next;setState(next);setStorageError(false);
  }catch{
   const next=mutate(latest.current);latest.current=next;setState(next);setStorageError(true);
  }
 },[uid]);
 const refresh=useCallback(async(force=false,includeDashboard=false)=>{
  if(!active.current||inFlight.current||auth.currentUser?.uid!==uid)return;
  if(!force&&Date.now()-lastAttempt.current<REFRESH_INTERVAL_MS)return;
  const report=(summary:DashboardCommunity)=>{dashboardSnapshot.current=summary;onDashboardSummary?.(summary);};
  if(includeDashboard&&Date.now()-lastDashboardAttempt.current<30000){report({...dashboardSnapshot.current,loading:false,error:'Wait 30 seconds between activity checks.'});return;}
  if(includeDashboard)lastDashboardAttempt.current=Date.now();
  inFlight.current=true;lastAttempt.current=Date.now();const request=++sequence.current;setLoading(true);setRequestError('');report({...dashboardSnapshot.current,loading:true,error:undefined});
  try{
   const result=await fetchNotifications(user,latest.current.preferences,includeDashboard);
   if(active.current&&sequence.current===request&&auth.currentUser?.uid===uid){setRemote(result);const checkedAt=new Date().toISOString();setLastChecked(checkedAt);report({uid,checkedAt,loading:false,community:result.community,submissions:result.submissions,events:result.upcoming,eventsLimited:result.eventsLimited,error:result.errors.length?'Some sources are unavailable: '+result.errors.join(', ')+'.':undefined});}
  }catch{
   if(active.current&&sequence.current===request){setRemote(emptyRemote());setRequestError('Could not check remote notifications. Retry when connected.');report({uid,checkedAt:'',loading:false,community:null,submissions:null,events:null,eventsLimited:false,error:'Community activity unavailable. Retry when connected.'});}
  }finally{if(active.current&&sequence.current===request){inFlight.current=false;setLoading(false);}}
 },[uid,user,onDashboardSummary]);
 useEffect(()=>{
  active.current=true;
  return()=>{active.current=false;inFlight.current=false;sequence.current++;};
 },[uid]);
 useEffect(()=>{
  const reload=()=>{try{setWorkspace(loadWorkspace(localStorage,uid));}catch{setWorkspace(null);}};
  const onStorage=(e:StorageEvent)=>{
   if(e.key===null||e.key===keyFor(uid))reload();
   if(e.key===null||e.key===noticeKey(uid)){
    try{const next=parseNoticeState(localStorage.getItem(noticeKey(uid)));latest.current=next;setState(next);setStorageError(false);}catch{setStorageError(true);}
   }
  };
  const onDmUnread=(e:Event)=>{
   const detail=(e as CustomEvent<{uid?:string;rows?:Array<{id:string;direction?:unknown;folder?:unknown;read?:unknown}>}>).detail;
   if(!detail||detail.uid!==uid||!Array.isArray(detail.rows))return;
   const liveMail=mailNotices(detail.rows);
   setRemote(prev=>({...prev,messages:liveMail}));
  };
  reload();window.addEventListener('storage',onStorage);window.addEventListener(WORKSPACE_CHANGE,reload);window.addEventListener(DM_UNREAD_EVENT,onDmUnread);
  return()=>{window.removeEventListener('storage',onStorage);window.removeEventListener(WORKSPACE_CHANGE,reload);window.removeEventListener(DM_UNREAD_EVENT,onDmUnread);};
 },[uid]);
 useEffect(()=>{void refresh(true);},[prefsKey,refresh]);
 useEffect(()=>{if(open)void refresh(false);},[open,refresh]);
 useEffect(()=>{if(dashboardRequest>0)void refresh(true,true);},[dashboardRequest,refresh]);
 useEffect(()=>{updateState(before=>observeNotices(before,notices,new Date().toISOString()));},[notices,updateState,prefsKey]);
 function setDisposition(ids:string[],status:Disposition){
  updateState(before=>changeDisposition(observeNotices(before,notices,new Date().toISOString()),ids,status));
 }
 function navigate(n:Notice){
  setDisposition([n.id],'read');onClose();onNavigate(n.action,n.caseId,n.category);
 }
 function setPref(category:Category,enabled:boolean){updateState(before=>changePreference(before,category,enabled));}
 async function publish(e:React.FormEvent){
  e.preventDefault();if(!admin||adminBusy||loading)return;
  if(!window.confirm('Publish this announcement publicly to all members?'))return;
  setAdminBusy(true);setAdminStatus('');
  try{await publishAnnouncement(user,announcementTitle,announcementText);if(!active.current)return;setAnnouncementTitle('');setAnnouncementText('');setAdminStatus('Announcement published. Members will see it when their notifications refresh.');if(!latest.current.preferences.announcements)setPref('announcements',true);else await refresh(true);}
  catch{if(active.current)setAdminStatus('Announcement could not be published. Confirm administrator access and try again.');}finally{if(active.current)setAdminBusy(false);}
 }
 async function retract(n:Notice){
  if(!admin||!n.sourceId||adminBusy||loading||!window.confirm('Retract this public announcement? It will be removed from current notifications.'))return;
  setAdminBusy(true);setAdminStatus('');
  try{await retractAnnouncement(user,n.sourceId);if(active.current){setAdminStatus('Announcement retracted.');await refresh(true);}}catch{if(active.current)setAdminStatus('Announcement could not be retracted.');}finally{if(active.current)setAdminBusy(false);}
 }
 return <>
  <button type="button" aria-label={unread.length?'Notifications, '+unread.length+' unread':'Notifications'} aria-haspopup="dialog" aria-expanded={open} title="Notifications" className={bellStyle} onClick={onOpen}><Bell size={19}/>{unread.length>0&&<span aria-hidden="true" className="absolute top-0.5 right-0.5 min-w-4 h-4 px-0.5 text-[10px] leading-4 text-center font-bold rounded-full bg-[#8B0000] text-white">{unread.length>99?'99+':unread.length}</span>}</button>
  <Dialog open={open} onClose={onClose}>
   <div className="flex flex-wrap items-center gap-2 justify-between"><p className="text-sm font-medium text-[#D8C7A3]">{unread.length} unread{loading?' · Checking updates…':''}</p><button type="button" className={button} disabled={loading} onClick={()=>{if(Date.now()-lastAttempt.current<30000){setRequestError('Please wait 30 seconds between manual refreshes.');return;}void refresh(true);}}><RefreshCw size={15} className="inline mr-1"/>Refresh</button></div>
   <PushAlertOptControl/>
   <LivePushDispatchesSection
    open={open}
    highlightedCampaignId={highlightedCampaignId}
    onOpenCase={caseId=>{onClose();onNavigate('case',caseId);}}
    onOpenUrl={url=>{onClose();onOpenPushUrl?.(url);}}
   />
   <p role="status" className="text-xs text-[#E5E5E5]/70">{requestError|| (lastChecked?'Last checked '+new Date(lastChecked).toLocaleString():'Remote notifications not checked yet.')}{remote.errors.length?' Unavailable: '+remote.errors.join(', ')+'.':''}{remote.limited?' Some sources reached their record limit; additional records may be missing.':''}{workspace===null?' Local workspace unavailable.':''}</p>
   <div className="flex flex-wrap gap-2" aria-label="Notification folders">{([['all','All'],['unread','Unread'],['archived','Archived']] as const).map(([id,label])=><button type="button" key={id} aria-pressed={box===id} className={button+(box===id?' bg-[#9B8050]/20':'')} onClick={()=>setBox(id)}>{label}</button>)}<button type="button" className={button} aria-expanded={settings} onClick={()=>setSettings(v=>!v)}><Settings size={15} className="inline mr-1"/>Preferences</button></div>
   {settings&&<fieldset className="rounded border border-[#9B8050]/30 p-3 space-y-2"><legend className="text-[#D8C7A3]">Notification preferences</legend>{NOTICE_CATEGORIES.map(c=><label key={c.id} className="flex items-center gap-3 min-h-[40px] text-sm"><input type="checkbox" className="w-5 h-5 accent-[#9B8050]" checked={prefs[c.id]} disabled={loading} onChange={e=>setPref(c.id,e.target.checked)}/>{c.label}</label>)}<p className="text-xs text-[#E5E5E5]/70">Disabling a category hides its notifications and prevents unnecessary remote checks. Private message alerts are on by default when messaging is enabled, and never store message text or sender details here.</p></fieldset>}
   {box!=='archived'&&<button type="button" className={button} disabled={!unread.length} onClick={()=>setDisposition(unread.map(n=>n.id),'read')}><Check size={14} className="inline mr-1"/>Mark all read</button>}
   {rows.length===0&&<div className="border border-[#9B8050]/20 rounded p-6 text-center text-sm text-[#E5E5E5]/70">{loading?'Checking notifications…':box==='archived'?'No archived notifications.':box==='unread'?'No unread notifications in the available records.':'No current notifications in the available records.'}</div>}
   <ul className="space-y-2">{rows.map(({notice:n,receipt:r})=><li key={r.id} className={'rounded border p-3 space-y-2 '+(r.status==='unread'?'border-[#9B8050]/60 bg-[#9B8050]/10':'border-[#9B8050]/20 bg-[#0D0F12]')}>
    <div className="flex flex-wrap items-center justify-between gap-1"><span className="text-xs text-[#D8C7A3]">{NOTICE_CATEGORIES.find(c=>c.id===r.category)?.label}</span><span className="text-xs text-[#E5E5E5]/65">{r.status==='unread'?'Unread':r.status==='archived'?'Archived':'Read'}{r.firstObserved?' · '+new Date(r.firstObserved).toLocaleDateString():''}</span></div>
    <h3 className="font-medium break-words">{n?.title??'Previously archived notification'}</h3><p className="text-sm text-[#E5E5E5]/75 whitespace-pre-wrap break-words">{n?.description??'The source is no longer current or available. No private notification content is retained.'}</p>
    <div className="flex flex-wrap gap-2">{n&&<button type="button" className={button} onClick={()=>navigate(n)}>{n.action==='case'?'Open case':n.action==='profile'?'Open profile':'Open community'}</button>}{r.status==='archived'?<button type="button" className={button} onClick={()=>setDisposition([r.id],'read')}>Restore to read</button>:<><button type="button" className={button} onClick={()=>setDisposition([r.id],r.status==='unread'?'read':'unread')}>{r.status==='unread'?'Mark read':'Mark unread'}</button><button type="button" className={button} onClick={()=>setDisposition([r.id],'archived')}><Archive size={14} className="inline mr-1"/>Archive</button></>}{admin&&n?.category==='announcements'&&n.sourceId&&<button type="button" className={button+' text-red-300'} disabled={adminBusy||loading} onClick={()=>void retract(n)}>Retract public announcement</button>}</div>
   </li>)}</ul>
   {admin&&<form className="rounded border border-[#9B8050]/40 p-3 space-y-3" onSubmit={publish}><h3 className="flex items-center gap-2 font-editorial text-xl text-[#D8C7A3]"><Shield size={19}/>Administrator announcements</h3><p className="text-xs text-[#E5E5E5]/75">Publish a public announcement visible to members and the community dispatch. Do not include private account or investigation information.</p><label className="block text-sm">Title<input required maxLength={200} className={input} value={announcementTitle} onChange={e=>setAnnouncementTitle(e.target.value)}/></label><label className="block text-sm">Announcement<textarea required maxLength={1500} rows={4} className={input} value={announcementText} onChange={e=>setAnnouncementText(e.target.value)}/></label><button type="submit" className={button} disabled={adminBusy||loading}>Publish announcement</button><p role="status" className="text-sm">{adminStatus}</p></form>}
   {storageError&&<p role="alert" className="text-sm text-amber-300">Browser notification storage is unavailable or unreadable. Changes may be session-only; existing saved data was not reset.</p>}
   <p className="text-xs text-[#E5E5E5]/65">Device push opt-in/out preferences are saved locally on this device and synced anonymously. Read/archive states for account alerts are stored per account in this browser (last {MAX_RECEIPTS} receipts). Private message text and research notes are never saved here.</p>
  </Dialog>
 </>;
}
