import assert from 'node:assert/strict';

const endpoints = [
  { name: 'GitHub Pages homepage', url: 'https://zillasdavinci.github.io/Chestco-After-Dark/', type: 'text/html' },
  { name: 'PWA manifest', url: 'https://zillasdavinci.github.io/Chestco-After-Dark/manifest.webmanifest', type: 'json' },
  { name: 'Public sitemap', url: 'https://zillasdavinci.github.io/Chestco-After-Dark/sitemap.xml', type: 'xml' },
];
const timeoutMs = 12000;
let failed = false;
for (const endpoint of endpoints) {
  let ok = false;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(endpoint.url, { redirect: 'follow', signal: AbortSignal.timeout(timeoutMs), headers: { 'User-Agent': 'ChestCo-Archive-HealthCheck/1.0' } });
      assert(response.ok, 'HTTP ' + response.status);
      const body = await response.text();
      assert(body.length > 100, 'Unexpectedly empty response');
      if (endpoint.type === 'json') {
        const manifest = JSON.parse(body);
        assert(manifest.name && manifest.start_url, 'Incomplete PWA manifest');
      } else if (endpoint.type === 'xml') {
        assert(body.includes('<urlset') && body.includes('<loc>'), 'Missing sitemap entries');
      } else {
        assert(/<html[\s>]/i.test(body), 'Missing HTML document');
      }
      console.log('PASS ' + endpoint.name + ' (HTTP ' + response.status + ')');
      ok = true;
      break;
    } catch (error) {
      console.warn('Attempt ' + attempt + ' failed for ' + endpoint.name + ': ' + error.message);
      if (attempt < 3) await new Promise(resolve => setTimeout(resolve, 2000 * attempt));
    }
  }
  if (!ok) { failed = true; console.error('FAIL ' + endpoint.name); }
}
if (failed) process.exitCode = 1;
