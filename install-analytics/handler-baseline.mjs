// Integrate into the existing Worker; preserve its existing Firebase administrator verification.
const origins = new Set(['https://chestcoafterdark.com','https://www.chestcoafterdark.com','https://zillasdavinci.github.io']);
const devices = new Set(['phone','tablet','desktop','unknown']);
const systems = new Set(['iPadOS','iOS','Android','Windows','macOS','ChromeOS','Linux','Unknown']);
const platformNames = ['Android','iOS','iPadOS','Windows','macOS','ChromeOS','Linux','Unknown'];
const DAY = 86400000;
const normalizeOS = os => systems.has(os) ? os : 'Unknown';

// One read-only grouped scan for lifetime and range metrics, one for the existing
// device distribution and one for daily totals. No new tracking or schema.
export async function buildInstallSummary(db,now,range) {
  const ranges=new Map([['24h',1],['7d',7],['30d',30],['90d',90]]);
  const days=ranges.get(range)??7;
  const since=now-days*DAY, today=Math.floor(now/DAY)*DAY, start=today-29*DAY;
  const selectedStart=Math.floor(since/DAY)*DAY;
  const results=await db.batch([
    db.prepare('SELECT os, COUNT(*) AS lifetime, COALESCE(SUM(first_seen>=?),0) AS detected, COALESCE(SUM(last_launch>=?),0) AS active, COALESCE(SUM(last_launch>=? AND first_seen<?),0) AS "returning" FROM app_installations GROUP BY os').bind(since,since,since,since),
    db.prepare('SELECT device AS name, COUNT(*) AS count FROM app_installations WHERE first_seen>=? GROUP BY device').bind(since),
    db.prepare("SELECT strftime('%Y-%m-%d', first_seen/1000, 'unixepoch') AS name, os, COUNT(*) AS count, SUM(first_seen>=?) AS selected FROM app_installations WHERE first_seen>=? GROUP BY name,os").bind(since,Math.min(start,since))
  ]);
  const byOS=new Map(platformNames.map(name=>[name,{name,lifetime:0,detected:0,active:0,returning:0}]));
  const totals={lifetime:0,detected:0,active:0,returning:0};
  for(const row of results[0].results){
    const item=byOS.get(normalizeOS(row.os));
    for(const key of Object.keys(totals)){const n=Number(row[key]||0);item[key]+=n;totals[key]+=n;}
  }
  const platforms=[...byOS.values()];
  const counts=new Map(),selectedCounts=new Map();
  for(const row of results[2].results){
    counts.set(row.name,(counts.get(row.name)||0)+Number(row.count));
    const os=normalizeOS(row.os), date=row.name;
    const item=selectedCounts.get(date)||Object.fromEntries(platformNames.map(name=>[name,0]));
    item[os]+=Number(row.selected||0);selectedCounts.set(date,item);
  }
  const trend=Array.from({length:30},(_,i)=>{const name=new Date(start+i*DAY).toISOString().slice(0,10);return {name,count:counts.get(name)||0};});
  const platformTrend=Array.from({length:Math.floor((today-selectedStart)/DAY)+1},(_,i)=>{
    const name=new Date(selectedStart+i*DAY).toISOString().slice(0,10);
    return {name,counts:selectedCounts.get(name)||Object.fromEntries(platformNames.map(name=>[name,0]))};
  });
  const chosenSystems=platforms.filter(r=>r.detected>0).map(r=>({name:r.name,count:r.detected})).sort((a,b)=>a.name.localeCompare(b.name));
  return {...totals,devices:results[1].results,systems:chosenSystems,trend,platforms,platformTrend};
}

export async function handleInstallAnalytics(request, env, authorizeAdmin) {
  const url = new URL(request.url);
  if (!['/api/installations','/api/installations/summary'].includes(url.pathname)) return null;
  const origin = request.headers.get('Origin');
  const headers = {'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin'};
  if (origins.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization';
  }
  const json = (data,status=200) => new Response(JSON.stringify(data),{status,headers});
  if (origin && !origins.has(origin)) return json({error:'Origin not allowed'},403);
  if (request.method === 'OPTIONS') return new Response(null,{status:204,headers});
  if (!env.INSTALL_DB) return json({error:'Installation reporting not configured'},503);
  try {
    if (url.pathname.endsWith('/summary')) {
      if (request.method !== 'GET') return json({error:'Method not allowed'},405);
      if (typeof authorizeAdmin !== 'function' || (await authorizeAdmin(request,env)) !== true) return json({error:'Unauthorized'},403);
      return json(await buildInstallSummary(env.INSTALL_DB, Date.now(), url.searchParams.get('range')));
    }
    if (request.method !== 'POST') return json({error:'Method not allowed'},405);
    if (!origins.has(origin) || !env.INSTALL_RATE_LIMITER) return json({error:'Collection not configured'},503);
    const allowed=await env.INSTALL_RATE_LIMITER.limit({key:request.headers.get('CF-Connecting-IP') || 'unknown'});
    if (!allowed.success) return json({error:'Rate limit'},429);
    const length=Number(request.headers.get('Content-Length'));
    if (!Number.isFinite(length) || length>1024) return json({error:'Invalid body'},400);
    const raw=await request.text();
    if (raw.length>1024) return json({error:'Invalid body'},400);
    const {id,device,os,launched}=JSON.parse(raw);
    if (typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id) || !devices.has(device) || !systems.has(os) || typeof launched!=='boolean') return json({error:'Invalid event'},400);
    const now=Date.now();
    await env.INSTALL_DB.prepare('INSERT INTO app_installations(id,device,os,first_seen,last_launch) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET last_launch=CASE WHEN excluded.last_launch IS NOT NULL AND (app_installations.last_launch IS NULL OR excluded.last_launch>app_installations.last_launch) THEN excluded.last_launch ELSE app_installations.last_launch END').bind(id,device,os,now,launched?now:null).run();
    return json({recorded:true});
  } catch { return json({error:'Installation reporting unavailable'},503); }
}
