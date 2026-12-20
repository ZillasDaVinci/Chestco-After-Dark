import {build} from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
const origin='https://chestcoafterdark.com';
const bundle=await build({stdin:{contents:"export {INITIAL_CASE_FILES} from './src/data/caseFiles';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false,define:{'import.meta.env.BASE_URL':'"/"','import.meta.env.VITE_API_BASE_URL':'""','import.meta.env.VITE_AUDIO_BASE_URL':'""'}});
const {INITIAL_CASE_FILES}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const cases=INITIAL_CASE_FILES.filter(c=>c.workflowStage==='Published');
const esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const safe=v=>{try{const u=new URL(v,origin);return u.protocol==='https:'?u.href:''}catch{return ''}};
const root='dist/cases';fs.mkdirSync(root,{recursive:true});
const links=[];
for(const c of cases){
 if(!/^cada-\d+$/.test(c.id)) throw Error('Invalid case ID');
 const url=origin+'/cases/'+c.id+'/';
 const image=safe(c.coverImage||'/assets/aistudio/927085F8-C40B-473C-93A2-3A8828E09501_b20f1b65.png');
 if(!fs.existsSync('dist'+new URL(image).pathname)) throw Error('Missing case image '+c.id);
 const title=c.title+' | ChestCo. After Dark';
 const sources=(c.sources||[]).map(s=>'<li>'+ (s.url&&safe(s.url)?'<a href="'+esc(safe(s.url))+'">'+esc(s.title)+'</a>':esc(s.title))+' — '+esc(s.publisher)+'</li>').join('');
 const html='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+'</title><meta name="description" content="'+esc(c.summary)+'"><link rel="canonical" href="'+url+'"><meta property="og:type" content="article"><meta property="og:title" content="'+esc(title)+'"><meta property="og:description" content="'+esc(c.summary)+'"><meta property="og:url" content="'+url+'"><meta property="og:image" content="'+esc(image)+'"><meta name="twitter:card" content="summary_large_image"><style>body{background:#08090b;color:#e5e5e5;font:18px/1.6 system-ui;max-width:850px;margin:auto;padding:24px}a{color:#d8c7a3}h1,h2{font-family:Georgia}img{max-width:100%;height:auto}small{color:#bbb}</style><main><a href="/#archive-home">ChestCo. After Dark — Open archive</a> · <a href="/cases/">All cases</a><h1>'+esc(c.title)+'</h1><p>'+esc(c.municipality)+' · Chester County, Pennsylvania · '+esc(c.category)+'</p><figure><img src="'+esc(image)+'" alt="'+esc(c.title)+'"><figcaption><small>'+esc(c.coverCaption||'Archive artwork')+'</small></figcaption></figure><h2>Overview</h2><p>'+esc(c.summary)+'</p><h2>Historical record</h2><p>'+esc(c.historicalRecord?.significance)+'</p><h2>Folklore and reported activity</h2><p>'+esc(c.legend?.overview)+'</p><p>Folklore and reported experiences are not proof of paranormal activity.</p><h2>Access information</h2><p>'+esc(c.accessStatus)+' — '+esc(c.accessNote)+'</p><h2>Sources</h2><ul>'+sources+'</ul><a href="/#archive-home">Explore the full interactive archive</a></main></html>';
 fs.mkdirSync(path.join(root,c.id),{recursive:true});fs.writeFileSync(path.join(root,c.id,'index.html'),html);links.push({url,title:c.title});
}
fs.writeFileSync(root+'/index.html','<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Historical case index | ChestCo. After Dark</title><link rel="canonical" href="'+origin+'/cases/"><style>body{background:#08090b;color:#eee;font:18px/1.8 system-ui;padding:24px}a{color:#d8c7a3}</style><h1>Chester County historical case index</h1><a href="/#archive-home">Open interactive archive</a><ul>'+links.map(c=>'<li><a href="'+c.url+'">'+esc(c.title)+'</a></li>').join('')+'</ul></html>');
fs.writeFileSync('dist/sitemap.xml','<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+[origin+'/',origin+'/cases/',...links.map(c=>c.url)].map(u=>'<url><loc>'+esc(u)+'</loc></url>').join('')+'</urlset>');
fs.mkdirSync('archive-backup',{recursive:true});fs.writeFileSync('archive-backup/published-cases.json',JSON.stringify(cases,null,2));fs.copyFileSync('public/audio/manifest.json','archive-backup/audio-manifest.json');
console.log('Generated '+cases.length+' published case pages');
