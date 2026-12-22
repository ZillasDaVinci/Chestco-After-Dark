import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { workerApiUrl } from '../lib/assets';
import { formatCountryName, formatRegionName } from '../lib/geoNames';
import { analyticsCsv, platformCSVRows } from '../lib/installIntelligence';
import type { PlatformReport } from '../lib/installIntelligence';
import type { ListenerMetric } from '../lib/ambienceGeo';
import { AmbienceAnalyticsPanel } from './AmbienceAnalyticsPanel';

type Metric = { event:string; dimension:string; count:number; total:number };
type Summary = { ambienceGeo?:ListenerMetric[]; rows:Metric[]; trend:{day:string;count:number}[]; detected:number; since:number; updated:number };
const label = (v:string) => v.replaceAll('_',' ').replaceAll('-',' ').replace(/^./, c=>c.toUpperCase());
const format = (n:number) => n.toLocaleString();
const line = (v:number) => v.toFixed(1);
const panel = 'bg-[#15171B] border border-[#9B8050]/25 rounded-sm p-5';
const card = 'bg-[#0F1115] border-l-2 border-[#9B8050]/40 p-3.5';
function Stat({title,value}:{title:string;value:string|number}) {
  return <div className={card}><div className="text-[11px] uppercase tracking-wider text-[#B7A27B]">{title}</div><div className="mt-1 text-2xl sm:text-3xl font-mono text-[#F0E4CC] break-words tabular-nums">{value}</div></div>;
}
function MetricList({title,rows,names,formatDim}:{title:string;rows:Metric[];names?:Map<string,string>;formatDim?:(value:string)=>string}) {
  const max=Math.max(1,...rows.map(r=>r.count));
  return <div className="bg-[#0F1115] border border-white/8 rounded-sm p-4"><h4 className="text-sm text-[#D8C7A3] font-medium mb-3">{title}</h4>
    {rows.length===0?<p className="text-xs text-[#E5E5E5]/60">No data recorded yet.</p>:<div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">{rows.map(r=><div key={r.dimension}>
      <div className="flex justify-between gap-3 text-xs"><span className="text-[#E5E5E5]/85 break-words">{names?.get(r.dimension)||(formatDim?formatDim(r.dimension):label(r.dimension))}</span><span className="font-mono tabular-nums text-[#D8C7A3] shrink-0">{format(r.count)}</span></div>
      <div className="h-1 mt-1 bg-[#9B8050]/12"><div className="h-1 bg-gradient-to-r from-[#75603C] to-[#C0A36A]" style={{width:(100*r.count/max)+'%'}}/></div>
    </div>)}</div>}</div>;
}
type AiRange='today'|'7d'|'30d'|'90d'|'all';
type AiSummary={range:AiRange;since:number;updated:number;retainedDays:number;counts:Record<string,number>};
const aiMetrics=[
  ['archivist_visitor','New AI browser detections'],
  ['archivist_active_browser_day','Active browser-days (estimated)'],
  ['archivist_conversation','Conversations started'],
  ['archivist_question','Questions submitted'],
  ['archivist_response','Successful responses'],
] as const;
function ArchivistIntelligence({user,refresh}:{user:User;refresh:number}) {
  const [range,setRange]=useState<AiRange>('7d');
  const [data,setData]=useState<AiSummary|null>(null);
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setData(null);setError('');
    void (async()=>{
      try{
        const token=await user.getIdToken();
        const response=await fetch(workerApiUrl('/api/visitor-intelligence/summary?archivist=1&range='+range),{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:controller.signal});
        if(!response.ok)throw Error(response.status===403?'Administrator access is required.':response.status===429?'Refresh limit reached. Wait a minute and try again.':'AI reporting is temporarily unavailable (HTTP '+response.status+').');
        const payload=await response.json() as AiSummary;
        if(payload.range!==range||!payload.counts||!aiMetrics.every(([key])=>Number.isInteger(payload.counts[key])&&payload.counts[key]>=0))throw Error('AI reporting is not yet active.');
        if(!controller.signal.aborted)setData(payload);
      }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'AI reporting unavailable.');}
      finally{if(!controller.signal.aborted)setLoading(false);}
    })();
    return ()=>controller.abort();
  },[user,range,refresh]);
  return <div>
    <div className="flex flex-wrap justify-between items-center gap-2 mb-2">
      <h4 className="text-sm font-medium text-[#D8C7A3]">AI Archivist Intelligence</h4>
      <select aria-label="AI Archivist reporting period" value={range} onChange={e=>setRange(e.target.value as AiRange)} className="min-h-[44px] rounded-md bg-[#101214] border border-[#9B8050]/35 text-sm text-[#E5E5E5] px-3">
        <option value="today">Today (UTC)</option><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="90d">Last 90 days</option><option value="all">All retained history</option>
      </select>
    </div>
    {loading&&<p role="status" className="text-xs text-[#D8C7A3] mb-2">Loading AI reporting…</p>}
    {error&&<p role="alert" className="text-xs text-amber-200 mb-2">{error}</p>}
    <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
      {aiMetrics.map(([key,title])=><Stat key={key} title={title} value={data?format(data.counts[key]):'—'}/>)}
    </div>
    <p className="text-xs text-[#E5E5E5]/55 mt-2">New AI browser detections are first detected uses since the corrected reporting started, not unique active visitors. Active browser-days count a browser at most once per UTC date; a returning browser can count on multiple dates. Multiple browsers/devices, cleared storage, opt-outs and blocked events affect estimates. Conversations start on the first question of a chat; retries are not extra questions. Only aggregate events are stored; no questions, replies, transcripts or personal identifiers enter analytics.</p>
    {data&&<p className="text-xs text-[#E5E5E5]/55 mt-1">All retained history is limited to the existing approximately {data.retainedDays}-day retention window, not lifetime usage. UTC reporting. Updated {new Date(data.updated).toLocaleString()}.</p>}
  </div>;
}
export function AdvancedVisitorIntelligence({user,range,refresh,cases,platformReport}:{user:User;range:string;refresh:number;cases:{caseNumber:string;title:string}[];platformReport?:PlatformReport|null}) {
  const [data,setData]=useState<Summary|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  useEffect(()=>{
    const ctrl=new AbortController();setLoading(true);setError('');setData(null);
    void (async()=>{
      try {
        const token=await user.getIdToken();
        const resp=await fetch(workerApiUrl('/api/visitor-intelligence/summary?range='+encodeURIComponent(range)),{headers:{Authorization:'Bearer '+token},signal:ctrl.signal,cache:'no-store'});
        if(!resp.ok)throw Error(resp.status===403?'Administrator access could not be verified (HTTP '+resp.status+').':resp.status===429?'Reporting refresh limit reached. Try again in a minute.':'Advanced visitor reporting is temporarily unavailable (HTTP '+resp.status+').');
        const payload=await resp.json() as Summary;
        if(!Array.isArray(payload.rows)||!Array.isArray(payload.trend)||typeof payload.detected!=='number')throw Error('Advanced visitor reporting is not active.');
        if(!ctrl.signal.aborted)setData(payload);
      }catch(e){if(!ctrl.signal.aborted)setError(e instanceof Error?e.message:'Reporting unavailable.');}
      finally{if(!ctrl.signal.aborted)setLoading(false);}
    })();
    return ()=>ctrl.abort();
  },[user,range,refresh]);
  const rows=(event:string)=>data?.rows.filter(r=>r.event===event)||[];
  const count=(event:string)=>rows(event).reduce((s,r)=>s+r.count,0);
  const total=(event:string)=>rows(event).reduce((s,r)=>s+r.total,0);
  const sessions=count('session_start');
  const avg=(event:string)=>count(event)>0?line(total(event)/count(event)/1000)+' s':'—';
  const caseNames=new Map(cases.map(c=>[c.caseNumber,c.title]));
  const exportCsv=()=>{
    if(!data)return;
    const fields:(string|number)[][]=[['range','event','dimension','count','total'],...data.rows.map(r=>[range,r.event,r.dimension,r.count,r.total]),[range,'detected_installations','all',data.detected,0],...data.trend.map(r=>[range,'daily_sessions',r.day,r.count,0])];
    if(platformReport?.range===range)fields.push(...platformCSVRows(platformReport));
    const blob=new Blob([analyticsCsv(fields)],{type:'text/csv;charset=utf-8'});
    const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='chestco-visitor-intelligence-'+range+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  return <div className="space-y-6">
    <AmbienceAnalyticsPanel key={user.uid + ':' + refresh} range={range}
      geoRows={data?.ambienceGeo} geoLoading={loading} geoError={error} />
    <section className={panel} aria-label="Advanced Visitor Intelligence">
    <div className="flex flex-wrap justify-between items-center gap-3 mb-4"><h3 className="font-editorial text-xl text-[#D8C7A3]">Advanced Visitor Intelligence</h3>{data&&<button onClick={exportCsv} className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#9B8050]/40 px-3 py-2 text-sm text-[#E8D9B9] hover:bg-[#9B8050]/15 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D8C7A3]">Export CSV</button>}</div>
    <p className="text-xs text-[#E5E5E5]/65 mb-4">Privacy-respecting, first-party aggregate activity. Estimates reflect detected activity since activation; opt-outs, blocked requests and offline activity may be missed. No personal identifiers or search text.</p>
    {loading?<p className="text-xs text-[#D8C7A3]">Loading advanced analytics…</p>:error?<p role="alert" className="text-xs text-[#E5E5E5]/70">{error}</p>:data&&<div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat title="Detected sessions" value={format(sessions)}/><Stat title="Page / view opens" value={format(count('page_view'))}/><Stat title="Dossier views" value={format(count('dossier_view'))}/><Stat title="Engaged time / session" value={sessions?line(total('engaged_seconds')/sessions)+' s':'—'}/>
      </div>
      <div><h4 className="text-sm font-medium text-[#D8C7A3] mb-2">App installation funnel</h4><div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <Stat title="Install button clicks" value={count('install_click')}/><Stat title="Browser prompts shown" value={count('install_prompt')}/><Stat title="Prompts accepted" value={count('install_accepted')}/><Stat title="Prompts dismissed" value={count('install_dismissed')}/><Stat title="Manual guide opens" value={count('install_manual_guide')}/><Stat title="Detected installs" value={data.detected}/>
      </div><p className="text-xs text-[#E5E5E5]/55 mt-2">Action counts, not unique people. Install detections also include existing apps opened for the first time; no one-to-one attribution.</p></div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <MetricList title="Most viewed case files" rows={rows('dossier_view')} names={caseNames}/>
        <MetricList title="Popular archive sections" rows={rows('page_view')}/>
        <MetricList title="Traffic sources" rows={rows('source')}/>
        <MetricList title="Campaign categories" rows={rows('campaign')}/>
        <MetricList title="U.S. states / territories (approximate)" rows={rows('region')} formatDim={formatRegionName}/>
        {rows('country').length>0 && <MetricList title="Countries (approximate)" rows={rows('country')} formatDim={formatCountryName}/>}
        <MetricList title="Sessions by day (UTC)" rows={data.trend.map(r=>({event:'daily_sessions',dimension:r.day,count:r.count,total:0}))}/>
      </div>
      <div><h4 className="text-sm font-medium text-[#D8C7A3] mb-2">Research engagement</h4><div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat title="Citation clicks" value={count('citation_click')}/><Stat title="Map selection clicks" value={count('map_interaction')}/><Stat title="Share button clicks" value={count('share_click')}/><Stat title="Search actions" value={count('search')}/>
      </div></div>
      <div><h4 className="text-sm font-medium text-[#D8C7A3] mb-2">Podcast and feature usage</h4><div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <Stat title="Podcast play starts" value={count('podcast_start')}/><Stat title="Podcast completions" value={count('podcast_complete')}/><Stat title="Completion / start ratio" value={count('podcast_start')?line(100*count('podcast_complete')/count('podcast_start'))+'%':'—'}/>
        <Stat title="Live camera page opens" value={count('live_cameras')}/><Stat title="Investigation game opens" value={count('investigation_game')}/>
      </div><p className="text-xs text-[#E5E5E5]/55 mt-2">Completion ratio is aggregate, not a matched listener cohort. Feature opens do not indicate camera permission or game completion.</p></div>

      <ArchivistIntelligence user={user} refresh={refresh}/>
      <div><h4 className="text-sm font-medium text-[#D8C7A3] mb-2">Ghost Hunt · Game Intelligence</h4>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Stat title="Homepage banner clicks" value={count('game_banner_click')}/>
          <Stat title="Game starts" value={count('game_start')}/>
          <Stat title="Camera accesses granted" value={count('game_camera_granted')}/>
          <Stat title="Camera permission denials" value={count('game_camera_denied')}/>
          <Stat title="Completed scans" value={count('game_complete')}/>
          <Stat title="Abandoned attempts" value={count('game_abandon')}/>
          <Stat title="Average completed scan" value={count('game_seconds') ? line(total('game_seconds')/count('game_seconds'))+' s' : '—'}/>
          <Stat title="Short scans (under 30s)" value={count('game_quick_scan')}/>
          <Stat title="Repeat game visits (estimated)" value={count('game_return_visit')}/>
        </div>
        <div className="mt-3"><MetricList title="Game starts by device (approximate)" rows={rows('game_start')}/></div>
        <p className="text-xs text-[#E5E5E5]/55 mt-2">Event totals are not unique players. Repeat visits use a local yes/no flag and count visits, not people. Camera permission events reflect browser results, not recorded footage.</p>
      </div>
      <div><h4 className="text-sm font-medium text-[#D8C7A3] mb-2">Archive Search Outcomes</h4>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Stat title="Search actions" value={count('search')}/>
          <Stat title="Searches with matches" value={count('search_has_results')}/>
          <Stat title="No-result searches" value={count('search_no_results')}/>
          <Stat title="Search-to-case opens" value={count('search_result_open')}/>
        </div>
        <div className="mt-3"><MetricList title="Cases opened from archive search" rows={rows('search_result_open')} names={caseNames}/></div>
        <p className="text-xs text-[#E5E5E5]/55 mt-2">Debounced search actions and aggregate outcomes; no search terms or individual visitors are stored. Counts are not matched sessions.</p>
      </div>
      <div><h4 className="text-sm font-medium text-[#D8C7A3] mb-2">Performance</h4><div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat title="Average page load" value={avg('navigation_ms')}/><Stat title="Page load samples" value={count('navigation_ms')}/><Stat title="Average largest content paint" value={avg('lcp_ms')}/><Stat title="Paint samples" value={count('lcp_ms')}/>
      </div></div>
      <p className="text-xs text-[#E5E5E5]/55">Session estimates use a 30-minute inactivity window in each browser tab. Engagement counts visible, recently active time. Geo uses Cloudflare state codes when available, not GPS. UTC hourly aggregation and supported campaign categories only. Daily collection limits protect free hosting.</p>
    </div>}
  </section>
  </div>;
}
