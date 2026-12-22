import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { BarChart3, ExternalLink, Eye, EyeOff, History, Power, Radio, RefreshCw, Search, Shield, Video, X } from 'lucide-react';
import { workerApiUrl } from '../lib/assets';

type Camera = {id:string;place:string;name:string;region:string;provider:string;source:string;embed:string;providerNote:string;verifiedAt?:string};
const CAMERAS: Camera[] = [
  {
    "id": "CAM-13",
    "place": "Beaver Creek",
    "name": "Reservoir Lower Staff",
    "region": "Chester County, PA",
    "provider": "OpenCCTV / USGS",
    "source": "https://www.opencctv.org/cameras/united-states/pennsylvania/beaver-creek-reservoir-lower-staff-409592",
    "embed": "https://opencctv.org/embed/409592",
    "providerNote": "Provider reported unavailable; playback unverified"
  },
  {
    "id": "CAM-14",
    "place": "Lake City",
    "name": "Lake City — Woodland Garden",
    "region": "Erie County, PA",
    "provider": "CouchTourist",
    "source": "https://couchtourist.com/cams/united-states/pennsylvania/lake-city-garden-pennsylvania/",
    "embed": "https://couchtourist.com/embed/cam/81275/",
    "providerNote": "Current playback unverified"
  },
  {
    "id": "CAM-15",
    "place": "West Chester",
    "name": "Historic Chester County Courthouse",
    "region": "Chester County, PA",
    "provider": "FOX 29 / WetMet",
    "source": "https://www.fox29.com/west-chester-webcam",
    "embed": "https://api.wetmet.net/widgets/stream/frame.php?uid=03c793d2cc56746d5a7f622d90f6a4c9",
    "providerNote": "Current playback unverified"
  },
  {
    "id": "CAM-11",
    "place": "North East",
    "name": "Freeport Beach — Lake Erie",
    "region": "Erie County, PA",
    "provider": "CouchTourist",
    "source": "https://couchtourist.com/cams/united-states/pennsylvania/freeport-beach-north-east/",
    "embed": "https://couchtourist.com/embed/cam/79073/",
    "providerNote": "Current playback unverified"
  },
  {
    "id": "CAM-01",
    "place": "Jim Thorpe",
    "name": "Historic Railroad Station",
    "region": "Carbon County, PA",
    "provider": "Pocono Mountains Visitors Bureau / WMVision",
    "source": "https://www.poconomountains.com/listing/jim-thorpe-visitors-center/11009/",
    "embed": "https://api.wetmet.net/widgets/stream/frame.php?uid=332cbf7de134369d6f773f3af9f7b365",
    "providerNote": "Nighttime playback previously verified",
    "verifiedAt": "2026-12-20"
  },
  {
    "id": "CAM-02",
    "place": "Benezette",
    "name": "PA Elk Country Visitor Center - 1",
    "region": "Elk County, PA",
    "provider": "Watch This Cam",
    "source": "https://www.watchthiscam.com/cam/pa-elk-country-visitor-center-1",
    "embed": "https://www.watchthiscam.com/embed/pa-elk-country-visitor-center-1",
    "providerNote": "Current playback unverified"
  },
  {
    "id": "CAM-03",
    "place": "Gettysburg",
    "name": "Bird Feeder & Wildlife - Gettysburg, PA",
    "region": "Adams County, PA",
    "provider": "Watch This Cam",
    "source": "https://www.watchthiscam.com/cam/bird-feeder-wildlife-gettysburg-pa",
    "embed": "https://www.watchthiscam.com/embed/bird-feeder-wildlife-gettysburg-pa",
    "providerNote": "Current playback unverified"
  },
  {
    "id": "CAM-04",
    "place": "Sapsucker Woods",
    "name": "Cornell Lab FeederWatch Cam",
    "region": "New York, USA",
    "provider": "Watch This Cam",
    "source": "https://www.watchthiscam.com/cam/cornell-lab-feederwatch-cam-sapsucker-wo",
    "embed": "https://www.watchthiscam.com/embed/cornell-lab-feederwatch-cam-sapsucker-wo",
    "providerNote": "Current playback unverified"
  },
  {
    "id": "CAM-05",
    "place": "Altoona",
    "name": "Horseshoe Curve, Altoona: trains",
    "region": "Blair County, PA",
    "provider": "Watch This Cam",
    "source": "https://www.watchthiscam.com/cam/horseshoe-curve-altoona-trains",
    "embed": "https://www.watchthiscam.com/embed/horseshoe-curve-altoona-trains",
    "providerNote": "Current playback unverified"
  },
  {
    "id": "CAM-06",
    "place": "Tafton",
    "name": "Lake Wallenpaupack",
    "region": "Pike County, PA",
    "provider": "CouchTourist",
    "source": "https://couchtourist.com/cams/united-states/pennsylvania/tafton-lake-wallenpaupack-pennsylvania/",
    "embed": "https://couchtourist.com/embed/cam/9278/",
    "providerNote": "Current playback unverified"
  },
  {
    "id": "CAM-07",
    "place": "Honesdale",
    "name": "Historic Hillside & Town Panorama",
    "region": "Wayne County, PA",
    "provider": "Pocono Mountains Visitors Bureau / WMVision",
    "source": "https://www.poconomountains.com/plan-your-vacation/explore-our-area/honesdale/",
    "embed": "https://api.wetmet.net/widgets/stream/frame.php?uid=38ff18533a334ea42efef3bc9eddf574",
    "providerNote": "Nighttime playback previously verified",
    "verifiedAt": "2026-12-20"
  },
  {
    "id": "CAM-08",
    "place": "Lake Arthur",
    "name": "Osprey Nest & Lake",
    "region": "Butler County, PA",
    "provider": "CouchTourist",
    "source": "https://couchtourist.com/cams/united-states/pennsylvania/lake-arthur-osprey-nest/",
    "embed": "https://couchtourist.com/embed/cam/89780/",
    "providerNote": "Current playback unverified"
  },
  {
    "id": "CAM-09",
    "place": "Long Level",
    "name": "Susquehanna River Marina",
    "region": "York County, PA",
    "provider": "CouchTourist",
    "source": "https://couchtourist.com/cams/united-states/pennsylvania/long-level-marina-loading-area-wrightsville/",
    "embed": "https://couchtourist.com/embed/cam/4171/",
    "providerNote": "Current playback unverified"
  },
  {
    "id": "CAM-10",
    "place": "Blue Mountain",
    "name": "Mountain & Sky",
    "region": "Pennsylvania",
    "provider": "Watch This Cam / WetMet",
    "source": "https://www.watchthiscam.com/cam/blue-mountain-pennsylvania",
    "embed": "https://www.watchthiscam.com/embed/blue-mountain-pennsylvania",
    "providerNote": "Current playback unverified"
  },
  {
    "id": "CAM-12",
    "place": "Eastern Backwoods",
    "name": "Deer and Wildlife in the Backwoods",
    "region": "USA — exact location unconfirmed",
    "provider": "Watch This Cam",
    "source": "https://www.watchthiscam.com/cam/deer-and-wildlife-in-the-backwoods",
    "embed": "https://www.watchthiscam.com/embed/deer-and-wildlife-in-the-backwoods",
    "providerNote": "Current playback unverified"
  }
];
type Control = {blackout:boolean;disabled:string[];updated:number;journalRecorded?:boolean};
type Action = 'suspend-all'|'restore-all'|'suspend-camera'|'restore-camera';
type Row = {event:string;dimension:string;count:number;total:number};
type HistoryRow = {revision:number;at:number;action:Action;cameraId:string|null;blackout:number;disabledMask:number};
type Report = {range:string;updated:number;rows:Row[];hourly:{hour:number;count:number}[];journal:HistoryRow[]};
const ranges = {'24h':'Last 24 hours','7d':'Last 7 days','30d':'Last 30 days','90d':'Last 90 days'};
const validState = (s:any):s is Control => !!s && typeof s.blackout==='boolean' && Number.isSafeInteger(s.updated) && s.updated>=0 && Array.isArray(s.disabled) && s.disabled.every((id:unknown)=>typeof id==='string' && /^CAM-(0[1-9]|1[0-5])$/.test(id));
const actions: Record<Action,string> = {'suspend-all':'Master blackout','restore-all':'Restore all','suspend-camera':'Camera suspended','restore-camera':'Camera restored'};
const num = (n:number) => n.toLocaleString();
const time = (n:number) => n ? new Date(n).toLocaleString() : 'No change recorded';
const panel = 'rounded-sm border border-[#9B8050]/25 bg-[#15171B]';
const button = 'inline-flex min-h-[42px] items-center justify-center gap-2 rounded-sm border border-[#9B8050]/35 px-3 py-2 text-xs font-medium text-[#E8D9B9] hover:bg-[#9B8050]/15 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D8C7A3] transition-colors';
async function request(user:User,path:string,action?:Action,cameraId?:string,signal?:AbortSignal){
  const token=await user.getIdToken();
  const response=await fetch(workerApiUrl(path),{method:action?'POST':'GET',cache:'no-store',signal,headers:{Authorization:'Bearer '+token,...(action?{'Content-Type':'application/json'}:{})},...(action?{body:JSON.stringify({action,...(cameraId?{cameraId}:{})})}:{})});
  if(!response.ok){
    const body=await response.json().catch(()=>({})) as {error?:string};
    if(response.status===403)throw Error(body?.error||'Administrator authorization required (HTTP 403). Sign in with an authorized admin account.');
    if(response.status===401)throw Error('Session could not be verified (HTTP 401). Sign out and sign in again.');
    if(response.status===429)throw Error('Rate limit reached (HTTP 429). Wait a moment and retry.');
    if(response.status===503)throw Error('Broadcast control reporting is not configured on the Worker (HTTP 503).');
    throw Error(body?.error||'Broadcast control service returned HTTP '+response.status+'. Try refreshing.');
  }
  return response.json();
}
function Stat({label,value,detail}:{label:string;value:string|number;detail?:string}){
  return <div className="bg-[#0F1115] border-l-2 border-[#9B8050]/45 p-4 min-w-0"><p className="text-[11px] uppercase tracking-wider text-[#B7A27B]">{label}</p><p className="mt-1 text-2xl sm:text-3xl font-mono text-[#F0E4CC] break-words tabular-nums">{value}</p>{detail&&<p className="mt-1 text-xs text-white/55">{detail}</p>}</div>;
}
export function BroadcastCommandCenter({user}:{user:User}){
  const [state,setState]=useState<Control|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[stale,setStale]=useState(false);
  const [synced,setSynced]=useState(0),[relay,setRelay]=useState(false),[preview,setPreview]=useState<string|null>(null);
  const [query,setQuery]=useState(''),[filter,setFilter]=useState('all'),[sort,setSort]=useState('id');
  const [range,setRange]=useState<keyof typeof ranges>('7d'),[report,setReport]=useState<Report|null>(null),[reportError,setReportError]=useState(''),[reportRefresh,setReportRefresh]=useState(0);
  const busyRef=useRef(false), revision=useRef(-1), active=useRef(true), authenticated=useRef(false), controllerRef=useRef<AbortController|null>(null);
  function receive(s:Control){
    if(s.updated<revision.current)return;
    revision.current=s.updated;setState(s);setSynced(Date.now());setStale(false);
  }
  async function control(action?:Action,cameraId?:string){
    if(busyRef.current||action&&!authenticated.current)return;
    busyRef.current=true;setBusy(true);setError('');if(action)setNotice('');
    const controller=new AbortController();controllerRef.current=controller;
    const timeout=setTimeout(()=>controller.abort(),15000);
    try{
      const data=await request(user,'/api/visitor-intelligence?broadcast=1&admin=1',action,cameraId,controller.signal);
      if(!validState(data))throw Error('Invalid broadcast status response.');
      if(!active.current||controller.signal.aborted)return;
      authenticated.current=true;receive(data);
      if(action){setNotice(data.journalRecorded===false?'Control saved; history entry unavailable.':'Control saved and confirmed.');setReportRefresh(x=>x+1);}
    }catch(e){
      if(active.current&&controllerRef.current===controller){
        const msg=e instanceof Error&&e.name==='AbortError'?'Broadcast control request timed out.':e instanceof Error?e.message:'Control could not be confirmed.';
        const isAuthFail=/401|403|authorization|Session/i.test(msg);
        if(isAuthFail){
          // Revoke write access and clear state only when authorization fails.
          authenticated.current=false;setState(null);setStale(false);
        }else if(authenticated.current){
          // Preserve last confirmed state across transient network/poll blips so the kill switch stays usable.
          setStale(true);
        }
        setError(msg);
      }
    }
    finally{clearTimeout(timeout);if(controllerRef.current===controller){busyRef.current=false;controllerRef.current=null;if(active.current)setBusy(false);}}
  }
  useEffect(()=>{
    active.current=true;revision.current=-1;authenticated.current=false;setState(null);setStale(false);void control();
    const poll=setInterval(()=>{if(!document.hidden)void control();},30000);
    let socket:WebSocket|null=null, timer:ReturnType<typeof setTimeout>,deadline:ReturnType<typeof setTimeout>, cancelled=false;
    function connect(){
      if(cancelled)return;
      try{
        const ws=new WebSocket('wss://chestco-broadcast-relay.zillaswheelsndeals.workers.dev/broadcast');socket=ws;
        deadline=setTimeout(()=>ws.close(),7000);
        ws.onmessage=e=>{try{const s=JSON.parse(e.data);if(!validState(s))throw Error('Invalid relay');clearTimeout(deadline);if(cancelled)return;setRelay(true);if(authenticated.current)receive(s);}catch{ws.close();}};
        ws.onerror=()=>ws.close();
        ws.onclose=()=>{clearTimeout(deadline);if(cancelled)return;setRelay(false);timer=setTimeout(connect,10000);};
      }catch{timer=setTimeout(connect,10000);}
    }
    connect();
    return ()=>{active.current=false;authenticated.current=false;controllerRef.current?.abort();controllerRef.current=null;busyRef.current=false;cancelled=true;clearInterval(poll);clearTimeout(timer);clearTimeout(deadline);socket?.close();};
  },[user]);
  useEffect(()=>{
    const controller=new AbortController();let alive=true;setReport(null);setReportError('');
    const timeout=setTimeout(()=>controller.abort(),15000);
    void request(user,'/api/visitor-intelligence/summary?cameras=1&range='+range,undefined,undefined,controller.signal).then((r:Report)=>{
      if(r.range!==range||!Array.isArray(r.rows)||!Array.isArray(r.hourly)||!Array.isArray(r.journal))throw Error('Camera analytics not available.');
      if(alive)setReport(r);
    }).catch(e=>{if(alive)setReportError(e instanceof Error?e.message:'Analytics unavailable.');}).finally(()=>clearTimeout(timeout));
    return ()=>{alive=false;clearTimeout(timeout);controller.abort();};
  },[user,range,reportRefresh]);
  const metric=(event:string,id?:string,total=false)=>report?.rows.filter(r=>r.event===event&&(!id||r.dimension===id)).reduce((n,r)=>n+Number(total?r.total:r.count),0)??0;
  const display=(event:string,id?:string)=>report?num(metric(event,id)):'—';
  const minutes=(id?:string)=>report?num(Math.round(metric('camera_seconds',id,true)/60)):'—';
  const enabled=state?(state.blackout?0:CAMERAS.length-state.disabled.length):null;
  const selected=CAMERAS.find(c=>c.id===preview);
  const activePreview=selected&&state&&!state.blackout&&!state.disabled.includes(selected.id);
  const cameras=useMemo(()=>CAMERAS.filter(c=>{
    const blocked=!!state&&(state.blackout||state.disabled.includes(c.id));
    return (filter==='all'||filter==='visible'&&state&&!blocked||filter==='suspended'&&blocked||filter==='unverified'&&!c.verifiedAt)&&[c.id,c.place,c.name,c.region,c.provider].join(' ').toLowerCase().includes(query.toLowerCase().trim());
  }).sort((a,b)=>sort==='popular'?metric('camera_select',b.id)-metric('camera_select',a.id)||a.id.localeCompare(b.id):sort==='name'?a.place.localeCompare(b.place):a.id.localeCompare(b.id)),[state,query,filter,sort,report]);
  const ranked=[...CAMERAS].sort((a,b)=>metric('camera_select',b.id)-metric('camera_select',a.id));
  const top=report&&metric('camera_select')>0?ranked[0].place:report?'No selections yet':'—';
  const hourly=Array.from({length:24},(_,hour)=>report?.hourly.find(h=>Number(h.hour)===hour)?.count||0);
  const maxHour=Math.max(1,...hourly);
  return <section aria-label="Broadcast Control Center" className="space-y-5 text-[#E5E5E5]">
    <header className={panel+' overflow-hidden'}><div className="bg-gradient-to-br from-[#25241F] via-[#17191D] to-[#101214] p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0"><div className="flex items-center gap-2 text-xs font-mono tracking-[.2em] text-[#C0A36A]"><Radio size={15}/> FIELD SURVEILLANCE STATION</div><h3 className="mt-2 font-editorial text-3xl sm:text-4xl text-[#E4D5B4]">Broadcast Command Center</h3><p className="mt-2 max-w-2xl text-sm text-white/65">Control the public video cover, monitor camera engagement and review confirmed broadcast changes. Original livestreams stay untouched.</p></div>
      <button className={button} disabled={busy} onClick={()=>{void control();setReportRefresh(x=>x+1);}}><RefreshCw size={16}/> Sync status</button></div>
      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-mono" role="status">
        <span className={'inline-flex items-center gap-2 '+(state&&!state.blackout&&!stale?'text-[#8FB996]':state&&state.blackout?'text-[#D8707A]':'text-[#E6C07B]')}>
          <span className="h-2 w-2 bg-current inline-block" aria-hidden="true"/>
          {!state?'Control status unknown':stale?'Showing last confirmed state (reconnecting)':state.blackout?'MASTER BLACKOUT ACTIVE':'Public controls verified'}
        </span>
        <span className="text-white/60">{relay?'Realtime relay active':'HTTP sync · relay reconnecting'}</span>
        <span className="text-white/45 tabular-nums">Last confirmed: {synced?time(synced):'—'}</span>
      </div>
    </div><div className="grid gap-3 border-t border-[#9B8050]/20 p-4 sm:grid-cols-2 sm:p-5 bg-[#101214]">
      <button disabled={!state||busy||state.blackout} onClick={()=>void control('suspend-all')} className="min-h-[76px] rounded-sm border border-[#B32632]/70 bg-[#5E1016]/75 p-4 text-left text-[#F7ECEC] hover:bg-[#8B0000] disabled:opacity-40 transition-colors cursor-pointer"><span className="flex items-center gap-3 text-base sm:text-lg font-medium tracking-wider"><Power size={22}/> MASTER KILL SWITCH</span><span className="mt-1 block text-xs text-[#F2D5D8]/80">Cover every public camera overlay immediately</span></button>
      <button disabled={!state||busy||(!state.blackout&&!state.disabled.length)} onClick={()=>void control('restore-all')} className="min-h-[76px] rounded-sm border border-[#9B8050]/50 bg-[#1B1D19] p-4 text-left text-[#E4D5B4] hover:bg-[#9B8050]/20 disabled:opacity-40 transition-colors cursor-pointer"><span className="flex items-center gap-3 text-base sm:text-lg font-medium tracking-wider"><Shield size={22} className="text-[#8FB996]"/> RESTORE ALL</span><span className="mt-1 block text-xs text-[#D8C7A3]/75">Clear master and individual blackouts</span></button>
      {state?.blackout&&<p className="text-xs text-[#E8A5AC] sm:col-span-2">Master blackout overrides every individual camera control until restored.</p>}
      {error&&<p role="alert" className="text-sm text-[#E8A5AC] sm:col-span-2">{error}{stale?' Using last confirmed status until sync resumes.':' Refresh before acting.'}</p>}
      {notice&&<p role="status" className="text-sm text-[#D8C7A3] sm:col-span-2">{notice}</p>}
    </div></header>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Stat label="Configured cameras" value={CAMERAS.length}/><Stat label="Uncovered" value={enabled??'—'} detail="Public visibility setting"/><Stat label="Covered" value={enabled===null?'—':CAMERAS.length-enabled}/><Stat label="Individual blackouts" value={state?.disabled.length??'—'}/></div>
    <div className={panel+' p-4 sm:p-5'}><div className="flex flex-wrap items-center justify-between gap-2"><h4 className="flex items-center gap-2 font-editorial text-xl text-[#D8C7A3]"><Video size={20}/> Camera directory</h4><p className="text-xs text-white/55 tabular-nums">Last control change: {state?time(state.updated):'—'}</p></div>
      <div className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]"><label className="flex min-h-[42px] items-center gap-2 rounded-sm border border-[#9B8050]/30 bg-[#0C0E12] px-3"><Search size={15} className="shrink-0 text-[#B7A27B]"/><input aria-label="Search cameras" className="min-w-0 w-full bg-transparent text-xs outline-none" placeholder="Search camera, place or provider" value={query} onChange={e=>setQuery(e.target.value)}/></label><select aria-label="Filter cameras" value={filter} onChange={e=>setFilter(e.target.value)} className="min-h-[42px] rounded-sm border border-[#9B8050]/30 bg-[#0C0E12] px-3 text-xs"><option value="all">All cameras</option><option value="visible">Uncovered</option><option value="suspended">Covered</option><option value="unverified">Playback unverified</option></select><select aria-label="Sort cameras" value={sort} onChange={e=>setSort(e.target.value)} className="min-h-[42px] rounded-sm border border-[#9B8050]/30 bg-[#0C0E12] px-3 text-xs"><option value="id">Camera ID</option><option value="name">Location</option><option value="popular">Most selected</option></select></div>
      {selected&&<div className="mt-4 overflow-hidden rounded-sm border border-[#9B8050]/35 bg-black"><div className="flex items-center justify-between gap-3 border-b border-white/10 p-3"><div><p className="font-mono text-xs text-[#B7A27B]">{selected.id} · PREVIEW</p><p className="text-sm text-white">{selected.place}</p></div><button className={button} onClick={()=>setPreview(null)}><X size={15}/> Close</button></div>{activePreview?<iframe key={selected.id} src={selected.embed} title={selected.place+' provider preview'} className="aspect-video w-full border-0" allow="autoplay; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin"/>:<div className="flex aspect-video items-center justify-center text-[#D8C7A3]">BROADCAST SUSPENDED</div>}<p className="p-3 text-xs text-white/60">On-demand provider preview. Player loading does not prove live playback.</p></div>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{cameras.map(c=>{const individual=!!state?.disabled.includes(c.id),blocked=!!state&&(state.blackout||individual);return <article key={c.id} className={'min-w-0 rounded-sm border bg-[#0F1115] p-4 '+(blocked?'border-[#B32632]/40':'border-white/10')}>
        <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-mono text-xs tracking-widest text-[#C0A36A]">{c.id}</span><span className={'inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider '+(!state?'text-[#E6C07B]':blocked?'text-[#D8707A]':'text-[#8FB996]')}><span className="h-1.5 w-1.5 bg-current" aria-hidden="true"/>{!state?'Unknown':state.blackout?'Master covered':individual?'Covered':'Uncovered'}</span></div>
        <h5 className="mt-2.5 text-lg font-editorial text-[#E4D5B4]">{c.place}</h5><p className="min-h-[38px] text-xs text-white/75">{c.name}</p><p className="mt-1 text-[11px] text-white/50">{c.region} · {c.provider}</p>
        <p className="mt-3 pt-2 border-t border-white/8 text-[11px] text-white/60">{c.providerNote}{c.verifiedAt&&<span className="block text-white/45">Last verified: {c.verifiedAt}</span>}</p>
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-white/55 tabular-nums"><span>Selections <strong className="block text-base font-mono text-[#D8C7A3]">{display('camera_select',c.id)}</strong></span><span>Est. minutes <strong className="block text-base font-mono text-[#D8C7A3]">{minutes(c.id)}</strong></span><span>Retries <strong className="font-mono text-[#D8C7A3]">{display('camera_retry',c.id)}</strong></span><span>Stops <strong className="font-mono text-[#D8C7A3]">{display('camera_stop',c.id)}</strong></span><span>Source clicks <strong className="font-mono text-[#D8C7A3]">{display('camera_source',c.id)}</strong></span></div>
        <div className="mt-4 grid grid-cols-2 gap-2"><button aria-label={(individual?'Restore ':'Blackout ')+c.id} disabled={!state||busy} className={button+' '+(individual?'border-[#8FB996]/45 text-[#8FB996]':'border-[#B32632]/45 text-[#E8A5AC]')} onClick={()=>void control(individual?'restore-camera':'suspend-camera',c.id)}>{individual?<Eye size={14}/>:<EyeOff size={14}/>} {individual?'Restore':'Blackout'}</button><button className={button} disabled={!state||blocked} onClick={()=>setPreview(preview===c.id?null:c.id)}><Video size={14}/> Preview</button></div><a href={c.source} target="_blank" rel="noopener noreferrer" className="mt-3 flex min-h-[28px] items-center gap-1.5 text-xs text-[#C0A36A] hover:underline"><ExternalLink size={13}/> Open provider source</a>
      </article>;})}</div>{!cameras.length&&<p className="py-8 text-center text-sm text-white/60">No matching cameras.</p>}
    </div>
    <section className={panel+' p-4 sm:p-5'} aria-label="Camera engagement"><div className="flex flex-wrap items-center justify-between gap-3"><h4 className="flex items-center gap-2 font-editorial text-xl text-[#D8C7A3]"><BarChart3 size={20}/> Broadcast Intelligence</h4><select aria-label="Analytics reporting period" className="min-h-[44px] rounded-md border border-[#9B8050]/35 bg-[#101214] px-3 text-sm" value={range} onChange={e=>setRange(e.target.value as keyof typeof ranges)}>{Object.entries(ranges).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>
    <p className="mt-2 text-xs text-white/60">{report?'Updated '+time(report.updated):reportError||'Loading aggregate metrics…'} · Camera-specific metrics begin with this release.</p>
    <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-3"><Stat label="Station visits" value={display('live_cameras')}/><Stat label="Camera selections" value={display('camera_select')}/><Stat label="Estimated viewing minutes" value={minutes()}/><Stat label="Most selected camera" value={top}/><Stat label="Feed retries" value={display('camera_retry')}/><Stat label="Source clicks / stops" value={report?display('camera_source')+' / '+display('camera_stop'):'—'}/></div>
    <div className="mt-5 grid gap-4 lg:grid-cols-2"><div className="rounded-lg border border-white/10 p-4"><h5 className="text-sm text-[#D8C7A3]">Selections by hour (UTC)</h5><div className="mt-3 flex h-24 items-end gap-1" aria-label="Selections by UTC hour">{hourly.map((v,i)=><div key={i} title={String(i).padStart(2,'0')+':00 UTC: '+(report?v:'Unavailable')} className="min-w-0 flex-1 rounded-t-sm bg-[#B39660]" style={{height:report?Math.max(2,v/maxHour*100)+'%':'2%'}}/>)}</div><div className="mt-1 flex justify-between text-[10px] text-white/55"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>23:00</span></div></div><div className="rounded-lg border border-white/10 p-4"><h5 className="text-sm text-[#D8C7A3]">Station visits by device</h5>{['phone','tablet','desktop','unknown'].map(d=><div key={d} className="mt-2 flex justify-between text-sm capitalize text-white/70"><span>{d}</span><span className="font-mono text-[#D8C7A3]">{display('camera_device',d)}</span></div>)}</div></div>
    <p className="mt-3 text-xs leading-relaxed text-white/60">Selections are camera-button clicks, not unique viewers. Viewing minutes estimate time a selected, uncovered player is in a foreground tab; third-party playback cannot be verified automatically. Anonymous aggregate events respect existing privacy settings; device classifications are approximate.</p></section>
    <section className={panel+' p-4 sm:p-5'} aria-label="Broadcast control history"><h4 className="flex items-center gap-2 font-editorial text-xl text-[#D8C7A3]"><History size={20}/> Control history</h4><p className="mt-2 text-xs text-white/60">Latest 50 successfully recorded changes, independent of the analytics range. History begins with this release.</p>{!report?<p className="mt-4 text-sm text-white/60">{reportError?'History unavailable.':'Loading…'}</p>:!report.journal.length?<p className="mt-4 text-sm text-white/60">No recorded control changes yet.</p>:<div className="mt-3 divide-y divide-white/10">{report.journal.map(h=><div key={h.revision} className="flex flex-wrap items-center justify-between gap-2 py-3"><div><p className="text-sm text-[#E4D5B4]">{actions[h.action]||h.action} {h.cameraId&&'· '+h.cameraId}</p><p className="text-xs text-white/55">{time(h.at)}</p></div><span className="text-xs text-white/65">{h.blackout?'Master covered':(CAMERAS.length-CAMERAS.filter((_,i)=>h.disabledMask & (1<<i)).length)+' uncovered'}</span></div>)}</div>}
    </section>
  </section>;
}

