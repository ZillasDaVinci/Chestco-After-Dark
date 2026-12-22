import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { Activity, BarChart3, Download, RefreshCw } from 'lucide-react';
import { apiUrl } from '../lib/assets';
import { analyticsCsv } from '../lib/installIntelligence';
import type { CaseFile, CommunitySubmission, CorrectionReport, ResearchDraft } from '../types';
import { INITIAL_RESEARCH_QUEUE } from '../data/caseFiles';

import {GrowthIntelligence,loadGrowth} from './GrowthIntelligence';
import {reportRows,type GrowthData,type Visitor,type SearchReport} from '../lib/growthReport';

type Platform={name:string;lifetime:number;detected:number;active:number;returning:number};
type Installs={lifetime:number;detected:number;active:number;returning:number;platforms:Platform[];platformTrend:{name:string;counts:Record<string,number>}[];retention:{days:number;eligible:number;returned:number}[]};
type Analytics={totals?:{visits?:number;visitsAvailable?:boolean;pageViews?:number;pageViewsAvailable?:boolean};timeSeries?:{items?:{date?:string;datetime?:string;pageViews?:number}[]};updatedAt?:string};
type Props={mode:'command'|'growth';user:User;cases:CaseFile[];drafts:ResearchDraft[];corrections:CorrectionReport[];submissions:CommunitySubmission[];queueError:string;queueBusy:boolean;onRefreshQueues:()=>void;onNavigate:(tab:'analytics'|'health'|'operations'|'activity'|'capacity')=>void};
const num=(v:number|undefined)=>typeof v==='number'&&Number.isFinite(v)?v.toLocaleString():'—';
const pct=(n:number,d:number)=>d>0?(100*n/d).toFixed(1)+'%':'—';
const change=(n:number,old:number)=>old>0?((n-old)*100/old).toFixed(1)+'%':old===0&&n===0?'0%':'—';
async function fetchJSON(url:string,token:string,signal:AbortSignal) {
  const response=await fetch(url,{headers:{Authorization:'Bearer '+token},signal,cache:'no-store'});
  if(!response.ok)throw Error('HTTP '+response.status);
  return response.json();
}
export const IntelligenceOverview:React.FC<Props>=({mode,user,cases,drafts,corrections,submissions,queueError,queueBusy,onRefreshQueues,onNavigate})=>{
  const queuesAvailable=!queueBusy&&!queueError;
  const [range,setRange]=useState<'7d'|'30d'|'90d'>('30d');
  const [refresh,setRefresh]=useState(0);
  const [loading,setLoading]=useState(true);
  const [growth,setGrowth]=useState<GrowthData|null>(null);
  const [google,setGoogle]=useState<SearchReport|null>(null);
  const [visitor,setVisitor]=useState<Visitor|null>(null);
  const [installs,setInstalls]=useState<Installs|null>(null);
  const [analytics,setAnalytics]=useState<Analytics|null>(null);
  const [baseline,setBaseline]=useState<Visitor|null>(null);
  const [errors,setErrors]=useState<string[]>([]);
  const [health,setHealth]=useState<{worker:boolean|null;monitor:string}>({worker:null,monitor:'Unknown'});
  const [updated,setUpdated]=useState('');
  useEffect(()=>{
    setGrowth(null);setGoogle(null);
    const ctrl=new AbortController();setLoading(true);setErrors([]);setVisitor(null);setInstalls(null);setAnalytics(null);setBaseline(null);setHealth({worker:null,monitor:'Unknown'});
    void (async()=>{
      try {
        const token=await user.getIdToken();
        const jobs:[string,Promise<unknown>][]=[
          ['First-party visitor intelligence',fetchJSON(apiUrl('/api/visitor-intelligence/summary?range='+range),token,ctrl.signal)],
          ['Installed-app intelligence',fetchJSON(apiUrl('/api/installations/summary?range='+range),token,ctrl.signal)],
          ['Cloudflare visitor analytics',fetchJSON(apiUrl('/api/analytics?range='+range),token,ctrl.signal)],
          ['30-day comparison',range==='30d'?Promise.resolve(null):fetchJSON(apiUrl('/api/visitor-intelligence/summary?range=30d'),token,ctrl.signal)],
          ['Worker health',fetch(apiUrl('/api/health'),{signal:ctrl.signal}).then(async r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json();})],
          ['Scheduled monitoring',fetch('https://api.github.com/repos/ZillasDaVinci/Chestco-After-Dark/actions/workflows/uptime.yml/runs?per_page=1',{signal:ctrl.signal,headers:{Accept:'application/vnd.github+json'}}).then(async r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json();})]
        ];
        if(mode==='growth'){
          jobs.push(['Growth data',loadGrowth(user,parseInt(range,10))]);
          jobs.push(['Google Search Console',fetchJSON(apiUrl('/api/google/search?days='+(range==='30d'?28:parseInt(range,10))),token,ctrl.signal)]);
        }
        const results=await Promise.allSettled(jobs.map(j=>j[1]));
        if(ctrl.signal.aborted)return;
        const warnings:string[]=[];
        results.forEach((result,i)=>{
          if(result.status==='rejected'){warnings.push(jobs[i][0]+' unavailable');return;}
          const value=result.value as any;
          if(i===0){if(Array.isArray(value?.rows)&&Array.isArray(value?.trend))setVisitor(value);else warnings.push('First-party visitor data invalid');}
          if(i===1){if(Array.isArray(value?.platforms)&&Array.isArray(value?.platformTrend))setInstalls(value);else warnings.push('Installed-app data invalid');}
          if(i===2){if(value?.totals)setAnalytics(value);else warnings.push('Cloudflare visitor data invalid');}
          if(i===3){const comparison=range==='30d'&&results[0].status==='fulfilled'?results[0].value:value;if(Array.isArray((comparison as any)?.trend))setBaseline(comparison as Visitor);else warnings.push('30-day comparison unavailable');}
          if(i===4)setHealth(h=>({...h,worker:value?.provider==='Cloudflare Workers AI'}));
          if(i===6)setGrowth(value);
          if(i===7&&typeof value?.connected==='boolean')setGoogle(value);
          if(i===5){const run=value?.workflow_runs?.[0];setHealth(h=>({...h,monitor:run?.conclusion||run?.status||'No runs'}));}
        });
        setErrors(warnings);setUpdated(new Date().toLocaleString());
      }catch(e){if(!ctrl.signal.aborted)setErrors([e instanceof Error?e.message:'Authentication unavailable']);}
      finally{if(!ctrl.signal.aborted)setLoading(false);}
    })();
    return ()=>ctrl.abort();
  },[user,range,refresh,mode]);
  const growthRows=useMemo(()=>reportRows(growth,visitor,google,parseInt(range,10)),[growth,visitor,google,range]);
  const sum=(event:string)=>visitor?.rows.filter(r=>r.event===event).reduce((n,r)=>n+Number(r.count||0),0)||0;
  const by=(event:string)=>visitor?.rows.filter(r=>r.event===event).sort((a,b)=>b.count-a.count)||[];
  const recent=useMemo(()=>{
    const now=new Date();const today=Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate());
    const values=new Map((baseline?.trend||[]).map(x=>[x.day,Number(x.count)||0]));
    const current=Array.from({length:7},(_,i)=>new Date(today-i*86400000).toISOString().slice(0,10)).reduce((n,d)=>n+(values.get(d)||0),0);
    const prior=Array.from({length:7},(_,i)=>new Date(today-(i+7)*86400000).toISOString().slice(0,10)).reduce((n,d)=>n+(values.get(d)||0),0);
    return {current,prior,available:!!baseline};
  },[baseline]);
  // The backend returns only days with recorded activity. Fill the complete
  // 30-day UTC calendar so one active day cannot stretch into a full-width bar.
  const dailySessions=useMemo(()=>{
    if(!baseline)return [];
    const now=new Date();
    const today=Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate());
    const counts=new Map(baseline.trend.map(p=>[p.day,Math.max(0,Number(p.count)||0)]));
    return Array.from({length:30},(_,index)=>{
      const day=new Date(today-(29-index)*86400000).toISOString().slice(0,10);
      return {day,count:counts.get(day)||0};
    });
  },[baseline]);
  const dailyMax=Math.max(1,...dailySessions.map(p=>p.count));
  const dailyTotal=dailySessions.reduce((sum,p)=>sum+p.count,0);
  const os=(name:string)=>installs?.platforms.find(p=>p.name===name);
  const openCorrections=corrections.filter(c=>c.status==='Open').length;
  const pendingSubmissions=submissions.filter(s=>s.status==='Pending'||s.status==='Needs Info').length;
  const sources=cases.reduce((n,c)=>n+c.sources.length,0);
  const names=new Map(cases.map(c=>[c.caseNumber,c.title]));
  const csv=()=>{
    const rows:(string|number)[][]=[['section','metric','dimension','value','period']];
    rows.push(...growthRows);
    for(const warning of growth?.warnings??[])rows.push(['coverage','warning','all',warning,range]);
    if(visitor){for(const r of visitor.rows)rows.push(['engagement',r.event,r.dimension,r.count,range]);for(const r of visitor.trend)rows.push(['daily_sessions','session_start',r.day,r.count,range]);}
    if(installs){for(const p of installs.platforms){rows.push(['platform','lifetime',p.name,p.lifetime,'lifetime'],['platform','new',p.name,p.detected,range],['platform','active',p.name,p.active,range],['platform','returning',p.name,p.returning,range]);}}
    if(analytics?.totals?.visitsAvailable)rows.push(['cloudflare','visits','all',analytics.totals.visits||0,range]);
    if(analytics?.totals?.pageViewsAvailable)rows.push(['cloudflare','page_views','all',analytics.totals.pageViews||0,range]);
    const safe=rows.map(row=>row.map(v=>typeof v==='string'&&/^[\s]*[=+@\-]/.test(v)?"'"+v:v));
    const url=URL.createObjectURL(new Blob([analyticsCsv(safe)],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='chestco-growth-'+range+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  const command=mode==='command';
  const commandPanel='rounded-lg border border-[#9B8050]/30 bg-[#15171B] p-4 sm:p-5';
  const commandButton='inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#9B8050]/40 px-3 py-2 text-sm text-[#E8D9B9] hover:bg-[#9B8050]/15 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D8C7A3]';
  const metric=(label:string,value:string,detail?:string)=><div key={label} className="rounded-lg border border-[#9B8050]/30 bg-[#15171B] p-4 min-w-0"><p className="text-xs uppercase tracking-wider text-[#B7A27B]">{label}</p><p className="mt-1 text-2xl sm:text-3xl font-mono text-[#F0E4CC] break-words tabular-nums">{value}</p>{detail&&<p className="mt-1 text-xs text-white/55">{detail}</p>}</div>;
  const nav=(tab:'analytics'|'health'|'operations'|'activity'|'capacity',label:string)=><button key={tab} type="button" onClick={()=>onNavigate(tab)}
    className={command?commandButton:"text-xs border border-[#9B8050]/35 px-3 py-2 text-[#D8C7A3] hover:bg-[#9B8050]/10"}>{label} →</button>;
  return <section className="space-y-5" aria-label={mode==='command'?'Administrator Command Center':'Growth and Performance Reporting'}>
    <div className={commandPanel+" bg-gradient-to-br from-[#25241F] via-[#17191D] to-[#101214] flex flex-wrap items-start justify-between gap-4"}>
      <div><div className="flex items-center gap-2 text-xs font-mono tracking-[.2em] text-[#C0A36A]">{command?<Activity size={15}/>:<BarChart3 size={15}/>} {command?"ADMINISTRATION OPERATIONS STATION":"AUDIENCE INTELLIGENCE STATION"}</div><h3 className="mt-2 font-editorial text-3xl sm:text-4xl text-[#E4D5B4]">
        {mode==='command'?'Administrator Command Center':'Growth & Performance Reporting'}
      </h3><p className="mt-2 max-w-2xl text-sm text-white/65">Private administrator report from Firebase, Cloudflare and available search data.</p></div>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Reporting period" value={range} onChange={e=>setRange(e.target.value as typeof range)}
          className="min-h-[44px] rounded-md border border-[#9B8050]/35 bg-[#101214] px-3 text-sm">
          <option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="90d">Last 90 days</option>
        </select>
        <button type="button" disabled={loading} onClick={()=>setRefresh(n=>n+1)} className={commandButton}><RefreshCw className="w-3 h-3"/>Refresh</button>
        {mode==='growth'&&<button type="button" onClick={csv} disabled={loading||(!growth&&!google&&!visitor&&!installs&&!analytics)} className={commandButton}><Download className="w-3 h-3"/>Export CSV</button>}
      </div>
    </div>
    {loading&&<p role="status" className="text-xs text-[#D8C7A3]">Retrieving operational intelligence…</p>}
    {!!errors.length&&<div role="alert" className="border border-amber-700/35 p-3 text-xs text-amber-200">Partial data: {errors.join(' · ')}. Unavailable metrics are shown as —, not estimated.</div>}
    <p className="text-xs text-[#E5E5E5]/50">{updated?'Last refreshed: '+updated:'Not refreshed yet'} · UTC reporting windows may include partial days.</p>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {metric('Website visits',analytics?.totals?.visitsAvailable?num(analytics.totals.visits):'—','Cloudflare, selected period')}
      {metric('Page views',analytics?.totals?.pageViewsAvailable?num(analytics.totals.pageViews):'—','Cloudflare, selected period')}
      {metric('Detected sessions',visitor?num(sum('session_start')):'—','First-party events, selected period')}
      {metric('New installed devices',installs?num(installs.detected):'—','Detected PWA installations')}
    </div>
    {mode==='command'?<>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={commandPanel+' space-y-3'}>
          <h4 className="font-editorial text-xl text-[#D8C7A3]">Platform operations</h4>
          <p className="text-xs text-[#E5E5E5]/75">Worker API: <span className={"inline-flex rounded-full border px-3 py-1 "+(health.worker===true?"border-emerald-500/50 text-emerald-300":"border-amber-500/50 text-amber-200")}>{health.worker===null?'Unverified':health.worker?'Responding':'Unverified / unexpected response'}</span></p>
          <p className="text-xs text-[#E5E5E5]/75">Latest scheduled uptime run: <span className="font-mono text-[#D8C7A3]">{health.monitor}</span></p>
          <p className="text-xs text-[#E5E5E5]/60">A successful Worker probe does not verify all features. See Platform Health for detailed checks.</p>
          {nav('health','Open Platform Health')}{nav('capacity','Capacity Management')}
        </div>
        <div className={commandPanel+' space-y-3'}>
          <h4 className="font-editorial text-xl text-[#D8C7A3]">Research & editorial priorities</h4>
          <div className="grid grid-cols-2 gap-3">
            {metric('Open corrections',queuesAvailable?num(openCorrections):'—')}
            {metric('Pending submissions',queuesAvailable?num(pendingSubmissions):'—')}
            {metric('Saved research drafts',queuesAvailable?num(drafts.length):'—')}
            {metric('Curated research leads',num(INITIAL_RESEARCH_QUEUE.length))}
          </div>
          {queueBusy?<p role="status" className="text-xs text-[#D8C7A3]">Loading Firestore queues…</p>:queueError?<p role="alert" className="text-xs text-amber-200">{queueError} Counts are unavailable, not zero.</p>:null}
          <div className="flex flex-wrap gap-2">
            {nav('operations','Open Research Operations')}
            <button type="button" disabled={queueBusy} onClick={onRefreshQueues} className={commandButton}>Refresh queues</button>
          </div>
        </div>
      </div>
      <div className={commandPanel+' space-y-3'}>
        <h4 className="font-editorial text-xl text-[#D8C7A3]">Archive & audience pulse</h4>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {metric('Published dossiers',num(cases.length))}
          {metric('Source references',num(sources))}
          {metric('Active installed devices',installs?num(installs.active):'—')}
          {metric('Returning active devices',installs?num(installs.returning):'—')}
        </div>
        <div className="flex flex-wrap gap-2">{nav('analytics','Detailed Visitor Intelligence')}{nav('activity','Administrator Activity Journal')}</div>
      </div>
    </>:<>
      {!loading&&<GrowthIntelligence rows={growthRows} warnings={growth?.warnings??[]} googleConnected={google?.connected}/>}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {metric('Android new installs',installs?num(os('Android')?.detected):'—','Detected devices')}
        {metric('iOS new installs',installs?num(os('iOS')?.detected):'—','iPadOS reported separately')}
        {metric('Returning installed devices',installs?num(installs.returning):'—','Active devices first seen before period')}
        {metric('7-day session trend',recent.available?change(recent.current,recent.prior):'—','Recent 7 UTC dates vs preceding 7; partial days')}
      </div>
      <div className={commandPanel+' space-y-3'}>
        <h4 className="font-editorial text-xl text-[#D8C7A3]">Daily session trend · last 30 days</h4>
        {dailySessions.length>0 ? <>
          <div className="grid grid-cols-[repeat(30,minmax(0,1fr))] items-end gap-[2px] sm:gap-1 h-40 rounded-md bg-[#101214] p-3 border-b border-[#9B8050]/25 pb-1"
            role="img" aria-label={`First-party sessions over the last 30 UTC dates: ${dailyTotal} total; individual days shown as bars.`}>
            {dailySessions.map(p=><div key={p.day}
              title={`${p.day}: ${p.count} session${p.count===1?'':'s'}`}
              className="w-full min-w-0 bg-gradient-to-t from-[#75603C] to-[#C0A36A] rounded-t-sm"
              style={{height:p.count===0?'2px':Math.max(3,100*p.count/dailyMax)+'%'}} />)}
          </div>
          <div className="flex items-center justify-between text-[10px] font-mono text-[#E5E5E5]/55" aria-hidden="true">
            {[0,9,19,29].map(i=><span key={i}>{new Date(dailySessions[i].day+'T00:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'})}</span>)}
          </div>
          <p className="text-xs text-[#E5E5E5]/70">{dailyTotal.toLocaleString()} detected sessions across 30 UTC dates{dailyTotal===0?' · no activity recorded in this period':''}.</p>
        </>:<p className="text-xs text-[#E5E5E5]/55">Daily session history unavailable.</p>}
        <p className="text-xs text-[#E5E5E5]/55">First-party detected sessions, not unique visitors. UTC days; edge dates may be partial. Cards with explicit time windows remain fixed.</p>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={commandPanel+' space-y-3'}>
          <h4 className="font-editorial text-xl text-[#D8C7A3]">Installed app adoption</h4>
          {['Android','iOS','iPadOS','Windows','macOS','ChromeOS','Linux','Unknown'].map(name=>{
            const p=os(name);if(!p)return null;
            return <div key={name} className="text-sm flex flex-wrap justify-between gap-2 rounded-md border border-white/10 bg-[#101214] p-3">
              <span className="text-[#E5E5E5]/80">{name}</span>
              <span className="font-mono text-[#D8C7A3]">{p.detected} new · {p.active} active · {pct(p.returning,p.active)} returning</span>
            </div>;
          })}
          {installs?.retention?.map(r=><p key={r.days} className="text-xs text-[#E5E5E5]/75">Day {r.days} exact-day retention: <span className="font-mono text-[#D8C7A3]">{pct(r.returned,r.eligible)} ({r.returned}/{r.eligible})</span></p>)}
        </div>
        <div className={commandPanel+' space-y-3'}>
          <h4 className="font-editorial text-xl text-[#D8C7A3]">Content & engagement</h4>
          {metric('Case file opens',visitor?num(sum('dossier_view')):'—')}
          {metric('Ghost Hunt starts',visitor?num(sum('game_start')):'—')}
          {metric('Searches with results',visitor?num(sum('search_has_results')):'—')}
          {metric('Searches without results',visitor?num(sum('search_no_results')):'—')}
        </div>
      </div>
      <div className={commandPanel+' space-y-3'}>
        <h4 className="font-editorial text-xl text-[#D8C7A3]">Top case files by detected opens</h4>
        {by('dossier_view').slice(0,10).length?by('dossier_view').slice(0,10).map(row=><div key={row.dimension} className="flex justify-between text-sm rounded-md border border-white/10 bg-[#101214] p-3 gap-3">
          <span className="text-[#E5E5E5]/80">{names.get(row.dimension)||row.dimension}</span>
          <span className="font-mono text-[#D8C7A3]">{num(row.count)}</span>
        </div>):<p className="text-xs text-[#E5E5E5]/55">{visitor?'No detected case opens in the selected period.':'Case opens unavailable.'}</p>}
      </div>
      <p className="text-xs text-[#E5E5E5]/55">Cloudflare visits, first-party sessions and installed devices measure different things and must not be combined into a unique-person conversion rate. Return percentages are device-based estimates. Growth reporting uses existing privacy-friendly metrics only.</p>
    </>}
  </section>;
};
