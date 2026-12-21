import React,{useEffect,useMemo,useState} from 'react';
import {collection,getDocsFromServer} from 'firebase/firestore';
import {db} from '../lib/firebase';
type Claim={inviterUid:string;referredUid:string;createdAt?:{toDate?:()=>Date}};
type Person={uid:string;createdAt?:{toDate?:()=>Date}};
const day=(v:unknown)=>v&&typeof v==='object'&&'toDate' in v&&typeof (v as {toDate?:unknown}).toDate==='function'?(v as {toDate:()=>Date}).toDate():null;
export function GrowthIntelligence(){
 const [users,setUsers]=useState<Person[]>([]);
 const [claims,setClaims]=useState<Claim[]>([]);
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const [range,setRange]=useState(30);
 const [refresh,setRefresh]=useState(0);
 useEffect(()=>{let active=true;setBusy(true);setError('');
  Promise.all([getDocsFromServer(collection(db,'users')),getDocsFromServer(collection(db,'referralClaims'))])
  .then(([u,r])=>{if(active){setUsers(u.docs.map(x=>x.data() as Person));setClaims(r.docs.map(x=>x.data() as Claim));}})
  .catch(()=>{if(active)setError('Unable to read verified registration and referral records.');})
  .finally(()=>{if(active)setBusy(false);});
  return()=>{active=false;};
 },[refresh]);
 const stats=useMemo(()=>{
  const since=Date.now()-range*86400000;
  const recent=(v:{createdAt?:unknown})=>{const date=day(v.createdAt);return date!==null&&date.getTime()>=since;};
  const registrations=users.filter(recent).length;
  const referrals=claims.filter(recent).length;
  const leaders=new Map<string,number>();
  for(const c of claims)leaders.set(c.inviterUid,(leaders.get(c.inviterUid)??0)+1);
  return {registrations,referrals,leaders:[...leaders].sort((a,b)=>b[1]-a[1]).slice(0,5)};
 },[users,claims,range]);
 const exportCsv=()=>{
  const rows=[['metric','value'],['total_registered_profiles',String(users.length)],['new_registered_profiles',String(stats.registrations)],['referral_claims_in_period',String(stats.referrals)],['period_days',String(range)]];
  const blob=new Blob([rows.map(r=>r.join(',')).join('\n')],{type:'text/csv'});
  const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='chestco-growth-summary.csv';a.click();URL.revokeObjectURL(url);
 };
 return <section className="rounded-lg border border-[#9B8050]/40 bg-[#15171B] p-4 space-y-4">
  <div className="flex flex-wrap justify-between gap-3"><div><h3 className="font-editorial text-2xl text-[#E4D5B4]">Growth Intelligence</h3><p className="text-sm text-white/60">Verified Firestore records; no estimated visitor conversions.</p></div><div className="flex gap-2"><select aria-label="Growth reporting period" className="bg-[#0D0F12] text-[#D8C7A3] border border-[#9B8050]/40 p-2" value={range} onChange={e=>setRange(Number(e.target.value))}><option value={7}>7 days</option><option value={30}>30 days</option><option value={90}>90 days</option></select><button className="border border-[#9B8050]/40 px-3 text-[#D8C7A3]" onClick={()=>setRefresh(n=>n+1)}>Refresh</button><button className="border border-[#9B8050]/40 px-3 text-[#D8C7A3]" disabled={busy||!!error} onClick={exportCsv}>Export CSV</button></div></div>
  {busy&&<p role="status">Loading verified growth data…</p>}{error&&<p role="alert">{error}</p>}
  {!busy&&!error&&<><div className="grid grid-cols-2 md:grid-cols-3 gap-3">{[['Registered profiles',users.length],['New profiles',stats.registrations],['Referral claims',stats.referrals]].map(([label,value])=><div key={String(label)} className="bg-black/30 p-3"><p className="text-xs text-white/60">{label}</p><p className="text-2xl text-[#E4D5B4]">{value}</p></div>)}</div><p className="text-sm text-white/60">Top inviters (UID and claim count): {stats.leaders.length?stats.leaders.map(([uid,n])=>uid.slice(0,8)+'…: '+n).join(' · '):'No claims yet'}</p></>}
  <p className="text-xs text-white/60">DAU, WAU, MAU, retention, PWA installations, search impressions and visitor-to-registration conversion: unavailable until verified event and provider integrations supply those metrics. Referral claims require verified sign-in and immutable Firestore records, but do not independently prove unique human identity.</p>
 </section>;
}
