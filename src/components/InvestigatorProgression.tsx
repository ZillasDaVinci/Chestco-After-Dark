import {badgeLink,sharePublic} from '../lib/publicSharing';
import {trackVisitor} from '../lib/visitorIntelligence';
import {InviteContext} from '../lib/referrals';
import React,{useEffect,useMemo,useState} from 'react';
import type {User} from 'firebase/auth';
import {collection,getDocsFromServer,query,where,limit} from 'firebase/firestore';
import {Award,Shield,LockKeyhole,RefreshCw,BookOpen} from 'lucide-react';
import {auth,db,isVerifiedAdminEmail} from '../lib/firebase';
import {keyFor,loadWorkspace} from '../lib/investigatorWorkspace';
import {BADGES,RANKS,COMMUNITY_LIMIT,WORKSPACE_CHANGE,PROGRESSION_HISTORY_CHANGE,deriveProgression,summarizeCommunity,summarizeWorkspace,historyKey,readHistory,recordUnlocks,type AccountCollections,type CommunityMetrics,type LocalMetrics,type HistoryEntry} from '../lib/investigatorProgression';
import {CockpitLedBar,useAdminCockpit} from './CockpitGauges';

const panel='rounded-lg border border-[#9B8050]/30 bg-[#15171B] p-5 space-y-4';
const button='min-h-[44px] px-4 py-2 border border-[#9B8050]/40 text-[#E8D9B9] rounded-md hover:bg-[#9B8050]/15 disabled:opacity-50';
type SharedProps={openRequest?:number;sharedCommunity?:CommunityMetrics|null;sharedLoading?:boolean;sharedError?:string;onRefreshCommunity?:()=>void;cockpitTheme?:boolean};
export function InvestigatorProgression({user,accountCollections,initialOpen=false,...shared}:{user:User|null;accountCollections:AccountCollections|null;initialOpen?:boolean}&SharedProps){
 if(!user?.uid||!user.emailVerified||user.isAnonymous)return <section className={panel}><h3 className="text-xl font-editorial text-[#D8C7A3] flex gap-2 items-center"><Award size={21}/>Investigator Progression</h3><p className="text-sm text-[#E5E5E5]/70">Sign in with a verified account to unlock your investigator progression and badge collection.</p></section>;
 return <SignedProgression key={user.uid} user={user} accountCollections={accountCollections?.uid===user.uid?accountCollections:null} initialOpen={initialOpen} {...shared}/>;
}
function SignedProgression({user,accountCollections,initialOpen,openRequest=0,sharedCommunity,sharedLoading,sharedError,onRefreshCommunity,cockpitTheme}:{user:User;accountCollections:AccountCollections|null;initialOpen:boolean}&SharedProps){
 const cockpit=useAdminCockpit(cockpitTheme);
 const uid=user.uid;
 const [shared,setShared]=useState({id:'',message:''});
 const share=async(id:string,title:string)=>{
   trackVisitor('share_click');
   setShared({id,message:await sharePublic('I earned the '+title+' badge on ChestCo. After Dark',badgeLink(id))});
 };
 const [open,setOpen]=useState(initialOpen);
 const [local,setLocal]=useState<LocalMetrics|null>(null);
 const [queriedCommunity,setCommunity]=useState<CommunityMetrics|null>(null);
 const community=onRefreshCommunity?sharedCommunity??null:queriedCommunity;
 const [refresh,setRefresh]=useState(0);
 const [queryLoading,setLoading]=useState(false);
 const [queryError,setCommunityError]=useState('');
 const loading=onRefreshCommunity?!!sharedLoading:queryLoading;
 const communityError=onRefreshCommunity?sharedError||(!community?'Approved submissions have not been checked.':''):queryError;
 useEffect(()=>{if(openRequest>0)setOpen(true);},[openRequest]);
 const [history,setHistory]=useState<HistoryEntry[]>([]);
 const [historyError,setHistoryError]=useState(false);
 const invite=React.useContext(InviteContext);
 const referrals=invite?.uid===uid?invite.count:null;
 const data=useMemo(()=>deriveProgression(accountCollections,community,local,referrals),[accountCollections,community,local,referrals]);
 const isLead=isVerifiedAdminEmail(user.email,user.emailVerified);
 useEffect(()=>{
  const reload=()=>{try{setLocal(summarizeWorkspace(loadWorkspace(localStorage,uid)));}catch{setLocal(null);}};
  const onStorage=(e:StorageEvent)=>{if(e.key===null||e.key===keyFor(uid))reload();};
  reload();window.addEventListener('storage',onStorage);window.addEventListener(WORKSPACE_CHANGE,reload);
  return()=>{window.removeEventListener('storage',onStorage);window.removeEventListener(WORKSPACE_CHANGE,reload);};
 },[uid,refresh]);
 useEffect(()=>{
  if(!open||onRefreshCommunity)return;
  let active=true;
  setCommunity(null);setCommunityError('');setLoading(true);
  getDocsFromServer(query(collection(db,'communityEntries'),where('uid','==',uid),limit(COMMUNITY_LIMIT))).then(s=>{
   if(active&&auth.currentUser?.uid===uid)setCommunity(summarizeCommunity(s.docs.map(d=>d.data())));
  }).catch(()=>{if(active)setCommunityError('Approved investigations could not be checked. Try again when connected.');}).finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 },[uid,open,refresh,onRefreshCommunity]);
 useEffect(()=>{
  try{
   const previous=readHistory(localStorage.getItem(historyKey(uid)));
   const next=recordUnlocks(previous,data.unlocks,new Date().toISOString());
   if(next.length!==previous.length){localStorage.setItem(historyKey(uid),JSON.stringify(next));window.dispatchEvent(new Event(PROGRESSION_HISTORY_CHANGE));}
   setHistory(next);setHistoryError(false);
  }catch{setHistory([]);setHistoryError(true);}
 },[uid,data]);
 const count=(n:number|null)=>n===null?'Not available':String(n);
 const rankProgress=data.next?Math.min(100,Math.round(100*data.xp/data.next.xp)):100;
 const panelCls=cockpit?'rounded-sm border border-[#1E3B4D] bg-gradient-to-br from-[#0B151F] via-[#080F17] to-[#05090E] p-5 space-y-4':panel;
 const btnCls=cockpit?'min-h-[42px] px-4 py-2 border border-[#25546D] bg-[#04080D] hover:border-[#34D8F8] hover:bg-[#0D2130] font-mono text-xs uppercase tracking-wider text-[#7CEBFF] rounded-[2px] disabled:opacity-50 cursor-pointer transition-colors':button;
 return <section className={panelCls} aria-label="Investigator progression">
  <header className={`flex flex-wrap items-center justify-between gap-3 ${cockpit?'border-b border-[#163142] pb-3.5':''}`}>
   <div>
    {cockpit&&<p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#34D8F8]">Rank &amp; Commendation Telemetry</p>}
    <h3 className={`text-2xl font-editorial flex items-center gap-2 ${cockpit?'text-[#EAF7FF] mt-0.5':'text-[#D8C7A3]'}`}><Award size={24} className={cockpit?'text-[#34D8F8]':''}/>Investigator Progression</h3>
    <p className={`mt-1 ${cockpit?'text-xs font-mono text-[#8FB1C6]':'text-sm text-[#E5E5E5]/70'}`}>Personal research level and community achievements</p></div>
   <button type="button" className={btnCls} aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Hide achievements':'View achievements'}</button>
  </header>
  <div className={cockpit?'rounded-[2px] bg-[#04080D] border border-[#193446] p-4 space-y-3':'rounded-md bg-[#0D0F12] border border-[#9B8050]/25 p-4 space-y-2'}>
   {isLead&&<p className={`flex items-center gap-2 ${cockpit?'font-mono text-xs uppercase tracking-wider text-[#FF7A85]':'text-sm text-[#D8C7A3]'}`}><Shield size={16} className={cockpit?'text-[#FF4D5A]':''}/>Lead Investigator · Administrator</p>}
   <div className="flex flex-wrap items-baseline justify-between gap-2"><span className={`font-editorial text-2xl ${cockpit?'text-[#EAF7FF]':'text-[#E8D9B9]'}`}>{data.rank.title}</span><strong className={cockpit?'font-mono text-sm text-[#34D8F8] tabular-nums':'text-[#D8C7A3]'}>{data.xp} XP{data.incomplete?' (partial)':''}</strong></div>
   {cockpit?(
    <>
     <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#6FA1BC]"><span>Rank Progression</span><span className="text-[#6EE7FF] tabular-nums">{rankProgress}%</span></div>
     <CockpitLedBar ratio={rankProgress/100} segments={24} tone="cyan"/>
     <progress aria-label="XP toward next rank" value={rankProgress} max={100} className="sr-only"/>
    </>
   ):(
    <progress aria-label="XP toward next rank" value={rankProgress} max={100} className="block w-full h-2 accent-[#C0A36A]"/>
   )}
   {data.next?<p className={cockpit?'text-xs font-mono text-[#8FB1C6]':'text-sm text-[#E5E5E5]/75'}>Next: {data.next.title} · {data.next.xp} XP{data.next.visits>0?' · '+data.next.visits+' case files':''}{data.next.approved>0?' · 1 approved investigation':''}</p>:<p className={cockpit?'text-xs font-mono text-[#2EF2A8]':'text-sm text-green-300'}>Highest personal research level reached.</p>}
  </div>
  {open&&<>
   <div className="flex flex-wrap items-center justify-between gap-2"><p role="status" className={cockpit?'text-xs font-mono text-[#8FB1C6]':'text-sm text-[#E5E5E5]/75'}>{loading?'Checking approved investigations…':communityError|| (community?.limited?'Showing up to 50 submissions; additional approvals may not be counted.':'Calculated from current records.')}{accountCollections?.cached?' Case history is cached.':''}{!accountCollections?' Account collections unavailable.':''}{!local?' Local workspace unavailable.':''}</p><button type="button" className={btnCls} disabled={loading} onClick={()=>{setRefresh(n=>n+1);onRefreshCommunity?.();}}><RefreshCw size={14} className="inline mr-2"/>Refresh progress</button></div>
   <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{[['Different cases read',data.visits],['Cases saved',data.saves],['Approved investigations',community?.approved??null],['Local investigations',local?.started??null]].map(([label,n])=><div key={String(label)} className={cockpit?'bg-[#04080D] border border-[#193446] p-3 rounded-[2px]':'bg-[#0D0F12] border border-[#9B8050]/20 p-3 rounded'}><p className={cockpit?'text-[10px] font-mono uppercase tracking-wider text-[#6FA1BC]':'text-xs text-[#E5E5E5]/70'}>{label}</p><p className={cockpit?'font-mono text-lg font-bold text-[#6EE7FF] tabular-nums mt-1':'font-semibold text-[#D8C7A3] mt-1'}>{count(n as number|null)}</p></div>)}</div>
   <h4 className={cockpit?'text-xs font-mono uppercase tracking-[0.18em] text-[#6EE7FF] flex items-center gap-2 pt-1':'text-lg font-editorial text-[#D8C7A3] flex items-center gap-2'}><Shield size={16}/>Community badges</h4>
   <div className="grid sm:grid-cols-2 gap-2.5">{data.badges.map(b=><div key={b.id} className={cockpit?'border border-[#193446] bg-[#04080D] p-3.5 rounded-[2px]':'border border-[#9B8050]/25 p-3 rounded'}><div className="flex items-center gap-2"><Award size={18} className={b.state==='earned'?(cockpit?'text-[#2EF2A8]':'text-[#C0A36A]'):'text-gray-500'}/><strong className={cockpit?'text-[#EAF7FF]':''}>{b.title}</strong></div><p className={`my-1 ${cockpit?'text-xs font-mono text-[#8FB1C6]':'text-sm text-[#E5E5E5]/70'}`}>{b.description}</p><p className={'text-xs font-mono '+(b.state==='earned'?(cockpit?'text-[#2EF2A8]':'text-green-300'):(cockpit?'text-[#5B8196]':'text-gray-400'))}>{b.state==='earned'?'Unlocked':b.state==='locked'?'Locked':'Not yet confirmed'}</p>
     {b.state==='earned'&&<button type="button" className={btnCls+' mt-2'} onClick={()=>void share(b.id,b.title)}>Share {b.title}</button>}
     {shared.id===b.id&&<p role="status" className={cockpit?'text-xs font-mono text-[#6EE7FF] mt-1':'text-xs text-[#D8C7A3]'}>{shared.message}</p>}
     {shared.id===b.id&&shared.message==='Copy link manually'&&<input readOnly aria-label="Public badge link" className="w-full bg-black text-xs" value={badgeLink(b.id)} onFocus={e=>e.currentTarget.select()}/>}
   </div>)}</div>
   <h4 className={cockpit?'text-xs font-mono uppercase tracking-[0.18em] text-[#6EE7FF] flex items-center gap-2 pt-1':'text-lg font-editorial text-[#D8C7A3] flex items-center gap-2'}><BookOpen size={16}/>Personal research challenges</h4>
   <div className="space-y-2">{data.milestones.map(m=>{const pct=m.value===null?0:Math.min(100,Math.round(100*Math.min(m.value,m.target)/Math.max(1,m.target)));return <div key={m.id} className={cockpit?'border border-[#193446] bg-[#04080D] p-3.5 rounded-[2px] space-y-2':'border border-[#9B8050]/25 p-3 rounded'}><div className="flex flex-wrap justify-between gap-2"><strong className={cockpit?'text-[#EAF7FF]':''}>{m.title}</strong><span className={cockpit?'font-mono text-xs text-[#6EE7FF] tabular-nums':'text-sm text-[#D8C7A3]'}>{m.value===null?'Unavailable':Math.min(m.value,m.target)+' / '+m.target+(m.value>=m.target?' · Complete':'')}</span></div><p className={cockpit?'text-xs font-mono text-[#8FB1C6]':'text-sm text-[#E5E5E5]/70'}>{m.description}</p>{cockpit?(<><CockpitLedBar ratio={pct/100} segments={20} tone={pct>=100?'emerald':'cyan'}/><progress aria-label={m.title+' progress'} className="sr-only" max={m.target} value={m.value===null?0:Math.min(m.value,m.target)}/></>):<progress aria-label={m.title+' progress'} className="block mt-2 w-full h-2 accent-[#C0A36A]" max={m.target} value={m.value===null?0:Math.min(m.value,m.target)}/>}</div>;})}</div>
   <details className={cockpit?'border border-[#193446] bg-[#04080D] rounded-[2px] p-3.5':'border border-[#9B8050]/25 rounded p-3'}><summary className={cockpit?'cursor-pointer font-mono text-xs uppercase tracking-wider text-[#6EE7FF]':'cursor-pointer text-[#D8C7A3]'}>Rank requirements and XP scoring</summary><ul className={`mt-2 space-y-1 ${cockpit?'font-mono text-xs text-[#B8D7E8]':'text-sm'}`}>{RANKS.map(r=><li key={r.title}>{r.title} — {r.xp} XP{r.visits?' · '+r.visits+' case files':''}{r.approved?' · 1 approved investigation':''}</li>)}</ul><p className={`mt-2 text-xs ${cockpit?'font-mono text-[#7EA3B8]':'text-[#E5E5E5]/75'}`}>Verified membership +25; unique case read or saved +5 each; approved investigation +100; supporting reference +50; personal investigation +10; completed research checklist +30; bookmarked case-source +5 (first 50); case with journal entries +10. Repeated actions do not add duplicate credit. Score reflects current records and may decrease if records are deleted or approval is revoked.</p></details>
   <h4 className={cockpit?'text-xs font-mono uppercase tracking-[0.18em] text-[#6EE7FF] pt-1':'text-lg font-editorial text-[#D8C7A3]'}>Achievement history</h4>
   {historyError?<p role="alert" className="text-sm text-amber-300">Achievement history could not be saved or read on this device. Existing storage was not reset.</p>:history.length===0?<p className={cockpit?'text-xs font-mono text-[#7EA3B8]':'text-sm'}>No milestones recorded yet.</p>:<ul className={`space-y-1 ${cockpit?'font-mono text-xs text-[#B8D7E8]':'text-sm'}`}>{history.map(h=><li key={h.id} className={`flex flex-wrap justify-between gap-1 border-b py-1 ${cockpit?'border-[#142D3C]':'border-white/10'}`}><span>{data.badges.find(b=>b.id===h.id)?.title??data.milestones.find(m=>m.id===h.id)?.title}{!data.unlocks.some(u=>u.id===h.id)?' · Previously observed':''}</span><time dateTime={h.firstObserved}>{new Date(h.firstObserved).toLocaleDateString()}</time></li>)}</ul>}
   <div className={`flex items-start gap-2 text-xs ${cockpit?'font-mono text-[#6E92A8]':'text-[#E5E5E5]/75'}`}><LockKeyhole size={16} className="shrink-0"/><p>Personal XP, research challenges and achievement history are device-local, not encrypted or shared with other members. Case activity and approved submissions use existing account data. Referral badges use verified registration counts. Only community badges appear in chat. Sharing a badge sends its public description without your personal information. Clearing browser data removes local history. Dates show first observation in this browser, not original award dates.</p></div>
  </>}
 </section>;
}

