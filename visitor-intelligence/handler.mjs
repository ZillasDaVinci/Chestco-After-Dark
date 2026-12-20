const origins = new Set(['https://chestcoafterdark.com','https://www.chestcoafterdark.com','https://zillasdavinci.github.io']);
const names = new Set(['home','archive','map','submit','profile','case-detail','archivist','newspapers','gallery','municipalities','tiktok','cases','podcast','timeline','statistics','sources','discoveries','discover','support','roadmap','status','live-cameras','investigation-game','other']);
const sources = new Set(['direct','tiktok','google','bing','facebook','instagram','youtube','reddit','other']);
const campaigns = new Set(['archive','haunted-history','podcast','app','live-cameras','investigation','other','none']);
const single = new Set(['install_click','install_prompt','install_accepted','install_dismissed','install_manual_guide','citation_click','map_interaction','share_click','search','podcast_start','podcast_complete','archivist_question','live_cameras','investigation_game','game_banner_click','game_camera_granted','game_camera_denied','game_complete','game_abandon','game_quick_scan','search_has_results','search_no_results','game_return_visit']);
const states = new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR GU VI AS MP'.split(' '));
const HOUR=3600000, DAY=24*HOUR, MAX_DAILY=6000;
const casePattern=/^CADA-\d{4}$/;
function aggregate(events,cf) {
  if (!Array.isArray(events)||events.length<1||events.length>16) return null;
  const rows=new Map();
  const add=(event,dimension='all',total=0)=>{
    const key=event+'|'+dimension;
    const row=rows.get(key)||{event,dimension,count:0,total:0};row.count++;row.total+=total;rows.set(key,row);
  };
  for(const e of events) {
    if (!e||typeof e!=='object'||Array.isArray(e)||Object.keys(e).some(k=>!['event','dimension','value','source','campaign'].includes(k))) return null;
    const {event,dimension,value,source,campaign}=e;
    if(event==='session_start') {
      if(!sources.has(source)||!campaigns.has(campaign))return null;
      add('session_start');add('source',source);add('campaign',campaign);
      add('region',cf?.country==='US'&&states.has(cf?.regionCode)?cf.regionCode:'Unknown / outside US');
    } else if(event==='page_view'&&names.has(dimension)) add(event,dimension);
    else if(event==='dossier_view'&&typeof dimension==='string'&&casePattern.test(dimension)) add(event,dimension);
    else if(event==='search_result_open'&&typeof dimension==='string'&&casePattern.test(dimension)&&value===undefined) add(event,dimension);

    else if(event==='game_start'&&['phone','tablet','desktop'].includes(dimension)&&value===undefined) add(event,dimension);
    else if(event==='game_seconds'&&dimension===undefined&&Number.isInteger(value)&&value>=1&&value<=3600) add(event,'all',value);

    else if(single.has(event)&&dimension===undefined&&value===undefined) add(event);
    else if(event==='engaged_seconds'&&Number.isInteger(value)&&value>=1&&value<=30) add(event,'all',value);
    else if((event==='navigation_ms'||event==='lcp_ms')&&Number.isInteger(value)&&value>=1&&value<=60000) add(event,'all',value);
    else return null;
  }
  return [...rows.values()];
}
export async function handleVisitorIntelligence(request,env,authorizeAdmin) {
  const url=new URL(request.url), origin=request.headers.get('Origin');
  const headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin'};
  if(origins.has(origin))Object.assign(headers,{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, GET, OPTIONS','Access-Control-Allow-Headers':'Content-Type, Authorization'});
  const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
  if(origin&&!origins.has(origin))return json({error:'Origin not allowed'},403);
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
  const db=env.INSTALL_DB, limiter=env.VISITOR_RATE_LIMITER;
  if(!db||!limiter)return json({error:'Reporting not configured'},503);
  try {
    const now=Date.now(),hour=Math.floor(now/HOUR)*HOUR,day=Math.floor(now/DAY)*DAY;
    if(url.pathname.endsWith('/summary')) {
      if(request.method!=='GET')return json({error:'Method not allowed'},405);
      if(await authorizeAdmin(request,env)!==true)return json({error:'Unauthorized'},403);
      if(!(await limiter.limit({key:'summary:'+ (request.headers.get('CF-Connecting-IP')||'unknown')})).success)return json({error:'Rate limit'},429);
      const days=new Map([['24h',1],['7d',7],['30d',30],['90d',90]]).get(url.searchParams.get('range'))??7;
      const since=hour-(days*24-1)*HOUR;
      const results=await db.batch([
        db.prepare('SELECT event, dimension, SUM(count) AS count, SUM(total) AS total FROM visitor_metrics_hourly WHERE hour>=? GROUP BY event,dimension ORDER BY event,count DESC').bind(since),
        db.prepare("SELECT strftime('%Y-%m-%d',hour/1000,'unixepoch') AS day,SUM(count) AS count FROM visitor_metrics_hourly WHERE hour>=? AND event='session_start' GROUP BY day ORDER BY day").bind(since),
        db.prepare('SELECT COUNT(*) AS detected FROM app_installations WHERE first_seen>=?').bind(since)
      ]);
      return json({rows:results[0].results,trend:results[1].results,detected:Number(results[2].results[0]?.detected||0),since,updated:now});
    }
    if(request.method!=='POST')return json({error:'Method not allowed'},405);
    if(!origins.has(origin))return json({error:'Origin required'},403);
    if(request.headers.get('Sec-GPC')==='1'||request.headers.get('DNT')==='1')return json({recorded:false});
    if(!(await limiter.limit({key:'collect:'+(request.headers.get('CF-Connecting-IP')||'unknown')})).success)return json({error:'Rate limit'},429);
    if(Number(request.headers.get('Content-Length')||0)>4096)return json({error:'Invalid body'},400);
    // Bound streaming input even when Content-Length is absent.
    const reader=request.body?.getReader();if(!reader)return json({error:'Invalid body'},400);
    let length=0,raw='';const decoder=new TextDecoder();
    while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>4096){await reader.cancel();return json({error:'Invalid body'},400);}raw+=decoder.decode(value,{stream:true});}
    raw+=decoder.decode();let input;try{input=JSON.parse(raw);}catch{return json({error:'Invalid JSON'},400);}
    const rows=aggregate(input,request.cf);
    if(!rows)return json({error:'Invalid metric'},400);
    const budget=await db.prepare('INSERT INTO visitor_metric_budget(day,units) VALUES(?,?) ON CONFLICT(day) DO UPDATE SET units=units+excluded.units WHERE units+excluded.units<=? RETURNING units').bind(day,rows.length,MAX_DAILY).first();
    if(!budget)return json({error:'Daily analytics capacity reached'},429);
    await db.batch(rows.map(r=>db.prepare('INSERT INTO visitor_metrics_hourly(hour,event,dimension,count,total) VALUES(?,?,?,?,?) ON CONFLICT(hour,event,dimension) DO UPDATE SET count=count+excluded.count,total=total+excluded.total').bind(hour,r.event,r.dimension,r.count,r.total)));
    // Periodic bounded housekeeping; no visitor-level records exist.
    if(budget.units===rows.length)await db.batch([
      db.prepare('DELETE FROM visitor_metrics_hourly WHERE hour IN (SELECT DISTINCT hour FROM visitor_metrics_hourly WHERE hour<? ORDER BY hour LIMIT 24)').bind(day-91*DAY),
      db.prepare('DELETE FROM visitor_metric_budget WHERE day<?').bind(day-91*DAY)
    ]);
    return json({recorded:true});
  }catch{return json({error:'Visitor reporting unavailable'},503);}
}
