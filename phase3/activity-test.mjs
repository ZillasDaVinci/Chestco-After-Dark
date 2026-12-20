import assert from 'node:assert/strict';
import {handleVisitorIntelligence} from '../visitor-intelligence/handler.mjs';
const origin='https://chestcoafterdark.com';
const jwt='x.'+Buffer.from(JSON.stringify({sub:'admin-test-uid'})).toString('base64url')+'.signature';
const saved=[];
const db={
  prepare(sql){
    return {bind(...params){
      return {
        async run(){assert(sql.startsWith('INSERT INTO admin_activity'));saved.push({id:params[0],at:params[1],actor:params[2],action:params[3],targetType:params[4],targetId:params[5],previousStatus:params[6],nextStatus:params[7]});return {success:true};},
        async all(){assert(sql.startsWith('SELECT id,at,actor,action'));return {results:saved.slice().reverse()};}
      };
    }};
  }
};
const env={INSTALL_DB:db,VISITOR_RATE_LIMITER:{limit:async()=>({success:true})}};
const req=(method,body,headers={})=>new Request('https://worker.example'+(method==='GET'?'/api/visitor-intelligence/summary?activity=1':'/api/visitor-intelligence?activity=1'),{method,headers:{Origin:origin,Authorization:'Bearer '+jwt,...headers},...(body?{body:JSON.stringify(body)}:{})});
const authorized=async()=>true,denied=async()=>false;
const valid={action:'submission_status',targetType:'submission',targetId:'abc-123',previousStatus:'Pending',nextStatus:'Approved'};
assert.equal((await handleVisitorIntelligence(req('GET'),env,denied)).status,403);
assert.equal((await handleVisitorIntelligence(req('POST',valid),env,denied)).status,403);
assert.equal((await handleVisitorIntelligence(req('POST',{...valid,actor:'forged'}),env,authorized)).status,400);
assert.equal((await handleVisitorIntelligence(req('POST',{...valid,targetId:'../../private'}),env,authorized)).status,400);
assert.equal((await handleVisitorIntelligence(req('POST',{...valid,targetType:'case'}),env,authorized)).status,400);
assert.equal((await handleVisitorIntelligence(req('POST',{...valid,previousStatus:'private notes'}),env,authorized)).status,400);
const created=await handleVisitorIntelligence(req('POST',valid,{'Content-Type':'application/json'}),env,authorized);
assert.equal(created.status,201);assert.equal(saved.length,1);assert.equal(saved[0].actor,'admin-test-uid');
const read=await handleVisitorIntelligence(req('GET'),env,authorized);
assert.equal(read.status,200);const data=await read.json();assert.equal(data.rows.length,1);
assert.equal(data.rows[0].targetId,'abc-123');assert.equal(data.rows[0].nextStatus,'Approved');
assert.equal(JSON.stringify(data).includes('email'),false);
const outside=await handleVisitorIntelligence(new Request('https://worker.example/api/visitor-intelligence/summary?activity=1',{method:'GET',headers:{Origin:'https://untrusted.example',Authorization:'Bearer '+jwt}}),env,authorized);
assert.equal(outside.status,403);
console.log('PASS: admin activity journal authorization, validation, actor attribution, read-only listing and origin isolation');
