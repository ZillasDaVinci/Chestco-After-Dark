import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {handleVisitorIntelligence as handle} from './handler.mjs';
const sql=new DatabaseSync(':memory:');
sql.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
sql.exec('CREATE TABLE app_installations (first_seen INTEGER); INSERT INTO app_installations VALUES ('+Date.now()+')');
const prepare=(q,params=[])=>({bind:(...p)=>prepare(q,p),first:async()=>sql.prepare(q).get(...params),run:async()=>sql.prepare(q).run(...params),all:async()=>({results:sql.prepare(q).all(...params)}),q,params});
const db={prepare,batch:async statements=>{sql.exec('BEGIN');try{const result=statements.map(({q,params})=>q.startsWith('SELECT')?{results:sql.prepare(q).all(...params)}:sql.prepare(q).run(...params));sql.exec('COMMIT');return result;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const env={INSTALL_DB:db,VISITOR_RATE_LIMITER:{limit:async()=>({success:true})}};
const origin='https://chestcoafterdark.com';
const req=(path,method='GET',data,headers={})=>{const r=new Request('https://worker.example/api/visitor-intelligence'+path,{method,headers:{Origin:origin,...headers},...(data===undefined?{}:{body:JSON.stringify(data)})});Object.defineProperty(r,'cf',{value:{country:'US',regionCode:'PA'}});return r;};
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
function browser({optOut=false,staticPage,referrer='https://www.tiktok.com/',search='?utm_campaign=archive'}={}){
  const wl=new Map(),dl=new Map(),batches=[];const session=new Map();
  const add=(map,n,fn)=>{if(!map.has(n))map.set(n,[]);map.get(n).push(fn);};
  const window={addEventListener:(n,fn)=>add(wl,n,fn)};
  const document={currentScript:{dataset:{page:staticPage,case:staticPage==='case-detail'?'CADA-0001':undefined}},visibilityState:'visible',referrer,addEventListener:(n,fn)=>add(dl,n,fn)};
  class HTMLAudioElement{};class Element{};
  vm.runInNewContext(browserCode,{window,document,navigator:{globalPrivacyControl:optOut},location:{search},sessionStorage:{getItem:k=>session.get(k),setItem:(k,v)=>session.set(k,v)},URL,URLSearchParams,Date,Math,WeakSet,Element,HTMLAudioElement,fetch:(_url,opts)=>{batches.push(JSON.parse(opts.body));return Promise.resolve({});},setTimeout:()=>1,clearTimeout:()=>{},setInterval:()=>{},performance:{getEntriesByType:()=>[]}});
  const fire=(map,n,e)=>{for(const fn of map.get(n)||[])fn(e);};return {batches,metric:(event,dimension)=>fire(wl,'chestco:visitor-metric',{detail:{event,dimension}}),pagehide:()=>fire(wl,'pagehide'),audio:()=>new HTMLAudioElement,doc:(n,e)=>fire(dl,n,e)};
}
const b=browser();b.metric('page_view','home');b.metric('page_view','home');b.metric('dossier_view','CADA-0001');b.metric('pause');b.metric('search');b.pagehide();assert.equal(b.batches.flat().filter(e=>e.event==='page_view').length,1);assert.equal(b.batches.flat().filter(e=>e.event==='search').length,0);assert.equal(b.batches.flat()[0].source,'tiktok');assert.equal(b.batches.flat()[0].campaign,'archive');
const privateBrowser=browser({optOut:true});privateBrowser.metric('page_view','home');privateBrowser.pagehide();assert.equal(privateBrowser.batches.length,0);
const podcast=browser({staticPage:'podcast'});const audio=podcast.audio();podcast.doc('play',{target:audio});podcast.doc('play',{target:audio});podcast.doc('ended',{target:audio});podcast.pagehide();assert.equal(podcast.batches.flat().filter(e=>e.event==='podcast_start').length,1);assert.equal(podcast.batches.flat().filter(e=>e.event==='podcast_complete').length,1);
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
