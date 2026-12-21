import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {handleInstallAnalytics} from '../install-analytics/handler.mjs';
import {handleVisitorIntelligence} from '../visitor-intelligence/handler.mjs';
const ACCOUNT = '5c98fbf5992bdff038ac5ec44e1d1c8f';
const WORKER = 'chestco-ai-archivist';
const ORIGIN = 'https://chestcoafterdark.com';
const LIVE = 'https://chestco-ai-archivist.zillaswheelsndeals.workers.dev';
const API = 'https://api.cloudflare.com/client/v4/accounts/'+ACCOUNT;
const LEGACY = '/workers/scripts/'+WORKER;
const VERSIONS = '/workers/workers/'+WORKER+'/versions';
const token = process.env.CLOUDFLARE_API_TOKEN;
assert(token, 'Cloudflare API secret is not configured');
const handler = readFileSync(new URL('../install-analytics/handler.mjs',import.meta.url),'utf8');
const visitorHandler = readFileSync(new URL('../visitor-intelligence/handler.mjs',import.meta.url),'utf8');
const schema = readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
const visitorModuleName = 'chestco-visitor-handler.mjs';

const originalHash = createHash('sha256').update(readFileSync(new URL('../install-analytics/handler.mjs',import.meta.url))).digest('hex');
const originalVisitorHash = createHash('sha256').update(readFileSync(new URL('../visitor-intelligence/handler-baseline.mjs',import.meta.url))).digest('hex');
const priorVisitorHash = 'c7cd6716639314266a3e5c11c95168d751c6bf61c3281931d66b224625d94b5a';
const sha = buffer=>createHash('sha256').update(buffer).digest('hex');
const moduleName='chestco-install-handler.mjs';
const log = s => console.log(s);
async function api(path, method='GET', body) {
  const r=await fetch(API+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:'error',signal:AbortSignal.timeout(30000)});
  const j=await r.json().catch(()=>({}));
  if(!r.ok || !j.success) {
    const codes=(j.errors||[]).map(e=>e.code).filter(Number.isFinite).join(',');
    throw new Error(method+' Cloudflare '+path.replace(ACCOUNT,'[account]')+' failed: HTTP '+r.status+' (codes '+codes+')');
  }
  return j.result;
}
function canonical(x) {
  if(Array.isArray(x))return x.map(canonical);
  if(x && typeof x==='object') return Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]));
  return x;
}
const equal=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
async function active() {
  const d=await api(LEGACY+'/deployments');
  const v=d?.deployments?.[0]?.versions;
  assert(v?.length===1 && Number(v[0].percentage)===100,'Expected one active 100% version; refusing to change a split deployment');
  assert(v[0].version_id, 'Missing active version');
  return v[0].version_id;
}
async function getVersion(id, modules=false) {
  return api(VERSIONS+'/'+id+(modules?'?include=modules':''));
}
async function probe(path, options={}) {
  const r=await fetch(LIVE+path,{...options,headers:{Origin:ORIGIN,...options.headers},redirect:'error',signal:AbortSignal.timeout(20000)});
  const data=await r.json().catch(()=>null);
  return {status:r.status,data,cors:r.headers.get('Access-Control-Allow-Origin')};
}
async function snapshot() {
  const [health,analytics,google,install,visitor]=await Promise.all([probe('/api/health'),probe('/api/analytics'),probe('/api/google/search'),probe('/api/installations/summary'),probe('/api/visitor-intelligence/summary')]);
  assert(health.status===200 && health.data?.provider==='Cloudflare Workers AI','Existing Worker health check failed');
  assert([401,403].includes(analytics.status),'Existing analytics auth check failed');
  assert([401,403,404].includes(google.status),'Existing Google route check failed');
  assert(install.status===403&&visitor.status===403,'Existing reporting authorization changed');
  return {health:health.data,analytics:analytics.status,google:google.status,install:install.status,visitor:visitor.status};
}
async function deploy(id) {
  return api(LEGACY+'/deployments','POST',{strategy:'percentage',versions:[{version_id:id,percentage:100}]});
}
async function sql(db, query, params=[]) {
  const data=await api('/d1/database/'+db+'/query','POST',{sql:query,params});
  assert(Array.isArray(data) && data.length && data.every(x=>x.success===true),'D1 query failed');
  return data.flatMap(x=>x.results||[]);
}

const bindingNames=b=>b.map(x=>x.name).sort();
function checkBindings(old,newB) {
  assert(Array.isArray(newB)&&equal(bindingNames(old),bindingNames(newB)),'Worker bindings changed');
  for(const prior of old) {
    const item=newB.find(b=>b.name===prior.name);
    assert(item?.type===prior.type,'Binding type changed: '+prior.name);
    if(!['secret_text','secret_key'].includes(prior.type))assert(equal(item,prior),'Binding configuration changed: '+prior.name);
  }
}
async function actualReportTest(databaseId) {
  // Execute the exact candidate summary handler against production D1 using a
  // read-only adapter. Local test authorization does not modify live auth.
  const adapter={
    prepare(query){assert(/^(SELECT|WITH)\b/i.test(query),'Non-read-only test query');return {bind:(...params)=>({query,params})};},
    async batch(statements){return Promise.all(statements.map(async s=>({results:await sql(databaseId,s.query,s.params)})));}
  };
  const r=await handleInstallAnalytics(new Request(LIVE+'/api/installations/summary?range=7d',{headers:{Origin:ORIGIN}}),{INSTALL_DB:adapter},async()=>true);
  assert(r.status===200,'Candidate summary could not read live D1');
  const data=await r.json();
  assert(Array.isArray(data.platforms)&&data.platforms.length===8&&data.platforms.some(p=>p.name==='Android')&&data.platforms.some(p=>p.name==='iOS')&&Array.isArray(data.platformTrend)&&data.platformTrend.length>=7,'Live D1 platform summary shape invalid');
  for(const key of ['lifetime','detected','active','returning'])assert(data.platforms.reduce((a,p)=>a+p[key],0)===data[key]&&Number.isInteger(data[key])&&data[key]>=0,'Platform aggregate total mismatch');
  assert(data.platforms.every(p=>p.returning<=p.active&&p.active<=p.lifetime&&p.detected<=p.lifetime),'Impossible platform count');
  log('PASS: candidate summary computed against existing production D1 data; all operating-system totals reconcile (no records changed)');
}
async function actualVisitorReportTest(databaseId) {
  const adapter={prepare(query){
    assert(/^SELECT\b/i.test(query),'Non-read-only visitor test query');
    const bound=(params)=>({all:async()=>({results:await sql(databaseId,query,params)}),first:async()=>(await sql(databaseId,query,params))[0]??null});
    return {...bound([]),bind:(...params)=>bound(params)};
  }};
  const env={INSTALL_DB:adapter,VISITOR_RATE_LIMITER:{limit:async()=>({success:true})}};
  for(const range of ['today','7d','30d','90d','all']){
    const r=await handleVisitorIntelligence(new Request(LIVE+'/api/visitor-intelligence/summary?archivist=1&range='+range,{headers:{Origin:ORIGIN}}),env,async()=>true);
    assert(r.status===200,'Candidate AI report could not read production D1');
    const data=await r.json();
    assert(data.range===range&&['archivist_visitor','archivist_active_browser_day','archivist_conversation','archivist_question','archivist_response'].every(k=>Number.isInteger(data.counts?.[k])&&data.counts[k]>=0),'AI reporting aggregate shape invalid');
  }
  const r=await handleVisitorIntelligence(new Request(LIVE+'/api/visitor-intelligence?broadcast=1',{headers:{Origin:ORIGIN}}),env,async()=>false);
  const state=await r.json();assert(r.status===200&&typeof state.blackout==='boolean'&&Array.isArray(state.disabled),'Production blackout settings not readable');
  log('PASS: candidate reads existing production D1; all five AI reporting ranges and shared blackout state validated (no visitor data written or displayed)');
}
async function liveVisitorTest(){
  const state=await probe('/api/visitor-intelligence?broadcast=1');
  assert(state.status===200&&typeof state.data?.blackout==='boolean'&&Array.isArray(state.data.disabled)&&state.cors===ORIGIN,'Public broadcast state unavailable');
  assert((await probe('/api/visitor-intelligence?broadcast=1&admin=1')).status===403,'Broadcast admin status not protected');
  assert((await probe('/api/visitor-intelligence?broadcast=1',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'restore-all'})})).status===403,'Anonymous broadcast write not blocked');
  assert((await probe('/api/visitor-intelligence/summary?archivist=1&range=today')).status===403,'AI reporting not protected');
  log('PASS: live public blackout state, CORS, anonymous mutation denial, private AI reporting');
}
async function main(){
  const oldId=await active(), old=await getVersion(oldId,true);
  assert(old?.id===oldId&&Array.isArray(old.bindings)&&Array.isArray(old.modules)&&old.main_module&&old.compatibility_date,'Could not verify active Worker version');
  assert(!old.assets?.jwt&&!old.bindings.some(b=>['assets','durable_object_namespace'].includes(b.type))&&!old.containers?.length,'Unexpected complex deployment; refusing automatic update');
  assert(old.modules.every(m=>m.name&&m.content_type&&m.content_base64),'Missing module data');
  const install=old.modules.find(m=>m.name===moduleName);
  const visitor=old.modules.find(m=>m.name===visitorModuleName);
  assert(install&&visitor&&old.modules.some(m=>m.name===old.main_module),'Expected active installation and visitor modules');
  const binding=old.bindings.find(b=>b.name==='INSTALL_DB'&&b.type==='d1');
  assert(binding&&old.bindings.some(b=>b.name==='INSTALL_RATE_LIMITER')&&old.bindings.some(b=>b.name==='VISITOR_RATE_LIMITER'),'Expected analytics bindings');
  const db=binding.database_id||binding.id;assert(/^[0-9a-f-]{36}$/i.test(db),'Invalid existing database identifier');
  const current=sha(Buffer.from(install.content_base64,'base64')), desired=sha(Buffer.from(handler));
  const visitorCurrent=sha(Buffer.from(visitor.content_base64,'base64')), visitorDesired=sha(Buffer.from(visitorHandler));
  assert(current===originalHash&&current===desired,'Live installation module differs from the reviewed Phase 2 baseline; refusing overwrite');
  assert(visitorCurrent===originalVisitorHash||visitorCurrent===priorVisitorHash||visitorCurrent===visitorDesired,'Live visitor module differs from the reviewed baseline; refusing overwrite');
  const syntax=mkdtempSync(join(tmpdir(),'chestco-platform-'));try{
    for(const [name,content] of [['handler.mjs',handler],['visitor.mjs',visitorHandler]]){
      const file=join(syntax,name);writeFileSync(file,content,{mode:0o600});
      assert(spawnSync(process.execPath,['--check',file],{stdio:'ignore'}).status===0,'Candidate syntax validation failed: '+name);
    }
  }finally{rmSync(syntax,{recursive:true,force:true});}
  const before=await snapshot();
  // Additive migration: no existing tables or installation records are modified.
  for(const statement of schema.split(';').map(x=>x.trim()).filter(Boolean)){
    assert(/^CREATE (?:TABLE|INDEX) IF NOT EXISTS\b/i.test(statement),'Unexpected destructive schema statement');
    await sql(db,statement);
  }
  const tables=await sql(db,"SELECT name FROM sqlite_master WHERE type='table' AND name='admin_activity'");
  assert(tables.length===1,'Admin activity journal table not available');
  await actualReportTest(db);
  await actualVisitorReportTest(db);
  if(visitorCurrent===visitorDesired){await liveVisitorTest();log('SUCCESS: broadcast and AI reporting already active; existing live route checks passed');return;}
  const generated=old.modules.map(m=>({name:m.name,content_type:m.content_type,content_base64:
    m.name===visitorModuleName?Buffer.from(visitorHandler).toString('base64'):m.content_base64}));
  const payload={main_module:old.main_module,modules:generated,compatibility_date:old.compatibility_date,compatibility_flags:old.compatibility_flags||[],bindings:old.bindings.map(b=>({type:'inherit',name:b.name,version_id:oldId}))};
  for(const key of ['cache_options','limits','exports'])if(old[key]!=null)payload[key]=old[key];
  const candidate=await api(VERSIONS,'POST',payload);
  assert(candidate?.id&&candidate.id!==oldId,'Candidate version not created');
  const staged=await getVersion(candidate.id,true);
  checkBindings(old.bindings,staged.bindings);
  assert(staged.main_module===old.main_module&&staged.compatibility_date===old.compatibility_date&&equal(staged.compatibility_flags||[],old.compatibility_flags||[]),'Runtime configuration changed');
  assert(Array.isArray(staged.modules)&&staged.modules.length===generated.length,'Unexpected module change');
  for(const m of generated){const got=staged.modules.find(x=>x.name===m.name);assert(got?.content_type===m.content_type&&sha(Buffer.from(got.content_base64,'base64'))===sha(Buffer.from(m.content_base64,'base64')),'Module verification failed: '+m.name);}
  log('PASS: staged version verified; only visitor handler changed; existing Worker code and bindings preserved');
  assert(await active()===oldId,'Worker changed concurrently; refusing deployment');
  let attempted=false;
  try{
    attempted=true;await deploy(candidate.id);
    for(let i=0;i<6&&await active()!==candidate.id;i++)await new Promise(r=>setTimeout(r,2000));
    assert(await active()===candidate.id,'Candidate did not become active');
    assert(equal(await snapshot(),before),'Existing live Worker route behavior changed');
    const cors=await probe('/api/installations/summary',{method:'OPTIONS',headers:{'Access-Control-Request-Method':'GET','Access-Control-Request-Headers':'Authorization'}});
    assert(cors.status===204&&cors.cors===ORIGIN,'Installation reporting CORS failed');
    const invalid=await probe('/api/installations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:'bad'})});
    assert(invalid.status===400,'Invalid install event not rejected');
    await actualReportTest(db);
    await actualVisitorReportTest(db);
    await liveVisitorTest();
    log('PASS: live deployment, summary authorization, CORS, invalid-event rejection and existing Worker routes verified');
    const journal=await probe('/api/visitor-intelligence/summary?activity=1');
    assert(journal.status===403,'Admin activity journal did not enforce authorization or route was not registered');
    const journalCors=await probe('/api/visitor-intelligence?activity=1',{method:'OPTIONS',headers:{'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'Authorization,Content-Type'}});
    assert(journalCors.status===204&&journalCors.cors===ORIGIN,'Activity journal CORS failed');
    log('SUCCESS: broadcast controls and AI reporting active; admin journal and existing Worker routes preserved');
  }catch(e){
    try{if(attempted&&await active()===candidate.id){await deploy(oldId);log('Rolled back to original Worker version after failure');}}catch{log('WARNING: automatic rollback could not be confirmed');}
    throw e;
  }
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
