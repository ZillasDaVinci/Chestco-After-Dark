import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';

// Public, unauthenticated checks. A successful HTTP response alone is not a release certificate.
const base = 'https://zillasdavinci.github.io/Chestco-After-Dark/';
const origin = 'https://chestcoafterdark.com/';
export const endpoints = [
  { name: 'Exact app release', path: 'app-release.json', type: 'release' },
  { name: 'GitHub Pages homepage', path: '', type: 'html' },
  { name: 'PWA manifest', path: 'manifest.webmanifest', type: 'manifest' },
  { name: 'Service worker', path: 'sw.js', type: 'worker' },
  { name: 'Public sitemap', path: 'sitemap.xml', type: 'sitemap' },
  { name: 'Robots directives', path: 'robots.txt', type: 'robots' },
  { name: 'Podcast RSS feed', path: 'podcast/feed.xml', type: 'podcast' },
  { name: 'Archive discoveries RSS', path: 'feed.xml', type: 'rss' },
  { name: 'Case index', path: 'cases/', type: 'html' },
  { name: 'Shared achievement links', path: 'achievements/', type: 'badges' },
  { name: 'First case detail', path: 'cases/cada-0001/', type: 'case' },
  { name: 'Municipality directory', path: 'municipalities/', type: 'html' },
  { name: 'Podcast directory', path: 'podcast/', type: 'podcast-page' },
  { name: 'Public discovery page', path: 'discover/', type: 'html' },
  { name: 'Public archive index', path: 'archive-index.json', type: 'archive' },
];

export function validateEndpoint(endpoint, body, expectedRelease = '') {
  assert(body.length > 30, 'Unexpectedly empty response');
  switch (endpoint.type) {
    case 'release': {
      const release = JSON.parse(body);
      assert.match(release.version, /^[0-9a-f]{40}$/, 'Missing exact commit SHA');
      if (expectedRelease) assert.equal(release.version, expectedRelease, 'Published release is not the checked-out commit');
      assert(release.iconRevision && release.label, 'Incomplete release metadata');
      return;
    }
    case 'operations': {
      const report=JSON.parse(body);
      assert.match(report.release,/^[a-f0-9]{40}$/);
      if(expectedRelease)assert.equal(report.release,expectedRelease,'Operations metadata release mismatch');
      assert.equal(report.buildGates,'automated-build-gates-passed');
      assert(Number.isFinite(report.uncompressedBytes)&&report.uncompressedBytes>0,'Missing build payload evidence');
      return;
    }
    case 'badges':
      for(const id of ['initiate','researcher','field','evidence','ambassador','recruiter','pathfinder']){
        assert(body.includes('id="'+id+'"'),'Missing public badge link '+id);
      }
      assert(body.includes('Investigator badges'),'Incorrect achievement page');
      return;
    case 'manifest': {
      const manifest = JSON.parse(body);
      assert(manifest.name && manifest.start_url && manifest.icons?.length, 'Incomplete PWA manifest');
      assert.equal(manifest.display, 'standalone', 'PWA is not standalone');
      assert.equal(manifest.id, manifest.scope, 'PWA identity and scope disagree');
      assert.equal(manifest.start_url, manifest.scope, 'PWA launch and scope disagree');
      return;
    }
    case 'archive': {
      const archive = JSON.parse(body);
      assert(Array.isArray(archive.cases) && archive.cases.length >= 46, 'Archive index missing cases');
      assert.equal(new Set(archive.cases.map(c => c.id)).size, archive.cases.length, 'Duplicate case IDs');
      assert.equal(archive.stats?.publishedCases, archive.cases.length, 'Incorrect published case count');
      assert(archive.cases.every(c => c.title && c.sources?.length), 'Missing public citation or title');
      return;
    }
    case 'sitemap':
      assert(body.includes('<urlset') && body.includes('<loc>') && body.includes('cada-0001'), 'Missing sitemap case entries');
      return;
    case 'podcast':
      assert(body.includes('<enclosure') && body.includes('audio/mpeg'), 'Missing podcast enclosures');
      // RSS item validation is also performed below.
    case 'rss':
      assert(body.includes('<rss') && body.includes('<channel>') && body.includes('<item>'), 'Invalid or empty RSS feed');
      return;
    case 'robots':
      assert(body.includes('https://chestcoafterdark.com/sitemap.xml'), 'Canonical sitemap directive missing');
      return;
    case 'worker':
      assert(body.includes('self') || body.includes('workbox'), 'Unexpected service worker response');
      assert(!/<html\b/i.test(body), 'HTML served instead of worker script');
      return;
    default: {
      assert(/<html\b/i.test(body), 'Missing HTML document');
      const canonical = body.match(/<link\b[^>]*\brel=["']canonical["'][^>]*\bhref=["']([^"']+)["']/i)?.[1];
      assert.equal(canonical, new URL(endpoint.path, origin).href, 'Wrong canonical or fallback page returned');
      assert(/<title\b/i.test(body), 'Missing page title');
      if (endpoint.type === 'case') assert(/<h1\b/i.test(body) && /<h2>Sources<\/h2>/i.test(body), 'Case sources or heading missing');
      if (endpoint.type === 'podcast-page') assert(/<audio\b/i.test(body), 'Podcast player markup missing');
    }
  }
}

export async function checkPublicHealth(expectedRelease = process.env.EXPECTED_RELEASE || '') {
  if (expectedRelease) assert.match(expectedRelease, /^[0-9a-f]{40}$/);
  let failed = false;
  const checks=expectedRelease?[...endpoints,{name:'Operations build evidence',path:'operations-release.json',type:'operations'}]:endpoints;
  for (const endpoint of checks) {
    let ok = false;
    // Pages/CDN propagation can lag after a successful deploy. Give release identity a bounded retry window.
    const identity=['release','operations'].includes(endpoint.type)&&expectedRelease;
    const attempts = identity ? 10 : 3;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        const url = new URL(endpoint.path, base);
        if (identity) url.searchParams.set('release', expectedRelease);
        const response = await fetch(url, {
          redirect: 'follow',
          cache: 'no-store',
          signal: AbortSignal.timeout(12000),
          headers: { 'User-Agent': 'ChestCo-Archive-HealthCheck/1.2', 'Cache-Control': 'no-cache' },
        });
        assert(response.ok, 'HTTP ' + response.status);
        validateEndpoint(endpoint, await response.text(), expectedRelease);
        console.log('PASS ' + endpoint.name + ' (HTTP ' + response.status + ')');
        ok = true;
        break;
      } catch (error) {
        console.warn('Attempt ' + attempt + ' failed for ' + endpoint.name + ': ' + error.message);
        if (attempt < attempts) await new Promise(resolve => setTimeout(resolve, identity ? 5000 : 2000 * attempt));
      }
    }
    if (!ok) {
      failed = true;
      console.error('FAIL ' + endpoint.name);
    }
  }
  return !failed;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!await checkPublicHealth()) process.exitCode = 1;
}
