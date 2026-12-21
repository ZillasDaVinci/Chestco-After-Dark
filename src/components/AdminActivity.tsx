import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Download, RefreshCw, ScrollText } from 'lucide-react';
import { fetchAdminActivity } from '../lib/adminActivity';
import type { ActivityRow } from '../lib/adminActivity';
import { analyticsCsv } from '../lib/installIntelligence';

const actions: Record<string,string> = {
  archive_seed:'Case headers synchronized', research_draft_create:'Research draft created',
  submission_status:'Submission moderated', correction_status:'Correction reviewed',
  tiktok_link:'TikTok case link created'
};
export const AdminActivity:React.FC<{user:User;refresh:number}> = ({user,refresh}) => {
  const [rows,setRows]=useState<ActivityRow[]>([]);
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  const [reload,setReload]=useState(0);
  const [filter,setFilter]=useState('all');
  useEffect(()=>{
    const ctrl=new AbortController();
    setLoading(true);setError('');
    void fetchAdminActivity(user,ctrl.signal).then(data=>{if(!ctrl.signal.aborted)setRows(data);})
      .catch(e=>{if(!ctrl.signal.aborted){setRows([]);setError(e instanceof Error?e.message:'Journal unavailable');}})
      .finally(()=>{if(!ctrl.signal.aborted)setLoading(false);});
    return ()=>ctrl.abort();
  },[user,refresh,reload]);
  const filtered=filter==='all'?rows:rows.filter(r=>r.action===filter);
  const exportCsv=()=>{
    const rows:(string|number)[][]=[
      ['time_utc','action','actor_uid','target_type','target_id','previous_status','next_status'],
      ...filtered.map(r=>[new Date(r.at).toISOString(),r.action,r.actor,r.targetType,r.targetId,r.previousStatus,r.nextStatus])
    ];
    const content=analyticsCsv(rows.map(row=>row.map(v=>
      typeof v==='string'&&/^[\s]*[=+@\-]/.test(v)?"'"+v:v
    )));
    const url=URL.createObjectURL(new Blob([content],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='chestco-admin-activity-'+new Date().toISOString().slice(0,10)+'.csv';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  return <section className="space-y-5" aria-label="Administrative Activity Journal">
    <div className="rounded-lg border border-[#9B8050]/30 bg-gradient-to-br from-[#25241F] via-[#17191D] to-[#101214] p-5 sm:p-7 flex flex-wrap justify-between gap-4 items-start">
      <div><div className="flex items-center gap-2 text-xs font-mono tracking-[.2em] text-[#C0A36A]"><ScrollText size={15}/> ADMINISTRATIVE ACTIVITY STATION</div><h3 className="mt-2 font-editorial text-3xl sm:text-4xl text-[#E4D5B4]">Administrative Activity Journal</h3>
        <p className="text-xs text-[#E5E5E5]/65 mt-1">Recent actions taken through this administrator dashboard. Administrator-only access.</p></div>
      <div className="flex gap-2">
        <button onClick={()=>setReload(n=>n+1)} disabled={loading} className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#9B8050]/40 px-3 py-2 text-sm text-[#E8D9B9] hover:bg-[#9B8050]/15 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D8C7A3]"><RefreshCw className="w-3.5 h-3.5"/>Refresh</button>
        <button onClick={exportCsv} disabled={!filtered.length} className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#9B8050]/40 px-3 py-2 text-sm text-[#E8D9B9] hover:bg-[#9B8050]/15 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D8C7A3]"><Download className="w-3.5 h-3.5"/>Export CSV</button>
      </div>
    </div>
    <p className="text-xs text-amber-200 rounded-lg bg-amber-950/30 border border-amber-700/25 p-3">Operational journal, not an immutable or comprehensive audit trail. It records successful actions initiated in this dashboard after the journal activates. Direct Firestore edits and actions taken elsewhere are not captured; journal delivery failures are reported separately. No historical events can be reconstructed.</p>
    <div className="flex flex-wrap gap-3 items-center">
      <label className="text-xs text-[#E5E5E5]/70" htmlFor="activity-filter">Action type</label>
      <select id="activity-filter" value={filter} onChange={e=>setFilter(e.target.value)} className="min-h-[44px] rounded-md bg-[#101214] border border-[#9B8050]/35 text-[#E5E5E5] px-3 text-sm">
        <option value="all">All actions</option>
        {Object.entries(actions).map(([key,value])=><option key={key} value={key}>{value}</option>)}
      </select>
      <span className="text-xs text-[#E5E5E5]/55">{filtered.length} of {rows.length} recent events</span>
    </div>
    {loading && <p role="status" className="text-xs text-[#D8C7A3]">Loading activity…</p>}
    {error && <p role="alert" className="text-xs text-amber-200">{error}</p>}
    {!loading&&!error&&<div className="bg-[#15171B] border border-[#9B8050]/30 rounded-lg p-3 space-y-2">
      {filtered.length===0?<p className="p-5 text-xs text-[#E5E5E5]/65">No recorded actions in this selection yet.</p>:
      filtered.map(r=><div key={r.id} className="p-4 rounded-md border border-white/10 bg-[#101214] flex flex-wrap gap-3 justify-between">
        <div><p className="text-sm text-[#D8C7A3]">{actions[r.action]||r.action}</p>
          <p className="text-xs text-[#E5E5E5]/70 mt-1">{r.targetType}: <span className="font-mono break-all">{r.targetId}</span>
            {r.nextStatus&&' · '+(r.previousStatus?r.previousStatus+' → ':'')+r.nextStatus}</p>
          <p className="text-[11px] text-[#E5E5E5]/50 mt-1">Verified Firebase administrator UID: <span className="font-mono break-all">{r.actor}</span></p>
        </div><span className="text-xs font-mono text-[#B7A27B]">{new Date(r.at).toLocaleString()}</span>
      </div>)}
    </div>}
    <p className="text-xs text-[#E5E5E5]/55">Latest 100 events, newest first. Status changes and reference IDs only; submission messages, personal emails and research text are not stored. The journal is accessible only to authenticated administrators.</p>
  </section>;
};
