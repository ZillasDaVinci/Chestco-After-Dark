import {build} from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
const origin='https://chestcoafterdark.com';
const bundle=await build({stdin:{contents:"export {BADGES,REFERRAL_BADGES} from './src/lib/investigatorProgression'; export {INITIAL_CASE_FILES} from './src/data/caseFiles'; export {CHESTER_COUNTY_MUNICIPALITIES} from './src/data/municipalities';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false,define:{'import.meta.env.BASE_URL':'"/"','import.meta.env.VITE_API_BASE_URL':'""','import.meta.env.VITE_AUDIO_BASE_URL':'""'}});
const {BADGES,REFERRAL_BADGES,INITIAL_CASE_FILES,CHESTER_COUNTY_MUNICIPALITIES}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const cases=INITIAL_CASE_FILES.filter(c=>c.workflowStage==='Published');
const seenIds=new Set(), seenNumbers=new Set(), seenTitles=new Map(), archiveWarnings=[];
for(const c of cases){
 const id=String(c.id??'').trim().toLowerCase(), number=String(c.caseNumber??'').trim().toLowerCase();
 if(!id||!number||seenIds.has(id)||seenNumbers.has(number)) throw Error('Missing or duplicate published case identifier: '+id+' / '+number);
 seenIds.add(id);seenNumbers.add(number);
 const title=String(c.title??'').trim().toLowerCase().replace(/\s+/g,' ');
 if(!title||!String(c.summary??'').trim()) archiveWarnings.push(id+': missing title or summary');
 if(seenTitles.has(title)) archiveWarnings.push(id+': possible duplicate title with '+seenTitles.get(title));
 seenTitles.set(title,id);
 if(!Array.isArray(c.sources)||!c.sources.length) archiveWarnings.push(id+': no citations');
 else for(const source of c.sources){
  if(!String(source.title??'').trim()) archiveWarnings.push(id+': citation missing title');
  if(!String(source.publisher??'').trim()) archiveWarnings.push(id+': citation missing publisher');
  if(source.url){try{const u=new URL(source.url);if(!['http:','https:'].includes(u.protocol)) throw Error();}catch{archiveWarnings.push(id+': malformed citation URL');}}
 }
}
fs.writeFileSync('archive-integrity.json',JSON.stringify({publishedCases:cases.length,uniqueIds:seenIds.size,uniqueCaseNumbers:seenNumbers.size,warnings:archiveWarnings},null,2));
for(const warning of archiveWarnings) console.warn('Archive integrity: '+warning);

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
 const sources=(c.sources||[]).map(s=>'<li>'+ (s.url&&safe(s.url)?'<a data-visitor-event="citation_click" href="'+esc(safe(s.url))+'">'+esc(s.title)+'</a>':esc(s.title))+' — '+esc(s.publisher)+'</li>').join('');
 const html='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+'</title><meta name="description" content="'+esc(c.summary)+'"><link rel="canonical" href="'+url+'"><meta property="og:type" content="article"><meta property="og:title" content="'+esc(title)+'"><meta property="og:description" content="'+esc(c.summary)+'"><meta property="og:url" content="'+url+'"><meta property="og:image" content="'+esc(image)+'"><meta name="twitter:card" content="summary_large_image"><style>body{background:#08090b;color:#e5e5e5;font:18px/1.6 system-ui;max-width:850px;margin:auto;padding:24px}a{color:#d8c7a3}h1,h2{font-family:Georgia}img{max-width:100%;height:auto}small{color:#bbb}</style><main><a href="/#archive-home">ChestCo. After Dark — Open archive</a> · <a href="/cases/">All cases</a><h1>'+esc(c.title)+'</h1><p>'+esc(c.municipality)+' · Chester County, Pennsylvania · '+esc(c.category)+'</p><figure><img src="'+esc(image)+'" alt="'+esc(c.title)+'"><figcaption><small>'+esc(c.coverCaption||'Archive artwork')+'</small></figcaption></figure><h2>Overview</h2><p>'+esc(c.summary)+'</p><h2>Historical record</h2><p>'+esc(c.historicalRecord?.significance)+'</p><h2>Folklore and reported activity</h2><p>'+esc(c.legend?.overview)+'</p><p>Folklore and reported experiences are not proof of paranormal activity.</p><h2>Access information</h2><p>'+esc(c.accessStatus)+' — '+esc(c.accessNote)+'</p><h2>Sources</h2><ul>'+sources+'</ul><a href="/#archive-home">Explore the full interactive archive</a></main><script defer src="/night-ambience.js"></script></html>';
 fs.mkdirSync(path.join(root,c.id),{recursive:true});fs.writeFileSync(path.join(root,c.id,'index.html'),html);links.push({url,title:c.title});
}
fs.writeFileSync(root+'/index.html','<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Historical case index | ChestCo. After Dark</title><link rel="canonical" href="'+origin+'/cases/"><style>body{background:#08090b;color:#eee;font:18px/1.8 system-ui;padding:24px}a{color:#d8c7a3}</style><h1>Chester County historical case index</h1><a href="/#archive-home">Open interactive archive</a><ul>'+links.map(c=>'<li><a href="'+c.url+'">'+esc(c.title)+'</a></li>').join('')+'</ul><script defer src="/night-ambience.js"></script></html>');
fs.writeFileSync('dist/sitemap.xml','<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+[origin+'/',origin+'/cases/',...links.map(c=>c.url)].map(u=>'<url><loc>'+esc(u)+'</loc></url>').join('')+'</urlset>');
fs.mkdirSync('archive-backup',{recursive:true});fs.writeFileSync('archive-backup/published-cases.json',JSON.stringify(cases,null,2));fs.copyFileSync('public/audio/manifest.json','archive-backup/audio-manifest.json');
console.log('Generated '+cases.length+' published case pages');

const slug=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const urls=[origin+'/',origin+'/cases/',...links.map(c=>c.url)];
const byId=new Map(cases.map(c=>[c.id,c]));
const warnings=[];
if(byId.size!==cases.length||new Set(cases.map(c=>c.caseNumber)).size!==cases.length)throw Error('Duplicate case identifier');
const manifest=JSON.parse(fs.readFileSync('dist/audio/manifest.json','utf8'));
const audioCases=new Map(Object.values(manifest.cases).map(c=>[c.caseNumber,c]));
const nav='<nav><a href="/#archive-home">Main archive</a> · <a href="/cases/">Cases</a> · <a href="/municipalities/">Municipalities</a> · <a href="/timeline/">Timeline</a> · <a href="/podcast/">Podcast</a> · <a href="/statistics/">Statistics</a></nav>';
const jsonld=o=>'<script type="application/ld+json">'+JSON.stringify({'@context':'https://schema.org',...o}).replace(/</g,'\\u003c')+'</script>';
const caseLink=c=>'<a href="/cases/'+c.id+'/">'+esc(c.title)+'</a>';
const list=cs=>'<ul>'+cs.map(c=>'<li>'+caseLink(c)+' — '+esc(c.summary)+'</li>').join('')+'</ul>';
function page(route,title,body,schema,index=true){
 const url=origin+route;const dest='dist'+route;fs.mkdirSync(dest,{recursive:true});
 fs.writeFileSync(dest+'index.html','<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+' | ChestCo. After Dark</title><link rel="canonical" href="'+url+'">'+(index?'':'<meta name="robots" content="noindex">')+jsonld(schema)+'<style>body{background:#08090b;color:#e5e5e5;font:18px/1.6 system-ui;max-width:900px;margin:auto;padding:24px}a{color:#d8c7a3}h1,h2{font-family:Georgia}audio{width:100%}li{margin-bottom:12px}nav{margin-bottom:24px}</style></head><body>'+nav+'<main><h1>'+esc(title)+'</h1>'+body+'</main><script defer src="/night-ambience.js"></script></body></html>');if(index)urls.push(url);
}
for(const c of cases){
 if(!c.sources?.length||!c.summary)warnings.push('Missing citation or summary: '+c.id);
 if(!CHESTER_COUNTY_MUNICIPALITIES.some(m=>m.name===c.municipality))warnings.push('Municipality mismatch: '+c.id);
 if(!audioCases.has(c.caseNumber))warnings.push('Missing audio: '+c.id);
 const related=(c.relatedCaseIds||[]).map(id=>{if(!byId.has(id))warnings.push('Unknown related case: '+id);return byId.get(id)}).filter(Boolean);
 const file=root+'/'+c.id+'/index.html';let html=fs.readFileSync(file,'utf8');
 html=html.replace('<style>', '<meta name="twitter:title" content="'+esc(c.title+' | ChestCo. After Dark')+'"><meta name="twitter:description" content="'+esc(c.summary)+'"><meta name="twitter:image" content="'+esc(safe(c.coverImage||'/assets/aistudio/927085F8-C40B-473C-93A2-3A8828E09501_b20f1b65.png'))+'"><meta property="og:image:alt" content="'+esc(c.title+' — archive artwork')+'"><style>').replace('<main>',nav+'<main>').replace('</main>', '<h2>Related investigations</h2>'+list(related)+'<p><a href="/municipalities/'+slug(c.municipality)+'/">Explore municipality</a> · <a href="/podcast/#'+c.id+'">Listen to complete episode</a></p></main>').replace('</html>',jsonld({'@type':'Article',headline:c.title,description:c.summary,mainEntityOfPage:origin+'/cases/'+c.id+'/',url:origin+'/cases/'+c.id+'/',inLanguage:'en-US',image:safe(c.coverImage||'/assets/aistudio/927085F8-C40B-473C-93A2-3A8828E09501_b20f1b65.png'),publisher:{'@type':'Organization',name:'ChestCo. After Dark'},citation:(c.sources||[]).map(s=>s.url||s.title)})+'</html>');
 fs.writeFileSync(file,html);
}
const groups=new Map();for(const c of cases){if(!groups.has(c.municipality))groups.set(c.municipality,[]);groups.get(c.municipality).push(c)}
const names=[...new Set([...CHESTER_COUNTY_MUNICIPALITIES.map(m=>m.name),...groups.keys()])].sort();
page('/municipalities/','Chester County municipalities','<ul>'+names.map(n=>'<li>'+(groups.has(n)?'<a href="/municipalities/'+slug(n)+'/">'+esc(n)+'</a> ('+groups.get(n).length+')':esc(n)+' — no published cases yet')+'</li>').join('')+'</ul>',{'@type':'CollectionPage',name:'Municipality directory'});
for(const [n,cs] of groups)page('/municipalities/'+slug(n)+'/','History and folklore of '+n,list(cs),{'@type':'CollectionPage',name:n});
const events=cases.flatMap(c=>(c.timeline||[]).map(e=>({c,e})));
const periods=new Map();for(const item of events){const match=String(item.e.year).match(/\b(\d{4})\b/);const key=match?Math.floor(Number(match[1])/100)*100:'undated';if(!periods.has(key))periods.set(key,[]);periods.get(key).push(item)}
const periodName=k=>k==='undated'?'Other dated or undated entries':k+'–'+(k+99);
page('/timeline/','Historical timelines','<ul>'+[...periods.keys()].sort().map(k=>'<li><a href="/timeline/'+k+'/">'+periodName(k)+'</a></li>').join('')+'</ul>',{'@type':'CollectionPage',name:'Historical timelines'});
for(const [k,items] of periods)page('/timeline/'+k+'/',periodName(k),'<ul>'+items.sort((a,b)=>String(a.e.year).localeCompare(String(b.e.year))).map(({c,e})=>'<li><strong>'+esc(e.year)+' — '+esc(e.title)+'</strong> ('+esc(e.type)+'): '+esc(e.description)+' — '+caseLink(c)+'</li>').join('')+'</ul>',{'@type':'CollectionPage',name:periodName(k)});
const episodes=cases.filter(c=>audioCases.has(c.caseNumber));
page('/podcast/','ChestCo. After Dark podcast','<p>Complete case narration by Michael. <a href="/podcast/feed.xml">RSS feed</a></p>'+episodes.map(c=>'<section id="'+c.id+'"><h2>'+esc(c.title)+'</h2><p>'+esc(c.summary)+'</p><audio controls preload="none" aria-label="'+esc(c.title)+'" src="/podcast/'+c.id+'.mp3"></audio><p>'+caseLink(c)+'</p></section>').join(''),{'@type':'PodcastSeries',name:'ChestCo. After Dark',webFeed:origin+'/podcast/feed.xml'});
const stats={publishedCases:cases.length,municipalitiesRepresented:groups.size,municipalitiesInDirectory:CHESTER_COUNTY_MUNICIPALITIES.length,narratedSections:manifest.stats.totalSections,recordings:manifest.stats.readyRecordings,podcastEpisodes:episodes.length};
page('/statistics/','Public archive statistics','<dl>'+Object.entries(stats).map(([k,v])=>'<dt>'+esc(k.replace(/([A-Z])/g,' $1'))+'</dt><dd>'+v+'</dd>').join('')+'</dl>',{'@type':'WebPage',name:'Public archive statistics'});
fs.writeFileSync('dist/archive-index.json',JSON.stringify({stats,cases:cases.map(c=>({id:c.id,title:c.title,summary:c.summary,municipality:c.municipality,url:origin+'/cases/'+c.id+'/',sources:c.sources}))},null,2));
fs.writeFileSync('dist/llms.txt','# ChestCo. After Dark\nPublic Chester County historical archive. Historical facts and folklore are distinguished.\n- [Case index]('+origin+'/cases/)\n- [Machine-readable index]('+origin+'/archive-index.json)\n');
fs.writeFileSync('dist/sitemap.xml','<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+[...new Set(urls)].map(u=>'<url><loc>'+esc(u)+'</loc></url>').join('')+'</urlset>');
fs.writeFileSync('archive-backup/integrity-report.json',JSON.stringify({stats,warnings},null,2));for(const w of warnings)console.warn(w);
for(const u of urls){const p=new URL(u).pathname;if(!fs.existsSync('dist'+p+'index.html'))throw Error('Missing generated page '+p)}
console.log('Phase 4 archive statistics',JSON.stringify(stats));

const sourceMap=new Map();
for(const c of cases)for(const source of c.sources||[]){
 const key=JSON.stringify([source.title,source.publisher,source.url]);if(!sourceMap.has(key))sourceMap.set(key,{source,records:[]});sourceMap.get(key).records.push(c);
}
page('/sources/','Historical research sources','<p>References cited by the published archive; inclusion does not imply endorsement or independent verification of every claim.</p><ul>'+[...sourceMap.values()].sort((a,b)=>String(a.source.title).localeCompare(String(b.source.title))).map(({source,records})=>'<li>'+(source.url&&safe(source.url)?'<a href="'+esc(safe(source.url))+'">'+esc(source.title)+'</a>':esc(source.title))+' — '+esc(source.publisher)+'<ul>'+records.map(c=>'<li>'+caseLink(c)+'</li>').join('')+'</ul></li>').join('')+'</ul>',{'@type':'CollectionPage',name:'Historical research sources'});
const latest=[...cases].sort((a,b)=>String(b.dateAdded).localeCompare(String(a.dateAdded)));
page('/achievements/','Investigator badges','<p>Explore the milestones investigators can earn in the public archive.</p>'+[...BADGES,...REFERRAL_BADGES].map(b=>'<section id="'+esc(b.id)+'"><h2>'+esc(b.title)+'</h2><p>'+esc(b.description)+'</p></section>').join('')+'<p><a href="/#archive-home">Explore the archive</a></p>',{'@type':'CollectionPage',name:'Investigator badges'});
page('/discoveries/','Latest archive discoveries',list(latest),{'@type':'CollectionPage',name:'Latest archive discoveries'});
fs.writeFileSync('dist/feed.xml','<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>ChestCo. After Dark — Archive discoveries</title><link>'+origin+'</link><description>Published Chester County historical cases and folklore.</description>'+latest.map(c=>'<item><title>'+esc(c.title)+'</title><link>'+origin+'/cases/'+c.id+'/</link><guid>'+origin+'/cases/'+c.id+'/</guid><description>'+esc(c.summary)+'</description>'+(Number.isFinite(Date.parse(c.dateAdded))?'<pubDate>'+new Date(c.dateAdded).toUTCString()+'</pubDate>':'')+'</item>').join('')+'</channel></rss>');
page('/discover/','Discover ChestCo. After Dark','<p>Where History Meets the Unknown</p><ul>'+[['/cases/','Explore historical cases'],['/podcast/','Listen to complete episodes'],['/municipalities/','Explore haunted locations'],['/discoveries/','Latest discoveries'],['/feed-lab.html','Live camera network'],['/paranormal-watch-lab.html','Paranormal investigation game'],['/sources/','Historical research sources'],['/support/','Support the archive']].map(([u,t])=>'<li><a href="'+u+'">'+t+'</a></li>').join('')+'</ul>',{'@type':'CollectionPage',name:'Discover ChestCo. After Dark'});
page('/support/','Support the archive','<p>Help preserve local history by sharing published investigations and exploring the archive. Merchandise and affiliate links will be added only after approval.</p><p><a href="/discover/">Explore and share the archive</a></p>',{'@type':'WebPage',name:'Support the archive'},false);
page('/roadmap/','Public research roadmap','<p>Published coverage by municipality. Areas without published records are opportunities for future research, not promised investigations.</p><ul>'+names.map(n=>'<li>'+esc(n)+': '+(groups.get(n)?.length||0)+' published cases</li>').join('')+'</ul>',{'@type':'CollectionPage',name:'Public research roadmap'});
for(const c of cases){
 const file=root+'/'+c.id+'/index.html';let html=fs.readFileSync(file,'utf8');
 const facts=Object.entries(c.factVsFolklore||{}).map(([k,v])=>'<h3>'+esc(k.replace(/([A-Z])/g,' $1'))+'</h3><ul>'+ (Array.isArray(v)?v:[]).map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>').join('');
 html=html.replace('</main>','<h2>Fact and folklore classifications</h2>'+facts+'<p><a href="/sources/">Research sources</a> · <a href="/discover/">Discover the archive</a></p><button type="button" onclick="window.print()">Print or save as PDF</button> <button type="button" id="share-case">Share case</button><p id="share-status" role="status"></p><script>document.getElementById("share-case").addEventListener("click",async()=>{const url=location.origin+location.pathname+"?utm_medium=social&utm_campaign=case_share";try{if(navigator.share){await navigator.share({title:document.title,url})}else{await navigator.clipboard.writeText(url);document.getElementById("share-status").textContent="Link copied"}}catch{document.getElementById("share-status").textContent="Share or copy the address from your browser."}})</script><style>@media print{body{background:white;color:black;font-size:11pt}nav,button{display:none}a{color:black}img{max-height:220px}}</style></main>');
 fs.writeFileSync(file,html);
}
fs.writeFileSync('dist/sitemap.xml','<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+[...new Set(urls)].map(u=>'<url><loc>'+esc(u)+'</loc></url>').join('')+'</urlset>');

page('/privacy/','Privacy information','<p>The archive uses Firebase for account and submission features. Public invitations contain a random referral code. A first registration can credit one inviter. We store broad source and campaign categories, daily account activity and indicators of setting a username or exploring cases for administrative growth reports. Anonymous browser counts use local flags. Browser privacy signals disable optional measurement. For night ambience, we count playback at 10 seconds and at 3 and 10 minutes on one page. Cloudflare estimates the country and U.S. state from the network. The location report stores hourly totals for about 91 days without GPS, IP addresses, account details or session IDs. The separate app listener report records sound choices, durations and device categories under a random session ID. Newsletter enrollment stores your verified email until you unsubscribe in Profile or Community. Email delivery is not connected.</p><p>External camera providers, fonts and linked websites may process requests under their own policies. Do not include sensitive personal information in submissions. Direct messaging is opt-in and makes your chosen username and avatar discoverable to enabled, verified members, not your email. Sent direct messages can be read by the two participants and the verified Lead Investigator for safety and moderation, with time-limited logged oversight sessions. They are not end-to-end encrypted. Unsent drafts are account-private. Moving a message to Trash only hides your copy; sent records are retained until a reviewed retention or account-deletion policy provides otherwise. Retention and account deletion procedures require further owner review.</p>',{'@type':'WebPage',name:'Privacy information'});
page('/editorial/','Editorial standards','<p>Historical records, folklore and reported experiences are distinguished. A reported experience is not proof of paranormal activity. Source references are provided for further research. Artwork without verified provenance must not be treated as an authentic historical photograph. Respect private property and access restrictions.</p>',{'@type':'WebPage',name:'Editorial standards'});
page('/status/','System status','<p>Current service availability has not been independently confirmed on this page. See timestamped automated monitoring results in <a href="https://github.com/ZillasDaVinci/Chestco-After-Dark/actions">GitHub Actions</a>. Provider availability does not establish live camera playback.</p>',{'@type':'WebPage',name:'System status'},false);
fs.writeFileSync('dist/404.html','<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Case not found | ChestCo. After Dark</title><style>body{background:#08090b;color:#eee;font:18px/1.6 system-ui;text-align:center;padding:48px 20px}a{color:#d8c7a3}</style></head><body><main><p>CHESTCO. AFTER DARK</p><h1>404 — This case has gone cold.</h1><p>The requested page could not be located.</p><p><a href="/#archive-home">Return to the archive</a> · <a href="/cases/">Browse cases</a></p></main></body></html>');
const citationReport=cases.map(c=>({id:c.id,citations:(c.sources||[]).map(s=>({title:s.title,hasPublisher:!!s.publisher,hasLink:!!s.url,requiresReview:!s.title||!s.publisher||!s.url}))}));
fs.writeFileSync('archive-backup/citation-review.json',JSON.stringify(citationReport,null,2));
for(const c of cases){const file=root+'/'+c.id+'/index.html';let html=fs.readFileSync(file,'utf8');html=html.replace('</figcaption>','<br><small>Artwork provenance: consult the archive caption and source records; do not assume this is an authentic historical photograph.</small></figcaption>');fs.writeFileSync(file,html)}
fs.writeFileSync('dist/sitemap.xml','<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+[...new Set(urls)].map(u=>'<url><loc>'+esc(u)+'</loc></url>').join('')+'</urlset>');

const brand='<div class="archive-brand"><a href="/#archive-home"><img src="/assets/aistudio/927085F8-C40B-473C-93A2-3A8828E09501_b20f1b65.png" alt="" width="36" height="36"> ChestCo. After Dark</a><small>Where History Meets the Unknown</small></div>';
const sharedStyle='<style>*,*::before,*::after{box-sizing:border-box}body{overflow-wrap:anywhere} .archive-brand{border-bottom:1px solid #9b8050;padding:12px 0;margin-bottom:18px}.archive-brand a{display:flex;align-items:center;gap:10px;font:600 22px Georgia;text-decoration:none;color:#e5e5e5}.archive-brand img{border-radius:50%;object-fit:cover}.archive-brand small{display:block;margin-top:6px;color:#d8c7a3}nav a{display:inline-block;padding:5px 2px}audio{max-width:100%}button{background:#171719;color:#d8c7a3;border:1px solid #9b8050;padding:10px;border-radius:4px}@media(max-width:600px){body{padding:16px;font-size:16px}h1{font-size:26px}}@media print{.archive-brand{color:black}button,nav{display:none}}</style>';
for(const route of [...new Set([...urls.map(u=>new URL(u).pathname),'/support/','/status/'])]){
 if(route==='/')continue;
 const file='dist'+route+'index.html';if(!fs.existsSync(file))throw Error('Missing public route '+route);
 let html=fs.readFileSync(file,'utf8');
 html=html.replace(/(<body[^>]*>|<main>|<h1>)/,m=>m==='<h1>'?brand+m:m+brand).replace('</html>',sharedStyle+'<footer><p><a href="/#archive-home">Return to main app</a> · <a href="/editorial/">Editorial standards</a> · <a href="/privacy/">Privacy information</a></p></footer></html>');
 fs.writeFileSync(file,html);
}
const publicIndex=JSON.parse(fs.readFileSync('dist/archive-index.json','utf8'));
publicIndex.cases=publicIndex.cases.map(c=>({id:c.id,title:c.title,summary:c.summary,municipality:c.municipality,url:c.url,sources:(c.sources||[]).map(s=>({title:s.title,publisher:s.publisher,url:s.url?safe(s.url):undefined}))}));
fs.writeFileSync('dist/archive-index.json',JSON.stringify(publicIndex,null,2));
for(const route of ['/cases/','/podcast/','/municipalities/','/discoveries/','/timeline/','/sources/','/feed-lab.html','/paranormal-watch-lab.html','/support/','/roadmap/','/statistics/']){
 const file='dist'+route+(route.endsWith('/')?'index.html':'');if(!fs.existsSync(file))throw Error('Missing hamburger destination '+route);
}
