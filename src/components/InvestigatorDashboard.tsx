import React,{useEffect,useMemo,useState} from 'react';
import {InviteContext,referralUrl} from '../lib/referrals';
import {NewsletterPreference} from './NewsletterPreference';
import type {User} from 'firebase/auth';
import type {CaseFile} from '../types';
import {Award,Bell,BookOpen,Bookmark,Calendar,ClipboardList,Compass,Eye,Inbox,RefreshCw,Clock} from 'lucide-react';
import {CHECKS,hasCaseUpdate,keyFor,loadWorkspace,progress,type Workspace} from '../lib/investigatorWorkspace';
import {deriveProgression,historyKey,readHistory,summarizeWorkspace,WORKSPACE_CHANGE,PROGRESSION_HISTORY_CHANGE,type AccountCollections,type HistoryEntry} from '../lib/investigatorProgression';
import {buildActivity,orderHistory,plannerRows,recommendCases,scopeDashboardAccount,scopeDashboardCommunity,type DashboardCommunity,type DashboardSection} from '../lib/investigatorDashboard';
import {CockpitDigitalReadout,CockpitLedBar,CockpitRadialGauge} from './CockpitGauges';

type Props={user:User|null;cases:CaseFile[];accountCollections:AccountCollections|null;community:DashboardCommunity|null;cockpitTheme?:boolean;onOpenCase:(c:CaseFile)=>void;onSection:(section:DashboardSection)=>void;onNotifications:()=>void;onCommunity:()=>void;onArchive:()=>void;onRefreshCommunity:()=>void};
const classicShell='rounded-lg border border-[#9B8050]/35 bg-[#15171B] p-4 sm:p-5 space-y-4 min-w-0';
const classicInner='rounded border border-[#9B8050]/20 bg-[#0D0F12] p-3 min-w-0';
const classicButton='min-h-[44px] rounded border border-[#9B8050]/40 px-3 py-2 text-sm text-[#D8C7A3] hover:bg-[#9B8050]/15 focus-visible:outline focus-visible:outline-2 disabled:opacity-50 cursor-pointer';
const classicTitle='text-xl font-editorial text-[#D8C7A3] flex items-center gap-2';
const classicMuted='text-sm text-[#E5E5E5]/70';

const cockpitShell='rounded-sm border border-[#1E3B4D] bg-[#0A1016] p-4 sm:p-5 space-y-4 min-w-0';
const cockpitInner='rounded-[2px] border border-[#1B394B] bg-[#060B10] p-3 min-w-0';
const cockpitButton='min-h-[42px] rounded-[2px] border border-[#25546D] bg-[#04080D] px-3 py-2 font-mono text-xs text-[#7CEBFF] hover:bg-[#34D8F8]/15 focus-visible:outline focus-visible:outline-2 disabled:opacity-50 cursor-pointer';
const cockpitTitle='text-xs font-mono uppercase tracking-[0.18em] text-[#6EE7FF] flex items-center gap-2';
const cockpitMuted='text-xs font-mono text-[#8FB1C6]';

export function InvestigatorDashboard(props:Props){
 const {user}=props;
 if(!user?.uid||!user.emailVerified||user.isAnonymous)return <section className={classicShell}><h2 className={classicTitle}><Compass size={22}/>Investigator Dashboard</h2><p className={classicMuted}>Sign in with a verified account to see your personalized research command center.</p></section>;
 return <SignedDashboard key={user.uid} {...props} user={user} accountCollections={scopeDashboardAccount(user.uid,props.accountCollections)} community={scopeDashboardCommunity(user.uid,props.community)}/>;
}
function SignedDashboard({user,cases,accountCollections,community,cockpitTheme=false,onOpenCase,onSection,onNotifications,onCommunity,onArchive,onRefreshCommunity}:Props&{user:User}){
 const uid=user.uid;
 const shell=cockpitTheme?cockpitShell:classicShell;
 const inner=cockpitTheme?cockpitInner:classicInner;
 const button=cockpitTheme?cockpitButton:classicButton;
 const title=cockpitTheme?cockpitTitle:classicTitle;
 const muted=cockpitTheme?cockpitMuted:classicMuted;

 const [shareStatus,setShareStatus]=useState('');
 const current=React.useContext(InviteContext);
 const invite=current?.uid===uid?current:null;
 const referralCount=invite?.count??null;
 const inviteUrl=referralUrl(invite?.code);
 const copyInvite=async()=>{try{await navigator.clipboard.writeText(inviteUrl);setShareStatus('Archive link copied.');}catch{setShareStatus('Select and copy the link above.');}};
 const shareInvite=async()=>{if(typeof navigator.share!=='function'){await copyInvite();return;}try{await navigator.share({title:'ChestCo. After Dark',text:'Explore Chester County history, hauntings and folklore.',url:inviteUrl});setShareStatus('Share completed.');}catch(e){if(!(e instanceof Error&&e.name==='AbortError'))setShareStatus('Sharing unavailable. Copy the link instead.');}};

 const [workspace,setWorkspace]=useState<Workspace|null>(null);
 const [history,setHistory]=useState<HistoryEntry[]>([]);
 const [historyUnavailable,setHistoryUnavailable]=useState(false);
 useEffect(()=>{
  const reloadWorkspace=()=>{try{setWorkspace(loadWorkspace(localStorage,uid));}catch{setWorkspace(null);}};
  const reloadHistory=()=>{try{setHistory(readHistory(localStorage.getItem(historyKey(uid))));setHistoryUnavailable(false);}catch{setHistory([]);setHistoryUnavailable(true);}};
  const onStorage=(e:StorageEvent)=>{if(!e.key||e.key===keyFor(uid))reloadWorkspace();if(!e.key||e.key===historyKey(uid))reloadHistory();};
  reloadWorkspace();reloadHistory();window.addEventListener('storage',onStorage);window.addEventListener(WORKSPACE_CHANGE,reloadWorkspace);window.addEventListener(PROGRESSION_HISTORY_CHANGE,reloadHistory);
  return()=>{window.removeEventListener('storage',onStorage);window.removeEventListener(WORKSPACE_CHANGE,reloadWorkspace);window.removeEventListener(PROGRESSION_HISTORY_CHANGE,reloadHistory);};
 },[uid]);
 const data=useMemo(()=>deriveProgression(accountCollections,community?.community??null,workspace?summarizeWorkspace(workspace):null,referralCount),[accountCollections,community,workspace,referralCount]);
 const projects=useMemo(()=>plannerRows(workspace,cases,progress,hasCaseUpdate,CHECKS),[workspace,cases]);
 const active=projects.filter(r=>!r.complete);
 const watched=projects.filter(r=>r.watched).sort((a,b)=>Number(b.updated)-Number(a.updated)||b.at-a.at);
 const recent=useMemo(()=>orderHistory(accountCollections?.history??[]).map(r=>({record:r,cf:cases.find(c=>c.id===r.caseId)})).filter(x=>x.cf).slice(0,4),[accountCollections,cases]);
 const recommended=useMemo(()=>recommendCases(cases,accountCollections),[cases,accountCollections]);
 const activity=useMemo(()=>buildActivity(accountCollections,workspace,history,id=>data.badges.find(b=>b.id===id)?.title??data.milestones.find(m=>m.id===id)?.title),[accountCollections,workspace,history,data]);
 const openCase=(id:string)=>{const cf=cases.find(c=>c.id===id);if(cf)onOpenCase(cf);};
 const next=data.next;
 const completedCount=workspace?projects.filter(p=>p.complete).length:null;
 const communityBadges=data.badges.filter(b=>b.state==='earned'&&!('threshold' in b)).length;
 const xpRatio=next?Math.min(1,data.xp/Math.max(1,next.xp)):1;
 const onboardingDone=1+Number((data.visits??0)>0)+Number((data.saves??0)>0)+Number(projects.length>0);

 return <section className="space-y-4" aria-label="Investigator dashboard">
  <header className={cockpitTheme?'rounded-sm border border-[#1E3B4D] bg-gradient-to-br from-[#0D1A24] via-[#091118] to-[#05090E] p-4 sm:p-6 space-y-4':'rounded-lg border border-[#9B8050]/40 bg-gradient-to-br from-[#25231E] via-[#15171B] to-[#0D0F12] p-4 sm:p-6 space-y-4'}>
   <div className="flex flex-wrap gap-3 justify-between items-start">
    <div className="min-w-0">
     {cockpitTheme&&<p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#34D8F8]">PERSONAL FIELD TELEMETRY · FLIGHT DECK</p>}
     <h2 className={cockpitTheme?'font-editorial text-3xl sm:text-4xl text-[#EAF7FF] mt-0.5':'font-editorial text-3xl sm:text-4xl text-[#E4D5B4]'}>Investigator Dashboard</h2>
     <p className={muted}>Your personal research command center.</p>
    </div>
    <span className={cockpitTheme?'rounded-[2px] border border-[#25546D] bg-[#04080D] px-3 py-1.5 font-mono text-xs text-[#6BFFCA] uppercase tracking-wider':'rounded-sm border border-[#9B8050]/40 bg-[#08090B]/60 px-3 py-2 text-sm text-[#D8C7A3]'}>{data.rank.title}</span>
   </div>

   {cockpitTheme?(
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
     <CockpitDigitalReadout label="Cases Explored" tag="READ" value={data.visits===null?'—':data.visits} tone="cyan"/>
     <CockpitDigitalReadout label="Saved Cases" tag="SAVE" value={data.saves===null?'—':data.saves} tone="emerald"/>
     <CockpitDigitalReadout label="Completed Cases" tag="DONE" value={completedCount===null?'—':completedCount} tone="amber"/>
     <CockpitDigitalReadout label="Community Badges" tag="RANK" value={`${communityBadges}/4`} tone="emerald" ratio={communityBadges/4}/>
    </div>
   ):(
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{[
      {label:'Cases explored',value:data.visits},{label:'Saved cases',value:data.saves},{label:'Completed investigations',value:completedCount},{label:'Community badges',value:communityBadges}
     ].map(({label,value})=><div key={label} className={inner}><p className="text-xs text-[#E5E5E5]/70">{label}</p><p className="font-editorial text-2xl text-[#E4D5B4] mt-1">{value===null?'—':value}{label==='Community badges'&&'/4'}</p></div>)}</div>
   )}

   {cockpitTheme?(
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-stretch">
     <CockpitRadialGauge
      label="Rank XP Progress"
      tag="XP"
      valueText={`${data.xp} XP`}
      ratio={xpRatio}
      tone="cyan"
      minLabel="0"
      maxLabel={next?`${next.xp} XP`:'MAX'}
      sub={next?`Next: ${next.title}`:'Highest rank achieved'}
     />
     <div className={inner+' md:col-span-2 flex flex-col justify-between gap-3'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
       <div>
        <strong className="font-mono text-sm text-[#6EE7FF]">{data.xp} XP{data.incomplete?' · Partial':''}</strong>
        <p className={muted}>{next?'Next rank: '+next.title+' · '+next.xp+' XP':'Highest personal research level reached'}</p>
       </div>
       <button type="button" className={button} onClick={()=>onSection('progression')}>View achievements</button>
      </div>
      <div className="space-y-1.5">
       <CockpitLedBar ratio={xpRatio} segments={24} tone="cyan" heightClass="h-2"/>
       {next&&(next.visits>0||next.approved>0)&&<p className="text-[11px] font-mono text-[#7EA3B8]">Also requires {next.visits>0?next.visits+' different cases explored':''}{next.approved>0?' and one approved investigation':''}.</p>}
      </div>
     </div>
    </div>
   ):(
    <div className={inner}><div className="flex flex-wrap items-center justify-between gap-2"><div><strong className="text-[#D8C7A3]">{data.xp} XP{data.incomplete?' · Partial':''}</strong><p className={muted}>{next?'Next rank: '+next.title+' · '+next.xp+' XP':'Highest personal research level reached'}</p></div><button type="button" className={button} onClick={()=>onSection('progression')}>View achievements</button></div><progress aria-label="Rank XP progress" value={next?Math.min(data.xp,next.xp):data.xp||1} max={next?.xp??(data.xp||1)} className="mt-3 block w-full h-2 accent-[#C0A36A]"/>{next&&(next.visits>0||next.approved>0)&&<p className="mt-2 text-xs text-[#E5E5E5]/65">Also requires {next.visits>0?next.visits+' different cases explored':''}{next.approved>0?' and one approved investigation':''}.</p>}</div>
   )}

   {(data.incomplete||accountCollections?.cached)&&<p role="status" className={cockpitTheme?'text-[11px] font-mono text-[#7EA3B8]':'text-xs text-[#E5E5E5]/65'}>Progress uses available records. {accountCollections?.cached?'Case collections are cached. ':!accountCollections?'Account collections are unavailable. ':''}{!community?.community?'Approved submission data has not been confirmed. ':community.community.limited?'Submission results are bounded. ':''}{!workspace?'Local workspace data is unavailable.':''}</p>}
   <nav aria-label="Investigator shortcuts" className="grid grid-cols-2 sm:grid-cols-3 gap-2">{[
    {label:'Inbox & messaging',icon:Inbox,action:()=>onSection('messaging')},{label:'Notifications',icon:Bell,action:onNotifications},{label:'Saved case files',icon:Bookmark,action:()=>onSection('saved')},{label:'Research workspace',icon:ClipboardList,action:()=>onSection('workspace')},{label:'Badges & ranks',icon:Award,action:()=>onSection('progression')},{label:'Community',icon:Compass,action:onCommunity}
   ].map(({label,icon:Icon,action})=><button key={label} type="button" className={button+' flex items-center gap-2 text-left'} onClick={action}><Icon size={16} className="shrink-0"/>{label}</button>)}</nav>
  </header>

  <section className={shell} aria-label="Share the archive">
   <h3 className={title}><Compass size={17}/>Invite fellow investigators</h3>
   <p className={muted}>Help others discover Chester County history, haunted locations and documented folklore.</p>
   <label className={cockpitTheme?'block text-[11px] font-mono text-[#6EE7FF]':'block text-xs text-[#D8C7A3]'}>Share link<input readOnly value={inviteUrl} onFocus={e=>e.currentTarget.select()} className={cockpitTheme?'mt-1 block w-full rounded-[2px] border border-[#1E445A] bg-[#04080D] p-3 font-mono text-xs text-[#DDF6FF]':'mt-1 block w-full rounded border border-[#9B8050]/40 bg-[#0D0F12] p-3 text-sm text-[#E5E5E5]'}/></label>
   <div className="flex flex-wrap gap-2"><button type="button" className={button} onClick={()=>void copyInvite()}>Copy link</button><button type="button" className={button} onClick={()=>void shareInvite()}>Share archive</button></div>
   <p role="status" className={cockpitTheme?'text-xs font-mono text-[#6BFFCA]':'text-xs text-[#E5E5E5]/70'}>{shareStatus}</p>
   <p className={muted}>Verified referral signups: {referralCount===null?'Unavailable':referralCount}</p>
   <div className="flex flex-wrap gap-2">{data.badges.filter(b=>'threshold' in b).map(b=><span key={b.title} className={cockpitTheme?'rounded-[2px] border border-[#1E445A] bg-[#060B10] px-2 py-1 font-mono text-[11px] text-[#6EE7FF]':'rounded border border-[#9B8050]/35 px-2 py-1 text-xs text-[#D8C7A3]'}>{b.state==='unknown'?'? ':b.state==='earned'?'★ ':'○ '}{b.title} ({b.threshold})</span>)}</div>
   <p className={cockpitTheme?'text-[11px] font-mono text-[#618296]':'text-xs text-[#E5E5E5]/65'}>{invite?'Your private invitation code earns credit when someone creates a new verified profile. Your name, email and account ID stay off the link.':'Your referral code is unavailable. You can still share the archive, but this general link earns no credit.'}</p>
  </section>
  <NewsletterPreference user={user}/>
  <section className={shell} aria-label="Getting started">
   <h3 className={title}><Compass size={17}/>Getting started</h3>
   <p className={muted}>Build your investigator profile by completing these first research milestones.</p>
   <div className="space-y-2">{[
    {label:'Sign in with a verified account',done:true,action:null},
    {label:'Explore your first case file',done:(data.visits??0)>0,action:onArchive},
    {label:'Save a case for later',done:(data.saves??0)>0,action:onArchive},
    {label:'Start a personal investigation',done:projects.length>0,action:()=>onSection('workspace')}
   ].map(step=><div key={step.label} className={inner+' flex flex-wrap items-center justify-between gap-2'}><span className={cockpitTheme?'font-mono text-xs '+(step.done?'text-[#6BFFCA]':'text-[#D4ECF7]'):'text-sm'}>{step.done?'✓ Complete: ': '○ Next step: '}{step.label}</span>{!step.done&&step.action&&<button type="button" className={button} onClick={step.action}>Get started</button>}</div>)}</div>
   {cockpitTheme?<CockpitLedBar ratio={onboardingDone/4} segments={16} tone="emerald" heightClass="h-2"/>:<progress aria-label="Getting started progress" className="block w-full h-2 accent-[#C0A36A]" max={4} value={onboardingDone}/>}
   <p className={cockpitTheme?'text-[11px] font-mono text-[#618296]':'text-xs text-[#E5E5E5]/65'}>Progress reflects available account and device records.</p>
  </section>
  <div className="grid md:grid-cols-2 gap-4">
   <section className={shell}><h3 className={title}><BookOpen size={17}/>Continue investigating</h3>{recent.length===0?<p className={muted}>{accountCollections?'No viewed archive cases recorded yet.':'Reading history is not available.'}</p>:<div className="space-y-2">{recent.map(({record,cf})=><button type="button" key={record.caseId} className={inner+' block text-left w-full hover:border-[#34D8F8]/60 focus-visible:outline focus-visible:outline-2 cursor-pointer'} onClick={()=>cf&&onOpenCase(cf)}><p className={cockpitTheme?'text-[11px] font-mono text-[#6EE7FF]':'text-xs text-[#9B8050]'}>{cf?.caseNumber} · {cf?.municipality}</p><strong className={cockpitTheme?'text-sm text-[#EAF7FF] break-words':'text-sm break-words'}>{cf?.title}</strong></button>)}</div>}<button type="button" className={button} onClick={onArchive}>Browse archive</button></section>
   <section className={shell}><h3 className={title}><Compass size={17}/>Recommended cases</h3><p className={cockpitTheme?'text-[11px] font-mono text-[#6E92A8]':'text-xs text-[#E5E5E5]/65'}>{accountCollections?'Suggestions from your available saved cases and reading history.':'General archive suggestions until account history is available.'}</p>{recommended.length===0?<p className={muted}>No unread cases remain in the available archive.</p>:<div className="space-y-2">{recommended.map(({caseFile:c,reason})=><button type="button" key={c.id} className={inner+' w-full block text-left hover:border-[#34D8F8]/60 focus-visible:outline focus-visible:outline-2 cursor-pointer'} onClick={()=>onOpenCase(c)}><p className={cockpitTheme?'text-[11px] font-mono text-[#6EE7FF]':'text-xs text-[#9B8050]'}>{c.caseNumber} · {c.municipality}</p><strong className={cockpitTheme?'block text-sm text-[#EAF7FF] break-words':'block text-sm break-words'}>{c.title}</strong><p className={cockpitTheme?'text-[11px] font-mono text-[#7EA3B8] mt-1':'text-xs text-[#E5E5E5]/65 mt-1'}>{reason}</p></button>)}</div>}</section>
   <section className={shell}><h3 className={title}><ClipboardList size={17}/>Investigation planner</h3><p className={cockpitTheme?'text-[11px] font-mono text-[#6E92A8]':'text-xs text-[#E5E5E5]/65'}>{workspace?active.length+' active · '+projects.filter(p=>p.complete).length+' completed':'Workspace unavailable'} · Device-local</p>{active.length===0?<p className={muted}>{workspace?'No active personal investigations. Start one from your existing workspace.':'Personal objectives could not be loaded on this device.'}</p>:<div className="space-y-2">{active.slice(0,4).map(r=><div key={r.caseId} className={inner+' space-y-2'}><div className="flex flex-wrap justify-between gap-1"><strong className={cockpitTheme?'text-sm text-[#EAF7FF] break-words':'text-sm break-words'}>{r.title}</strong><span className={cockpitTheme?'font-mono text-xs text-[#6BFFCA]':'text-xs text-[#D8C7A3]'}>{r.percentage}% · {r.status}</span></div>{cockpitTheme?<CockpitLedBar ratio={r.percentage/100} segments={18} tone="amber" heightClass="h-1.5"/>:<progress aria-label={r.title+' checklist progress'} className="block w-full h-2 accent-[#C0A36A]" max={100} value={r.percentage}/>}<p className={cockpitTheme?'text-[11px] font-mono text-[#8FB1C6]':'text-xs text-[#E5E5E5]/75'}>Next: {r.next}</p>{r.current&&<button type="button" className={button} onClick={()=>openCase(r.caseId)}>Open dossier</button>}</div>)}</div>}<button type="button" className={button} onClick={()=>onSection('workspace')}>Manage investigations</button></section>
   <section className={shell}><h3 className={title}><Eye size={17}/>Case watchlist</h3><p className={cockpitTheme?'text-[11px] font-mono text-[#6E92A8]':'text-xs text-[#E5E5E5]/65'}>{workspace?watched.length+' followed · '+watched.filter(r=>r.updated).length+' updated':'Workspace unavailable'} · Device-local</p>{watched.length===0?<p className={muted}>{workspace?'Follow cases from your research workspace to track archive changes.':'Followed cases could not be loaded.'}</p>:<div className="space-y-2">{watched.slice(0,4).map(r=><div key={r.caseId} className={inner+' flex flex-wrap justify-between items-center gap-2'}><div className="min-w-0"><strong className={cockpitTheme?'text-sm text-[#EAF7FF] block break-words':'text-sm block break-words'}>{r.title}</strong><span className={'text-xs '+(r.updated?'text-[#FFD479]':cockpitTheme?'font-mono text-[#7EA3B8]':'text-[#E5E5E5]/65')}>{!r.current?'Dossier no longer available':r.updated?'Archive update available':'No unreviewed update'}</span></div>{r.current&&<button type="button" className={button} onClick={()=>openCase(r.caseId)}>View case</button>}</div>)}</div>}<button type="button" className={button} onClick={()=>onSection('workspace')}>Manage watchlist</button></section>
  </div>
  <section className={shell}><div className="flex flex-wrap items-center justify-between gap-2"><h3 className={title}><Calendar size={17}/>Community activity</h3><button type="button" className={button} onClick={onRefreshCommunity} disabled={community?.loading}><RefreshCw size={14} className="inline mr-1"/>{community?.loading?'Checking…':'Check activity'}</button></div><p role="status" className={cockpitTheme?'text-[11px] font-mono text-[#6E92A8]':'text-xs text-[#E5E5E5]/65'}>{community?.error|| (community?.checkedAt?'Last checked '+new Date(community.checkedAt).toLocaleString():'Community information has not been checked.')}{community?.submissions?.limited?' Submission results limited to 50.':''}{community?.eventsLimited?' Event results limited to 25.':''}</p>
   <div className="grid md:grid-cols-2 gap-4"><div className="space-y-2"><h4 className={cockpitTheme?'font-mono text-xs uppercase tracking-wider text-[#FFD479]':'font-medium text-[#D8C7A3]'}>Your submissions</h4>{community?.submissions?<><div className="grid grid-cols-2 gap-2">{[['Pending',community.submissions.pending],['Approved',community.submissions.approved],['Rejected',community.submissions.rejected],['Payment status',community.submissions.payment]].map(([label,n])=><div key={String(label)} className={inner}><p className={cockpitTheme?'text-[10px] font-mono uppercase text-[#7EA3B8]':'text-xs text-[#E5E5E5]/65'}>{label}</p><strong className={cockpitTheme?'font-mono text-base text-[#DDF6FF] tabular-nums':'text-[#D8C7A3]'}>{n}</strong></div>)}</div>{community.submissions.other>0&&<p className="text-xs">Other statuses: {community.submissions.other}</p>}{community.submissions.rows.length===0?<p className={muted}>No submissions in the available records.</p>:<ul className="space-y-1">{community.submissions.rows.slice(0,4).map(r=><li key={r.id} className={inner+' text-sm'}><strong className="block break-words">{r.title}</strong><span className={cockpitTheme?'font-mono text-xs text-[#6EE7FF]':'text-xs text-[#D8C7A3]'}>{r.kind} · {r.status}</span></li>)}</ul>}</>:<p className={muted}>Submission statuses not available yet.</p>}</div>
   <div className="space-y-2"><h4 className={cockpitTheme?'font-mono text-xs uppercase tracking-wider text-[#FFD479]':'font-medium text-[#D8C7A3]'}>Upcoming community events</h4>{community?.events===null||!community?<p className={muted}>Published event information not available yet.</p>:community.events.length===0?<p className={muted}>No upcoming events found in the available records.</p>:<ul className="space-y-2">{community.events.slice(0,4).map(e=><li key={e.id} className={inner}><strong className="block text-sm break-words">{e.title}</strong><time className={cockpitTheme?'font-mono text-xs text-[#6BFFCA]':'text-xs text-[#D8C7A3]'} dateTime={e.date}>{e.date}</time></li>)}</ul>}<button type="button" className={button} onClick={onCommunity}>Visit community</button></div></div>
  </section>
  <section className={shell}><h3 className={title}><Clock size={17}/>Research activity timeline</h3><p className={cockpitTheme?'text-[11px] font-mono text-[#6E92A8]':'text-xs text-[#E5E5E5]/65'}>Dated case activity and locally recorded research milestones. Not a complete activity log.</p>{historyUnavailable&&<p className="text-xs text-amber-300">Local achievement history could not be read.</p>}{activity.length===0?<p className={muted}>No dated research activity available yet.</p>:<ol className="space-y-2">{activity.slice(0,8).map(e=><li key={e.id} className={cockpitTheme?'flex flex-wrap sm:flex-nowrap items-start justify-between gap-2 border-b border-[#142D3C] pb-2':'flex flex-wrap sm:flex-nowrap items-start justify-between gap-2 border-b border-[#9B8050]/15 pb-2'}><div className="min-w-0"><p className={cockpitTheme?'text-[11px] font-mono text-[#6EE7FF]':'text-xs text-[#D8C7A3]'}>{e.label}</p><p className="text-sm break-words text-[#EAF7FF]">{e.detail}</p></div><time dateTime={new Date(e.at).toISOString()} className={cockpitTheme?'text-[11px] font-mono text-[#7EA3B8] shrink-0 tabular-nums':'text-xs text-[#E5E5E5]/65 shrink-0'}>{new Date(e.at).toLocaleDateString()}</time></li>)}</ol>}<p className={cockpitTheme?'text-[11px] font-mono text-[#527387]':'text-xs text-[#E5E5E5]/65'}>Recommendations run on your device. Personal workspace contents and achievement history stay in this browser. Account activity comes from existing account records. No additional analytics or tracking is used for this dashboard.</p></section>
 </section>;
}
