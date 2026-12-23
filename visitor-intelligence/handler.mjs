const origins = new Set(['https://chestcoafterdark.com','https://www.chestcoafterdark.com','https://zillasdavinci.github.io']);
const names = new Set(['home','archive','map','submit','profile','case-detail','archivist','newspapers','gallery','municipalities','tiktok','community','chat','interactive','cases','podcast','timeline','statistics','sources','discoveries','discover','support','roadmap','status','live-cameras','investigation-game','spirit-box','other']);
const sources = new Set(['investigator','direct','tiktok','google','bing','facebook','instagram','youtube','reddit','other']);
const campaigns = new Set(['archive_invite','case_share','achievement','archive','haunted-history','podcast','app','live-cameras','investigation','other','none']);
const single = new Set(['install_click','install_prompt','install_accepted','install_dismissed','install_manual_guide','citation_click','map_interaction','share_click','search','podcast_start','podcast_complete','archivist_question','archivist_visitor','archivist_conversation','archivist_response','archivist_active_browser_day','live_cameras','investigation_game','game_banner_click','game_camera_granted','game_camera_denied','game_complete','game_abandon','game_quick_scan','search_has_results','search_no_results','game_return_visit']);
const engagementSingle = new Set(['eng_returning_visitor','eng_case_bookmark','eng_offline_download','eng_audio_resume','eng_continue_reading','eng_preset_save','eng_mix_share','eng_submission_sent','eng_correction_sent','eng_tiktok_outbound','eng_field_pass_download','eng_chat_message']);
const states = new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR GU VI AS MP'.split(' '));
const HOUR=3600000, DAY=24*HOUR, MAX_DAILY=6000;
const casePattern=/^CADA-\d{4}$/;
const cameraPattern=/^CAM-(0[1-9]|1[0-5])$/;
const cameraClicks=new Set(['camera_select','camera_retry','camera_stop','camera_source']);
// Only the network edge supplies geography. Keep one counter per milestone and
// area, never a session ID, precise location, address or per-listener record.
const listeningEvents=new Set(['ambience_listen','ambience_asmr','ambience_deep']);
function listenerArea(cf) {
  const country=cf?.country;
  if(typeof country!=='string'||!/^[A-Z]{2}$/.test(country)||country==='XX'||country==='ZZ')return 'Unknown';
  return country==='US'&&states.has(cf?.regionCode)?'US-'+cf.regionCode:country;
}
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
    if(listeningEvents.has(event)) {
      if(Object.keys(e).length!==1)return null;
      const area=listenerArea(cf);
      if(rows.has(event+'|'+area))return null;
      add(event,area);
    } else if(event==='session_start') {
      if(!sources.has(source)||!campaigns.has(campaign))return null;
      add('session_start');add('source',source);add('campaign',campaign);
      add('region',cf?.country==='US'&&states.has(cf?.regionCode)?cf.regionCode:'Unknown / outside US');
    } else if((event==='growth_visitor'||event==='growth_registration')&&Object.keys(e).length===1) add(event);
    else if(event==='eng_device'&&['phone','tablet','desktop'].includes(dimension)&&value===undefined&&Object.keys(e).length===2) add(event,dimension);
    else if(engagementSingle.has(event)&&Object.keys(e).length===1) add(event);
    else if(event==='page_view'&&names.has(dimension)) add(event,dimension);
    else if(event==='dossier_view'&&typeof dimension==='string'&&casePattern.test(dimension)) add(event,dimension);
    else if(event==='search_result_open'&&typeof dimension==='string'&&casePattern.test(dimension)&&value===undefined) add(event,dimension);

    else if(cameraClicks.has(event)&&typeof dimension==='string'&&cameraPattern.test(dimension)&&value===undefined) add(event,dimension);
    else if(event==='camera_seconds'&&typeof dimension==='string'&&cameraPattern.test(dimension)&&Number.isInteger(value)&&value>=1&&value<=60) add(event,dimension,value);
    else if(event==='camera_device'&&['phone','tablet','desktop','unknown'].includes(dimension)&&value===undefined) add(event,dimension);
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
    // Shared website-only cover state. Never interacts with a stream or provider.
    // Public reads expose only the overlay state; every write uses existing verified admin auth.
    if(url.pathname==='/api/visitor-intelligence' && url.searchParams.get('broadcast')==='1') {
      if(!['GET','POST'].includes(request.method))return json({error:'Method not allowed'},405);
      const admin=request.method==='POST'||url.searchParams.get('admin')==='1';
      if(admin&&await authorizeAdmin(request,env)!==true)return json({error:'Administrator access required'},403);
      const mask=32767;
      const publicState=row=>({
        blackout:row?.blackout===1,
        disabled:Array.from({length:15},(_,i)=>i).filter(i=>(Number(row?.disabled_mask||0)&(1<<i))!==0).map(i=>'CAM-'+String(i+1).padStart(2,'0')),
        updated:Number(row?.updated||0)
      });
      if(request.method==='GET'){
        const row=await db.prepare('SELECT blackout,disabled_mask,updated FROM broadcast_control WHERE id=1').first();
        return json(publicState(row));
      }
      if(!origins.has(origin))return json({error:'Origin required'},403);
      if(!(await limiter.limit({key:'broadcast-admin:'+(request.headers.get('CF-Connecting-IP')||'unknown')})).success)return json({error:'Rate limit; wait a minute and retry'},429);
      if(Number(request.headers.get('Content-Length')||0)>512)return json({error:'Invalid broadcast action'},400);
      const reader=request.body?.getReader();if(!reader)return json({error:'Invalid broadcast action'},400);
      const decoder=new TextDecoder();let size=0,raw='';
      while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>512){await reader.cancel();return json({error:'Invalid broadcast action'},400);}raw+=decoder.decode(value,{stream:true});}
      raw+=decoder.decode();
      let change;try{change=JSON.parse(raw);}catch{return json({error:'Invalid JSON'},400);}
      if(!change||typeof change!=='object'||Array.isArray(change)||Object.keys(change).some(k=>!['action','cameraId'].includes(k)))return json({error:'Invalid broadcast action'},400);
      const {action,cameraId}=change;
      let initialMaster=0,initialMask=0,master='broadcast_control.blackout',disabled='broadcast_control.disabled_mask',extra=[];
      if(action==='suspend-all'&&cameraId===undefined){initialMaster=1;master='1';}
      else if(action==='restore-all'&&cameraId===undefined){master='0';disabled='0';}
      else if(['suspend-camera','restore-camera'].includes(action)&&typeof cameraId==='string'&&/^CAM-(0[1-9]|1[0-5])$/.test(cameraId)){
        const bit=1<<(Number(cameraId.slice(4))-1);
        if(action==='suspend-camera'){initialMask=bit;disabled='broadcast_control.disabled_mask | excluded.disabled_mask';}
        else {disabled='broadcast_control.disabled_mask & ?';extra=[mask^bit];}
      }else return json({error:'Invalid broadcast action'},400);
      // Atomic per-action updates prevent one admin tab from overwriting another camera's setting.
      const row=await db.prepare('INSERT INTO broadcast_control(id,blackout,disabled_mask,updated) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET blackout='+master+',disabled_mask='+disabled+',updated=MAX(broadcast_control.updated+1,excluded.updated) RETURNING blackout,disabled_mask,updated').bind(initialMaster,initialMask,now,...extra).first();
      // The DB commit is authoritative. A private binding wakes the hibernating
      // relay after an authorized write; a missed signal falls back to polling.
      if(env.BROADCAST_RELAY){
        try{
          const relay=env.BROADCAST_RELAY.get(env.BROADCAST_RELAY.idFromName('field-surveillance'));
          await relay.fetch('https://broadcast.internal/signal',{method:'POST',signal:AbortSignal.timeout(2500)});
        }catch{/* The durable setting was already saved. */}
      }
      // Record only successful administrator control changes. Journal failure
      // must never prevent or roll back an emergency blackout.
      let journalRecorded=false;
      try{
        await db.prepare('INSERT INTO broadcast_control_log(revision,at,action,camera_id,blackout,disabled_mask) VALUES(?,?,?,?,?,?)')
          .bind(row.updated,now,action,cameraId||null,row.blackout,row.disabled_mask).run();
        journalRecorded=true;
        await db.prepare('DELETE FROM broadcast_control_log WHERE at<?').bind(day-91*DAY).run();
      }catch{/* Control state is authoritative even if the journal is unavailable. */}
      return json({...publicState(row),journalRecorded});
    }
    if(url.searchParams.get('activity')==='1' && ['/api/visitor-intelligence','/api/visitor-intelligence/summary'].includes(url.pathname)) {
      // Verified Firebase administrator token required for both reads and writes.
      // Only the verified JWT subject is retained. No IP, email, note text or case content.
      if(!((request.method==='GET'&&url.pathname.endsWith('/summary'))||(request.method==='POST'&&url.pathname==='/api/visitor-intelligence')))return json({error:'Method not allowed'},405);
      if(await authorizeAdmin(request,env)!==true)return json({error:'Unauthorized'},403);
      const bearer=/^Bearer\s+([^\s]+)$/i.exec(request.headers.get('Authorization')||'');
      let actor='';
      try {
        const claims=JSON.parse(atob(bearer[1].split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));
        actor=claims.sub||claims.user_id||'';
      } catch { return json({error:'Invalid authenticated identity'},403); }
      if(typeof actor!=='string'||!/^[-_A-Za-z0-9]{1,128}$/.test(actor))return json({error:'Invalid authenticated identity'},403);
      if(!(await limiter.limit({key:'admin-activity:'+actor})).success)return json({error:'Rate limit'},429);
      if(request.method==='GET') {
        const limit=Math.min(100,Math.max(1,Number.parseInt(url.searchParams.get('limit')||'50',10)||50));
        const rows=await db.prepare('SELECT id,at,actor,action,target_type AS targetType,target_id AS targetId,previous_status AS previousStatus,next_status AS nextStatus FROM admin_activity ORDER BY at DESC,id DESC LIMIT ?').bind(limit).all();
        return json({rows:rows.results||[],updated:now,scope:'Dashboard actions only; not an immutable Firestore audit log'});
      }
      if(!origins.has(origin))return json({error:'Origin required'},403);
      if(Number(request.headers.get('Content-Length')||0)>1024)return json({error:'Invalid body'},400);
      const stream=request.body?.getReader();if(!stream)return json({error:'Invalid body'},400);
      const decoder=new TextDecoder();let size=0,raw='';
      while(true){const {done,value}=await stream.read();if(done)break;size+=value.byteLength;
        if(size>1024){await stream.cancel();return json({error:'Invalid body'},400);}
        raw+=decoder.decode(value,{stream:true});}
      raw+=decoder.decode();
      let entry;try{entry=JSON.parse(raw);}catch{return json({error:'Invalid JSON'},400);}
      const actions={
        archive_seed:'case',research_draft_create:'draft',
        submission_status:'submission',correction_status:'correction',tiktok_link:'tiktok'
      };
      const statuses=new Set(['','Pending','Needs Info','Approved','Rejected','Open','Resolved','Dismissed','Source Review','Published']);
      if(!entry||typeof entry!=='object'||Array.isArray(entry)||
        Object.keys(entry).some(k=>!['action','targetType','targetId','previousStatus','nextStatus'].includes(k))||
        !Object.hasOwn(actions,entry.action)||entry.targetType!==actions[entry.action]||
        typeof entry.targetId!=='string'||!/^[-_A-Za-z0-9]{1,128}$/.test(entry.targetId)||
        !statuses.has(entry.previousStatus??'')||!statuses.has(entry.nextStatus??''))return json({error:'Invalid activity entry'},400);
      const id=crypto.randomUUID();
      await db.prepare('INSERT INTO admin_activity(id,at,actor,action,target_type,target_id,previous_status,next_status) VALUES(?,?,?,?,?,?,?,?)')
        .bind(id,now,actor,entry.action,entry.targetType,entry.targetId,entry.previousStatus||'',entry.nextStatus||'').run();
      return json({recorded:true,id},201);
    }
    if(url.pathname.endsWith('/summary')) {
      if(request.method!=='GET')return json({error:'Method not allowed'},405);
      if(await authorizeAdmin(request,env)!==true)return json({error:'Unauthorized'},403);
      if(url.searchParams.get('cameras')==='1') {
        if(!(await limiter.limit({key:'camera-summary:'+(request.headers.get('CF-Connecting-IP')||'unknown')})).success)return json({error:'Rate limit'},429);
        const ranges=new Map([['24h',1],['7d',7],['30d',30],['90d',90]]);
        const range=url.searchParams.get('range')||'7d';
        if(!ranges.has(range))return json({error:'Invalid camera reporting range'},400);
        const since=hour-(ranges.get(range)*24-1)*HOUR;
        const results=await db.batch([
          db.prepare("SELECT event,dimension,SUM(count) AS count,SUM(total) AS total FROM visitor_metrics_hourly WHERE hour>=? AND event IN ('live_cameras','camera_select','camera_retry','camera_stop','camera_source','camera_seconds','camera_device') GROUP BY event,dimension").bind(since),
          db.prepare("SELECT CAST(strftime('%H',hour/1000,'unixepoch') AS INTEGER) AS hour,SUM(count) AS count FROM visitor_metrics_hourly WHERE hour>=? AND event='camera_select' GROUP BY 1 ORDER BY 1").bind(since),
          db.prepare("SELECT revision,at,action,camera_id AS cameraId,blackout,disabled_mask AS disabledMask FROM broadcast_control_log ORDER BY revision DESC LIMIT 50")
        ]);
        return json({range,since,updated:now,rows:results[0].results||[],hourly:results[1].results||[],journal:results[2].results||[],retainedDays:91});
      }
      if(url.searchParams.get('archivist')==='1') {
        if(!(await limiter.limit({key:'archivist-summary:'+(request.headers.get('CF-Connecting-IP')||'unknown')})).success)return json({error:'Rate limit'},429);
        const range=url.searchParams.get('range')||'7d';
        const windows=new Map([['today',day],['7d',hour-(7*24-1)*HOUR],['30d',hour-(30*24-1)*HOUR],['90d',hour-(90*24-1)*HOUR],['all',day-91*DAY]]);
        if(!windows.has(range))return json({error:'Invalid Archivist reporting range'},400);
        const since=windows.get(range);
        const report=await db.prepare("SELECT event, SUM(count) AS count FROM visitor_metrics_hourly WHERE hour>=? AND dimension='all' AND event IN ('archivist_visitor','archivist_conversation','archivist_question','archivist_response','archivist_active_browser_day') GROUP BY event").bind(since).all();
        const counts=Object.fromEntries(['archivist_visitor','archivist_conversation','archivist_question','archivist_response','archivist_active_browser_day'].map(event=>[event,0]));
        for(const row of report.results||[])if(Object.hasOwn(counts,row.event))counts[row.event]=Number(row.count)||0;
        return json({range,since,updated:now,retainedDays:91,counts});
      }
      if(!(await limiter.limit({key:'summary:'+ (request.headers.get('CF-Connecting-IP')||'unknown')})).success)return json({error:'Rate limit'},429);
      const days=new Map([['24h',1],['7d',7],['30d',30],['90d',90]]).get(url.searchParams.get('range'))??7;
      const since=hour-(days*24-1)*HOUR;
      const results=await db.batch([
        db.prepare('SELECT event, dimension, SUM(count) AS count, SUM(total) AS total FROM visitor_metrics_hourly WHERE hour>=? GROUP BY event,dimension ORDER BY event,count DESC').bind(since),
        db.prepare("SELECT strftime('%Y-%m-%d',hour/1000,'unixepoch') AS day,SUM(count) AS count FROM visitor_metrics_hourly WHERE hour>=? AND event='session_start' GROUP BY day ORDER BY day").bind(since),
        db.prepare('SELECT COUNT(*) AS detected FROM app_installations WHERE first_seen>=?').bind(since),
        db.prepare("SELECT event,SUM(count) AS n FROM visitor_metrics_hourly WHERE hour>=? AND event IN ('growth_visitor','growth_registration') GROUP BY event").bind(day-(days-1)*DAY)
      ]);
      const firstDay=Object.fromEntries(results[3].results.map(row=>[row.event,Number(row.n)]));
      const funnel={newBrowsers:firstDay.growth_visitor||0,converted:firstDay.growth_registration||0};
      const rows=[],ambienceGeo=[];
      for(const row of results[0].results) {
        if(listeningEvents.has(row.event))ambienceGeo.push({event:row.event,dimension:row.dimension,count:row.count});
        else rows.push(row);
      }
      return json({funnel,ambienceGeo,rows,trend:results[1].results,detected:Number(results[2].results[0]?.detected||0),since,updated:now});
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

