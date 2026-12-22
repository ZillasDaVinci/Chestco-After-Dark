import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { workerApiUrl } from '../lib/assets';
import { AppUserIntelligence } from './AppUserIntelligence';
import type { Platform, PlatformDay, PlatformReport } from '../lib/installIntelligence';

type Row = { name: string; count: number };
type Retention = {days:number;eligible:number;returned:number;platforms:{os:string;eligible:number;returned:number}[]};
type Summary = { lifetime:number; detected:number; active:number; returning:number; devices:Row[]; systems:Row[]; trend:Row[]; platforms?:Platform[]; platformTrend?:PlatformDay[]; retention?:Retention[] };
export function InstallIntelligence({user, range, refresh, visits, onPlatformReport}: {user:User; range:string; refresh:number; visits?:number; onPlatformReport:(report:PlatformReport|null)=>void}) {
  const [data,setData] = useState<Summary|null>(null);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(''); setData(null); onPlatformReport(null);
    void (async () => {
      try {
        const token = await user.getIdToken();
        const response = await fetch(workerApiUrl('/api/installations/summary?range='+encodeURIComponent(range)), {
          headers:{Authorization:'Bearer '+token}, signal:controller.signal, cache:'no-store'
        });
        if (!response.ok) throw new Error(response.status === 401 || response.status === 403 ?
          'Administrator access could not be verified (HTTP '+response.status+').' : 'Installation reporting unavailable (HTTP '+response.status+').');
        const result = await response.json();
        if (typeof result.lifetime !== 'number' || !Array.isArray(result.devices) || !Array.isArray(result.systems) || !Array.isArray(result.trend)) throw new Error('Installation reporting is not active.');
        if (!controller.signal.aborted) {
          setData(result);
          if (Array.isArray(result.platforms) && ['Android','iOS'].every(os=>result.platforms.some((p:Platform)=>p.name===os)) && Array.isArray(result.platformTrend)) {
            onPlatformReport({range,platforms:result.platforms,platformTrend:result.platformTrend});
          }
        }
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Installation reporting unavailable.');
      } finally { if (!controller.signal.aborted) setLoading(false); }
    })();
    return () => controller.abort();
  },[user,range,refresh,onPlatformReport]);
  const card = (label:string,value:number) => <div key={label} className="p-3.5 bg-[#0F1115] border-l-2 border-[#9B8050]/45"><p className="text-[11px] uppercase tracking-wider text-[#B7A27B]">{label}</p><p className="mt-1 text-2xl sm:text-3xl text-[#F0E4CC] font-mono tabular-nums break-words">{value.toLocaleString()}</p></div>;
  const max = Math.max(1,...(data?.trend || []).map(r=>r.count));
  return <section className="p-5 bg-[#15171B] border border-[#9B8050]/25 rounded-sm space-y-5">
    <h3 className="text-xl font-editorial text-[#D8C7A3]">App Installation Intelligence</h3>
    <p className="text-xs text-[#E5E5E5]/65">Detected PWA installs and first standalone launches, not app-store downloads. Device classifications are approximate; existing installs become visible on their next detected launch.</p>
    {loading && <p role="status" className="text-xs text-[#D8C7A3]">Loading installation data…</p>}
    {error && <p role="status" className="text-xs text-amber-200">{error} No totals are estimated.</p>}
    {data && <>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {card('Lifetime detected',data.lifetime)}{card('New in selected period',data.detected)}{card('Active installed devices',data.active)}{card('Returning active devices',data.returning)}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {['phone','desktop','tablet','unknown'].map(d=>card(({phone:'Phones',desktop:'PC / Mac',tablet:'Tablets',unknown:'Other / unknown'})[d] || d,data.devices.find(r=>r.name===d)?.count || 0))}
      </div>
      {typeof visits === "number" && visits > 0 && <p className="text-xs text-[#E5E5E5]/70 tabular-nums">Detected installations per 100 website visits: {(data.detected / visits * 100).toFixed(1)} (indicative ratio, not a unique-visitor conversion rate).</p>}

      <div className="space-y-2 border-t border-[#9B8050]/20 pt-4">
        <h4 className="text-sm font-medium text-[#D8C7A3]">Installed-app retention · exact return day</h4>
        {Array.isArray(data.retention) ? <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">{data.retention.map(r=>(
          <div key={r.days} className="bg-[#0F1115] border-l-2 border-[#9B8050]/35 p-3.5">
            <p className="text-[11px] uppercase tracking-wider text-[#B7A27B]">Day {r.days} retention</p>
            <p className="text-2xl sm:text-3xl font-mono tabular-nums text-[#F0E4CC] break-words">{r.eligible ? (100*r.returned/r.eligible).toFixed(1)+'%' : '—'}</p>
            <p className="text-[11px] text-[#E5E5E5]/60 tabular-nums">{r.returned} / {r.eligible} eligible installed devices</p>
            <div className="mt-2 space-y-1">{['Android','iOS'].map(os=>{
              const row=r.platforms.find(p=>p.os===os);
              return <p key={os} className="text-[11px] text-[#E5E5E5]/70 tabular-nums">{os}: {row?.eligible ? (100*row.returned/row.eligible).toFixed(1)+'%' : '—'} ({row?.returned||0}/{row?.eligible||0})</p>;
            })}</div>
          </div>
        ))}</div> : <p className="text-xs text-[#E5E5E5]/60">Daily retention data is not yet available.</p>}
        <p className="text-[11px] text-[#E5E5E5]/55">Cohorts start with the first detected standalone launch after this feature activates. Day 1/7/30 means a launch on that exact later day, not any time after. Historical daily activity cannot be reconstructed; results appear as cohorts mature. No individual identities are reported.</p>
      </div>
      <h4 className="text-sm text-[#D8C7A3]">Operating systems · selected period</h4>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{data.systems.map(r=>card(r.name,r.count))}</div>
      <h4 className="text-sm text-[#D8C7A3]">Daily detected installations · last 30 days</h4>
      <div className="flex items-end gap-1 h-32 rounded-md bg-[#101214] p-3" aria-label="Daily installation growth chart">{data.trend.map(r=><div key={r.name} title={r.name+': '+r.count} className="flex-1 min-w-0 rounded-t-sm bg-gradient-to-t from-[#75603C] to-[#C0A36A]" style={{height:Math.max(2,r.count/max*100)+'%'}}/>)}</div>
      <p className="text-xs text-[#E5E5E5]/60">Active means at least one installed-mode launch in the selected period. Install totals are deduplicated using an installation-specific random ID; clearing browser storage can reset it.</p>
      {Array.isArray(data.platforms)&&['Android','iOS'].every(os=>data.platforms?.some(p=>p.name===os))&&Array.isArray(data.platformTrend)
        ? <AppUserIntelligence report={{range,platforms:data.platforms,platformTrend:data.platformTrend}}/>
        : <p className="text-xs text-[#D8C7A3]">Platform lifetime and active-device reporting is not available yet.</p>}
    </>}
  </section>;
}
