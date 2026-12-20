import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
const ACCOUNT = '5c98fbf5992bdff038ac5ec44e1d1c8f';
const WORKER = 'chestco-ai-archivist';
const DBNAME = 'chestco-install-analytics';
const ORIGIN = 'https://chestcoafterdark.com';
const LIVE = 'https://chestco-ai-archivist.zillaswheelsndeals.workers.dev';
const API = 'https://api.cloudflare.com/client/v4/accounts/'+ACCOUNT;
const LEGACY = '/workers/scripts/'+WORKER;
const VERSIONS = '/workers/workers/'+WORKER+'/versions';
const token = process.env.CLOUDFLARE_API_TOKEN;
assert(token, 'Cloudflare API secret is not configured');
const handler = readFileSync('visitor-intelligence/handler.mjs','utf8');
const schema = readFileSync('visitor-intelligence/schema.sql','utf8');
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
  const [health,analytics,google]=await Promise.all([probe('/api/health'),probe('/api/analytics'),probe('/api/google/search')]);
  assert(health.status===200 && health.data?.provider==='Cloudflare Workers AI','Existing Worker health check failed');
  assert([401,403].includes(analytics.status),'Existing analytics auth check failed');
  assert([401,403,404].includes(google.status),'Existing Google route check failed');
  return {health:health.data,analytics:analytics.status,google:google.status};
}
async function deploy(id) {
  return api(LEGACY+'/deployments','POST',{strategy:'percentage',versions:[{version_id:id,percentage:100}]});
}
async function sql(db, query, params=[]) {
  const data=await api('/d1/database/'+db+'/query','POST',{sql:query,params});
  assert(Array.isArray(data) && data.length && data.every(x=>x.success===true),'D1 query failed');
  return data.flatMap(x=>x.results||[]);
}
const bindingNames = b=>b.map(x=>x.name).sort();
function checkBindings(old,newB,db) {
  assert(Array.isArray(newB),'New Worker bindings unavailable');
  const expected=[...bindingNames(old),'VISITOR_RATE_LIMITER'].sort();
  assert(equal(bindingNames(newB),expected),'New Worker binding names differ; aborting');
  for(const prior of old) {
    const item=newB.find(x=>x.name===prior.name);
    assert(item?.type===prior.type,'Existing binding type changed: '+prior.name);
    if(prior.type!=='secret_text' && prior.type!=='secret_key') assert(equal(item,prior),'Existing binding configuration changed: '+prior.name);
  }
  const d=newB.find(b=>b.name==='INSTALL_DB'), rate=newB.find(b=>b.name==='VISITOR_RATE_LIMITER');
  assert(d?.type==='d1' && (d.database_id||d.id)===db,'Incorrect D1 binding');
  assert(rate?.type==='ratelimit' && Number(rate.simple?.limit)===10 && Number(rate.simple?.period)===60,'Incorrect rate limiter');
}
async function main(){
  const oldId=await active();
  const old=await getVersion(oldId,true);
  assert(old?.id===oldId && Array.isArray(old.bindings) && old.bindings.length>0 && Array.isArray(old.modules) && old.main_module,'Could not verify exact deployed module Worker and bindings');
  assert(!old.assets?.jwt && !old.bindings.some(b=>['assets','durable_object_namespace'].includes(b.type)) && !old.containers?.length,'Unexpected complex deployment; refusing automatic update');
  assert(old.bindings.some(b=>b.name==='INSTALL_DB'&&b.type==='d1')&&old.bindings.some(b=>b.name==='INSTALL_RATE_LIMITER')&&!old.bindings.some(b=>b.name==='VISITOR_RATE_LIMITER'),'Expected active installation reporting and no existing visitor binding');
  assert(old.compatibility_date,'Missing compatibility date');
  const root=old.modules.find(m=>m.name===old.main_module);
  assert(root?.content_base64 && old.modules.every(m=>m.name && m.content_type && m.content_base64),'Missing existing module data');
  assert(old.modules.some(m=>m.name==='chestco-install-handler.mjs')&&!old.modules.some(m=>m.name==='chestco-visitor-handler.mjs'),'Expected existing installation module and no existing visitor module');
  let source=Buffer.from(root.content_base64,'base64').toString('utf8');
  const fetchPattern=/async\s+fetch\s*\(\s*request\s*,\s*env\s*,\s*ctx\s*\)\s*\{/g;
  const knownHelpers=['extractBearerToken','verifyFirebaseIdToken','isAuthorizedAdmin','requireGoogleAdmin','buildAllowedOrigins','DEFAULT_FIREBASE_PROJECT_ID'];
  const shape=Object.fromEntries(knownHelpers.map(name=>[name,new RegExp('\\b'+name+'\\b').test(source)]));
  const fetchAnchors=[...source.matchAll(fetchPattern)];
  log('Worker structure (no source or secret values): '+JSON.stringify({bytes:source.length,fetchAnchors:fetchAnchors.length,helpers:shape,analytics:source.includes('/api/analytics'),google:source.includes('/api/google/search'),archivist:source.includes('/api/archivist')}));
  assert(fetchAnchors.length===1 && shape.extractBearerToken && shape.verifyFirebaseIdToken && shape.isAuthorizedAdmin && shape.DEFAULT_FIREBASE_PROJECT_ID && source.includes('/api/analytics') && source.includes('/api/archivist'),'Existing Worker authentication or fetch layout changed; refusing to guess');
  const route=`
    const visitorUrl = new URL(request.url);
    if (visitorUrl.pathname === '/api/visitor-intelligence' || visitorUrl.pathname === '/api/visitor-intelligence/summary') {
      return handleVisitorIntelligence(request, env, async (req, workerEnv) => {
        const bearer = extractBearerToken(req);
        if (!bearer) return false;
        try {
          const identity = await verifyFirebaseIdToken(bearer, (workerEnv.FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_PROJECT_ID).trim());
          return isAuthorizedAdmin(identity, workerEnv) === true;
        } catch { return false; }
      });
    }
`;
  source="import { handleVisitorIntelligence } from './chestco-visitor-handler.mjs';\n"+source.replace(fetchPattern, match=>match+route);
  const tmp=mkdtempSync(join(tmpdir(),'chestco-install-'));
  try {
    for(const [name,contents] of [['worker.mjs',source],['handler.mjs',handler]]) {
      const path=join(tmp,name); writeFileSync(path,contents,{mode:0o600});
      assert(spawnSync(process.execPath,['--check',path],{stdio:'ignore'}).status===0,'Worker syntax validation failed');
    }
  }finally{rmSync(tmp,{recursive:true,force:true});}
  const before=await snapshot();
  log('PASS: live Worker routes and source verified; original active version '+oldId);
  const db=old.bindings.find(b=>b.name==='INSTALL_DB').database_id||old.bindings.find(b=>b.name==='INSTALL_DB').id;
  assert(/^[0-9a-f-]{36}$/i.test(db),'Invalid existing database identifier');
  for(const statement of schema.split(';').map(x=>x.trim()).filter(Boolean)) await sql(db,statement);
  const tables=await sql(db,"SELECT name FROM sqlite_master WHERE type='table' AND name IN ('app_installations','visitor_metrics_hourly','visitor_metric_budget')");
  assert(tables.length===3,'Required reporting schema missing');
  log('PASS: additive reporting schema initialized; existing installation table preserved');
  const inheritance=old.bindings.map(b=>({type:'inherit',name:b.name,version_id:oldId}));
  const generated=[
    ...old.modules.map(m=>({name:m.name,content_type:m.content_type,content_base64:m===root?Buffer.from(source).toString('base64'):m.content_base64})),
    {name:'chestco-visitor-handler.mjs',content_type:'application/javascript+module',content_base64:Buffer.from(handler).toString('base64')}
  ];
  const payload={main_module:old.main_module,modules:generated,compatibility_date:old.compatibility_date,compatibility_flags:old.compatibility_flags||[],
    bindings:[...inheritance,{name:'VISITOR_RATE_LIMITER',type:'ratelimit',namespace_id:'730143',simple:{limit:10,period:60}}]};
  for(const key of ['cache_options','limits','exports']) if(old[key]!=null)payload[key]=old[key];
  const candidate=await api(VERSIONS,'POST',payload);
  assert(candidate?.id && candidate.id!==oldId,'No staged version returned');
  const staged=await getVersion(candidate.id);
  checkBindings(old.bindings,staged.bindings,db);
  assert(staged.compatibility_date===old.compatibility_date&&equal(staged.compatibility_flags||[],old.compatibility_flags||[]),'Worker compatibility changed');
  log('PASS: candidate version validated with all existing bindings preserved: '+candidate.id);
  assert(await active()===oldId,'Active Worker changed concurrently, refusing deployment');
  let deploymentAttempted=false, testWritten=false;
  // Reserved synthetic dossier number. Do not touch any real case or installation data.
  const dimension='CADA-9999';
  const testHours=[Math.floor(Date.now()/3600000)*3600000,Math.floor(Date.now()/3600000)*3600000+3600000];
  const previous=await sql(db,"SELECT hour,count FROM visitor_metrics_hourly WHERE event='dossier_view' AND dimension=?",[dimension]);
  assert(previous.length===0,'Synthetic test dimension not empty; refusing to alter it');
  try{
    deploymentAttempted=true;
    await deploy(candidate.id);
    for(let i=0;i<6 && await active()!==candidate.id;i++)await new Promise(r=>setTimeout(r,2000));
    assert(await active()===candidate.id,'New version did not activate');
    let ready=false;
    for(let i=0;i<6;i++){
      if((await probe('/api/visitor-intelligence/summary')).status===403){ready=true;break;}
      await new Promise(r=>setTimeout(r,2000));
    }
    assert(ready,'Live visitor summary did not deny anonymous access');
    assert(equal(await snapshot(),before),'Existing Worker health or auth behavior changed');
    assert((await probe('/api/installations/summary')).status===403,'Existing installation authorization changed');
    const preflight=await probe('/api/visitor-intelligence',{method:'OPTIONS',headers:{'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'Content-Type'}});
    assert(preflight.status===204&&preflight.cors===ORIGIN,'Visitor CORS preflight failed');
    assert((await probe('/api/visitor-intelligence',{method:'POST',headers:{Origin:'https://untrusted.example','Content-Type':'application/json'},body:'[]'})).status===403,'Disallowed origin accepted');
    assert((await probe('/api/visitor-intelligence',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify([{event:'search',dimension:'invalid'}])})).status===400,'Invalid event accepted');
    testWritten=true;
    const r=await probe('/api/visitor-intelligence',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify([{event:'dossier_view',dimension}])});
    assert(r.status===200&&r.data?.recorded===true,'Live visitor event collection failed');
    const rows=await sql(db,"SELECT hour,count FROM visitor_metrics_hourly WHERE event='dossier_view' AND dimension=?",[dimension]);
    assert(rows.length===1&&rows[0].count===1&&testHours.includes(rows[0].hour),'Live aggregate write failed');
    await sql(db,"DELETE FROM visitor_metrics_hourly WHERE event='dossier_view' AND dimension=? AND hour=? AND count=1",[dimension,rows[0].hour]);
    assert((await sql(db,"SELECT hour FROM visitor_metrics_hourly WHERE event='dossier_view' AND dimension=?",[dimension])).length===0,'Synthetic test cleanup failed');
    testWritten=false;
    log('PASS: live collection and database aggregation, CORS, authorization, validation, synthetic test cleanup, existing installation and Worker routes preserved');
    log('SUCCESS: Advanced Visitor Intelligence is active');
  }catch(e){
    try{if(deploymentAttempted&&await active()===candidate.id){await deploy(oldId);log('Rolled back to original Worker version after failure');}}catch{log('WARNING: automatic rollback could not be confirmed');}
    if(testWritten)try{for(const hour of testHours)await sql(db,"DELETE FROM visitor_metrics_hourly WHERE event='dossier_view' AND dimension=? AND hour=? AND count=1",[dimension,hour]);}catch{log('WARNING: test cleanup could not be confirmed');}
    throw e;
  }

}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
