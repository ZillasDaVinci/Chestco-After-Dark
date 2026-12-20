import fs from 'node:fs';
import path from 'node:path';
const root = 'dist';
const required = ['index.html','404.html','.nojekyll','robots.txt','sitemap.xml','manifest.webmanifest','sw.js','audio/manifest.json','assets/aistudio/927085F8-C40B-473C-93A2-3A8828E09501_b20f1b65.png'];
for (const file of required) if (!fs.existsSync(path.join(root,file))) throw new Error('Missing deployment asset: '+file);
const patterns = [/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, /\bgh[pousr]_[A-Za-z0-9]{30,}\b/, /\bgithub_pat_[A-Za-z0-9_]{30,}\b/, /\bsk-(?:proj-)?[A-Za-z0-9_-]{30,}\b/];
function scan(dir) {
 for (const entry of fs.readdirSync(dir,{withFileTypes:true})) {
  const file=path.join(dir,entry.name);
  if(entry.isDirectory()) scan(file);
  else {
   if (/^\.env(?:\.|$)/.test(entry.name) || /\.(?:pem|key|p12|pfx)$/i.test(entry.name)) throw new Error('Unexpected sensitive file: '+file);
   if (/\.(?:js|mjs|html|json|css|map|txt)$/i.test(entry.name)) {
    const data=fs.readFileSync(file,'utf8');
    if(patterns.some(p=>p.test(data))) throw new Error('Potential secret in '+file+' (value withheld)');
   }
  }
 }
}
scan(root);
console.log('Required assets and targeted secret checks passed.');
