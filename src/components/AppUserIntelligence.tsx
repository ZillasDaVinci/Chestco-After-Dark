import { useState } from 'react';
import type { Platform, PlatformReport } from '../lib/installIntelligence';
import { analyticsCsv, platformCSVRows, platformPercent } from '../lib/installIntelligence';

const fmt=(n:number)=>n.toLocaleString();
const primary=['Android','iOS'];
const displayName=(name:string)=>name==='iOS'?'Apple iOS':name;
const tile='border border-[#9B8050]/25 rounded-sm p-4';
const cell='py-2 px-2 text-right tabular-nums whitespace-nowrap';
function DeviceCard({platform:p,total}:{platform:Platform;total:number}){
  return <div className={tile}>
    <div className="flex items-center justify-between gap-2"><h5 className="text-[#D8C7A3] font-medium">{displayName(p.name)}</h5><span className="text-xs text-[#E5E5E5]/60">{platformPercent(p.lifetime,total)} of all installs</span></div>
    <p className="text-xs mt-3 text-[#9B8050]">Lifetime detected installations</p>
    <p className="font-mono text-3xl text-[#D8C7A3] tabular-nums">{fmt(p.lifetime)}</p>
    <dl className="mt-3 space-y-2 text-xs text-[#E5E5E5]/75">
      {([['New in selected period',fmt(p.detected)],['Active installed devices',fmt(p.active)],['Returning active devices',fmt(p.returning)],['Returning share of active devices',platformPercent(p.returning,p.active)]] as const).map(([name,value])=><div className="flex justify-between gap-2" key={name}><dt>{name}</dt><dd className="text-[#D8C7A3] font-mono tabular-nums">{value}</dd></div>)}
    </dl>
  </div>;
}
export function AppUserIntelligence({report}:{report:PlatformReport}) {
  const [chart,setChart]=useState('mobile');
  const platforms=report.platforms;
  const total=platforms.reduce((n,p)=>n+p.lifetime,0);
  const android=platforms.find(p=>p.name==='Android')!;
  const ios=platforms.find(p=>p.name==='iOS')!;
  const mobile=android.lifetime+ios.lifetime;
  const series=chart==='mobile'?primary:[chart];
  const max=Math.max(1,...report.platformTrend.flatMap(d=>series.map(os=>d.counts[os]||0)));
  const exportCSV=()=>{
    const blob=new Blob([analyticsCsv([['range','event','dimension','count','total'],...platformCSVRows(report)])],{type:'text/csv;charset=utf-8'});
    const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='chestco-app-user-intelligence-'+report.range+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  return <div className="border-t border-[#9B8050]/25 pt-5 space-y-4" aria-label="App User Intelligence">
    <div className="flex flex-wrap items-center justify-between gap-3"><h4 className="text-xl font-editorial text-[#D8C7A3]">App User Intelligence</h4><button type="button" onClick={exportCSV} className="px-3 py-2 border border-[#9B8050]/40 text-xs text-[#D8C7A3] hover:bg-[#9B8050]/10">Export platform CSV</button></div>
    <p className="text-xs text-[#E5E5E5]/65">Detected installations by operating system, not individual people. Lifetime totals span all available history; new, active and returning counts follow the selected date range.</p>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3"><DeviceCard platform={android} total={total}/><DeviceCard platform={ios} total={total}/></div>
    <div className={tile}>
      <h5 className="text-sm text-[#D8C7A3]">Android vs. iOS · lifetime installation share</h5>
      {mobile>0?<><div className="flex gap-1 h-3 mt-3 rounded-sm overflow-hidden" aria-label={'Android '+platformPercent(android.lifetime,mobile)+', iOS '+platformPercent(ios.lifetime,mobile)}><div className="bg-[#9B8050]" style={{width:100*android.lifetime/mobile+'%'}}/><div className="bg-[#D8C7A3]" style={{width:100*ios.lifetime/mobile+'%'}}/></div><div className="flex justify-between text-xs mt-2 text-[#E5E5E5]/80"><span>Android {platformPercent(android.lifetime,mobile)}</span><span>iOS {platformPercent(ios.lifetime,mobile)}</span></div></>:<p className="text-xs text-[#E5E5E5]/65 mt-2">No Android or iOS installations detected yet.</p>}
      <p className="text-xs text-[#E5E5E5]/55 mt-2">Comparison includes Android and iOS only; iPadOS and other systems are reported separately.</p>
    </div>
    <div className={tile}>
      <h5 className="text-sm text-[#D8C7A3] mb-2">All operating systems</h5>
      <div className="overflow-x-auto"><table className="w-full text-xs text-[#E5E5E5]/75"><thead><tr className="text-[#9B8050]"><th className="text-left py-2 px-1">Platform</th>{['Lifetime','New','Active','Returning','Returning %'].map(t=><th key={t} className={cell} scope="col">{t}</th>)}</tr></thead>
        <tbody>{platforms.map(p=><tr key={p.name} className="border-t border-[#9B8050]/15"><th scope="row" className="text-left font-normal py-2 px-1 text-[#D8C7A3] whitespace-nowrap">{displayName(p.name)}</th><td className={cell}>{fmt(p.lifetime)}</td><td className={cell}>{fmt(p.detected)}</td><td className={cell}>{fmt(p.active)}</td><td className={cell}>{fmt(p.returning)}</td><td className={cell}>{platformPercent(p.returning,p.active)}</td></tr>)}</tbody></table></div>
    </div>
    <div className={tile}>
      <div className="flex flex-wrap items-center justify-between gap-2"><h5 className="text-sm text-[#D8C7A3]">Daily installation growth · selected period</h5><select aria-label="Operating system growth series" value={chart} onChange={e=>setChart(e.target.value)} className="bg-[#111215] text-[#D8C7A3] border border-[#9B8050]/30 px-2 py-1 text-xs"><option value="mobile">Android &amp; iOS</option>{platforms.map(p=><option key={p.name} value={p.name}>{displayName(p.name)}</option>)}</select></div>
      <div className="flex gap-3 mt-3 text-xs text-[#E5E5E5]/70">{series.map((os,i)=><span key={os} className="flex items-center gap-1"><span className={'w-2 h-2 inline-block '+(i===0?'bg-[#9B8050]':'bg-[#D8C7A3]')}/>{displayName(os)}</span>)}</div>
      <div className="overflow-x-auto mt-3"><div className="flex items-end gap-1 h-24" style={{minWidth:Math.max(0,report.platformTrend.length*10)}} aria-label="Daily installation counts in UTC">{report.platformTrend.map(day=><div key={day.name} className="flex flex-1 items-end gap-px h-full" title={day.name+': '+series.map(os=>os+' '+(day.counts[os]||0)).join(', ')}>{series.map((os,i)=><div key={os} className={'flex-1 '+(i===0?'bg-[#9B8050]':'bg-[#D8C7A3]')} style={{height:(day.counts[os]||0)>0?Math.max(2,100*(day.counts[os]||0)/max)+'%':'1px',opacity:(day.counts[os]||0)>0?1:0.25}}/>)}</div>)}</div></div>
      <div className="flex justify-between text-xs text-[#E5E5E5]/55 mt-2"><span>{report.platformTrend[0]?.name}</span><span>{report.platformTrend.at(-1)?.name}</span></div>
    </div>
    <p className="text-xs text-[#E5E5E5]/60">Returning devices were first detected before the selected period and launched during it. Returning percentage is returning divided by active devices; it is not a matched cohort retention rate. Daily counts use UTC and may include partial boundary days.</p>
  </div>;
}
