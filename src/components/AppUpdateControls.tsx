import React, {createContext,useCallback,useContext,useEffect,useRef,useState} from 'react';
import {RefreshCw,Download} from 'lucide-react';
import {refreshCurrentApp} from '../lib/manualAppRefresh';
import {useAdminCockpit} from './CockpitGauges';
declare const __CHESTCO_BUILD__: string;
const BUILD=__CHESTCO_BUILD__;
const ACK='chestco-app-release-ack-v1';
type Release={version:string;iconRevision:string;label:string};
type UpdateState={latest:Release|null;busy:boolean;status:string;installed:boolean;notice:boolean;different:boolean;check:()=>Promise<void>;apply:()=>Promise<void>;refresh:()=>Promise<void>;dismiss:()=>void};
const Context=createContext<UpdateState|null>(null);
const installedMode=()=>matchMedia('(display-mode: standalone)').matches||matchMedia('(display-mode: window-controls-overlay)').matches||(navigator as Navigator&{standalone?:boolean}).standalone===true;
const getAck=()=>{try{return localStorage.getItem(ACK)||'';}catch{return '';}};
const asset=(path:string)=>import.meta.env.BASE_URL+path;
async function fresh(path:string){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try{
    const response=await fetch(asset(path)+'?check='+Date.now(),{cache:'no-store',signal:controller.signal,credentials:'same-origin'});
    if(!response.ok)throw Error('Update information is currently unavailable.');
    return await response.json();
  }finally{clearTimeout(timer);}
}
export function AppUpdateProvider({children}:{children:React.ReactNode}){
  const [latest,setLatest]=useState<Release|null>(null);
  const [ack,setAck]=useState(getAck);
  const [installed,setInstalled]=useState(installedMode);
  const [dismissed,setDismissed]=useState(false);
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
  const working=useRef(false);
  const seenVersion=useRef('');
  const read=useCallback(async()=>{
    if(!navigator.onLine)throw Error('Connect to the internet to check for updates.');
    const data=await fresh('app-release.json');
    if(!data||typeof data.version!=='string'||!/^[0-9a-f]{7,40}$/i.test(data.version)||typeof data.iconRevision!=='string')throw Error('Update information is not ready yet.');
    const release:Release={version:data.version,iconRevision:data.iconRevision,label:'ChestCo. After Dark application update'};
    if(seenVersion.current!==release.version){seenVersion.current=release.version;setDismissed(false);}
    setLatest(release);
    return release;
  },[]);
  const check=useCallback(async()=>{
    if(working.current)return;
    working.current=true;setBusy(true);setStatus('Checking for updates…');
    try{
      const release=await read();
      if('serviceWorker' in navigator){const reg=await navigator.serviceWorker.getRegistration();if(reg)await reg.update();}
      setStatus(release.version===BUILD?'You have the latest application version.':'A newer application version is available.');
    }catch(e){setStatus(e instanceof Error?e.message:'Update check unavailable.');}
    finally{working.current=false;setBusy(false);}
  },[read]);
  useEffect(()=>{
    if(!import.meta.env.PROD)return;
    const refresh=()=>{setInstalled(installedMode());if(document.visibilityState==='visible'&&navigator.onLine&&!working.current)void read().catch(()=>{});};
    refresh();
    window.addEventListener('pageshow',refresh);window.addEventListener('online',refresh);
    window.addEventListener('appinstalled',refresh);document.addEventListener('visibilitychange',refresh);
    const interval=setInterval(()=>{if(installedMode())refresh();},300000);
    return ()=>{window.removeEventListener('pageshow',refresh);window.removeEventListener('online',refresh);window.removeEventListener('appinstalled',refresh);document.removeEventListener('visibilitychange',refresh);clearInterval(interval);};
  },[read]);
  const apply=useCallback(async()=>{
    if(working.current)return;
    working.current=true;setBusy(true);setStatus('Getting the latest application and icon…');
    try{
      const release=await read();
      // Get a fresh manifest; OS icons are managed independently by the platform.
      const manifest=await fresh('manifest.webmanifest');
      if(!Array.isArray(manifest?.icons)||manifest.icons.length===0)throw Error('The latest app manifest could not be verified.');
      if('serviceWorker' in navigator){
        const reg=await navigator.serviceWorker.getRegistration();
        if(reg){await reg.update();if(reg.waiting)reg.waiting.postMessage({type:'SKIP_WAITING'});}
      }
      try{localStorage.setItem(ACK,release.version);}catch{}
      setAck(release.version);
      // Refresh without removing the service worker, storage, sign-in or saved data.
      // The router already restores its saved view on reload.
      window.location.reload();
    }catch(e){setStatus(e instanceof Error?e.message:'Update could not be confirmed. Try again.');}
    finally{working.current=false;setBusy(false);}
  },[read]);
  const refresh=useCallback(async()=>{
    if(working.current)return;
    working.current=true;setBusy(true);setStatus('Refreshing application…');
    try{
      await refreshCurrentApp({
        online:navigator.onLine,
        updateServiceWorker:async()=>{
          if('serviceWorker' in navigator){
            const reg=await navigator.serviceWorker.getRegistration();
            if(reg){await reg.update();if(reg.waiting)reg.waiting.postMessage({type:'SKIP_WAITING'});}
          }
        },
        reload:()=>window.location.reload(),
      });
    }catch{setStatus('Refresh unavailable. Try again.');}
    finally{working.current=false;setBusy(false);}
  },[]);
  const different=!!latest&&latest.version!==BUILD;
  const notice=installed&&!!latest&&(different||ack!==latest.version)&&!dismissed;
  return <Context.Provider value={{latest,busy,status,installed,notice,different,check,apply,refresh,dismiss:()=>setDismissed(true)}}>{children}</Context.Provider>;
}
function useUpdate(){const value=useContext(Context);if(!value)throw Error('App update provider unavailable');return value;}
export function AppRefreshMenuItem(){
  const u=useUpdate();
  return <button type="button" disabled={u.busy} onClick={()=>void u.refresh()} className="flex items-center gap-2 min-h-[44px] w-full text-left px-3 py-2.5 text-sm text-[#D8C7A3] hover:bg-[#9B8050]/15 rounded disabled:opacity-50">
    <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true"/>
    {u.busy&&u.status==='Refreshing application…'?'Refreshing App…':'Refresh App'}
  </button>;
}
export function AppUpdateNotice(){
  const u=useUpdate();if(!u.notice)return null;
  return <section aria-label="Application update" className="border-b border-[#9B8050]/40 bg-[#15171B] px-4 py-3 text-[#E5E5E5]">
    <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 flex-1">
        <h2 className="text-sm font-semibold text-[#D8C7A3]">{u.different?'App update available':'Your app has a new release'}</h2>
        <p className="text-xs text-[#E5E5E5]/75 mt-1">Refresh the application and request the latest app icon. Saved data stays in place. Home-screen icon updates are managed by your device.</p>
        {u.status&&<p role="status" className="text-xs text-[#D8C7A3] mt-1">{u.status}</p>}
      </div>
      <button type="button" disabled={u.busy} onClick={()=>void u.apply()} className="min-h-[44px] px-4 bg-[#8B0000] hover:bg-[#B32632] text-xs font-semibold rounded-sm disabled:opacity-50 flex items-center gap-2"><Download className="w-4 h-4"/>Update Now</button>
      <button type="button" disabled={u.busy} onClick={u.dismiss} className="min-h-[44px] text-xs text-[#D8C7A3] px-2">Later</button>
    </div>
  </section>;
}
export function AppUpdatePanel(){
  const u=useUpdate();
  const cockpit=useAdminCockpit();
  if(cockpit){
    return <section aria-label="App updates" className="relative overflow-hidden p-4 sm:p-5 bg-gradient-to-br from-[#0B151F] via-[#080F17] to-[#05090E] border border-[#1E3B4D] rounded-sm space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#163142] pb-3">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#34D8F8]">Firmware &amp; Release Channel</p>
          <h3 className="font-editorial text-2xl text-[#EAF7FF] mt-0.5">App updates</h3>
        </div>
        <div className="px-2.5 py-1 bg-[#04080D] border border-[#1A394C] rounded-[2px] font-mono text-[11px] tabular-nums text-[#6EE7FF]">
          BUILD · {BUILD.slice(0,8).toUpperCase()}
        </div>
      </div>
      <p className="text-xs font-mono text-[#8FB1C6] leading-relaxed">Current version {BUILD.slice(0,8)}. Check for new application files without reinstalling. Your phone or computer decides when the home-screen icon changes.</p>
      {u.status&&<p role="status" className="text-xs font-mono text-[#2EF2A8] bg-[#04120E] border border-[#1F5E48] px-3 py-2 rounded-[2px]">{u.status}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={u.busy} onClick={()=>void u.check()} className="min-h-[42px] bg-[#04080D] hover:bg-[#0D2130] border border-[#25546D] hover:border-[#34D8F8] px-4 font-mono text-xs uppercase tracking-wider text-[#7CEBFF] rounded-[2px] flex items-center gap-2 disabled:opacity-50 cursor-pointer transition-colors"><RefreshCw className={`w-4 h-4 ${u.busy?'animate-spin':''}`}/>Check for Updates</button>
        <button type="button" disabled={u.busy} onClick={()=>void u.apply()} className="min-h-[42px] bg-[#0B2A38] hover:bg-[#103D52] border border-[#34D8F8] px-4 font-mono text-xs uppercase tracking-wider text-[#EAF7FF] rounded-[2px] disabled:opacity-50 cursor-pointer transition-colors">{u.different?'Update Now':'Refresh App & Icon'}</button>
      </div>
    </section>;
  }
  return <section aria-label="App updates" className="p-4 sm:p-5 bg-[#15171B] border border-[#9B8050]/25 rounded-sm space-y-3">
    <h3 className="font-editorial text-xl text-[#D8C7A3]">App updates</h3>
    <p className="text-xs text-[#E5E5E5]/65">Current version {BUILD.slice(0,8)}. Check for new application files without reinstalling. Your phone or computer decides when the home-screen icon changes.</p>
    {u.status&&<p role="status" className="text-xs text-[#D8C7A3]">{u.status}</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={u.busy} onClick={()=>void u.check()} className="min-h-[44px] border border-[#9B8050]/40 px-4 text-xs text-[#D8C7A3] flex items-center gap-2 disabled:opacity-50"><RefreshCw className="w-4 h-4"/>Check for Updates</button>
      <button type="button" disabled={u.busy} onClick={()=>void u.apply()} className="min-h-[44px] bg-[#8B0000] px-4 text-xs text-white disabled:opacity-50">{u.different?'Update Now':'Refresh App & Icon'}</button>
    </div>
  </section>;
}
