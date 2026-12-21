import React,{useEffect,useRef,useState} from 'react';
import type {User} from 'firebase/auth';
import {Activity,AlertTriangle,ArrowUpRight,Calculator,Database,RefreshCw,ShieldCheck} from 'lucide-react';
import {apiUrl} from '../lib/assets';
import {isVerifiedAdminEmail} from '../lib/firebase';
import {DEFAULT_SCENARIO,QUOTAS,isFresh,parseReading,project,sanitizeReadings,usageStatus,validNumber,type MetricId,type Readings,type Scenario} from '../lib/capacityModel';

const label='text-xs text-[#D8C7A3]/85';
const input='w-full min-w-0 rounded border border-[#9B8050]/35 bg-[#08090B] px-3 py-2.5 text-[#E5E5E5] focus:outline-none focus:ring-1 focus:ring-[#C0A36A]';
const button='min-h-10 rounded border border-[#9B8050]/40 px-3 py-2 text-xs text-[#D8C7A3] hover:bg-[#9B8050]/15 disabled:opacity-50';
const panel='rounded border border-[#9B8050]/30 bg-[#101214] p-4 sm:p-5';
const fmt=(n:number)=>n.toLocaleString(undefined,{maximumFractionDigits:2});
const dollars=(n:number)=>n.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2});
const levels={unknown:'Not recorded',normal:'Normal',watch:'Watch · 50%',warning:'Warning · 75%',critical:'Critical · 90%',exceeded:'Limit reached'};
const colors={unknown:'text-[#D8C7A3]/60',normal:'text-emerald-300',watch:'text-yellow-200',warning:'text-amber-300',critical:'text-red-300',exceeded:'text-red-400'};
const bars={unknown:'bg-[#333239]',normal:'bg-emerald-500',watch:'bg-yellow-500',warning:'bg-amber-500',critical:'bg-red-500',exceeded:'bg-red-600'};
const fields:[keyof Scenario,string,string][]=[
 ['monthlyVisits','Monthly website visits','sessions/month'],
 ['mbPerVisit','Average transferred per visit','MB (include audio and images)'],
 ['dailyMembers','Signed-in members','members/day'],
 ['readsPerMember','Other reads per member','reads/day; excludes chat and DMs'],
 ['writesPerMember','Other writes per member','writes/day; excludes messages'],
 ['roomJoins','Chat room joins / reconnects','per day; up to 60 initial reads'],
 ['roomMessages','Public room messages','per day'],
 ['averageAudience','Average listeners in room','per message'],
 ['directMessages','Direct messages','per day; 4 writes each'],
 ['readsPerDirectMessage','Extra reads per DM','estimate for delivery, rules and opening'],
 ['dailyWorkerRequests','Worker requests','per day, account-wide'],
 ['dailyAiNeurons','AI neuron usage','per day, account-wide'],
 ['firestoreReadPrice','Firestore read price','USD per 100,000 excess reads'],
 ['firestoreWritePrice','Firestore write price','USD per 100,000 excess writes'],
];
type Traffic={visits:number;loadedAt:number};
export function CapacityManagementCenter({user}:{user:User}){
 const allowed=isVerifiedAdminEmail(user.email,user.emailVerified)&&!user.isAnonymous;
 if(!allowed)return <p role="alert" className="text-sm text-amber-200">Verified administrator access is required.</p>;
 return <CapacityPanel key={user.uid} user={user}/>;
}
function CapacityPanel({user}:{user:User}){
 const storageKey='chestco-capacity-snapshots-v1:'+user.uid;
 const [readings,setReadings]=useState<Readings>(()=>{try{return sanitizeReadings(JSON.parse(localStorage.getItem(storageKey)||'{}'));}catch{return {};}});
 const [draft,setDraft]=useState<Partial<Record<MetricId,string>>>(()=>Object.fromEntries(QUOTAS.map(q=>[q.id,readings[q.id]?String(readings[q.id]?.value):''])));
 const [scenario,setScenario]=useState<Scenario>({...DEFAULT_SCENARIO});
 const [growth,setGrowth]=useState(1);
 const [notice,setNotice]=useState('');
 const [traffic,setTraffic]=useState<Traffic|null>(null);
 const [trafficError,setTrafficError]=useState('');
 const [busy,setBusy]=useState(false);
 const [now,setNow]=useState(Date.now());
 const ctl=useRef<AbortController|null>(null);
 useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),60000);return()=>{window.clearInterval(timer);ctl.current?.abort();};},[]);
 const result=project(scenario,growth);
 const fresh=QUOTAS.filter(q=>isFresh(q,readings[q.id],now));
 const alarms=fresh.filter(q=>((readings[q.id]?.value||0)/q.limit)>=.75);
 function save(id:MetricId){
   const value=parseReading(draft[id]||'');
   if(value===null||value>1e15){setNotice('Enter a valid nonnegative number up to 1 quadrillion; use Clear to remove a reading.');return;}
   const next={...readings,[id]:{value,capturedAt:Date.now()}};
   update(next,'Usage reading saved. This is a manually recorded provider reading, not a live connection.');
 }
 function update(next:Readings,message:string){
   setReadings(next);setNow(Date.now());try{localStorage.setItem(storageKey,JSON.stringify(next));setNotice(message);}catch{setNotice('Reading updated for this session only; browser storage is unavailable.');}
 }
 function clear(id:MetricId){const next={...readings};delete next[id];setDraft(d=>({...d,[id]:''}));update(next,'Reading cleared.');}
 async function loadTraffic(){
   if(ctl.current)return;
   const controller=new AbortController();ctl.current=controller;setBusy(true);setTrafficError('');setTraffic(null);
   const timeout=window.setTimeout(()=>controller.abort(),15000);
   try{
     const token=await user.getIdToken();
     if(controller.signal.aborted)return;
     const response=await fetch(apiUrl('/api/analytics?range=30d'),{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:controller.signal});
     if(!response.ok)throw Error('Analytics unavailable');
     const data=await response.json();
     if(data?.totals?.visitsAvailable!==true||!validNumber(data.totals.visits))throw Error('Visit totals unavailable');
     setTraffic({visits:data.totals.visits,loadedAt:Date.now()});
   }catch{setTrafficError('Cloudflare visit totals are unavailable. You can enter a planning estimate instead.');}
   finally{window.clearTimeout(timeout);ctl.current=null;setBusy(false);}
 }
 function exportReport(){
   const report={source:'Manually recorded provider readings and hypothetical capacity model; not live quota monitoring',exportedAt:new Date().toISOString(),readings,scenario,growth,projection:result};
   const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
   const a=document.createElement('a');a.href=url;a.download='chestco-capacity-report.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <section aria-label="Capacity Management Center" className="space-y-5 text-[#E5E5E5]">
   <div className="rounded border border-[#9B8050]/45 bg-gradient-to-br from-[#1A1A20] to-[#08090B] p-5 sm:p-7">
     <div className="flex flex-wrap items-center justify-between gap-3"><span className="flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-[#C0A36A]"><Activity size={16}/> Infrastructure operations</span><button className={button} type="button" onClick={exportReport}>Export capacity report</button></div>
     <h3 className="mt-3 font-editorial text-3xl sm:text-4xl text-[#E4D5B4]">Capacity Management Center</h3>
     <p className="mt-2 max-w-3xl text-sm text-[#E5E5E5]/75">Plan for growth, monitor recorded quota usage and identify bottlenecks without enabling paid services.</p>
     <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
       {[['Recorded metrics',fresh.length+' / '+QUOTAS.length,'Current provider readings'],['Quota alerts',String(alarms.length),'Recorded readings at 75%+'],['Visits at 80% budget',result.visitsAt80===null?'—':fmt(result.visitsAt80),'GitHub monthly projection'],['Projected additional cost',dollars(result.estimatedCost),'Partial monthly model']].map(([name,value,sub])=><div className="rounded border border-[#9B8050]/25 bg-[#08090B]/70 p-3" key={name}><p className="text-xs text-[#D8C7A3]/75">{name}</p><p className="mt-1 break-words font-editorial text-2xl sm:text-3xl text-[#E4D5B4]">{value}</p><p className="mt-1 text-[11px] text-[#E5E5E5]/60">{sub}</p></div>)}
     </div>
   </div>
   <div className={panel}>
     <h4 className="flex items-center gap-2 font-editorial text-xl text-[#E4D5B4]"><Database size={18}/> Provider quota monitor</h4>
     <p className="mt-2 text-sm text-[#E5E5E5]/75">Provider-wide quotas are not connected. Enter current figures from the provider consoles; each reading is timestamped and saved only in this browser. A blank or stale reading is unknown, not zero. Alerts are evaluated here, not sent in the background.</p>
     {notice&&<p role="status" className="my-3 text-xs text-[#D8C7A3]">{notice}</p>}
     <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
       {QUOTAS.map(q=>{
         const r=readings[q.id],isCurrent=isFresh(q,r,now),status=usageStatus(isCurrent?r?.value??null:null,q.limit);
         return <article className="rounded border border-[#9B8050]/25 bg-[#08090B]/65 p-3 space-y-2" key={q.id}>
           <div className="flex flex-wrap items-start justify-between gap-2"><h5 className="text-sm font-medium text-[#E4D5B4]">{q.name}</h5><span className={'text-xs font-medium '+colors[status.level]}>{r&&!isCurrent?'Stale':levels[status.level]}</span></div>
           <p className="text-xl font-mono">{r?fmt(r.value):'—'} <span className="text-xs text-[#D8C7A3]/75">/ {fmt(q.limit)} {q.unit}</span></p>
           <div className="h-2 overflow-hidden rounded bg-[#292930]" role="progressbar" aria-label={q.name+' usage'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={status.percent===null?undefined:Math.min(100,status.percent)} aria-valuetext={status.percent===null?'Unknown':fmt(status.percent)+' percent'}>
             <div className={'h-full rounded '+bars[status.level]} style={{width:Math.min(100,status.percent??0)+'%'}}/>
           </div>
           <div className="text-[11px] text-[#D8C7A3]/70">{r?'Recorded '+new Date(r.capturedAt).toLocaleString():'No provider reading entered'}</div>
           <label className={label}>Current {q.unit}<input aria-label={q.name+' current usage'} className={input+' mt-1'} type="number" min="0" max="1000000000000000" step="any" value={draft[q.id]??''} onChange={e=>setDraft(d=>({...d,[q.id]:e.target.value}))}/></label>
           <div className="flex flex-wrap items-center gap-2"><button className={button} type="button" onClick={()=>save(q.id)}>Record reading</button><button className={button} type="button" onClick={()=>clear(q.id)}>Clear</button><a href={q.url} target="_blank" rel="noopener noreferrer" className="ml-auto flex items-center gap-1 text-xs text-[#C0A36A] hover:underline">{q.provider}<ArrowUpRight size={13}/></a></div>
         </article>;
       })}
     </div>
     <p className="mt-3 text-xs text-[#D8C7A3]/65">Thresholds: 50% watch · 75% warning · 90% critical · 100% reached. Firestore daily quotas reset around midnight Pacific; Cloudflare resets at midnight UTC. Monthly and storage readings are treated as stale after 24 hours. Confirm that the configured Firestore database is the free-quota-eligible database.</p>
   </div>
   <div className={panel}>
     <h4 className="flex items-center gap-2 font-editorial text-xl text-[#E4D5B4]"><Calculator size={18}/> Traffic & cost simulator</h4>
     <p className="mt-2 text-sm text-[#E5E5E5]/75">Adjust assumptions to model a typical day. These are estimates, not capacity promises or billing totals. Projected messaging includes the Batch 19 feature once its production rules are activated.</p>
     <div className="mt-4 flex flex-wrap items-center gap-2"><button type="button" className={button} onClick={loadTraffic} disabled={busy}><RefreshCw size={14} className="mr-1 inline"/>{busy?'Loading…':'Load 30-day visit totals'}</button>
       {traffic&&<><span className="text-xs text-[#D8C7A3]">{fmt(traffic.visits)} Cloudflare visits · loaded {new Date(traffic.loadedAt).toLocaleString()}</span><button type="button" className={button} onClick={()=>setScenario(s=>({...s,monthlyVisits:traffic.visits}))}>Use for forecast</button></>}
       {trafficError&&<span role="status" className="text-xs text-amber-200">{trafficError}</span>}
       <button type="button" className={button+' ml-auto'} onClick={()=>{setScenario({...DEFAULT_SCENARIO});setGrowth(1);}}>Reset assumptions</button>
     </div>
     <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
       {fields.map(([key,name,description])=><label key={key} className={label}>{name}<input className={input+' mt-1'} type="number" min="0" max="1000000000" step="any" value={scenario[key]} onChange={e=>{const v=parseReading(e.target.value);if(v!==null&&v<=1e9)setScenario(s=>({...s,[key]:v}));else if(e.target.value==='')setScenario(s=>({...s,[key]:0}));}}/><span className="mt-1 block text-[10px] text-[#D8C7A3]/60">{description}</span></label>)}
     </div>
     <div className="mt-5 flex flex-wrap items-center gap-2"><span className={label}>Growth scenario</span>{[1,2,5,10].map(x=><button key={x} aria-pressed={growth===x} type="button" className={button+(growth===x?' border-[#C0A36A] bg-[#9B8050]/20':'')} onClick={()=>setGrowth(x)}>{x}×</button>)}</div>
     <p className="mt-2 text-xs text-[#D8C7A3]/65">Traffic, members, messages and audience all scale; public chat fanout grows quadratically in this stress scenario. Actual room distribution and caching may reduce load.</p>
     <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{result.measured.map(m=>{
       const q=QUOTAS.find(q=>q.id===m.id)!;const amount=result.usage[m.id as keyof typeof result.usage];
       return <div key={m.id} className="rounded border border-[#9B8050]/25 bg-[#08090B] p-3"><p className="text-xs text-[#D8C7A3]">{q.name}</p><p className="my-1 font-mono text-lg">{fmt(amount)} <span className="text-xs">{q.unit}</span></p><p className={'text-xs '+colors[m.level]}>{fmt(m.percent??0)}% of free allowance · {levels[m.level]}</p><div className="mt-2 h-1.5 rounded bg-[#292930] overflow-hidden"><div className={'h-full '+bars[m.level]} style={{width:Math.min(100,m.percent??0)+'%'}}/></div></div>;
     })}</div>
     <div className="mt-4 rounded border border-[#9B8050]/25 p-4"><h5 className="text-sm font-medium text-[#E4D5B4]">Estimated additional monthly cost: {dollars(result.estimatedCost)}</h5><p className="mt-2 text-xs text-[#D8C7A3]/80">Firestore operations {dollars(result.dbCost)} · Workers plan {result.workerPaid?'$5.00':'$0.00'} · extra Worker requests {dollars(result.workerRequestsCost)} · Workers AI overage {dollars(result.aiCost)}.</p><p className="mt-2 text-xs text-[#D8C7A3]/65">30 identical days; editable Firestore rates use Google's illustrative billing example. Excludes storage, egress, deletes, Worker CPU, taxes, paid-model requirements and hosting migration. GitHub bandwidth is a soft limit with no automatic overage price. No billing change is made by this panel.</p>
     {result.usage.bandwidth>=100&&<p role="alert" className="mt-2 flex gap-2 text-sm text-amber-200"><AlertTriangle size={16}/> GitHub Pages bandwidth threshold reached in this scenario. Review caching or a CDN/hosting migration before increasing traffic.</p>}
     </div>
   </div>
   <div className={panel}><h4 className="flex items-center gap-2 font-editorial text-xl text-[#E4D5B4]"><ShieldCheck size={18}/> Resource protection</h4><ul className="mt-3 space-y-2 text-sm text-[#E5E5E5]/75 list-disc pl-5"><li>Existing bounded chat and mail queries, three-second send rate checks, lazy-loaded screens and PWA caching remain in place.</li><li>When a send receives an explicit Firestore resource-exhausted error, this tab pauses further community and direct message sends for 60 seconds. Drafts, moderation, sign-in and archive browsing remain available; this is not global enforcement.</li><li>At 75%, check room activity and reconnect frequency; at 90%, reduce nonessential traffic and review migration or authorized plan changes. Never purge private chat logs without an approved retention policy.</li><li>Actual automated provider-wide alerts and global throttling require separate authorized backend telemetry. Manual readings and projections cannot certify concurrent users.</li></ul></div>
   <div className="flex flex-wrap gap-4 text-xs text-[#C0A36A]"><a href="https://firebase.google.com/docs/firestore/pricing" target="_blank" rel="noopener noreferrer">Firestore limits</a><a href="https://firebase.google.com/docs/firestore/billing-example" target="_blank" rel="noopener noreferrer">Firestore price example</a><a href="https://developers.cloudflare.com/workers/platform/pricing/" target="_blank" rel="noopener noreferrer">Workers pricing</a><a href="https://developers.cloudflare.com/workers-ai/platform/pricing/" target="_blank" rel="noopener noreferrer">AI pricing</a><span className="text-[#D8C7A3]/65">Published quota assumptions reviewed Dec 21, 2026</span></div>
 </section>;
}