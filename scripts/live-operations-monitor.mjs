import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {endpoints,validateEndpoint} from './check-public-health.mjs';
const BASE='https://zillasdavinci.github.io/Chestco-After-Dark/';
const CANONICAL='https://chestcoafterdark.com/';
const WORKER=process.env.API_BASE||'https://chestco-ai-archivist.zillaswheelsndeals.workers.dev';
const UA='ChestCo-Archive-Monitor/2.1';
export function firstParty(url) {
  const u=new URL(url,CANONICAL);
  if(u.origin===new URL(CANONICAL).origin)return new URL(u.pathname.replace(/^\/+/,''),BASE).href;
  if(u.origin===new URL(BASE).origin&&u.pathname.startsWith(new URL(BASE).pathname))return u.href;
  return null;
}
export function safeExternal(url) {
  try{
    const u=new URL(url);
    if(u.protocol!=='https:'||u.username||u.password||u.port||u.hostname.includes(':')||/^\d/.test(u.hostname)||!u.hostname.includes('.')||/\.(local|internal|localhost|test|invalid|example)$/.test(u.hostname))return null;
    return u.href;
  }catch{return null;}
}
export function parseCameraDirectory(html) {
  const match=html.match(/const cams\s*=\s*(\[[\s\S]*?\]);/);
  if(!match)throw Error('Camera directory not found');
  const cams=JSON.parse(match[1]);
  assert(Array.isArray(cams));
  const allowed=new Set(['opencctv.org','www.opencctv.org','api.wetmet.net','couchtourist.com','www.watchthiscam.com','www.youtube.com','www.fox29.com','www.poconomountains.com']);
  return cams.map(c=>{
    const raw=c.status==='live'?(c.embedUrl||(c.key?'https://couchtourist.com/embed/cam/'+encodeURIComponent(c.key)+'/':c.ctSlug?'https://www.watchthiscam.com/embed/'+encodeURIComponent(c.ctSlug):null)):c.status==='external'?c.direct:null;
    const u=raw?safeExternal(raw):null;
    return {id:String(c.id),name:String(c.place)+' — '+String(c.name),configuredStatus:String(c.status),url:u&&allowed.has(new URL(u).hostname)?u:null};
  });
}
export function rotatingSample(items,max,seed=Math.floor(Date.now()/21600000)){
  if(items.length<=max)return items;
  const offset=(seed*max)%items.length;
  return Array.from({length:max},(_,i)=>items[(offset+i)%items.length]);
}
export function classifyStatus(status,external=false){
  if(status>=200&&status<300)return 'reachable';
  if(external)return 'review'; // a blocked, restricted, redirected, or failed provider is not proof of outage
  return 'failed';
}
export function archiveEvidence(data){
  if(!Array.isArray(data?.cases))throw Error('Invalid archive index');
  return {cases:data.cases.length,missingCitations:data.cases.filter(c=>!Array.isArray(c.sources)||!c.sources.length||c.sources.some(s=>!s.title||!s.publisher)).map(c=>String(c.id)),sourceLinks:[...new Set(data.cases.flatMap(c=>(c.sources||[]).map(s=>safeExternal(s.url)).filter(Boolean)))]};
}
export function caseImage(html){
  const match=html.match(/<figure\b[\s\S]*?<img\b[^>]*\bsrc=["']([^"']+)["']/i);
  return match?firstParty(match[1].replaceAll('&amp;','&')):null;
}
export function podcastEnclosures(xml){
  return [...new Set([...xml.matchAll(/<enclosure\b[^>]*\burl=["']([^"']+)["']/gi)].map(m=>firstParty(m[1].replaceAll('&amp;','&'))).filter(Boolean))];
}
async function pooled(items,fn,concurrency=5){
  let cursor=0;const results=[];
  await Promise.all(Array.from({length:Math.min(items.length,concurrency)},async()=>{while(cursor<items.length){const i=cursor++;results[i]=await fn(items[i]);}}));
  return results;
}
async function get(url,{method='GET',external=false,range=false}={}){
  const headers={'User-Agent':UA,'Cache-Control':'no-cache'};
  if(range)headers.Range='bytes=0-1023';
  return fetch(url,{method,headers,cache:'no-store',redirect:external?'manual':'follow',signal:AbortSignal.timeout(12000)});
}
async function contentProbe(label,url,validate){
  const start=performance.now();
  try{
    const res=await get(url);assert(res.ok,'HTTP '+res.status);const content=await res.text();
    validate(content);return {group:'Core service',label,state:'verified',ms:Math.round(performance.now()-start),content};
  }catch(e){return {group:'Core service',label,state:'failed',ms:Math.round(performance.now()-start),detail:String(e.message).slice(0,180)};}
}
async function availability({url,label,group,external=false,expectedType=''}){
  if(!url)return {label,group,state:external?'review':'failed',detail:'No supported check URL'};
  const started=performance.now();
  try{
    let res=await get(url,{method:'HEAD',external});
    if(res.status===405||res.status===501){await res.body?.cancel();res=await get(url,{external,range:true});}
    const type=res.headers.get('content-type')||'';
    let state=classifyStatus(res.status,external);
    if(state==='reachable'&&expectedType&&!type.toLowerCase().includes(expectedType))state=external?'review':'failed';
    await res.body?.cancel();
    return {group,label,state,ms:Math.round(performance.now()-started),status:res.status,detail:external?'HTTP response only; playback/content not verified':expectedType?'Expected content type '+expectedType:'HTTP availability'};
  }catch(e){return {group,label,state:external?'review':'failed',ms:Math.round(performance.now()-started),detail:external?'Provider check inconclusive':String(e.message).slice(0,180)};}
}
function stripContent(row){const {content,...rest}=row;return rest;}
export async function monitor(){
  const startedAt=new Date().toISOString();
  const core=await pooled(endpoints,async e=>contentProbe(e.name,new URL(e.path,BASE).href,body=>validateEndpoint(e,body)),5);
  const [worker,camera,custom]=await Promise.all([
    contentProbe('Cloudflare Worker',WORKER.replace(/\/$/,'')+'/api/health',body=>{const x=JSON.parse(body);assert(x.provider==='Cloudflare Workers AI'&&typeof x.aiConfigured==='boolean','Unexpected health response');assert(x.aiConfigured,'AI binding not configured');}),
    contentProbe('Camera directory',new URL('feed-lab.html',BASE).href,body=>assert(parseCameraDirectory(body).length>0)),
    contentProbe('Custom domain home reachability',CANONICAL,body=>assert(/<html\b/i.test(body),'No HTML document')),
  ]);
  const rows=[...core,worker,camera,custom].map(stripContent);
  const archiveRow=core.find(r=>r.label==='Public archive index');
  let release=null,archive=null;
  try{release=JSON.parse(core.find(r=>r.label==='Exact app release')?.content||'null')?.version||null;}catch{}
  if(archiveRow?.content){
    try{
      const index=JSON.parse(archiveRow.content);archive=archiveEvidence(index);
      rows.push({group:'Archive integrity',label:'Citation titles & publishers',state:archive.missingCitations.length?'review':'verified',detail:archive.missingCitations.length?archive.missingCitations.join(', '):archive.cases+' cases checked'});
      const pageResults=await pooled(index.cases,async c=>{
        const url=firstParty(c.url);
        if(!url)return [{group:'Archive pages',label:String(c.id),state:'failed',detail:'Invalid case URL'}];
        const page=await contentProbe(String(c.id),url,body=>{assert(/<h1\b/i.test(body)&&/<h2>Sources<\/h2>/i.test(body),'Missing case heading or sources');const canonical=body.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)/i)?.[1];assert.equal(canonical,c.url,'Wrong canonical');});
        const image=page.content?caseImage(page.content):null;
        return [{...stripContent(page),group:'Archive pages'},await availability({url:image,label:String(c.id)+' cover',group:'Archive artwork',expectedType:'image/'})];
      },6);
      rows.push(...pageResults.flat());
      rows.push(...await pooled(rotatingSample(archive.sourceLinks,12),url=>availability({url,label:new URL(url).hostname+' '+new URL(url).pathname.slice(0,100),group:'External citations (rotating sample)',external:true}),3));
    }catch(e){rows.push({group:'Archive integrity',label:'Archive inspection',state:'failed',detail:String(e.message).slice(0,180)});}
  }
  const rss=core.find(r=>r.label==='Podcast RSS feed');
  if(rss?.content){
    const enclosures=podcastEnclosures(rss.content);
    if(!enclosures.length)rows.push({group:'Podcast audio',label:'First-party enclosures',state:'review',detail:'No same-site enclosure; external media require separate verification'});
    rows.push(...await pooled(rotatingSample(enclosures,6),url=>availability({url,label:new URL(url).pathname.split('/').at(-1),group:'Podcast audio (rotating sample)',expectedType:'audio/'}),4));
  }
  if(camera.content){
    const cams=parseCameraDirectory(camera.content);
    rows.push(...await pooled(cams,c=>availability({url:c.url,label:c.id+' '+c.name,group:'Camera provider response',external:true}),3));
  }
  // Never put fetched HTML or credentials into report artifacts.
  const summary={startedAt,completedAt:new Date().toISOString(),release,caseCount:archive?.cases??null,counts:{verified:0,reachable:0,review:0,failed:0},rows};
  for(const row of rows)summary.counts[row.state]++;
  return summary;
}
const md=s=>String(s??'').replace(/[|\r\n]/g,' ').slice(0,220);
export function reportMarkdown(report){
  return ['## Live operations report','Checked: '+report.completedAt,'Published release: '+(report.release||'unknown'),
    'Verified: '+report.counts.verified+' · Reachable: '+report.counts.reachable+' · Review: '+report.counts.review+' · Failed: '+report.counts.failed,
    'Camera responses and external citations are HTTP reachability only; no claim that video is playing or source content is accurate. Audio is a rotating availability sample.','',
    '| Group | Check | Result | Duration (ms) | Detail |','|---|---|---|---:|---|',...report.rows.map(r=>'| '+[r.group,r.label,r.state,r.ms??'—',r.detail??''].map(md).join(' | ')+' |')].join('\n');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const report=await monitor();
  await fs.writeFile('live-operations-report.json',JSON.stringify(report,null,2));
  const markdown=reportMarkdown(report);
  if(process.env.GITHUB_STEP_SUMMARY)await fs.appendFile(process.env.GITHUB_STEP_SUMMARY,markdown+'\n');
  console.log(markdown);
  if(report.counts.failed>0)process.exitCode=1;
}
