// Integrate into the existing Worker; preserve its existing Firebase administrator verification.
const origins = new Set(['https://chestcoafterdark.com','https://www.chestcoafterdark.com','https://zillasdavinci.github.io']);
const devices = new Set(['phone','tablet','desktop','unknown']);
const systems = new Set(['iPadOS','iOS','Android','Windows','macOS','ChromeOS','Linux','Unknown']);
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
      const now = Date.now(), day=86400000;
      const ranges = new Map([['24h',1],['7d',7],['30d',30],['90d',90]]);
      const days = ranges.get(url.searchParams.get('range')) ?? 7;
      const since = now-days*day, start=Math.floor(now/day)*day-29*day;
      const db=env.INSTALL_DB;
      const result=await db.batch([
        db.prepare('SELECT COUNT(*) AS lifetime, COALESCE(SUM(first_seen>=?),0) AS detected, COALESCE(SUM(last_launch>=?),0) AS active, COALESCE(SUM(last_launch>=? AND first_seen<?),0) AS "returning" FROM app_installations').bind(since,since,since,since),
        db.prepare('SELECT device AS name, COUNT(*) AS count FROM app_installations WHERE first_seen>=? GROUP BY device').bind(since),
        db.prepare('SELECT os AS name, COUNT(*) AS count FROM app_installations WHERE first_seen>=? GROUP BY os').bind(since),
        db.prepare("SELECT strftime('%Y-%m-%d', first_seen/1000, 'unixepoch') AS name, COUNT(*) AS count FROM app_installations WHERE first_seen>=? GROUP BY name").bind(start)
      ]);
      const counts=new Map(result[3].results.map(r=>[r.name,r.count]));
      const trend=Array.from({length:30},(_,i)=>{const name=new Date(start+i*day).toISOString().slice(0,10);return {name,count:counts.get(name)||0};});
      return json({...result[0].results[0], devices:result[1].results, systems:result[2].results,trend});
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
