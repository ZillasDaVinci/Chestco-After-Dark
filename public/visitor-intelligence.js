(() => {
  'use strict';
  if (window.__chestcoVisitorLoaded || navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' || window.doNotTrack === '1') return;
  window.__chestcoVisitorLoaded = true;
  const endpoint = 'https://chestco-ai-archivist.zillaswheelsndeals.workers.dev/api/visitor-intelligence';
  const script = document.currentScript;
  const staticPage = script?.dataset.page;
  const queue = [];
  let enabled = true, started = false, lastActivity = Date.now(), lastTick = lastActivity, timer, count = 0, windowStart = lastActivity;
  let lastPage = '', lastCase = '';
  let stored = 0;
  try { stored = Number(sessionStorage.getItem('chestco-visitor-last') || 0); } catch {}
  function attribution() {
    const q = new URLSearchParams(location.search);
    const known = ['tiktok','google','bing','facebook','instagram','youtube','reddit'];
    const alias = {tt:'tiktok',tiktok_bio:'tiktok','tiktok-bio':'tiktok',tiktok_video:'tiktok',ig:'instagram',insta:'instagram',fb:'facebook',yt:'youtube'};
    let source = 'direct';
    const rawTag = (q.get('utm_source') || q.get('src') || q.get('from') || '').trim().toLowerCase();
    const tagged = alias[rawTag] || rawTag;
    if (/^i_[0-9a-f]{32}$/.test(q.get('ref')||'')) source='investigator';
    else if (tagged) source = known.includes(tagged) ? tagged : 'other';
    else if (document.referrer) {
      try { const host = new URL(document.referrer).hostname.toLowerCase();
        if (!['chestcoafterdark.com','www.chestcoafterdark.com','zillasdavinci.github.io'].includes(host)) {
          source = known.find(x => host===x+'.com'||host.endsWith('.'+x+'.com')||(x==='google'&&/(^|\.)google\.[a-z.]+$/.test(host)))
            || (host==='tiktokv.com'||host.endsWith('.tiktokv.com')||host==='bytedance.com'||host.endsWith('.bytedance.com') ? 'tiktok'
            : host==='youtu.be' ? 'youtube'
            : host==='fb.com'||host.endsWith('.fb.com') ? 'facebook'
            : 'other');
        }
      } catch { source = 'other'; }
    }
    if (source === 'direct') {
      const ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : '';
      if (/\b(tiktok|musical_ly|bytedancewebview|bytelocale|trill)\b/i.test(ua)) source = 'tiktok';
      else if (/\binstagram\b/i.test(ua)) source = 'instagram';
      else if (/\b(fban|fbav|fb_iab)\b/i.test(ua)) source = 'facebook';
    }
    const campaignRaw = (q.get('utm_campaign') || '').trim().toLowerCase();
    const campaignNorm = (campaignRaw === 'tiktok_bio' || campaignRaw === 'tiktok-bio' || campaignRaw === 'bio') ? 'archive' : campaignRaw;
    const campaign = !campaignNorm ? (source==='investigator'?'archive_invite':'none') : ['archive_invite','case_share','achievement','archive','haunted-history','podcast','app','live-cameras','investigation'].includes(campaignNorm) ? campaignNorm : 'other';
    return {source,campaign};
  }
  // A static case or podcast can be the landing page before Google sign-in.
  if(staticPage)try{
    const key='chestco:first-touch:v2';
    const prev=JSON.parse(sessionStorage.getItem(key)||'null');
    if(!prev||Date.now()-prev.at>=86400000){
      const {source,campaign}=attribution(),q=new URLSearchParams(location.search);
      const code=source==='investigator'?q.get('ref'):'';
      const tag=(q.get('utm_medium')||'').trim().toLowerCase();
      const medium=code?'referral':tag?(['social','email','organic','referral','paid','direct'].includes(tag)?tag:['cpc','ppc','paid_social'].includes(tag)?'paid':'other'):
        ['google','bing'].includes(source)?'organic':source==='direct'?'direct':source==='other'?'referral':'social';
      sessionStorage.setItem(key,JSON.stringify({source,campaign,medium,code,at:Date.now()}));
    }
  }catch{/* No attribution when the storage API is unavailable. */}
  const validPages = new Set(['home','archive','map','submit','profile','case-detail','archivist','newspapers','gallery','municipalities','tiktok','community','chat','interactive','cases','podcast','timeline','statistics','sources','discoveries','discover','support','roadmap','status','live-cameras','investigation-game','spirit-box','other']);
  function classifyDevice() {
    const ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : '';
    const w = typeof window !== 'undefined' && typeof window.innerWidth === 'number' ? window.innerWidth : 0;
    const coarse = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)').matches : false;
    if (/ipad|tablet|playbook|silk/i.test(ua) || (/android/i.test(ua) && !/mobile/i.test(ua)) || (coarse && w >= 640 && w <= 1180)) return 'tablet';
    if (/iphone|ipod|android.*mobile|windows phone|blackberry|mobile/i.test(ua) || (coarse && w > 0 && w < 640)) return 'phone';
    return 'desktop';
  }
  function flush() {
    clearTimeout(timer); timer = undefined;
    if (!queue.length) return;
    // Isolate newer metric families during rolling deployments.
    const family=e=>e.event.startsWith('ambience_')?'ambience':e.event.startsWith('camera_')?'camera':e.event.startsWith('growth_')?'growth':e.event.startsWith('eng_')?'eng':'base';
    const batch=family(queue[0]),events=[];
    for(let i=0;i<queue.length&&events.length<16;){
      if(family(queue[i])===batch)events.push(...queue.splice(i,1));
      else i++;
    }
    // Best effort; no retries that would inflate totals, no persistent event IDs.
    fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(events),keepalive:true,credentials:'omit',referrerPolicy:'no-referrer'}).catch(()=>{});
    if(queue.length)timer=setTimeout(flush,1000);
  }
  function drain(){while(queue.length)flush();}
  function push(metric) {
    const now=Date.now();
    if(now-windowStart>=3600000){count=0;windowStart=now;}
    if(count>=100)return false;
    count++;queue.push(metric);
    if(queue.length>=12)flush();else if(!timer)timer=setTimeout(flush,12000);
    return true;
  }
  function session() {
    const now=Date.now();
    if(!started || now-stored>=1800000) {
      if(!stored||now-stored>=1800000) {
        push({event:'session_start',...attribution()});
        push({event:'eng_device',dimension:classifyDevice()});
        try {
          const seenDay=localStorage.getItem('chestco:growth:first-day');
          const today=new Date().toISOString().slice(0,10);
          if(seenDay&&seenDay!==today)push({event:'eng_returning_visitor'});
        } catch {/* Storage unavailable: skip returning visitor counter. */}
      }
      started=true;
    }
    stored=now;try{sessionStorage.setItem('chestco-visitor-last',String(now));}catch{}
  }
  // Compare only first-observed browsers and their same-UTC-day conversions.
  // Two local flags, no visitor IDs, auth tokens, paths or account information.
  function firstDay(converted){
    const first='chestco:growth:first-day',done='chestco:growth:converted',day=new Date().toISOString().slice(0,10);
    try{
      if(!localStorage.getItem(first)){
        localStorage.setItem(first,day);
        if(!push({event:'growth_visitor'})){localStorage.removeItem(first);return;}
      }
      if(converted&&localStorage.getItem(first)===day&&!localStorage.getItem(done)){
        localStorage.setItem(done,'1');
        if(!push({event:'growth_registration'}))localStorage.removeItem(done);
      }
    }catch{/* Storage is required for deduplication. */}
  }
  function record(event, dimension, value) {
    if(!enabled||document.visibilityState==='hidden')return false;
    session();
    if(event==='growth_registration'){firstDay(true);return true;}
    if(event==='growth_visitor')return false;
    if(event==='page_view'){
      firstDay(false);
      dimension=typeof dimension==='string'&&validPages.has(dimension)?dimension:'other';
    }
    return push({event,...(dimension===undefined?{}:{dimension}),...(value===undefined?{}:{value})});
  }
  // The player supplies only elapsed playback. Real audio can continue in a
  // hidden tab. Never start another site visit or forward times or identifiers.
  const listened=new Set();
  window.addEventListener('chestco:ambience-progress',({detail})=>{
    if(!enabled||!detail||navigator.globalPrivacyControl===true||navigator.doNotTrack==='1'||window.doNotTrack==='1')return;
    const {seconds,pageSeconds}=detail;
    if(!Number.isFinite(seconds)||!Number.isFinite(pageSeconds)||pageSeconds<0||pageSeconds>seconds)return;
    const send=event=>{
      if(!listened.has(event)&&push({event}))listened.add(event);
    };
    const before=listened.size;
    if(seconds>=10)send('ambience_listen');
    if(pageSeconds>=180)send('ambience_asmr');
    if(pageSeconds>=600)send('ambience_deep');
    if(listened.size>before)drain();
  });
  function archivistBrowserDetection() {
    // Only the existing privacy-respecting collector sets anonymous, local flags.
    // Versioned because the previous server rejected the new event names.
    try {
      const first='chestco:archivist:visitor:v2';
      const daily='chestco:archivist:active-day:v2';
      const today=new Date().toISOString().slice(0,10);
      if(!localStorage.getItem(first)&&record('archivist_visitor'))localStorage.setItem(first,'1');
      if(localStorage.getItem(daily)!==today&&record('archivist_active_browser_day'))localStorage.setItem(daily,today);
    } catch { /* No reliable local storage: omit browser estimates, keep question counts. */ }
  }
  window.addEventListener('chestco:visitor-metric', ({detail:d}) => {
    if(!d)return;
    if(d.event==='pause'){enabled=false;drain();lastPage='';lastCase='';return;}
    if(d.event==='resume'){enabled=true;lastTick=Date.now();return;}
    if(d.event==='page_view'){if(lastPage===d.dimension)return;lastPage=d.dimension;}
    if(d.event==='dossier_view'){if(lastCase===d.dimension)return;lastCase=d.dimension;}
    else if(d.event==='page_view'&&d.dimension!=='case-detail')lastCase='';
    const recorded=record(d.event,d.dimension,d.value);
    if(recorded&&d.event==='archivist_question')archivistBrowserDetection();
  });
  document.addEventListener('click',e=>{
    if(!enabled)return;
    const el=e.target instanceof Element?e.target.closest('[data-visitor-event]'):null;
    if(el)record(el.getAttribute('data-visitor-event'));
    lastActivity=Date.now();
  },true);
  for(const e of ['keydown','pointerdown','scroll','touchstart'])document.addEventListener(e,()=>{lastActivity=Date.now();},{passive:true,capture:true});
  const playing = new WeakSet();
  document.addEventListener('play',e=>{if(staticPage==='podcast'&&e.target instanceof HTMLAudioElement&&!playing.has(e.target)){playing.add(e.target);record('podcast_start');}},true);
  document.addEventListener('ended',e=>{if(staticPage==='podcast'&&e.target instanceof HTMLAudioElement&&playing.has(e.target)){playing.delete(e.target);record('podcast_complete');}},true);
  function tick() {
    const now=Date.now(), elapsed=Math.min(30,Math.max(0,Math.floor((now-lastTick)/1000)));lastTick=now;
    if(enabled&&started&&document.visibilityState!=='hidden'&&now-lastActivity<120000&&elapsed>0)record('engaged_seconds',undefined,elapsed);
  }
  setInterval(tick,30000);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')drain();else{lastTick=Date.now();lastActivity=lastTick;}});
  window.addEventListener('pagehide',drain);
  if(staticPage) {
    record('page_view',staticPage);
    if(script.dataset.case)record('dossier_view',script.dataset.case);
    if(staticPage==='live-cameras')record('live_cameras');
    if(staticPage==='investigation-game'||staticPage==='spirit-box')record('investigation_game');
  }
  window.addEventListener('load',()=>setTimeout(()=>{
    const n=performance.getEntriesByType('navigation')[0];const ms=Math.round(n?.loadEventEnd||0);
    if(ms>0&&ms<=60000)record('navigation_ms',undefined,ms);
  },0),{once:true});
  try {
    let lcp=0,reported=false;
    const obs=new PerformanceObserver(list=>{const entry=list.getEntries().at(-1);if(entry)lcp=entry.startTime;});
    obs.observe({type:'largest-contentful-paint',buffered:true});
    const report=()=>{if(reported||!lcp)return;reported=true;record('lcp_ms',undefined,Math.max(1,Math.min(60000,Math.round(lcp))));obs.disconnect();};
    window.addEventListener('pointerdown',report,{once:true});window.addEventListener('keydown',report,{once:true});
  } catch {}
})();

