import React, {createContext,useCallback,useContext,useEffect,useRef,useState} from 'react';
import {RefreshCw,Download} from 'lucide-react';
import {refreshCurrentApp} from '../lib/manualAppRefresh';
import {useAdminCockpit} from './CockpitGauges';
declare const __CHESTCO_BUILD__: string;
declare const __CHESTCO_BUILD_ID__: string;
const BUILD=__CHESTCO_BUILD__;
const BUILD_ID=typeof __CHESTCO_BUILD_ID__==='string'?__CHESTCO_BUILD_ID__:__CHESTCO_BUILD__;
const ACK='chestco-app-release-ack-v1';
const AUTO_APPLIED_KEY='chestco-app-auto-applied-v1';
type Release={version:string;buildId:string;iconRevision:string;label:string};
type UpdateState={latest:Release|null;busy:boolean;status:string;installed:boolean;notice:boolean;different:boolean;check:()=>Promise<void>;apply:()=>Promise<void>;refresh:()=>Promise<void>;dismiss:()=>void};
const Context=createContext<UpdateState|null>(null);
const installedMode=()=>matchMedia('(display-mode: standalone)').matches||matchMedia('(display-mode: window-controls-overlay)').matches||(navigator as Navigator&{standalone?:boolean}).standalone===true;
const getAck=()=>{try{return localStorage.getItem(ACK)||'';}catch{return '';}};
const asset=(path:string)=>import.meta.env.BASE_URL+path;

function releaseFingerprint(release: Release): string {
  return release.buildId || release.version;
}

function isReleaseNewer(release: Release): boolean {
  if (release.buildId && BUILD_ID && release.buildId !== BUILD_ID) return true;
  if (release.version && BUILD && release.version !== BUILD) return true;
  return false;
}

async function fresh(path:string){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try{
    const bust=`check=${Date.now()}&r=${Math.random().toString(36).slice(2,7)}`;
    const response=await fetch(asset(path)+'?'+bust,{
      cache:'no-store',
      signal:controller.signal,
      credentials:'same-origin',
      headers:{'Cache-Control':'no-cache, no-store',Pragma:'no-cache'},
    });
    if(!response.ok)throw Error('Update information is currently unavailable.');
    return await response.json();
  }finally{clearTimeout(timer);}
}

/**
 * Compares the live server's index.html entry JS bundle filename against the currently
 * executing document's module script src. Catches updates even if app-release.json was
 * transiently cached by an upstream CDN or proxy.
 */
async function detectLiveHtmlBundleMismatch(): Promise<boolean> {
  if (!import.meta.env.PROD || !navigator.onLine) return false;
  const currentScript = Array.from(document.querySelectorAll('script[type="module"][src]'))
    .map((el) => el.getAttribute('src') || '')
    .find((src) => /\/assets\/index-[^/?#]+\.js/i.test(src));
  if (!currentScript) return false;
  const currentBundle = currentScript.match(/index-[^/?#]+\.js/i)?.[0] || '';
  if (!currentBundle) return false;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}?_check=${Date.now()}`, {
      cache: 'no-store',
      signal: controller.signal,
      credentials: 'same-origin',
      headers: { 'Cache-Control': 'no-cache, no-store', Pragma: 'no-cache' },
    });
    if (!res.ok) return false;
    const html = await res.text();
    const liveMatch = html.match(/index-[^"'\s/?#<>]+\.js/i)?.[0] || '';
    return Boolean(liveMatch && liveMatch !== currentBundle);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Forces iOS Safari & iOS Home-Screen PWAs to bypass WebKit's memory/disk HTML cache
 * and fetch the newly deployed index.html + JS bundles immediately.
 */
function forceFreshNavigation(): void {
  if (!navigator.onLine) {
    window.location.reload();
    return;
  }
  try {
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set('_u', Date.now().toString(36));
    window.location.replace(nextUrl.toString());
  } catch {
    window.location.reload();
  }
}

/**
 * Checks the Service Worker registration (upgrading updateViaCache to 'none' for older iOS
 * installs per W3C spec) and returns true if a newer worker is waiting or installing.
 */
async function probeServiceWorkerUpdate(): Promise<boolean> {
  if (!('serviceWorker' in navigator)) return false;
  try {
    const swUrl = `${import.meta.env.BASE_URL}sw.js`;
    const reg =
      (await navigator.serviceWorker
        .register(swUrl, { scope: import.meta.env.BASE_URL, updateViaCache: 'none' })
        .catch(() => undefined)) || (await navigator.serviceWorker.getRegistration());
    if (!reg) return false;
    if (reg.waiting || reg.installing) return true;
    await reg.update();
    return Boolean(reg.waiting || reg.installing);
  } catch {
    return false;
  }
}

async function activateLatestServiceWorker(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  const swUrl = `${import.meta.env.BASE_URL}sw.js`;

  // Re-registering with updateViaCache:'none' upgrades older iOS installs in-place
  // and forces a fresh sw.js byte comparison without deleting offline audio caches.
  const reg =
    (await navigator.serviceWorker
      .register(swUrl, { scope: import.meta.env.BASE_URL, updateViaCache: 'none' })
      .catch(() => undefined)) || (await navigator.serviceWorker.getRegistration());
  if (!reg) return;

  const waitForControl = new Promise<void>((resolve) => {
    const onChange = () => {
      navigator.serviceWorker.removeEventListener('controllerchange', onChange);
      resolve();
    };
    navigator.serviceWorker.addEventListener('controllerchange', onChange);
    window.setTimeout(() => {
      navigator.serviceWorker.removeEventListener('controllerchange', onChange);
      resolve();
    }, 1500);
  });

  await reg.update();
  if (reg.waiting) {
    reg.waiting.postMessage({ type: 'SKIP_WAITING' });
    await waitForControl;
  } else if (reg.installing) {
    await new Promise<void>((resolve) => {
      const installing = reg.installing;
      if (!installing) {
        resolve();
        return;
      }
      const timer = window.setTimeout(resolve, 1800);
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed') {
          installing.postMessage({ type: 'SKIP_WAITING' });
        } else if (installing.state === 'activated' || installing.state === 'redundant') {
          window.clearTimeout(timer);
          resolve();
        }
      });
    });
  }
}

export function AppUpdateProvider({children}:{children:React.ReactNode}){
  const [latest,setLatest]=useState<Release|null>(null);
  const [ack,setAck]=useState(getAck);
  const [installed,setInstalled]=useState(installedMode);
  const [dismissed,setDismissed]=useState(false);
  const [extraUpdateSignal,setExtraUpdateSignal]=useState(false);
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
  const working=useRef(false);
  const seenVersion=useRef('');

  const read=useCallback(async()=>{
    if(!navigator.onLine)throw Error('Connect to the internet to check for updates.');
    const data=await fresh('app-release.json');
    if(!data||typeof data.version!=='string'||typeof data.iconRevision!=='string')throw Error('Update information is not ready yet.');
    const buildId=typeof data.buildId==='string'&&data.buildId.trim()?data.buildId.trim():data.version;
    const release:Release={version:data.version,buildId,iconRevision:data.iconRevision,label:'ChestCo. After Dark application update'};
    const fp=releaseFingerprint(release);
    if(seenVersion.current!==fp){seenVersion.current=fp;setDismissed(false);}
    setLatest(release);
    return release;
  },[]);

  const check=useCallback(async()=>{
    if(working.current)return;
    working.current=true;setBusy(true);setStatus('Checking server & service worker for updates…');
    try{
      // Run all 3 independent update checks in parallel so a stale cache on any one layer
      // can NEVER falsely report "up to date".
      const [releaseOutcome, htmlMismatch, swPending] = await Promise.all([
        read().then(
          (release) => ({ ok: true as const, release }),
          (err: unknown) => ({
            ok: false as const,
            error: err instanceof Error ? err : Error('Update check unavailable.'),
          }),
        ),
        detectLiveHtmlBundleMismatch(),
        probeServiceWorkerUpdate(),
      ]);

      const release = releaseOutcome.ok ? releaseOutcome.release : null;
      const releaseDiffers = Boolean(release && isReleaseNewer(release));
      const updateAvailable = releaseDiffers || htmlMismatch || swPending;

      if (updateAvailable) {
        setExtraUpdateSignal(true);
        setDismissed(false);
        setStatus('A newer application version is available! Tap Update Now to install it immediately.');
      } else if (release) {
        setExtraUpdateSignal(false);
        setStatus(`Confirmed up to date (Build ${(BUILD_ID || BUILD).slice(0, 12).toUpperCase()}).`);
      } else {
        throw releaseOutcome.ok ? Error('Update check unavailable.') : releaseOutcome.error;
      }
    }catch(e){setStatus(e instanceof Error?e.message:'Update check unavailable.');}
    finally{working.current=false;setBusy(false);}
  },[read]);

  useEffect(()=>{
    if(!import.meta.env.PROD)return;
    const checkAndAutoApply=async()=>{
      setInstalled(installedMode());
      if(document.visibilityState!=='visible'||!navigator.onLine||working.current)return;
      try{
        const [release, htmlMismatch, swPending] = await Promise.all([
          read().catch(() => null),
          detectLiveHtmlBundleMismatch(),
          probeServiceWorkerUpdate(),
        ]);
        const releaseNewer = Boolean(release && isReleaseNewer(release));
        if (!releaseNewer && !htmlMismatch && !swPending) return;

        setExtraUpdateSignal(true);
        setDismissed(false);
        const fp = release
          ? releaseFingerprint(release)
          : htmlMismatch
            ? `html-${BUILD_ID}`
            : `sw-${BUILD_ID}`;
        // Automatically push the new build to iOS & desktop once per release (guarded against loops)
        let alreadyApplied='';
        try{alreadyApplied=sessionStorage.getItem(AUTO_APPLIED_KEY)||'';}catch{}
        if(alreadyApplied!==fp){
          try{sessionStorage.setItem(AUTO_APPLIED_KEY,fp);}catch{}
          await activateLatestServiceWorker();
          try{localStorage.setItem(ACK,fp);}catch{}
          forceFreshNavigation();
        }
      }catch{
        // Keep current cached version quietly when offline or transiently unreachable
      }
    };
    void checkAndAutoApply();
    const onResume=()=>{void checkAndAutoApply();};
    window.addEventListener('pageshow',onResume);
    window.addEventListener('focus',onResume);
    window.addEventListener('online',onResume);
    window.addEventListener('appinstalled',onResume);
    document.addEventListener('visibilitychange',onResume);
    const interval=setInterval(onResume,90_000);
    return ()=>{
      window.removeEventListener('pageshow',onResume);
      window.removeEventListener('focus',onResume);
      window.removeEventListener('online',onResume);
      window.removeEventListener('appinstalled',onResume);
      document.removeEventListener('visibilitychange',onResume);
      clearInterval(interval);
    };
  },[read]);

  const apply=useCallback(async()=>{
    if(working.current)return;
    working.current=true;setBusy(true);setStatus('Updating application…');
    try{
      const release = await read().catch(() => null);
      await fresh('manifest.webmanifest').catch(() => null);
      await activateLatestServiceWorker();
      const fp = release ? releaseFingerprint(release) : `manual-${Date.now().toString(36)}`;
      try{localStorage.setItem(ACK,fp);}catch{}
      try{sessionStorage.setItem(AUTO_APPLIED_KEY,fp);}catch{}
      setAck(fp);
      setExtraUpdateSignal(false);
      forceFreshNavigation();
    }catch(e){setStatus(e instanceof Error?e.message:'Update could not be confirmed. Try again.');}
    finally{working.current=false;setBusy(false);}
  },[read]);

  const refresh=useCallback(async()=>{
    if(working.current)return;
    working.current=true;setBusy(true);setStatus('Refreshing application…');
    try{
      await refreshCurrentApp({
        online:navigator.onLine,
        updateServiceWorker:()=>activateLatestServiceWorker(),
        reload:()=>window.location.reload(),
      });
    }catch{setStatus('Refresh unavailable. Try again.');}
    finally{working.current=false;setBusy(false);}
  },[]);

  const different=extraUpdateSignal||(!!latest&&isReleaseNewer(latest));
  const notice=(different||(installed&&!!latest&&ack!==releaseFingerprint(latest)))&&!dismissed;
  return <Context.Provider value={{latest,busy,status,installed,notice,different,check,apply,refresh,dismiss:()=>setDismissed(true)}}>{children}</Context.Provider>;
}

function useUpdate(){const value=useContext(Context);if(!value)throw Error('App update provider unavailable');return value;}

export function AppRefreshMenuItem(){
  const u=useUpdate();
  return <button type="button" disabled={u.busy} onClick={()=>void u.refresh()} className="flex items-center gap-2 min-h-[44px] w-full text-left px-3 py-2.5 text-sm text-[#D8C7A3] hover:bg-[#9B8050]/15 rounded disabled:opacity-50">
    <RefreshCw className={`w-4 h-4 shrink-0 ${u.busy?'animate-spin':''}`} aria-hidden="true"/>
    {u.busy&&u.status==='Refreshing application…'?'Refreshing App…':'Refresh App'}
  </button>;
}

export function AppUpdateNotice(){
  const u=useUpdate();if(!u.notice)return null;
  return <section aria-label="Application update" className="border-b border-[#9B8050]/40 bg-[#15171B] px-4 py-3 text-[#E5E5E5]">
    <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 flex-1">
        <h2 className="text-sm font-semibold text-[#D8C7A3]">{u.different?'App update available':'Your app has a new release'}</h2>
        <p className="text-xs text-[#E5E5E5]/75 mt-1">Refresh the application to load the latest features and fixes. Saved data stays in place.</p>
        {u.status&&<p role="status" className="text-xs text-[#D8C7A3] mt-1">{u.status}</p>}
      </div>
      <button type="button" disabled={u.busy} onClick={()=>void u.apply()} className="min-h-[44px] px-4 bg-[#8B0000] hover:bg-[#B32632] text-xs font-semibold rounded-sm disabled:opacity-50 flex items-center gap-2 cursor-pointer"><Download className="w-4 h-4"/>Update Now</button>
      <button type="button" disabled={u.busy} onClick={u.dismiss} className="min-h-[44px] text-xs text-[#D8C7A3] px-2 cursor-pointer">Later</button>
    </div>
  </section>;
}

export function AppUpdatePanel(){
  const u=useUpdate();
  const cockpit=useAdminCockpit();
  const displayBuild=(BUILD_ID||BUILD).slice(0,12).toUpperCase();
  if(cockpit){
    return <section aria-label="App updates" className="relative overflow-hidden p-4 sm:p-5 bg-gradient-to-br from-[#0B151F] via-[#080F17] to-[#05090E] border border-[#1E3B4D] rounded-sm space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#163142] pb-3">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#34D8F8]">Firmware &amp; Release Channel</p>
          <h3 className="font-editorial text-2xl text-[#EAF7FF] mt-0.5">App updates</h3>
        </div>
        <div className="px-2.5 py-1 bg-[#04080D] border border-[#1A394C] rounded-[2px] font-mono text-[11px] tabular-nums text-[#6EE7FF]">
          BUILD · {displayBuild}
        </div>
      </div>
      <p className="text-xs font-mono text-[#8FB1C6] leading-relaxed">Current build {displayBuild}. Updates now push automatically to iOS and desktop, or tap below to refresh immediately without reinstalling.</p>
      {u.status&&<p role="status" className="text-xs font-mono text-[#2EF2A8] bg-[#04120E] border border-[#1F5E48] px-3 py-2 rounded-[2px]">{u.status}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={u.busy} onClick={()=>void u.check()} className="min-h-[42px] bg-[#04080D] hover:bg-[#0D2130] border border-[#25546D] hover:border-[#34D8F8] px-4 font-mono text-xs uppercase tracking-wider text-[#7CEBFF] rounded-[2px] flex items-center gap-2 disabled:opacity-50 cursor-pointer transition-colors"><RefreshCw className={`w-4 h-4 ${u.busy?'animate-spin':''}`}/>Check for Updates</button>
        <button type="button" disabled={u.busy} onClick={()=>void u.apply()} className="min-h-[42px] bg-[#0B2A38] hover:bg-[#103D52] border border-[#34D8F8] px-4 font-mono text-xs uppercase tracking-wider text-[#EAF7FF] rounded-[2px] disabled:opacity-50 cursor-pointer transition-colors">{u.different?'Update Now':'Force Refresh App'}</button>
      </div>
    </section>;
  }
  return <section aria-label="App updates" className="p-4 sm:p-5 bg-[#15171B] border border-[#9B8050]/25 rounded-sm space-y-3">
    <h3 className="font-editorial text-xl text-[#D8C7A3]">App updates</h3>
    <p className="text-xs text-[#E5E5E5]/65">Current build {displayBuild}. Updates push automatically to iOS and desktop, or tap below to refresh immediately without reinstalling.</p>
    {u.status&&<p role="status" className="text-xs text-[#D8C7A3]">{u.status}</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={u.busy} onClick={()=>void u.check()} className="min-h-[44px] border border-[#9B8050]/40 px-4 text-xs text-[#D8C7A3] flex items-center gap-2 disabled:opacity-50 cursor-pointer"><RefreshCw className={`w-4 h-4 ${u.busy?'animate-spin':''}`}/>Check for Updates</button>
      <button type="button" disabled={u.busy} onClick={()=>void u.apply()} className="min-h-[44px] bg-[#8B0000] px-4 text-xs text-white disabled:opacity-50 cursor-pointer">{u.different?'Update Now':'Force Refresh App'}</button>
    </div>
  </section>;
}
