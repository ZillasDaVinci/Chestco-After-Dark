import assert from 'node:assert/strict';
import fs from 'node:fs';
const vite = fs.readFileSync('vite.config.ts','utf8');
const staticRoutes = vite.match(/navigateFallbackDenylist: \[\/(.+?)\/,/);
assert(staticRoutes, 'Static routes must bypass the app shell');
const bypass = new RegExp(staticRoutes[1]);
for(const path of ['/achievements/?utm_campaign=achievement','/Chestco-After-Dark/trust/','/cases/cada-0001/']) {
  assert(bypass.test(path), path + ' must reach its own page when the PWA controls navigation');
}
assert(!bypass.test('/Chestco-After-Dark/'));
const cover = fs.readFileSync('src/components/CaseCoverPlate.tsx','utf8');
for (const name of ['case-thumbs-cache-v2','case-artwork-cache-v2','brand-assets-cache-v2']) {
  const pos = vite.indexOf("cacheName: '"+name+"'");
  assert(pos > 0, name+' must exist');
  assert.match(vite.slice(Math.max(0,pos-200),pos), /handler: 'StaleWhileRevalidate'/, name+' must refresh without losing offline support');
}
assert.match(vite, /handler: 'NetworkOnly'.*?app-release|app-release\.json.*?handler: 'NetworkOnly'/s, 'Release metadata must bypass stale cache');
assert.match(cover, /fetchPriority=\{captionInside \? "high" : "low"\}/, 'Dossier art should take priority over archive thumbnails');
assert.match(cover, /loading=\{captionInside \? 'eager' : 'lazy'\}/, 'Thumbnail lazy loading must be preserved');
console.log('PWA artwork cache and image priority checks passed.');
