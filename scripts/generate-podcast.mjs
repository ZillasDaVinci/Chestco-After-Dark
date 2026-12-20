import fs from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const origin='https://chestcoafterdark.com';
const manifest=JSON.parse(fs.readFileSync('dist/audio/manifest.json','utf8'));
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const dir='dist/podcast';fs.mkdirSync(dir,{recursive:true});
const items=[];
const cacheDir='.podcast-cache';fs.mkdirSync(cacheDir,{recursive:true});
const encoder=spawnSync('ffmpeg',['-version'],{encoding:'utf8'}).stdout||'';
const episodeSizes=[];
for(const c of Object.values(manifest.cases)){
 if(!/^CADA-\d+$/.test(c.caseNumber))throw Error('Invalid case number');
 const sections=Object.values(c.sections);
 const tracks=sections.map(s=>s.voices.am_michael);
 if(!tracks.length||tracks.some(t=>!t||t.status!=='ready'||!/^audio\/[A-Za-z0-9_/-]+\.mp3$/.test(t.path)||!fs.existsSync(path.join('dist',t.path))))throw Error('Missing Michael audio '+c.caseNumber);
 const file=c.caseNumber.toLowerCase()+'.mp3';
 const list=path.resolve(dir,'concat.txt');
 fs.writeFileSync(list,tracks.map(t=>"file '"+path.resolve('dist',t.path)+"'").join('\n'));
 const hash=createHash('sha256').update(encoder).update('libmp3lame:64k:v1');for(const t of tracks)hash.update(createHash('sha256').update(fs.readFileSync(path.join('dist',t.path))).digest());
 const cached=path.join(cacheDir,c.caseNumber+'-'+hash.digest('hex')+'.mp3');
 let run;if(fs.existsSync(cached)){fs.copyFileSync(cached,path.join(dir,file));run={status:0};}else run=spawnSync('ffmpeg',['-nostdin','-hide_banner','-loglevel','error','-y','-f','concat','-safe','0','-i',list,'-map_metadata','-1','-c:a','libmp3lame','-b:a','64k',path.join(dir,file)],{stdio:'inherit'});
 fs.unlinkSync(list);if(run.status!==0)throw Error('Episode assembly failed '+c.caseNumber);
 if(!fs.existsSync(cached))fs.copyFileSync(path.join(dir,file),cached);
 const bytes=fs.statSync(path.join(dir,file)).size;
 episodeSizes.push({caseNumber:c.caseNumber,bytes});
 const probe=spawnSync('ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',path.join(dir,file)],{encoding:'utf8'});
 const duration=Math.round(Number(probe.stdout));if(!Number.isFinite(duration)||duration<=0)throw Error('Invalid episode duration');
 const url=origin+'/podcast/'+file;
 const link=origin+'/cases/'+c.caseNumber.toLowerCase()+'/';
 items.push('<item><title>'+esc(c.title)+'</title><description>'+esc('Complete narrated archive case: '+c.title+'. Historical record, folklore and reported experiences are distinguished in the archive.')+'</description><link>'+link+'</link><guid isPermaLink="false">chestco-'+c.caseNumber+'</guid><enclosure url="'+url+'" length="'+bytes+'" type="audio/mpeg"/><itunes:duration>'+duration+'</itunes:duration><itunes:explicit>false</itunes:explicit></item>');
}
const logo=origin+'/assets/aistudio/927085F8-C40B-473C-93A2-3A8828E09501_b20f1b65.png';
fs.writeFileSync(dir+'/feed.xml','<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>ChestCo. After Dark</title><link>'+origin+'</link><description>Documented Chester County history, folklore and paranormal reports, narrated by Michael.</description><language>en-us</language><atom:link href="'+origin+'/podcast/feed.xml" rel="self" type="application/rss+xml"/><image><url>'+logo+'</url><title>ChestCo. After Dark</title><link>'+origin+'</link></image><itunes:author>ChestCo. After Dark</itunes:author><itunes:image href="'+logo+'"/><itunes:category text="History"/><itunes:explicit>false</itunes:explicit>'+items.join('')+'</channel></rss>');
function size(p){return fs.readdirSync(p,{withFileTypes:true}).reduce((n,e)=>n+(e.isDirectory()?size(path.join(p,e.name)):fs.statSync(path.join(p,e.name)).size),0)}
for(const c of Object.values(manifest.cases)){
 const id=c.caseNumber.toLowerCase();
 if(!fs.existsSync('dist/cases/'+id+'/index.html'))throw Error('Podcast references unpublished or missing case '+id);
 if(!fs.existsSync('dist/podcast/'+id+'.mp3'))throw Error('Missing podcast episode '+id);
}
const audioBytes=episodeSizes.reduce((n,e)=>n+e.bytes,0);
fs.writeFileSync('archive-backup/podcast-capacity.json',JSON.stringify({episodes:episodeSizes,totalAudioBytes:audioBytes,averageEpisodeBytes:audioBytes/episodeSizes.length,estimatedFullCatalogDownloadsAt75GB:Math.floor(75000000000/audioBytes),actualBandwidth:null},null,2));
const total=size('dist');if(total>850000000)throw Error('Site exceeds conservative 850 MB deployment budget; podcast not published');
console.log('Podcast episodes: '+items.length+'; total site bytes: '+total);
