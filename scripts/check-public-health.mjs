import assert from 'node:assert/strict';

// Batch 15: public, unauthenticated smoke tests for the deployed GitHub Pages archive.
// These checks do not claim to validate Firebase sessions or private Cloudflare analytics.
const base = 'https://zillasdavinci.github.io/Chestco-After-Dark/';
const endpoints = [
  { name: 'GitHub Pages homepage', path: '', type: 'html' },
  { name: 'PWA manifest', path: 'manifest.webmanifest', type: 'manifest' },
  { name: 'Service worker', path: 'sw.js', type: 'worker' },
  { name: 'Public sitemap', path: 'sitemap.xml', type: 'sitemap' },
  { name: 'Robots directives', path: 'robots.txt', type: 'robots' },
  { name: 'Podcast RSS feed', path: 'podcast/feed.xml', type: 'podcast' },
  { name: 'Case index', path: 'cases/', type: 'html' },
  { name: 'First case detail', path: 'cases/cada-0001/', type: 'html' },
];
const timeoutMs = 12000;
let failed = false;
for (const endpoint of endpoints) {
  let ok = false;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(base + endpoint.path, {
        redirect: 'follow',
        signal: AbortSignal.timeout(timeoutMs),
        headers: { 'User-Agent': 'ChestCo-Archive-HealthCheck/1.1' },
      });
      assert(response.ok, 'HTTP ' + response.status);
      const body = await response.text();
      assert(body.length > 30, 'Unexpectedly empty response');
      switch (endpoint.type) {
        case 'manifest': {
          const manifest = JSON.parse(body);
          assert(manifest.name && manifest.start_url && manifest.icons?.length, 'Incomplete PWA manifest');
          break;
        }
        case 'sitemap':
          assert(body.includes('<urlset') && body.includes('<loc>') && body.includes('cada-0001'), 'Missing sitemap case entries');
          break;
        case 'podcast':
          assert(body.includes('<rss') && body.includes('<enclosure') && body.includes('audio/mpeg'), 'Missing podcast enclosures');
          break;
        case 'robots':
          assert(/Sitemap:\\s*https:\/\/chestcoafterdark\\.com\/sitemap\\.xml/i.test(body), 'Canonical sitemap directive missing');
          break;
        case 'worker':
          assert(body.includes('self') || body.includes('workbox'), 'Unexpected service worker response');
          break;
        default:
          assert(/<html[\\s>]/i.test(body), 'Missing HTML document');
      }
      console.log('PASS ' + endpoint.name + ' (HTTP ' + response.status + ')');
      ok = true;
      break;
    } catch (error) {
      console.warn('Attempt ' + attempt + ' failed for ' + endpoint.name + ': ' + error.message);
      if (attempt < 3) await new Promise(resolve => setTimeout(resolve, 2000 * attempt));
    }
  }
  if (!ok) {
    failed = true;
    console.error('FAIL ' + endpoint.name);
  }
}
if (failed) process.exitCode = 1;
