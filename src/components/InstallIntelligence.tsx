import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { apiUrl } from '../lib/assets';
import { AppUserIntelligence } from './AppUserIntelligence';
import type { Platform, PlatformDay, PlatformReport } from '../lib/installIntelligence';

type Row = { name: string; count: number };
type Summary = { lifetime:number; detected:number; active:number; returning:number; devices:Row[]; systems:Row[]; trend:Row[]; platforms?:Platform[]; platformTrend?:PlatformDay[] };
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
        const response = await fetch(apiUrl('/api/installations/summary?range='+encodeURIComponent(range)), {
          headers:{Authorization:'Bearer '+token}, signal:controller.signal, cache:'no-store'
        });
        if (!response.ok) throw new Error(response.status === 401 || response.status === 403 ?
          'Administrator access could not be verified.' : 'Installation reporting is not active or temporarily unavailable.');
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
  const card = (label:string,value:number) => <div key={label} className="p-3 border border-[#9B8050]/25 rounded-sm"><p className="text-xs text-[#9B8050]">{label}</p><p className="text-xl text-[#D8C7A3] font-mono">{value.toLocaleString()}</p></div>;
  const max = Math.max(1,...(data?.trend || []).map(r=>r.count));
  return <section className="p-5 bg-[#15171B] border border-[#9B8050]/25 rounded-sm space-y-4">
    <h3 className="text-xl font-editorial text-[#D8C7A3]">App Installation Intelligence</h3>
    <p className="text-xs text-[#E5E5E5]/70">Detected PWA installs and first standalone launches, not app-store downloads. Device classifications are approximate; existing installs become visible on their next detected launch.</p>
    {loading && <p role="status" className="text-xs text-[#D8C7A3]">Loading installation data…</p>}
    {error && <p role="status" className="text-xs text-[#D8C7A3]">{error} No totals are estimated.</p>}
    {data && <>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {card('Lifetime detected',data.lifetime)}{card('New in selected period',data.detected)}{card('Active installed devices',data.active)}{card('Returning active devices',data.returning)}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {['phone','desktop','tablet','unknown'].map(d=>card(({phone:'Phones',desktop:'PC / Mac',tablet:'Tablets',unknown:'Other / unknown'})[d] || d,data.devices.find(r=>r.name===d)?.count || 0))}
      </div>
      {typeof visits === "number" && visits > 0 && <p className="text-xs text-[#E5E5E5]/70">Detected installations per 100 website visits: {(data.detected / visits * 100).toFixed(1)} (indicative ratio, not a unique-visitor conversion rate).</p>}
      <h4 className="text-sm text-[#D8C7A3]">Operating systems · selected period</h4>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{data.systems.map(r=>card(r.name,r.count))}</div>
      <h4 className="text-sm text-[#D8C7A3]">Daily detected installations · last 30 days</h4>
      <div className="flex items-end gap-1 h-20" aria-label="Daily installation growth chart">{data.trend.map(r=><div key={r.name} title={r.name+': '+r.count} className="flex-1 bg-[#9B8050]" style={{height:Math.max(2,r.count/max*100)+'%'}}/>)}</div>
      <p className="text-xs text-[#E5E5E5]/60">Active means at least one installed-mode launch in the selected period. Install totals are deduplicated using an installation-specific random ID; clearing browser storage can reset it.</p>
      {Array.isArray(data.platforms)&&['Android','iOS'].every(os=>data.platforms?.some(p=>p.name===os))&&Array.isArray(data.platformTrend)
        ? <AppUserIntelligence report={{range,platforms:data.platforms,platformTrend:data.platformTrend}}/>
        : <p className="text-xs text-[#D8C7A3]">Platform lifetime and active-device reporting is not available yet.</p>}
    </>}
  </section>;
}
