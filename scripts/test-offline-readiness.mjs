import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
};

function startStaticServer(directory) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      let relPath = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, '');
      if (!relPath || relPath.endsWith('/')) relPath += 'index.html';
      const candidate = path.resolve(directory, relPath);
      if (!candidate.startsWith(directory)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      const finalFile = fs.existsSync(candidate) && fs.statSync(candidate).isFile()
        ? candidate
        : path.join(directory, 'index.html');
      const ext = path.extname(finalFile).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(finalFile).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port, baseUrl: `http://127.0.0.1:${addr.port}/` });
    });
  });
}

async function run() {
  // 1) Verify built PWA artifacts exist
  const indexHtmlPath = path.join(distDir, 'index.html');
  const swPath = path.join(distDir, 'sw.js');
  const manifestPath = path.join(distDir, 'manifest.webmanifest');

  assert.ok(fs.existsSync(indexHtmlPath), 'dist/index.html missing — run npm run build first');
  assert.ok(fs.existsSync(swPath), 'dist/sw.js missing — PWA service worker did not build');
  assert.ok(fs.existsSync(manifestPath), 'dist/manifest.webmanifest missing');

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.display, 'standalone', 'Web App Manifest must use standalone display');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2, 'Manifest icons missing');

  const sw = fs.readFileSync(swPath, 'utf8');
  assert.match(sw, /precacheAndRoute\(/, 'Service worker must precache archive shell');
  assert.match(sw, /(?:"url"|url):"index\.html"/, 'index.html must be precached for offline boot');
  assert.match(sw, /cacheName:"audio-manifest-cache-v1"/, 'audio/manifest.json runtime cache missing');
  assert.match(sw, /cacheName:"chestco-offline-cases-v1"/, 'offline downloaded case audio cache missing');
  assert.match(sw, /cacheName:"case-thumbs-cache-v2"/, 'case thumbnail cache missing');
  assert.match(sw, /cacheName:"case-artwork-cache-v2"/, 'case artwork cache missing');
  assert.match(sw, /cacheName:"brand-assets-cache-v2"/, 'brand assets cache missing');

  // 2) Verify all 46 case files exist in a precached JS chunk so offline reading works with zero network
  const precacheUrls = Array.from(sw.matchAll(/(?:"url"|url):"([^"]+)"/g), (m) => m[1]);
  assert.ok(precacheUrls.length >= 5, `Expected precached assets, found ${precacheUrls.length}`);

  const jsPrecacheFiles = precacheUrls.filter((u) => u.endsWith('.js'));
  let foundCasesCount = 0;
  for (const rel of jsPrecacheFiles) {
    const abs = path.join(distDir, rel);
    assert.ok(fs.existsSync(abs), `Precached asset missing on disk: ${rel}`);
    const content = fs.readFileSync(abs, 'utf8');
    const matches = content.match(/CADA-\d{4}/g);
    if (matches) {
      foundCasesCount = Math.max(foundCasesCount, new Set(matches).size);
    }
  }
  assert.ok(
    foundCasesCount >= 46,
    `Expected all 46 case files inside precached offline chunks, found ${foundCasesCount}`
  );
  console.log(`PASS offline precache verification: ${precacheUrls.length} assets, ${foundCasesCount} cases cached`);

  // 3) Verify every precached asset serves cleanly over local HTTP
  const { server, baseUrl } = await startStaticServer(distDir);
  try {
    for (const rel of precacheUrls) {
      const res = await fetch(new URL(rel, baseUrl));
      assert.equal(res.status, 200, `Precached asset ${rel} failed with HTTP ${res.status}`);
      const buf = await res.arrayBuffer();
      assert.ok(buf.byteLength > 0, `Precached asset ${rel} is empty`);
    }
    console.log(`PASS static precache delivery check (${precacheUrls.length} precached URLs returned HTTP 200)`);

    // 4) Full real-browser offline simulation when Playwright is installed (CI / local browser test)
    let playwright = null;
    try {
      playwright = await import('playwright');
    } catch {
      console.log('INFO Playwright not installed in this container — skipping live Chromium offline toggle (static SW + 46-case precache verified).');
    }

    if (playwright?.chromium) {
      const browser = await playwright.chromium.launch();
      try {
        const context = await browser.newContext();
        const page = await context.newPage();
        await page.goto(baseUrl, { waitUntil: 'networkidle' });

        // Wait for the Service Worker to install and control the page
        const swReady = await page.evaluate(async () => {
          if (!('serviceWorker' in navigator)) return false;
          const reg = await navigator.serviceWorker.ready;
          return Boolean(reg?.active);
        });
        assert.ok(swReady, 'Service worker did not activate during online load');

        // Go strictly OFFLINE and reload the app from Service Worker cache alone
        await context.setOffline(true);
        await page.reload({ waitUntil: 'domcontentloaded' });

        const enterBtn = page.getByRole('button', { name: /enter the archives/i }).first();
        if (await enterBtn.isVisible().catch(() => false)) {
          await enterBtn.click();
        }
        await page.getByRole('heading', { name: /where history meets the unknown/i }).waitFor({
          state: 'visible',
          timeout: 15000,
        });

        // Open a case dossier completely offline and verify full text renders
        await page.getByRole('button', { name: /read cada-0001/i }).first().click();
        await page.getByRole('heading', { name: /Paoli Battlefield/i }).waitFor({
          state: 'visible',
          timeout: 15000,
        });

        // Verify Offline Mode indicator appears
        await page.getByText(/Offline Mode/i).first().waitFor({
          state: 'visible',
          timeout: 5000,
        });

        console.log('PASS live Chromium offline simulation: app loaded, entered archives, and opened CADA-0001 with network disabled');
      } finally {
        await browser.close();
      }
    }
  } finally {
    server.close();
  }
}

run().catch((err) => {
  console.error('FAIL offline readiness test:', err);
  process.exit(1);
});
