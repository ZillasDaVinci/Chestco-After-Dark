import fs from 'node:fs';
import path from 'node:path';
const root='dist';
const pages=new Set(['cases','podcast','municipalities','timeline','statistics','sources','discoveries','discover','support','roadmap','status']);
let count=0;
function walk(dir) {
  for(const ent of fs.readdirSync(dir,{withFileTypes:true})) {
    const file=path.join(dir,ent.name);
    if(ent.isDirectory()){if(ent.name!=='assets'&&ent.name!=='audio')walk(file);continue;}
    if(!file.endsWith('.html'))continue;
    const rel=path.relative(root,file).replaceAll('\\','/');
    if(rel==='index.html')continue;
    let page=rel.split('/')[0], caseId='';
    if(rel==='feed-lab.html')page='live-cameras';
    else if(rel==='paranormal-watch-lab.html')page='investigation-game';
    else if(rel==='spirit-box-evp.html')page='spirit-box';
    else if(!pages.has(page))continue;
    const m=rel.match(/^cases\/cada-(\d{4})\/index\.html$/);
    if(m){page='case-detail';caseId='CADA-'+m[1];}
    let html=fs.readFileSync(file,'utf8');
    if(html.includes('visitor-intelligence.js'))continue;
    const src=path.relative(path.dirname(file),path.join(root,'visitor-intelligence.js')).replaceAll('\\','/');
    const tag='<script src="'+src+'" data-page="'+page+'"'+(caseId?' data-case="'+caseId+'"':'')+'></script>';
    if(/<\/body>/i.test(html))html=html.replace(/<\/body>/i,tag+'</body>');
    else if(/<\/html>/i.test(html))html=html.replace(/<\/html>/i,tag+'</html>');
    else html+=tag;
    fs.writeFileSync(file,html);
    count++;
  }
}
if(!fs.existsSync(root+'/visitor-intelligence.js'))throw Error('Missing visitor collector');
walk(root);
console.log('Visitor intelligence installed on '+count+' static pages');
