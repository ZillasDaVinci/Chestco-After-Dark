import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const build=read('release-certification.json');
const release=read('dist/app-release.json');
assert.equal(build.commit,release.version,'Build evidence differs from release');
assert.equal(build.status,'automated-build-gates-passed','Release did not pass build gates');
let bytes=0,files=0,images=0,audio=0;
function walk(dir){
 for(const item of fs.readdirSync(dir,{withFileTypes:true})){
  const target=path.join(dir,item.name);
  if(item.isDirectory())walk(target);
  else if(item.isFile()){
    bytes+=fs.statSync(target).size;files++;
    if(/\.(png|jpg|jpeg|webp|avif|gif|svg)$/i.test(item.name))images++;
    if(/\.mp3$/i.test(item.name))audio++;
  }
 }
}
walk('dist');
const publicData={release:release.version,builtAt:new Date().toISOString(),publishedCases:build.publishedCases,sitemapPages:build.sitemapPages,archiveWarnings:build.archiveWarnings,startupGzipBytes:build.startupGzipBytes,files,images,audio,uncompressedBytes:bytes,buildGates:build.status};
// Public static metadata only. Excludes environmental variables, logs, user data and credentials.
const target='dist/operations-release.json';
fs.writeFileSync(target,JSON.stringify(publicData,null,2));
console.log('Public build metadata: '+release.version+' '+bytes+' bytes, '+files+' files');
