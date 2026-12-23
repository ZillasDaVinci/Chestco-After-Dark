import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {handleVisitorIntelligence as handle} from './handler.mjs';
const sql=new DatabaseSync(':memory:');
sql.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
sql.exec(readFileSync(new URL('../phase3/schema.sql',import.meta.url),'utf8'));
sql.exec('CREATE TABLE app_installations (first_seen INTEGER); INSERT INTO app_installations VALUES ('+Date.now()+')');
const prepare=(q,params=[])=>({bind:(...p)=>prepare(q,p),first:async()=>sql.prepare(q).get(...params),run:async()=>sql.prepare(q).run(...params),all:async()=>({results:sql.prepare(q).all(...params)}),q,params});
const db={prepare,batch:async statements=>{sql.exec('BEGIN');try{const result=statements.map(({q,params})=>q.startsWith('SELECT')?{results:sql.prepare(q).all(...params)}:sql.prepare(q).run(...params));sql.exec('COMMIT');return result;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const env={INSTALL_DB:db,VISITOR_RATE_LIMITER:{limit:async()=>({success:true})}};
const origin='https://chestcoafterdark.com';
const req=(path,method='GET',data,headers={},cf={country:'US',regionCode:'PA'})=>{const r=new Request('https://worker.example/api/visitor-intelligence'+path,{method,headers:{Origin:origin,...headers},...(data===undefined?{}:{body:JSON.stringify(data)})});Object.defineProperty(r,'cf',{value:cf});return r;};
const admin=async()=>true, anon=async()=>false;
const post=(events,headers)=>handle(req('','POST',events,headers),env,anon);
assert.equal((await handle(req('/summary'),env,anon)).status,403);
assert.equal((await post([{event:'search',dimension:'private text'}])).status,400);
assert.equal((await post([{event:'game_start',dimension:'secret'}])).status,400);
assert.equal((await post([{event:'game_seconds',value:50000}])).status,400);
assert.equal((await post([{event:'search_no_results',dimension:'private'}])).status,400);
assert.equal((await post([{event:'search_result_open',dimension:'private'}])).status,400);

assert.equal((await post([{event:'game_start',dimension:'phone'},{event:'game_complete'},{event:'game_seconds',value:60},{event:'game_quick_scan'},{event:'search_has_results'},{event:'search_no_results'},{event:'search_result_open',dimension:'CADA-0001'},{event:'game_return_visit'},{event:'game_banner_click'}])).status,200);

assert.equal((await post([{event:'session_start',source:'arbitrary secret',campaign:'none'}])).status,400);
assert.equal((await post([{event:'unknown'}])).status,400);
assert.equal((await post([{event:'search',email:'private'}])).status,400);
assert.equal((await post(Array(17).fill({event:'search'}))).status,400);
assert.equal((await post([{event:'search'}],{Origin:'https://other.example'})).status,403);
assert.equal((await post([{event:'search'}],{'Sec-GPC':'1'})).status,200);
const pre=await handle(req('','OPTIONS'),env,anon);assert.equal(pre.status,204);assert.equal(pre.headers.get('Access-Control-Allow-Origin'),origin);
const one=[{event:'session_start',source:'tiktok',campaign:'archive'},{event:'page_view',dimension:'archive'},{event:'dossier_view',dimension:'CADA-0001'},{event:'install_click'},{event:'install_prompt'},{event:'install_accepted'},{event:'install_dismissed'},{event:'install_manual_guide'},{event:'citation_click'},{event:'map_interaction'},{event:'share_click'},{event:'search'},{event:'podcast_start'},{event:'podcast_complete'},{event:'archivist_question'},{event:'live_cameras'}];
const two=[{event:'investigation_game'},{event:'engaged_seconds',value:30},{event:'navigation_ms',value:1000},{event:'lcp_ms',value:2200},{event:'dossier_view',dimension:'CADA-0001'}];
for(const events of [one,two]){const response=await post(events);assert.equal(response.status,200);assert.equal((await response.json()).recorded,true);}
const summary=await (await handle(req('/summary?range=7d'),env,admin)).json();
const lookup=(event,dimension='all')=>summary.rows.find(r=>r.event===event&&r.dimension===dimension);
assert.equal(lookup('region','PA').count,1);assert.equal(lookup('source','tiktok').count,1);assert.equal(lookup('campaign','archive').count,1);assert.equal(lookup('search').count,1);assert.equal(lookup('dossier_view','CADA-0001').count,2);
assert.equal(lookup('engaged_seconds').total,30);assert.equal(lookup('navigation_ms').total,1000);assert.equal(lookup('lcp_ms').total,2200);assert.equal(summary.detected,1);assert.equal(summary.trend[0].count,1);
assert.equal(lookup('podcast_complete').count,1);assert.equal(lookup('investigation_game').count,1);
// Separate simulated public and verified administrator requests, using the actual D1 SQL.
const bc=(action,cameraId,auth=admin)=>handle(req('?broadcast=1','POST',{action,...(cameraId?{cameraId}:{})}),env,auth);
const getBroadcast=async()=>{const r=await handle(req('?broadcast=1'),env,anon);assert.equal(r.status,200);return r.json();};
assert.deepEqual(await getBroadcast(),{blackout:false,disabled:[],updated:0});
assert.equal((await handle(req('?broadcast=1&admin=1'),env,anon)).status,403);
assert.equal((await handle(req('?broadcast=1&admin=1'),env,admin)).status,200);
assert.equal((await bc('suspend-all',undefined,anon)).status,403);
assert.equal((await bc('suspend-camera','CAM-16')).status,400);
assert.equal((await bc('suspend-camera','invalid')).status,400);
assert.equal((await bc('invalid')).status,400);
assert.equal((await handle(req('?broadcast=1','POST',{action:'suspend-all'},{Origin:'https://other.example'}),env,admin)).status,403);
for(let i=1;i<=15;i++)assert.equal((await bc('suspend-camera','CAM-'+String(i).padStart(2,'0'))).status,200);
assert.equal((await getBroadcast()).disabled.length,15);
assert.equal((await bc('suspend-all')).status,200);
assert.equal((await getBroadcast()).blackout,true);
assert.equal((await bc('restore-camera','CAM-15')).status,200);
assert.equal((await getBroadcast()).blackout,true);
assert.equal((await getBroadcast()).disabled.length,14);
assert.equal((await bc('restore-all')).status,200);
assert.deepEqual((await getBroadcast()).disabled,[]);
assert.equal((await getBroadcast()).blackout,false);
assert.equal((await bc('suspend-camera','CAM-02')).status,200);
assert.deepEqual((await getBroadcast()).disabled,['CAM-02']);
assert.equal((await bc('restore-camera','CAM-02')).status,200);
assert.deepEqual((await getBroadcast()).disabled,[]);
let signals=0;
const relayEnv={...env,BROADCAST_RELAY:{idFromName:n=>n,get:()=>({fetch:async(url,opts)=>{assert.equal(url,'https://broadcast.internal/signal');assert.equal(opts.method,'POST');assert.equal((await getBroadcast()).blackout,signals===0);signals++;return new Response(null,{status:204});}})}};
const notify=(action,auth=admin)=>handle(req('?broadcast=1','POST',{action}),relayEnv,auth);
assert.equal((await notify('suspend-all',anon)).status,403);assert.equal(signals,0);
assert.equal((await notify('suspend-all')).status,200);assert.equal(signals,1);
assert.equal((await notify('restore-all')).status,200);assert.equal(signals,2);
const failingRelay={...env,BROADCAST_RELAY:{idFromName:n=>n,get:()=>({fetch:async()=>{throw Error('offline');}})}};
assert.equal((await handle(req('?broadcast=1','POST',{action:'suspend-all'}),failingRelay,admin)).status,200);
assert.equal((await getBroadcast()).blackout,true);
assert.equal((await bc('restore-all')).status,200);
console.log('PASS: public state, admin-only control, all 15 camera IDs, master precedence, individual restore, restore all, authorized signal after D1 commit and relay failure fallback');
const aiNames=['archivist_visitor','archivist_active_browser_day','archivist_conversation','archivist_question','archivist_response'];
assert.equal((await post(aiNames.map(event=>({event})))).status,200);
assert.equal((await post([{event:'archivist_question',question:'private'}])).status,400);
assert.equal((await post([{event:'archivist_response',dimension:'private'}])).status,400);
const aiReport=async(range)=>{const r=await handle(req('/summary?archivist=1&range='+range),env,admin);assert.equal(r.status,200);return r.json();};
assert.equal((await handle(req('/summary?archivist=1'),env,anon)).status,403);
assert.equal((await handle(req('/summary?archivist=1&range=invalid'),env,admin)).status,400);
const today=Math.floor(Date.now()/86400000)*86400000;
for (const days of [1,8,35,90,92])sql.prepare("INSERT INTO visitor_metrics_hourly(hour,event,dimension,count,total) VALUES(?,'archivist_response','all',1,0)").run(today-days*86400000);
for(const [range,expected] of [['today',1],['7d',2],['30d',3],['90d',4],['all',5]]){
  const report=await aiReport(range);assert.equal(report.range,range);assert.equal(report.counts.archivist_response,expected);
  for(const key of aiNames)if(key!=='archivist_response')assert.equal(report.counts[key],key==='archivist_question'?2:1);
}
console.log('PASS: five anonymous AI events, input privacy, authorization and precise reporting periods');
// Camera metrics and control journal use the existing anonymous aggregate and admin-only routes.
assert.equal((await post([{event:'camera_select',dimension:'CAM-01'},{event:'camera_retry',dimension:'CAM-01'},{event:'camera_stop',dimension:'CAM-07'},{event:'camera_source',dimension:'CAM-15'},{event:'camera_seconds',dimension:'CAM-01',value:60},{event:'camera_device',dimension:'tablet'}])).status,200);
for(const e of [{event:'camera_select',dimension:'CAM-16'},{event:'camera_select',dimension:'private'},{event:'camera_seconds',dimension:'CAM-01',value:61},{event:'camera_device',dimension:'private'},{event:'camera_source',dimension:'CAM-01',value:1}])assert.equal((await post([e])).status,400);
const cameraReport=async(range,auth=admin)=>handle(req('/summary?cameras=1&range='+range),env,auth);
assert.equal((await cameraReport('7d',anon)).status,403);
assert.equal((await cameraReport('invalid')).status,400);
for(const range of ['24h','7d','30d','90d']){
  const response=await cameraReport(range);assert.equal(response.status,200);const report=await response.json();
  assert.equal(report.range,range);
  assert.equal(report.rows.find(r=>r.event==='camera_seconds'&&r.dimension==='CAM-01').total,60);
  assert.equal(report.rows.find(r=>r.event==='camera_select'&&r.dimension==='CAM-01').count,1);
  assert.equal(report.rows.find(r=>r.event==='camera_retry'&&r.dimension==='CAM-01').count,1);
  assert.equal(report.rows.find(r=>r.event==='camera_stop'&&r.dimension==='CAM-07').count,1);
  assert.equal(report.rows.find(r=>r.event==='camera_source'&&r.dimension==='CAM-15').count,1);
  assert.equal(report.rows.find(r=>r.event==='camera_device'&&r.dimension==='tablet').count,1);
  assert.equal(report.hourly.reduce((n,r)=>n+r.count,0),1);
  assert(report.journal.length>15&&report.journal[0].action==='restore-all');
  assert(report.journal.every((r,i)=>i===0||r.revision<report.journal[i-1].revision));
  assert(!report.journal.some(r=>r.actor||r.email||r.ip));
}
const brokenJournal={...env,INSTALL_DB:{...db,prepare(q){if(q.startsWith('INSERT INTO broadcast_control_log'))throw Error('journal failure');return db.prepare(q);}}};
const emergency=await handle(req('?broadcast=1','POST',{action:'suspend-all'}),brokenJournal,admin);
assert.equal(emergency.status,200);assert.equal((await emergency.json()).journalRecorded,false);assert.equal((await getBroadcast()).blackout,true);
await bc('restore-all');assert.equal((await getBroadcast()).blackout,false);
console.log('PASS: camera metrics, bounded inputs, four reporting ranges, protected anonymous aggregates, ordered control journal, and emergency blackout succeeds even when journal is unavailable');
assert.equal((await post([{event:'growth_registration',source:'google'}])).status,400);
assert.equal((await post([{event:'growth_visitor',dimension:'member'}])).status,400);
assert.equal((await post([{event:'growth_visitor'},{event:'growth_registration'},{event:'session_start',source:'investigator',campaign:'archive_invite'}])).status,200);
const report28=await (await handle(req('/summary?range=7d'),env,admin)).json();
assert.deepEqual(report28.funnel,{newBrowsers:1,converted:1});
assert.equal(report28.rows.find(r=>r.event==='source'&&r.dimension==='investigator').count,1);
// Community/chat page views and isolated engagement/device metrics with strict input validation.
assert.equal((await post([{event:'page_view',dimension:'community'},{event:'page_view',dimension:'chat'}])).status,200);
assert.equal((await post([{event:'eng_device',dimension:'phone'},{event:'eng_returning_visitor'},{event:'eng_offline_download'},{event:'eng_audio_resume'},{event:'eng_continue_reading'},{event:'eng_preset_save'},{event:'eng_mix_share'},{event:'eng_case_bookmark'},{event:'eng_submission_sent'},{event:'eng_correction_sent'},{event:'eng_tiktok_outbound'},{event:'eng_field_pass_download'},{event:'eng_chat_message'}])).status,200);
for(const badEng of [{event:'eng_device',dimension:'smartfridge'},{event:'eng_device'},{event:'eng_device',dimension:'phone',value:1},{event:'eng_offline_download',dimension:'CADA-0001'},{event:'eng_chat_message',dimension:'private text'},{event:'eng_unknown'}]){
  assert.equal((await post([badEng])).status,400);
}
const reportEng=await (await handle(req('/summary?range=7d'),env,admin)).json();
assert.equal(reportEng.rows.find(r=>r.event==='page_view'&&r.dimension==='community').count,1);
assert.equal(reportEng.rows.find(r=>r.event==='page_view'&&r.dimension==='chat').count,1);
assert.equal(reportEng.rows.find(r=>r.event==='eng_device'&&r.dimension==='phone').count,1);
assert.equal(reportEng.rows.find(r=>r.event==='eng_tiktok_outbound').count,1);
console.log('PASS: community/chat page views and isolated eng_* engagement/device validation');
// Anonymous listening milestones never accept client-supplied geography.
const milestones=['ambience_listen','ambience_asmr','ambience_deep'].map(event=>({event}));
const reports=async range=>(await handle(req('/summary?range='+range),env,admin)).json();
for(const bad of [{dimension:'US-PA'},{value:180},{campaign:'none'},{country:'US'},{source:'direct'},{id:'private'}]){
  assert.equal((await post([{...milestones[0],...bad}])).status,400);
}
assert.equal((await post([milestones[0],milestones[0]])).status,400);
for(const h of [{'Sec-GPC':'1'},{DNT:'1'}])assert.equal((await (await post(milestones,h)).json()).recorded,false);
assert.deepEqual((await reports('7d')).ambienceGeo,[]);
const beforeListening=new Map();
for(const range of ['24h','7d','30d','90d'])beforeListening.set(range,(await reports(range)).rows);
const sendFrom=async(cf,body=milestones)=>{
  const response=await handle(req('','POST',body,{},cf),env,anon);
  assert.equal(response.status,200);
};
await sendFrom({country:'US',regionCode:'PA',city:'Private City',postalCode:'private'});
await sendFrom({country:'US',regionCode:'CA'},milestones.slice(0,2));
await sendFrom({country:'US',regionCode:'invalid'},milestones.slice(0,1));
await sendFrom({country:'CA',regionCode:'ON'},milestones.slice(0,2));
for(const country of ['XX','T1',null,'private'])await sendFrom({country},milestones.slice(0,1));
const {listenerLocations,listenerLocationCsv}=await import('../src/lib/ambienceGeo.ts');
const hourly=Math.floor(Date.now()/3600000)*3600000;
for(const hours of [24,168,720,2160])sql.prepare("INSERT INTO visitor_metrics_hourly(hour,event,dimension,count,total) VALUES(?,'ambience_listen','GB',1,0)").run(hourly-hours*3600000);
for(const [range,n] of [['24h',0],['7d',1],['30d',2],['90d',3]]){
  const {rows,ambienceGeo}=await reports(range);
  assert(!rows.some(x=>x.event.startsWith('ambience_')));
  assert.deepEqual(rows,beforeListening.get(range));
  assert(!/private|city|postal|hour/i.test(JSON.stringify(ambienceGeo)));
  assert(ambienceGeo.every(row=>Object.keys(row).sort().join(',')==='count,dimension,event'));
  const locations=listenerLocations(ambienceGeo);
  assert.deepEqual(locations.countries[0],{code:'US',name:'United States',plays:3,asmr:2,deep:1});
  assert.deepEqual(locations.states.map(a=>[a.name,a.plays,a.asmr,a.deep]),[['Pennsylvania',1,1,1],['California',1,1,0],['Unknown',1,0,0]]);
  assert.equal(locations.countries.find(a=>a.name==='Canada').asmr,1);
  assert.equal(locations.countries.find(a=>a.code==='Unknown').plays,4);
  assert.equal(locations.countries.find(a=>a.code==='GB')?.plays||0,n);
  assert(listenerLocationCsv(range,locations).some(row=>row.join(',')===range+',us_state_deep_asmr_10m,Pennsylvania,1'));
}
assert.equal((await handle(req('/summary?range=7d'),env,anon)).status,403);
console.log('PASS: edge-only listener locations, country and state totals, unknown areas, four windows, opt-out, export and admin access');
sql.exec('UPDATE visitor_metric_budget SET units=6000');assert.equal((await post([{event:'search'}])).status,429);
assert.equal(sql.prepare("SELECT count FROM visitor_metrics_hourly WHERE event='search'").get().count,1);
const blocked={...env,VISITOR_RATE_LIMITER:{limit:async()=>({success:false})}};assert.equal((await handle(req('','POST',[{event:'search'}]),blocked,anon)).status,429);
console.log('PASS: aggregate event validation, all metric families, privacy opt-out, bounded input, CORS, administrator access, state attribution, ranges, daily budget, rate limiting and existing installation data');
import vm from 'node:vm';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
const browserCode=readFileSync(new URL('../public/visitor-intelligence.js',import.meta.url),'utf8');
function browser({optOut=false,staticPage,referrer='https://www.tiktok.com/',search='?utm_campaign=archive',local=new Map()}={}){
  const wl=new Map(),dl=new Map(),batches=[];const session=new Map();
  const add=(map,n,fn)=>{if(!map.has(n))map.set(n,[]);map.get(n).push(fn);};
  const window={addEventListener:(n,fn)=>add(wl,n,fn)};
  const document={currentScript:{dataset:{page:staticPage,case:staticPage==='case-detail'?'CADA-0001':undefined}},visibilityState:'visible',referrer,addEventListener:(n,fn)=>add(dl,n,fn)};
  class HTMLAudioElement{};class Element{};
  vm.runInNewContext(browserCode,{window,document,navigator:{globalPrivacyControl:optOut},location:{search},sessionStorage:{getItem:k=>session.get(k),setItem:(k,v)=>session.set(k,v)},localStorage:{getItem:k=>local.get(k),setItem:(k,v)=>local.set(k,v)},URL,URLSearchParams,Date,Math,WeakSet,Element,HTMLAudioElement,fetch:(_url,opts)=>{batches.push(JSON.parse(opts.body));return Promise.resolve({});},setTimeout:()=>1,clearTimeout:()=>{},setInterval:()=>{},performance:{getEntriesByType:()=>[]}});
  const fire=(map,n,e)=>{for(const fn of map.get(n)||[])fn(e);};return {batches,progress:(seconds,pageSeconds=seconds)=>fire(wl,'chestco:ambience-progress',{detail:{seconds,pageSeconds}}),hide:()=>{document.visibilityState='hidden';},metric:(event,dimension)=>fire(wl,'chestco:visitor-metric',{detail:{event,dimension}}),pagehide:()=>fire(wl,'pagehide'),audio:()=>new HTMLAudioElement,doc:(n,e)=>fire(dl,n,e)};
}
const b=browser();b.metric('page_view','home');b.metric('page_view','home');b.metric('dossier_view','CADA-0001');b.metric('pause');b.metric('search');b.pagehide();assert.equal(b.batches.flat().filter(e=>e.event==='page_view').length,1);assert.equal(b.batches.flat().filter(e=>e.event==='search').length,0);assert.equal(b.batches.flat()[0].source,'tiktok');assert.equal(b.batches.flat()[0].campaign,'archive');
const privateBrowser=browser({optOut:true});privateBrowser.metric('page_view','home');privateBrowser.pagehide();assert.equal(privateBrowser.batches.length,0);
const podcast=browser({staticPage:'podcast'});const audio=podcast.audio();podcast.doc('play',{target:audio});podcast.doc('play',{target:audio});podcast.doc('ended',{target:audio});podcast.pagehide();assert.equal(podcast.batches.flat().filter(e=>e.event==='podcast_start').length,1);assert.equal(podcast.batches.flat().filter(e=>e.event==='podcast_complete').length,1);
const local=new Map();
const ai=browser({local});ai.metric('archivist_question');ai.metric('archivist_conversation');ai.metric('archivist_response');ai.metric('archivist_question');ai.pagehide();
const sameBrowser=browser({local});sameBrowser.metric('archivist_question');sameBrowser.pagehide();
const aiEvents=[...ai.batches.flat(),...sameBrowser.batches.flat()];
for(const name of ['archivist_visitor','archivist_active_browser_day','archivist_conversation','archivist_response'])assert.equal(aiEvents.filter(e=>e.event===name).length,1);
assert.equal(aiEvents.filter(e=>e.event==='archivist_question').length,3);
const privateAi=browser({optOut:true,local:new Map()});privateAi.metric('archivist_question');privateAi.pagehide();assert.equal(privateAi.batches.length,0);
console.log('PASS: first and daily browser detection, reload deduplication, event collection and opt-out');
const tmp=mkdtempSync(join(tmpdir(),'visitor-static-'));try{
  for(const file of ['index.html','cases/cada-0001/index.html','podcast/index.html','privacy/index.html','feed-lab.html','paranormal-watch-lab.html','404.html']){
    const full=join(tmp,'dist',file);mkdirSync(join(full,'..'),{recursive:true});writeFileSync(full,'<!doctype html><html><body>test</body></html>');
  }
  writeFileSync(join(tmp,'dist','visitor-intelligence.js'),browserCode);
  const script=new URL('../scripts/inject-visitor-intelligence.mjs',import.meta.url);
  const proc=spawnSync(process.execPath,[script.pathname],{cwd:tmp,encoding:'utf8'});assert.equal(proc.status,0,proc.stderr);
  const get=p=>readFileSync(join(tmp,'dist',p),'utf8');assert.ok(get('cases/cada-0001/index.html').includes('src="../../visitor-intelligence.js" data-page="case-detail" data-case="CADA-0001"'));
  assert.ok(get('podcast/index.html').includes('data-page="podcast"'));assert.ok(get('feed-lab.html').includes('data-page="live-cameras"'));assert.ok(get('paranormal-watch-lab.html').includes('data-page="investigation-game"'));assert.ok(!get('privacy/index.html').includes('visitor-intelligence.js'));assert.ok(!get('404.html').includes('visitor-intelligence.js'));
}finally{rmSync(tmp,{recursive:true,force:true});}
console.log('PASS: browser event deduplication, opt-out, admin pause, attribution, podcast lifecycle, static page integration and private/error-page exclusion');


const store28=new Map(),newBrowser=browser({local:store28,search:'?ref=i_'+'a'.repeat(32)+'&utm_campaign=archive_invite'});
newBrowser.metric('page_view','home');newBrowser.metric('growth_registration');newBrowser.metric('growth_registration');newBrowser.pagehide();
const back=browser({local:store28});back.metric('page_view','archive');back.metric('growth_registration');back.pagehide();
const observed=[...newBrowser.batches,...back.batches].flat();
assert.equal(observed.filter(e=>e.event==='growth_visitor').length,1);
assert.equal(observed.filter(e=>e.event==='growth_registration').length,1);
assert.equal(observed[0].source,'investigator');
assert(!JSON.stringify(observed).includes('a'.repeat(32)));
const repeat=browser({local:new Map([['chestco:growth:first-day','2000-01-01']])});
repeat.metric('growth_registration');repeat.pagehide();
assert(!repeat.batches.flat().some(e=>e.event.startsWith('growth_')));
console.log('PASS first-day visitor funnel, late registration exclusion, opaque referral attribution, reload and registration deduplication');

const listening=browser();
listening.progress(0); listening.progress(9); listening.progress(9,600); listening.progress(NaN);
listening.metric('pause');listening.progress(720);listening.pagehide();
assert.equal(listening.batches.length,0);
listening.metric('resume');listening.progress(10);listening.progress(150);listening.hide();
listening.progress(250,100);listening.progress(320,179);
assert.deepEqual(listening.batches.flat(),milestones.slice(0,1));
listening.progress(340,180);listening.progress(400,240);listening.progress(900,600);listening.progress(1000,700);
listening.pagehide();
assert.deepEqual(listening.batches.flat(),milestones);
privateBrowser.progress(600);privateBrowser.pagehide();assert.equal(privateBrowser.batches.length,0);
const feeds=browser({staticPage:'live-cameras'});feeds.progress(600);feeds.pagehide();
assert(feeds.batches.some(batch=>JSON.stringify(batch)===JSON.stringify(milestones)));
console.log('PASS: once per milestone, separate batches, real background playback, admin pause and opt-out');
// Client-side unknown page_view sanitization, eng_* batch isolation, and returning visitor detection.
const engBrowser=browser({local:new Map([['chestco:growth:first-day','2000-01-01']])});
engBrowser.metric('page_view','community');
engBrowser.metric('page_view','chat');
engBrowser.metric('page_view','future-unlisted-view');
engBrowser.metric('eng_tiktok_outbound');
engBrowser.pagehide();
const engFlat=engBrowser.batches.flat();
assert.equal(engFlat.filter(e=>e.event==='page_view'&&e.dimension==='community').length,1);
assert.equal(engFlat.filter(e=>e.event==='page_view'&&e.dimension==='chat').length,1);
assert.equal(engFlat.filter(e=>e.event==='page_view'&&e.dimension==='other').length,1);
assert.equal(engFlat.filter(e=>e.event==='page_view'&&e.dimension==='future-unlisted-view').length,0);
assert.equal(engFlat.filter(e=>e.event==='eng_device'&&e.dimension==='desktop').length,1);
assert.equal(engFlat.filter(e=>e.event==='eng_returning_visitor').length,1);
assert.equal(engFlat.filter(e=>e.event==='eng_tiktok_outbound').length,1);
// Verify eng_* events never share a POST batch with base events (rolling-deploy safety).
for(const batch of engBrowser.batches){
  const hasEng=batch.some(e=>e.event.startsWith('eng_'));
  const hasBase=batch.some(e=>!e.event.startsWith('eng_')&&!e.event.startsWith('growth_')&&!e.event.startsWith('camera_')&&!e.event.startsWith('ambience_'));
  assert.equal(hasEng&&hasBase,false);
}
console.log('PASS: unknown page_view fallback, isolated eng_* batches, site-wide device and returning visitor tracking');
await import('./ambience-test.mjs');
