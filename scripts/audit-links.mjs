import fs from 'node:fs';
import path from 'node:path';
const urls=new Set();
function walk(dir){
 if(!fs.existsSync(dir)) return;
 for(const e of fs.readdirSync(dir,{withFileTypes:true})){
  const p=path.join(dir,e.name);
  if(e.isDirectory()) walk(p);
  else if(/\.(?:ts|tsx|json|md|html)$/.test(p)){
   for(const match of fs.readFileSync(p,'utf8').matchAll(/https?:\/\/[^\s"'<>\\`]+/g)){
    try{const u=new URL(match[0].replace(/[),.;]+$/,''));if(u.protocol==='https:' && !u.username && !u.password && !u.href.includes('$') && !u.href.includes('{') && !u.search && !/^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.|\[)/.test(u.hostname)) urls.add(u.href);}catch{}
   }
  }
 }
}
walk('src');walk('public'); 
const list=[...urls].sort();const results=[];
for(let i=0;i<list.length;i+=8) await Promise.all(list.slice(i,i+8).map(async url=>{
 try{const res=await fetch(url,{method:'HEAD',redirect:'manual',signal:AbortSignal.timeout(12000)});results.push({url,status:res.status,review:res.status>=400});}
 catch{results.push({url,status:'unreachable',review:true});}
}));
results.sort((a,b)=>a.url.localeCompare(b.url));
fs.writeFileSync('link-audit.json',JSON.stringify(results,null,2));
console.log('Checked '+results.length+' URLs; '+results.filter(r=>r.review).length+' require manual review. Redirects and HEAD restrictions are not proof of broken links.');
