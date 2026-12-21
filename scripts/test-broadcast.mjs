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
const ctx=vm.createContext({el:id=>id==='screen'?screen:overlay,document:{},cams,activeIndex:0,broadcastState:null,broadcastCheck:'loading',syncExposure:()=>{}});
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

const admin=readFileSync(new URL('../src/components/BroadcastCommandCenter.tsx',import.meta.url),'utf8');
const metadata=JSON.parse(admin.match(/const CAMERAS: Camera\[\] = (\[[\s\S]*?\n\]);/)[1]);
const publicCameras=JSON.parse(script.match(/const cams = (\[[\s\S]*?\n\]);/)[1]);
assert.equal(metadata.length,15);
for(const c of publicCameras){
  const m=metadata.find(x=>x.id===c.id);assert(m);
  assert.equal(m.place,c.place);assert.equal(m.embed,c.embedUrl||(c.key?'https://couchtourist.com/embed/cam/'+c.key+'/':'https://www.watchthiscam.com/embed/'+c.ctSlug));
}
assert.match(html,/camera-directory-count/);
assert(!html.includes('6 Active Public Embeds'));
assert.match(admin,/suspend-all/);assert.match(admin,/restore-all/);
assert.match(admin,/!state.blackout&&!state.disabled.includes\(selected.id\)/);
const exposure=script.slice(script.indexOf('let exposureId'), script.indexOf('setInterval(()=>syncExposure'));
let now=0;const metrics=[];const clock={now:()=>now};const camCtx=vm.createContext({Date:clock,document:{hidden:false},cams:[{id:'CAM-01',status:'live'},{id:'CAM-02',status:'live'}],activeIndex:0,broadcastState:null,feedStopped:false,window:{dispatchEvent:e=>metrics.push(e.detail)},CustomEvent:class{constructor(type,options){this.detail=options.detail}},navigator:{userAgent:'Mozilla Android Mobile',maxTouchPoints:1}});
vm.runInContext(exposure,camCtx);
const sample=()=>vm.runInContext('syncExposure(true)',camCtx);
now=30000;sample();assert.equal(metrics.length,0);
camCtx.broadcastState={blackout:false,disabled:[]};sample();
now=90000;sample();assert.deepEqual(JSON.parse(JSON.stringify(metrics.at(-1))),{event:'camera_seconds',dimension:'CAM-01',value:60});
now=100000;camCtx.activeIndex=1;sample();assert.equal(metrics.at(-1).dimension,'CAM-01');assert.equal(metrics.at(-1).value,10);
now=120000;camCtx.broadcastState.blackout=true;sample();assert.equal(metrics.at(-1).dimension,'CAM-02');
const count=metrics.length;now=180000;sample();assert.equal(metrics.length,count);
camCtx.broadcastState.blackout=false;camCtx.broadcastState.disabled=['CAM-02'];sample();now=240000;sample();assert.equal(metrics.length,count);
camCtx.broadcastState.disabled=[];camCtx.document.hidden=true;sample();now=300000;sample();assert.equal(metrics.length,count);
assert.equal(vm.runInContext('cameraDevice()',camCtx),'phone');
camCtx.navigator.userAgent='Macintosh';camCtx.navigator.maxTouchPoints=5;assert.equal(vm.runInContext('cameraDevice()',camCtx),'tablet');
camCtx.navigator.maxTouchPoints=0;assert.equal(vm.runInContext('cameraDevice()',camCtx),'desktop');
console.log('PASS: public/admin camera metadata and existing embed URLs agree, selected-camera exposure stops when covered or hidden, bounded samples and device classification');

