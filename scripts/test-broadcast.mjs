import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../public/feed-lab.html',import.meta.url),'utf8');
const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).filter(Boolean);
for(const script of scripts)new vm.Script(script);
const script=scripts.find(s=>s.includes('function applyBlackout'));
assert(script,'Blackout function missing');
const body=script.slice(script.indexOf('function applyBlackout()'),script.indexOf('const REFRESH_INTERVAL_MS'));
const cams=Array.from({length:15},(_,i)=>({id:'CAM-'+String(i+1).padStart(2,'0')}));
const sourceIds=[...html.matchAll(/"id":\s*"CAM-(\d\d)"/g)].map(m=>m[1]);
assert.equal(sourceIds.length,15);assert.equal(new Set(sourceIds).size,15);
assert.match(html,/#broadcast-overlay\s*\{[\s\S]*?background:\s*#(?:000|000000)\b/);
assert.match(html,/<div[^>]*id="screen"[^>]*>[\s\S]*?<\/div>\s*<div id="broadcast-overlay"/);
let aria=null;const screen={inert:false,setAttribute:(k,v)=>aria=v,removeAttribute:()=>aria=null,contains:()=>false};const overlay={hidden:false,textContent:''};
const ctx=vm.createContext({el:id=>id==='screen'?screen:overlay,document:{},cams,activeIndex:0,broadcastState:null,broadcastCheck:'loading'});
vm.runInContext(body,ctx);
function check(state,selected,hidden,status='ready'){
  Object.assign(ctx,{broadcastState:state,activeIndex:selected,broadcastCheck:status});vm.runInContext('applyBlackout()',ctx);
  assert.equal(overlay.hidden,hidden);assert.equal(screen.inert,!hidden);assert.equal(aria,hidden?null:'true');
}
check(null,0,false,'loading');assert.equal(overlay.textContent,'CHECKING BROADCAST STATUS');
check(null,0,false,'unavailable');assert.equal(overlay.textContent,'BROADCAST SUSPENDED');
for(let i=0;i<15;i++){
  check({blackout:false,disabled:[]},i,true);
  check({blackout:true,disabled:[]},i,false);
  check({blackout:false,disabled:[cams[i].id]},i,false);
  check({blackout:false,disabled:[cams[(i+1)%15].id]},i,true);
}
console.log('PASS: permanent opaque overlay, all 15 camera selections, master override, individual restore, fail-closed and script syntax');

const realtime=script.slice(script.indexOf("const broadcastEndpoint="),script.lastIndexOf('    })();'));
const plan=[];
const webSockets=[];
const connections={};
class FakeSocket{constructor(url){this.url=url;webSockets.push(this);}close(){this.onclose?.();}publish(state){this.onmessage?.({data:JSON.stringify(state)});}}
const ctx2=vm.createContext({document:{hidden:false,addEventListener:(name,fn)=>connections[name]=fn},window:{addEventListener:(n,fn)=>connections[n]=fn},navigator:{onLine:true},WebSocket:FakeSocket,AbortController,fetch:()=>new Promise(()=>{}),setTimeout:(fn,delay)=>{plan.push({fn,delay});return plan.length;},clearTimeout:()=>{},Math,JSON,Number,Array});
vm.runInContext("let broadcastState=null,broadcastCheck='loading'; const applied=[]; function applyBlackout(){applied.push({state:broadcastState,status:broadcastCheck})};"+realtime,ctx2);
assert.equal(webSockets.length,1);
const ws=webSockets[0];
ws.publish({blackout:false,disabled:[],updated:1});
ws.publish({blackout:true,disabled:[],updated:2});
assert.equal(vm.runInContext('broadcastState.blackout',ctx2),true);
ws.publish({blackout:false,disabled:[],updated:3});
assert.equal(vm.runInContext('broadcastState.blackout',ctx2),false);
ws.publish({blackout:true,disabled:[],updated:2});
assert.equal(vm.runInContext('broadcastState.blackout',ctx2),false);
ws.close();assert.equal(vm.runInContext('broadcastState',ctx2),null);
assert(plan.some(p=>p.delay<3000),'Reconnect should be scheduled promptly');
console.log('PASS: socket updates applied immediately without waiting for polling, stale messages ignored, disconnection covers player and reconnect scheduled');
