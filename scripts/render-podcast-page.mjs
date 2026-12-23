/**
 * Standalone editorial renderer for /podcast/index.html.
 * Produces a rich, case-artwork-linked broadcast studio experience while
 * preserving every SEO, RSS, visitor-intelligence, and CI health invariant
 * (<link rel="canonical">, visible <audio controls>, JSON-LD PodcastSeries,
 * /podcast/#cada-xxxx anchors, and /night-ambience.js).
 */

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (x) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[x]));

const slug = (s) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

function formatMinutes(totalSec) {
  if (!Number.isFinite(totalSec) || totalSec <= 0) return 'Full Episode';
  const mins = Math.max(1, Math.round(totalSec / 60));
  return `${mins} min`;
}

function formatTotalHours(totalSec) {
  if (!Number.isFinite(totalSec) || totalSec <= 0) return '';
  const hrs = totalSec / 3600;
  return hrs >= 1 ? `${hrs.toFixed(1)} hrs` : `${Math.round(totalSec / 60)} min`;
}

function estimateEpisodeSeconds(audioEntry) {
  if (!audioEntry || !audioEntry.sections) return 0;
  return Object.values(audioEntry.sections).reduce(
    (sum, sec) => sum + (Number(sec?.estimatedDurationSec) || 0),
    0
  );
}

export function renderPodcastPage({ origin, episodes, audioCases, safeUrl }) {
  const defaultArtwork = '/assets/aistudio/927085F8-C40B-473C-93A2-3A8828E09501_b20f1b65.png';
  const backdropUrl = '/assets/podcast-studio-backdrop.jpg';
  const canonicalUrl = `${origin}/podcast/`;
  const feedUrl = `${origin}/podcast/feed.xml`;

  const enriched = episodes.map((c, idx) => {
    const audioEntry = audioCases.get(c.caseNumber);
    const durationSec = estimateEpisodeSeconds(audioEntry);
    const coverPath = c.coverImage || defaultArtwork;
    const coverAbs = safeUrl(coverPath) || `${origin}${defaultArtwork}`;
    const sectionCount = audioEntry?.sections ? Object.keys(audioEntry.sections).length : 0;
    return {
      caseFile: c,
      orderIndex: idx,
      durationSec,
      durationLabel: formatMinutes(durationSec),
      sectionCount,
      coverPath,
      coverAbs,
      muniSlug: slug(c.municipality),
    };
  });

  const totalSeconds = enriched.reduce((sum, item) => sum + item.durationSec, 0);
  const totalDurationLabel = formatTotalHours(totalSeconds);
  const categories = [...new Set(episodes.map((c) => c.category).filter(Boolean))].sort();
  const municipalities = [...new Set(episodes.map((c) => c.municipality).filter(Boolean))].sort();

  // Pick spotlight episode: newest featured episode (or newest overall)
  const sortedNewest = [...enriched].sort((a, b) =>
    String(b.caseFile.dateAdded || '').localeCompare(String(a.caseFile.dateAdded || '')) ||
    b.caseFile.caseNumber.localeCompare(a.caseFile.caseNumber)
  );
  const spotlight = sortedNewest.find((item) => item.caseFile.featured) || sortedNewest[0] || enriched[0];

  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'PodcastSeries',
    name: 'ChestCo. After Dark',
    description:
      'Complete narrated investigations of Chester County, Pennsylvania history, documented folklore, and paranormal reports, narrated by Michael.',
    url: canonicalUrl,
    webFeed: feedUrl,
    image: `${origin}${backdropUrl}`,
    inLanguage: 'en-US',
    author: {
      '@type': 'Organization',
      name: 'ChestCo. After Dark',
    },
  }).replace(/</g, '\\u003c');

  const episodeCardsHtml = enriched
    .map(({ caseFile: c, orderIndex, durationSec, durationLabel, sectionCount, coverPath, muniSlug }) => {
      const searchBlob = [
        c.caseNumber,
        c.title,
        c.municipality,
        c.category,
        c.historicalPeriod,
        c.summary,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return `
      <section
        id="${esc(c.id)}"
        class="ep-card"
        data-id="${esc(c.id)}"
        data-title="${esc(c.title)}"
        data-number="${esc(c.caseNumber)}"
        data-municipality="${esc(c.municipality)}"
        data-category="${esc(c.category)}"
        data-date="${esc(c.dateAdded || '')}"
        data-duration="${durationSec}"
        data-order="${orderIndex}"
        data-cover="${esc(coverPath)}"
        data-case-url="/cases/${esc(c.id)}/"
        data-search="${esc(searchBlob)}"
      >
        <div class="ep-art-wrap">
          <a href="/cases/${esc(c.id)}/" class="ep-art-link" aria-label="Open full case dossier for ${esc(c.title)}">
            <img
              src="${esc(coverPath)}"
              alt="${esc(c.title)} — archive case artwork"
              loading="lazy"
              decoding="async"
              class="ep-art-img"
            />
            <div class="ep-art-scrim" aria-hidden="true"></div>
          </a>
          <div class="ep-art-top">
            <span class="ep-case-code">${esc(c.caseNumber)}</span>
            <span class="ep-runtime">${esc(durationLabel)}${sectionCount ? ` · ${sectionCount} ch` : ''}</span>
          </div>
          <button
            type="button"
            class="ep-art-play"
            data-play-id="${esc(c.id)}"
            aria-label="Play episode ${esc(c.title)}"
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 5.14v14l11-7-11-7z"/></svg>
            <span class="ep-art-play-label">Listen</span>
          </button>
        </div>

        <div class="ep-body">
          <div class="ep-meta">
            <span>${esc(c.municipality)}</span>
            <span class="sep" aria-hidden="true">·</span>
            <span>${esc(c.category)}</span>
            ${
              c.historicalPeriod
                ? `<span class="sep" aria-hidden="true">·</span><span>${esc(c.historicalPeriod)}</span>`
                : ''
            }
          </div>

          <h2 class="ep-title">
            <a href="/cases/${esc(c.id)}/">${esc(c.title)}</a>
          </h2>

          <p class="ep-summary">${esc(c.summary)}</p>

          <div class="ep-player-box">
            <audio
              controls
              preload="none"
              aria-label="${esc(c.title)}"
              src="/podcast/${esc(c.id)}.mp3"
              data-ep-audio="${esc(c.id)}"
            ></audio>
          </div>

          <div class="ep-actions">
            <a href="/cases/${esc(c.id)}/" class="ep-action-primary">
              Read Case Dossier
              <span aria-hidden="true">→</span>
            </a>
            <div class="ep-action-links">
              <a href="/municipalities/${esc(muniSlug)}/" class="ep-action-link">${esc(c.municipality)}</a>
              <span class="sep" aria-hidden="true">·</span>
              <button type="button" class="ep-copy-btn" data-copy-ep="${esc(c.id)}">Copy Link</button>
            </div>
          </div>
        </div>
      </section>`;
    })
    .join('\n');

  const spotlightHtml = spotlight
    ? `
      <aside class="spotlight-card" aria-label="Featured broadcast episode">
        <div class="spotlight-art">
          <a href="/cases/${esc(spotlight.caseFile.id)}/" class="spotlight-art-link">
            <img
              src="${esc(spotlight.coverPath)}"
              alt="${esc(spotlight.caseFile.title)} — featured case artwork"
              fetchpriority="high"
              decoding="async"
            />
            <div class="spotlight-scrim" aria-hidden="true"></div>
          </a>
          <div class="spotlight-kicker">
            <span>Featured Broadcast</span>
            <span>${esc(spotlight.caseFile.caseNumber)} · ${esc(spotlight.durationLabel)}</span>
          </div>
        </div>
        <div class="spotlight-body">
          <p class="spotlight-meta">
            ${esc(spotlight.caseFile.municipality)} · ${esc(spotlight.caseFile.category)}
          </p>
          <h2 class="spotlight-title">
            <a href="/cases/${esc(spotlight.caseFile.id)}/">${esc(spotlight.caseFile.title)}</a>
          </h2>
          <p class="spotlight-summary">${esc(spotlight.caseFile.summary)}</p>
          <div class="spotlight-actions">
            <button
              type="button"
              class="btn-brass"
              data-play-id="${esc(spotlight.caseFile.id)}"
            >
              <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M8 5.14v14l11-7-11-7z"/></svg>
              Play Featured Episode
            </button>
            <a href="/cases/${esc(spotlight.caseFile.id)}/" class="btn-ghost">
              Open Case File
            </a>
          </div>
        </div>
      </aside>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>ChestCo. After Dark podcast | ChestCo. After Dark</title>
  <meta name="description" content="Complete documentary audio narrations of Chester County, Pennsylvania history, folklore, and reported activity — narrated by Michael with linked case dossiers and archive artwork.">
  <link rel="canonical" href="${esc(canonicalUrl)}">
  <meta property="og:type" content="website">
  <meta property="og:title" content="ChestCo. After Dark Podcast — Complete Narrated Archive">
  <meta property="og:description" content="${episodes.length} complete narrated Chester County historical &amp; folklore case episodes by Michael.">
  <meta property="og:url" content="${esc(canonicalUrl)}">
  <meta property="og:image" content="${esc(origin + backdropUrl)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="ChestCo. After Dark Podcast">
  <meta name="twitter:description" content="${episodes.length} complete narrated Chester County case episodes by Michael.">
  <meta name="twitter:image" content="${esc(origin + backdropUrl)}">
  <link rel="alternate" type="application/rss+xml" title="ChestCo. After Dark Podcast RSS" href="/podcast/feed.xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500&family=DM+Sans:wght@400;500;600&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet">
  <script type="application/ld+json">${jsonLd}</script>
  <style>
    :root {
      --obsidian: #08090b;
      --slate: #111317;
      --slate-raised: #171a20;
      --ink: #eae7df;
      --ink-muted: #b5afa4;
      --ink-dim: #7d776c;
      --parchment: #e4d4b0;
      --brass: #b5965d;
      --brass-line: rgba(181, 150, 93, 0.28);
      --brass-strong: rgba(216, 199, 163, 0.52);
      --crimson: #9f242e;
      --crimson-glow: rgba(159, 36, 46, 0.36);
      --font-serif: 'Cormorant Garamond', Georgia, 'Times New Roman', serif;
      --font-sans: 'DM Sans', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
      --font-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
    }

    *, *::before, *::after {
      box-sizing: border-box;
    }

    html {
      scroll-behavior: smooth;
      background-color: var(--obsidian);
      color-scheme: dark;
    }

    body {
      margin: 0;
      min-height: 100vh;
      background-color: var(--obsidian);
      color: var(--ink);
      font-family: var(--font-sans);
      font-size: 16px;
      line-height: 1.6;
      overflow-x: hidden;
      -webkit-font-smoothing: antialiased;
    }

    /* Full-bleed atmospheric studio background with measured editorial dark scrim */
    .studio-backdrop {
      position: fixed;
      inset: 0;
      z-index: -2;
      background-color: var(--obsidian);
      background-image:
        linear-gradient(180deg, rgba(8, 9, 11, 0.56) 0%, rgba(8, 9, 11, 0.78) 42%, rgba(8, 9, 11, 0.94) 84%, rgba(8, 9, 11, 0.98) 100%),
        radial-gradient(ellipse 75% 55% at 78% 22%, rgba(181, 150, 93, 0.14) 0%, rgba(8, 9, 11, 0.1) 55%, rgba(8, 9, 11, 0.82) 100%),
        url('${esc(backdropUrl)}');
      background-size: cover;
      background-position: center 24%;
      background-repeat: no-repeat;
      transform: translateZ(0);
    }

    .studio-grain {
      position: fixed;
      inset: 0;
      z-index: -1;
      pointer-events: none;
      opacity: 0.045;
      background-image: radial-gradient(rgba(228, 212, 176, 0.8) 0.5px, transparent 0.5px);
      background-size: 4px 4px;
    }

    a {
      color: var(--parchment);
      text-decoration: none;
      transition: color 0.18s ease, border-color 0.18s ease, background-color 0.18s ease;
    }

    a:hover {
      color: #fff6e3;
    }

    a:focus-visible,
    button:focus-visible,
    input:focus-visible,
    select:focus-visible {
      outline: 2px solid var(--parchment);
      outline-offset: 2px;
    }

    .wrap {
      width: 100%;
      max-width: 1240px;
      margin: 0 auto;
      padding: 0 24px;
    }

    /* Header Bar */
    .site-header {
      position: sticky;
      top: 0;
      z-index: 40;
      background: rgba(8, 9, 11, 0.82);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      border-bottom: 1px solid rgba(181, 150, 93, 0.22);
    }

    .header-inner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 20px;
      min-height: 68px;
      padding: 10px 0;
    }

    .brand-link {
      display: inline-flex;
      align-items: center;
      gap: 12px;
      flex-shrink: 0;
    }

    .brand-crest {
      width: 38px;
      height: 38px;
      border-radius: 50%;
      object-fit: cover;
      border: 1px solid var(--brass-strong);
      box-shadow: 0 0 18px rgba(181, 150, 93, 0.2);
    }

    .brand-text {
      display: flex;
      flex-direction: column;
      line-height: 1.15;
    }

    .brand-name {
      font-family: var(--font-serif);
      font-size: 21px;
      font-weight: 700;
      letter-spacing: 0.02em;
      color: var(--ink);
    }

    .brand-sub {
      font-family: var(--font-mono);
      font-size: 10px;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: var(--brass);
      margin-top: 2px;
    }

    .header-nav {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 18px;
      font-size: 13px;
      font-weight: 500;
    }

    .header-nav a {
      color: var(--ink-muted);
      padding: 6px 0;
      border-bottom: 2px solid transparent;
      white-space: nowrap;
    }

    .header-nav a:hover {
      color: var(--parchment);
    }

    .header-nav a.is-active {
      color: var(--parchment);
      border-bottom-color: var(--brass);
    }

    /* Editorial Broadcast Hero */
    .hero {
      padding: 56px 0 42px;
      border-bottom: 1px solid rgba(181, 150, 93, 0.2);
    }

    .hero-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
      gap: 40px;
      align-items: center;
    }

    .hero-kicker {
      font-family: var(--font-mono);
      font-size: 11px;
      letter-spacing: 0.22em;
      text-transform: uppercase;
      color: var(--brass);
      margin: 0 0 14px;
    }

    .hero h1 {
      font-family: var(--font-serif);
      font-size: clamp(2.5rem, 5vw, 4.1rem);
      font-weight: 600;
      line-height: 1.04;
      letter-spacing: -0.01em;
      color: #f4ecdc;
      margin: 0 0 18px;
      text-wrap: balance;
    }

    .hero-deck {
      font-size: 17px;
      line-height: 1.65;
      color: #d6d0c5;
      max-width: 58ch;
      margin: 0 0 22px;
    }

    .hero-stats {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 14px;
      font-family: var(--font-mono);
      font-size: 12px;
      letter-spacing: 0.04em;
      color: var(--parchment);
      font-variant-numeric: tabular-nums;
      padding: 14px 0;
      border-top: 1px solid rgba(181, 150, 93, 0.2);
      border-bottom: 1px solid rgba(181, 150, 93, 0.2);
      margin-bottom: 26px;
    }

    .hero-stats .sep {
      color: var(--ink-dim);
    }

    .hero-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
    }

    .btn-brass,
    .btn-ghost {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 9px;
      min-height: 44px;
      padding: 0 20px;
      border-radius: 3px;
      font-family: var(--font-mono);
      font-size: 12px;
      font-weight: 500;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      white-space: nowrap;
      flex-shrink: 0;
      cursor: pointer;
      transition: transform 0.15s ease, background-color 0.18s ease, border-color 0.18s ease, color 0.18s ease;
    }

    .btn-brass {
      background: linear-gradient(180deg, #b8985e 0%, #8f723e 100%);
      color: #0b0c0e;
      border: 1px solid #d9be89;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
    }

    .btn-brass:hover {
      background: linear-gradient(180deg, #caa96c 0%, #9f8149 100%);
      color: #08090b;
      transform: translateY(-1px);
    }

    .btn-ghost {
      background: rgba(17, 19, 23, 0.78);
      color: var(--parchment);
      border: 1px solid var(--brass-line);
    }

    .btn-ghost:hover {
      background: rgba(181, 150, 93, 0.15);
      border-color: var(--brass-strong);
      color: #fff6e3;
    }

    .rss-status {
      font-family: var(--font-mono);
      font-size: 11px;
      color: #8ee0b5;
      min-height: 18px;
      margin: 10px 0 0;
    }

    /* Spotlight Card */
    .spotlight-card {
      background: rgba(15, 17, 21, 0.88);
      backdrop-filter: blur(12px);
      border: 1px solid var(--brass-line);
      border-radius: 4px;
      overflow: hidden;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65);
    }

    .spotlight-art {
      position: relative;
      aspect-ratio: 16 / 9;
      background: #0d0f13;
      overflow: hidden;
    }

    .spotlight-art-link {
      display: block;
      width: 100%;
      height: 100%;
    }

    .spotlight-art img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      transition: transform 0.55s ease;
    }

    .spotlight-card:hover .spotlight-art img {
      transform: scale(1.03);
    }

    .spotlight-scrim {
      position: absolute;
      inset: 0;
      background: linear-gradient(180deg, rgba(8, 9, 11, 0.55) 0%, rgba(8, 9, 11, 0.08) 45%, rgba(15, 17, 21, 0.94) 100%);
      pointer-events: none;
    }

    .spotlight-kicker {
      position: absolute;
      top: 12px;
      left: 14px;
      right: 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      font-family: var(--font-mono);
      font-size: 10px;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: var(--parchment);
      text-shadow: 0 1px 4px rgba(0, 0, 0, 0.9);
      pointer-events: none;
    }

    .spotlight-body {
      padding: 20px 22px 22px;
    }

    .spotlight-meta {
      margin: 0 0 6px;
      font-family: var(--font-mono);
      font-size: 11px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--brass);
    }

    .spotlight-title {
      margin: 0 0 10px;
      font-family: var(--font-serif);
      font-size: 27px;
      font-weight: 600;
      line-height: 1.15;
    }

    .spotlight-title a {
      color: #f4ecdc;
    }

    .spotlight-summary {
      margin: 0 0 18px;
      font-size: 14px;
      line-height: 1.55;
      color: var(--ink-muted);
      display: -webkit-box;
      -webkit-line-clamp: 3;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    .spotlight-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }

    /* Catalogue Controls Toolbar */
    .catalog-section {
      padding: 40px 0 128px;
    }

    .catalog-header {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 22px;
    }

    .catalog-heading h2 {
      margin: 0;
      font-family: var(--font-serif);
      font-size: clamp(1.9rem, 3vw, 2.5rem);
      font-weight: 600;
      color: var(--parchment);
      line-height: 1.1;
    }

    .catalog-heading p {
      margin: 6px 0 0;
      font-size: 14px;
      color: var(--ink-muted);
    }

    .catalog-count {
      font-family: var(--font-mono);
      font-size: 12px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--brass);
      font-variant-numeric: tabular-nums;
    }

    .filter-bar {
      display: grid;
      grid-template-columns: minmax(220px, 1.4fr) repeat(3, minmax(150px, 1fr));
      gap: 12px;
      padding: 16px;
      background: rgba(14, 16, 20, 0.86);
      backdrop-filter: blur(10px);
      border: 1px solid var(--brass-line);
      border-radius: 4px;
      margin-bottom: 28px;
    }

    .filter-field {
      display: flex;
      flex-direction: column;
      gap: 6px;
      min-width: 0;
    }

    .filter-field label {
      font-family: var(--font-mono);
      font-size: 10px;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: var(--ink-dim);
    }

    .filter-field input,
    .filter-field select {
      width: 100%;
      min-height: 40px;
      padding: 0 12px;
      background: #090b0e;
      color: var(--ink);
      border: 1px solid rgba(181, 150, 93, 0.28);
      border-radius: 3px;
      font-family: var(--font-sans);
      font-size: 14px;
    }

    .filter-field input::placeholder {
      color: var(--ink-dim);
    }

    /* Episode Gallery Grid */
    .ep-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 24px;
    }

    .ep-card {
      display: flex;
      flex-direction: column;
      background: rgba(14, 16, 20, 0.88);
      backdrop-filter: blur(10px);
      border: 1px solid rgba(181, 150, 93, 0.22);
      border-radius: 4px;
      overflow: hidden;
      scroll-margin-top: 92px;
      transition: border-color 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease;
    }

    .ep-card:hover {
      border-color: var(--brass-strong);
      box-shadow: 0 18px 44px rgba(0, 0, 0, 0.52);
    }

    .ep-card.is-playing,
    .ep-card:target {
      border-color: var(--parchment);
      box-shadow: 0 0 0 1px rgba(228, 212, 176, 0.35), 0 22px 48px rgba(0, 0, 0, 0.65);
    }

    .ep-card[hidden] {
      display: none;
    }

    .ep-art-wrap {
      position: relative;
      aspect-ratio: 16 / 9;
      background: #0c0e12;
      overflow: hidden;
      border-bottom: 1px solid rgba(181, 150, 93, 0.16);
    }

    .ep-art-link {
      display: block;
      width: 100%;
      height: 100%;
    }

    .ep-art-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      transition: transform 0.55s ease;
    }

    .ep-card:hover .ep-art-img {
      transform: scale(1.035);
    }

    .ep-art-scrim {
      position: absolute;
      inset: 0;
      background: linear-gradient(180deg, rgba(8, 9, 11, 0.55) 0%, rgba(8, 9, 11, 0.04) 45%, rgba(8, 9, 11, 0.78) 100%);
      pointer-events: none;
    }

    .ep-art-top {
      position: absolute;
      top: 12px;
      left: 14px;
      right: 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      font-family: var(--font-mono);
      font-size: 11px;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      font-variant-numeric: tabular-nums;
      pointer-events: none;
    }

    .ep-case-code {
      color: var(--parchment);
      background: rgba(8, 9, 11, 0.72);
      border: 1px solid rgba(181, 150, 93, 0.35);
      padding: 3px 8px;
      border-radius: 2px;
    }

    .ep-runtime {
      color: #e9e4d9;
      background: rgba(8, 9, 11, 0.72);
      padding: 3px 8px;
      border-radius: 2px;
    }

    .ep-art-play {
      position: absolute;
      bottom: 12px;
      right: 14px;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      min-height: 36px;
      padding: 0 13px;
      border-radius: 3px;
      background: rgba(8, 9, 11, 0.84);
      border: 1px solid var(--brass-strong);
      color: var(--parchment);
      font-family: var(--font-mono);
      font-size: 11px;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      cursor: pointer;
      white-space: nowrap;
      transition: background-color 0.18s ease, color 0.18s ease, border-color 0.18s ease;
    }

    .ep-art-play:hover,
    .ep-card.is-playing .ep-art-play {
      background: var(--crimson);
      border-color: #d96b74;
      color: #fff;
    }

    .ep-body {
      padding: 20px 22px 22px;
      display: flex;
      flex-direction: column;
      flex: 1;
      gap: 12px;
    }

    .ep-meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 8px;
      font-family: var(--font-mono);
      font-size: 11px;
      letter-spacing: 0.07em;
      text-transform: uppercase;
      color: var(--brass);
    }

    .ep-meta .sep {
      color: var(--ink-dim);
    }

    .ep-title {
      margin: 0;
      font-family: var(--font-serif);
      font-size: 26px;
      font-weight: 600;
      line-height: 1.15;
    }

    .ep-title a {
      color: #f4ecdc;
    }

    .ep-title a:hover {
      color: var(--parchment);
    }

    .ep-summary {
      margin: 0;
      font-size: 14.5px;
      line-height: 1.6;
      color: var(--ink-muted);
      display: -webkit-box;
      -webkit-line-clamp: 3;
      -webkit-box-orient: vertical;
      overflow: hidden;
      flex: 1;
    }

    .ep-player-box {
      padding-top: 6px;
    }

    .ep-player-box audio {
      width: 100%;
      height: 40px;
      display: block;
      border-radius: 3px;
      background: #0a0c0f;
    }

    .ep-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px 14px;
      padding-top: 12px;
      border-top: 1px solid rgba(181, 150, 93, 0.16);
      font-family: var(--font-mono);
      font-size: 11.5px;
    }

    .ep-action-primary {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--parchment);
      font-weight: 500;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      white-space: nowrap;
    }

    .ep-action-links {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      color: var(--ink-dim);
    }

    .ep-action-link,
    .ep-copy-btn {
      background: none;
      border: 0;
      padding: 0;
      font: inherit;
      color: var(--ink-muted);
      cursor: pointer;
      white-space: nowrap;
    }

    .ep-action-link:hover,
    .ep-copy-btn:hover {
      color: var(--parchment);
    }

    .empty-state {
      grid-column: 1 / -1;
      text-align: center;
      padding: 48px 24px;
      background: rgba(14, 16, 20, 0.85);
      border: 1px solid var(--brass-line);
      border-radius: 4px;
      color: var(--ink-muted);
    }

    /* Sticky Now-Playing Studio Dock */
    .now-playing-dock {
      position: fixed;
      left: 0;
      right: 0;
      bottom: 0;
      z-index: 50;
      background: rgba(10, 12, 16, 0.95);
      backdrop-filter: blur(18px);
      -webkit-backdrop-filter: blur(18px);
      border-top: 1px solid var(--brass-strong);
      box-shadow: 0 -16px 40px rgba(0, 0, 0, 0.72);
      padding: 12px 20px;
      transform: translateY(115%);
      transition: transform 0.28s ease;
    }

    .now-playing-dock.is-open {
      transform: translateY(0);
    }

    .dock-inner {
      max-width: 1240px;
      margin: 0 auto;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 14px 20px;
    }

    .dock-info {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
      flex: 1 1 260px;
    }

    .dock-thumb {
      width: 56px;
      height: 36px;
      object-fit: cover;
      border-radius: 2px;
      border: 1px solid var(--brass-line);
      flex-shrink: 0;
    }

    .dock-text {
      min-width: 0;
    }

    .dock-kicker {
      font-family: var(--font-mono);
      font-size: 10px;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: var(--brass);
    }

    .dock-title {
      font-family: var(--font-serif);
      font-size: 19px;
      font-weight: 600;
      color: var(--ink);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .dock-controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }

    .dock-btn {
      min-height: 36px;
      padding: 0 12px;
      border-radius: 3px;
      background: #14171d;
      border: 1px solid var(--brass-line);
      color: var(--parchment);
      font-family: var(--font-mono);
      font-size: 11px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      cursor: pointer;
      white-space: nowrap;
    }

    .dock-btn:hover {
      background: rgba(181, 150, 93, 0.16);
      border-color: var(--brass-strong);
    }

    .dock-btn.is-primary {
      background: var(--crimson);
      border-color: #d96b74;
      color: #fff;
    }

    .dock-time {
      font-family: var(--font-mono);
      font-size: 11px;
      color: var(--ink-muted);
      font-variant-numeric: tabular-nums;
      min-width: 88px;
      text-align: center;
    }

    /* Footer */
    .site-footer {
      border-top: 1px solid rgba(181, 150, 93, 0.2);
      background: rgba(8, 9, 11, 0.92);
      padding: 36px 0 48px;
    }

    .footer-inner {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 16px 24px;
    }

    .footer-note {
      margin: 0;
      font-size: 13px;
      color: var(--ink-dim);
      max-width: 60ch;
    }

    .footer-links {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 16px;
      font-family: var(--font-mono);
      font-size: 12px;
    }

    @media (max-width: 960px) {
      .hero-grid {
        grid-template-columns: 1fr;
        gap: 28px;
      }
      .filter-bar {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }

    @media (max-width: 760px) {
      .wrap {
        padding: 0 16px;
      }
      .header-inner {
        flex-direction: column;
        align-items: flex-start;
        gap: 10px;
      }
      .hero {
        padding: 34px 0 30px;
      }
      .filter-bar {
        grid-template-columns: 1fr;
      }
      .ep-grid {
        grid-template-columns: 1fr;
      }
      .ep-title {
        font-size: 23px;
      }
    }
  </style>
</head>
<body>
  <div class="studio-backdrop" aria-hidden="true"></div>
  <div class="studio-grain" aria-hidden="true"></div>

  <header class="site-header">
    <div class="wrap header-inner">
      <a href="/#archive-home" class="brand-link">
        <img src="${esc(defaultArtwork)}" alt="" class="brand-crest" width="38" height="38">
        <span class="brand-text">
          <span class="brand-name">ChestCo. After Dark</span>
          <span class="brand-sub">Where History Meets the Unknown</span>
        </span>
      </a>
      <nav class="header-nav" aria-label="Archive navigation">
        <a href="/#archive-home">Main Archive</a>
        <a href="/cases/">Cases</a>
        <a href="/municipalities/">Municipalities</a>
        <a href="/timeline/">Timeline</a>
        <a href="/podcast/" class="is-active" aria-current="page">Podcast</a>
        <a href="/statistics/">Statistics</a>
      </nav>
    </div>
  </header>

  <main>
    <section class="hero">
      <div class="wrap hero-grid">
        <div>
          <p class="hero-kicker">ChestCo. After Dark · Original Audio Archive</p>
          <h1>ChestCo. After Dark podcast</h1>
          <p class="hero-deck">
            Full-length documentary narrations of Chester County’s documented history, regional folklore, and unexplained reports — narrated by Michael and paired directly with each case file’s artwork and archival sources.
          </p>
          <div class="hero-stats">
            <span>${episodes.length} Complete Episodes</span>
            <span class="sep" aria-hidden="true">·</span>
            <span>${esc(totalDurationLabel || 'Full Catalog')} of Audio</span>
            <span class="sep" aria-hidden="true">·</span>
            <span>Narrated by Michael</span>
            <span class="sep" aria-hidden="true">·</span>
            <span>Chester County, PA</span>
          </div>
          <div class="hero-actions">
            ${
              spotlight
                ? `<button type="button" class="btn-brass" data-play-id="${esc(spotlight.caseFile.id)}">
                    <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M8 5.14v14l11-7-11-7z"/></svg>
                    Listen to Latest Episode
                  </button>`
                : ''
            }
            <a href="/podcast/feed.xml" class="btn-ghost">RSS Feed</a>
            <button type="button" class="btn-ghost" id="copy-rss-btn">Copy RSS URL</button>
          </div>
          <p class="rss-status" id="rss-status" role="status" aria-live="polite"></p>
        </div>

        ${spotlightHtml}
      </div>
    </section>

    <section class="catalog-section" aria-label="Complete podcast episode catalog">
      <div class="wrap">
        <div class="catalog-header">
          <div class="catalog-heading">
            <h2>Complete Case Broadcast Archive</h2>
            <p>Every episode links directly to its illustrated Chester County case dossier, citations, and municipality page.</p>
          </div>
          <div class="catalog-count" id="catalog-count">
            Showing ${episodes.length} of ${episodes.length} Episodes
          </div>
        </div>

        <div class="filter-bar" role="search" aria-label="Filter podcast episodes">
          <div class="filter-field">
            <label for="ep-search">Search Episodes</label>
            <input id="ep-search" type="search" placeholder="Title, town, case number, or history..." autocomplete="off">
          </div>
          <div class="filter-field">
            <label for="ep-category">Category</label>
            <select id="ep-category">
              <option value="">All Categories</option>
              ${categories.map((cat) => `<option value="${esc(cat)}">${esc(cat)}</option>`).join('')}
            </select>
          </div>
          <div class="filter-field">
            <label for="ep-municipality">Municipality</label>
            <select id="ep-municipality">
              <option value="">All Municipalities</option>
              ${municipalities.map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join('')}
            </select>
          </div>
          <div class="filter-field">
            <label for="ep-sort">Sort Catalog</label>
            <select id="ep-sort">
              <option value="order">Archive Order (0001 → ${String(episodes.length).padStart(4, '0')})</option>
              <option value="newest">Newest Added</option>
              <option value="longest">Longest Episodes</option>
              <option value="shortest">Shortest Episodes</option>
              <option value="title">Alphabetical (A–Z)</option>
            </select>
          </div>
        </div>

        <div class="ep-grid" id="ep-grid">
          ${episodeCardsHtml}
          <div class="empty-state" id="ep-empty" hidden>
            <p>No episodes matched your current filter. Clear the search or choose another municipality to explore the full archive.</p>
          </div>
        </div>
      </div>
    </section>
  </main>

  <div class="now-playing-dock" id="now-playing-dock" aria-label="Now playing controls" aria-hidden="true">
    <div class="dock-inner">
      <div class="dock-info">
        <img src="${esc(defaultArtwork)}" alt="" class="dock-thumb" id="dock-thumb">
        <div class="dock-text">
          <div class="dock-kicker" id="dock-kicker">Now Playing</div>
          <div class="dock-title" id="dock-title">Select an episode</div>
        </div>
      </div>
      <div class="dock-controls">
        <button type="button" class="dock-btn" id="dock-back" aria-label="Skip back 15 seconds">-15s</button>
        <button type="button" class="dock-btn is-primary" id="dock-toggle">Pause</button>
        <button type="button" class="dock-btn" id="dock-fwd" aria-label="Skip forward 30 seconds">+30s</button>
        <button type="button" class="dock-btn" id="dock-speed" aria-label="Toggle playback speed">1.0×</button>
        <span class="dock-time" id="dock-time">0:00 / 0:00</span>
        <a href="/cases/" class="dock-btn" id="dock-dossier">Case File</a>
      </div>
    </div>
  </div>

  <footer class="site-footer">
    <div class="wrap footer-inner">
      <p class="footer-note">
        ChestCo. After Dark distinguishes verified historical records, published regional folklore, and reported personal experiences in every episode.
      </p>
      <div class="footer-links">
        <a href="/#archive-home">Return to main app</a>
        <a href="/cases/">Case index</a>
        <a href="/podcast/feed.xml">RSS feed</a>
        <a href="/editorial/">Editorial standards</a>
        <a href="/privacy/">Privacy information</a>
      </div>
    </div>
  </footer>

  <script>
    (function () {
      var grid = document.getElementById('ep-grid');
      var cards = Array.prototype.slice.call(document.querySelectorAll('.ep-card'));
      var emptyEl = document.getElementById('ep-empty');
      var countEl = document.getElementById('catalog-count');
      var searchInput = document.getElementById('ep-search');
      var categorySelect = document.getElementById('ep-category');
      var muniSelect = document.getElementById('ep-municipality');
      var sortSelect = document.getElementById('ep-sort');
      var copyRssBtn = document.getElementById('copy-rss-btn');
      var rssStatus = document.getElementById('rss-status');

      var dock = document.getElementById('now-playing-dock');
      var dockThumb = document.getElementById('dock-thumb');
      var dockKicker = document.getElementById('dock-kicker');
      var dockTitle = document.getElementById('dock-title');
      var dockToggle = document.getElementById('dock-toggle');
      var dockBack = document.getElementById('dock-back');
      var dockFwd = document.getElementById('dock-fwd');
      var dockSpeed = document.getElementById('dock-speed');
      var dockTime = document.getElementById('dock-time');
      var dockDossier = document.getElementById('dock-dossier');

      var speeds = [1, 1.25, 1.5, 0.9];
      var speedIdx = 0;
      var activeAudio = null;
      var activeCard = null;

      function fmtTime(sec) {
        if (!Number.isFinite(sec) || sec < 0) return '0:00';
        var m = Math.floor(sec / 60);
        var s = Math.floor(sec % 60);
        return m + ':' + (s < 10 ? '0' : '') + s;
      }

      function updateDockTime() {
        if (!activeAudio) return;
        dockTime.textContent = fmtTime(activeAudio.currentTime) + ' / ' + fmtTime(activeAudio.duration || 0);
      }

      function setCardPlayLabel(card, playing) {
        if (!card) return;
        card.classList.toggle('is-playing', playing);
        var label = card.querySelector('.ep-art-play-label');
        if (label) label.textContent = playing ? 'Playing' : 'Listen';
      }

      function activateEpisode(card, audio) {
        if (activeAudio && activeAudio !== audio) {
          activeAudio.pause();
          setCardPlayLabel(activeCard, false);
        }
        activeAudio = audio;
        activeCard = card;
        audio.playbackRate = speeds[speedIdx];
        dockThumb.src = card.dataset.cover || '';
        dockKicker.textContent = (card.dataset.number || 'Case') + ' · ' + (card.dataset.municipality || 'Chester County');
        dockTitle.textContent = card.dataset.title || 'ChestCo. After Dark';
        dockDossier.href = card.dataset.caseUrl || '/cases/';
        dock.classList.add('is-open');
        dock.setAttribute('aria-hidden', 'false');
        dockToggle.textContent = audio.paused ? 'Play' : 'Pause';
        setCardPlayLabel(card, !audio.paused);
        updateDockTime();
      }

      cards.forEach(function (card) {
        var audio = card.querySelector('audio[data-ep-audio]');
        if (!audio) return;
        audio.addEventListener('play', function () {
          activateEpisode(card, audio);
        });
        audio.addEventListener('pause', function () {
          if (activeAudio === audio) {
            dockToggle.textContent = 'Play';
            setCardPlayLabel(card, false);
          }
        });
        audio.addEventListener('timeupdate', function () {
          if (activeAudio === audio) updateDockTime();
        });
        audio.addEventListener('loadedmetadata', function () {
          if (activeAudio === audio) updateDockTime();
        });
        audio.addEventListener('ended', function () {
          setCardPlayLabel(card, false);
          if (activeAudio === audio) {
            dockToggle.textContent = 'Play';
          }
        });
      });

      document.addEventListener('click', function (ev) {
        var playBtn = ev.target.closest('[data-play-id]');
        if (playBtn) {
          var epId = playBtn.getAttribute('data-play-id');
          var card = document.getElementById(epId);
          var audio = card ? card.querySelector('audio[data-ep-audio]') : null;
          if (card && audio) {
            if (activeAudio === audio && !audio.paused) {
              audio.pause();
            } else {
              card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
              audio.play().catch(function () {});
            }
          }
          return;
        }

        var copyEpBtn = ev.target.closest('[data-copy-ep]');
        if (copyEpBtn) {
          var id = copyEpBtn.getAttribute('data-copy-ep');
          var url = window.location.origin + '/podcast/#' + id;
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(url).then(function () {
              copyEpBtn.textContent = 'Copied';
              setTimeout(function () { copyEpBtn.textContent = 'Copy Link'; }, 1800);
            }).catch(function () {
              copyEpBtn.textContent = 'Copy Failed';
              setTimeout(function () { copyEpBtn.textContent = 'Copy Link'; }, 1800);
            });
          }
        }
      });

      dockToggle.addEventListener('click', function () {
        if (!activeAudio) return;
        if (activeAudio.paused) activeAudio.play().catch(function () {});
        else activeAudio.pause();
      });

      dockBack.addEventListener('click', function () {
        if (!activeAudio) return;
        activeAudio.currentTime = Math.max(0, activeAudio.currentTime - 15);
      });

      dockFwd.addEventListener('click', function () {
        if (!activeAudio) return;
        var cap = Number.isFinite(activeAudio.duration) ? activeAudio.duration : activeAudio.currentTime + 30;
        activeAudio.currentTime = Math.min(cap, activeAudio.currentTime + 30);
      });

      dockSpeed.addEventListener('click', function () {
        speedIdx = (speedIdx + 1) % speeds.length;
        dockSpeed.textContent = speeds[speedIdx].toFixed(speeds[speedIdx] % 1 === 0 ? 1 : 2).replace(/0$/, '') + '×';
        if (activeAudio) activeAudio.playbackRate = speeds[speedIdx];
      });

      if (copyRssBtn) {
        copyRssBtn.addEventListener('click', function () {
          var rssUrl = window.location.origin + '/podcast/feed.xml';
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(rssUrl).then(function () {
              rssStatus.textContent = 'RSS feed URL copied — paste into Apple Podcasts, Pocket Casts, or Overcast.';
              setTimeout(function () { rssStatus.textContent = ''; }, 4000);
            }).catch(function () {
              rssStatus.textContent = 'RSS URL: ' + rssUrl;
            });
          } else {
            rssStatus.textContent = 'RSS URL: ' + rssUrl;
          }
        });
      }

      function applyFilters() {
        var q = (searchInput.value || '').trim().toLowerCase();
        var cat = categorySelect.value;
        var muni = muniSelect.value;
        var sort = sortSelect.value;

        var visible = [];
        cards.forEach(function (card) {
          var ok = true;
          if (q && (card.dataset.search || '').indexOf(q) === -1) ok = false;
          if (cat && card.dataset.category !== cat) ok = false;
          if (muni && card.dataset.municipality !== muni) ok = false;
          card.hidden = !ok;
          if (ok) visible.push(card);
        });

        visible.sort(function (a, b) {
          if (sort === 'newest') {
            return (b.dataset.date || '').localeCompare(a.dataset.date || '') ||
              (b.dataset.number || '').localeCompare(a.dataset.number || '');
          }
          if (sort === 'longest') {
            return (Number(b.dataset.duration) || 0) - (Number(a.dataset.duration) || 0);
          }
          if (sort === 'shortest') {
            return (Number(a.dataset.duration) || 0) - (Number(b.dataset.duration) || 0);
          }
          if (sort === 'title') {
            return (a.dataset.title || '').localeCompare(b.dataset.title || '');
          }
          return (Number(a.dataset.order) || 0) - (Number(b.dataset.order) || 0);
        });

        visible.forEach(function (card) {
          grid.insertBefore(card, emptyEl);
        });

        emptyEl.hidden = visible.length > 0;
        countEl.textContent = 'Showing ' + visible.length + ' of ' + cards.length + ' Episodes';
      }

      searchInput.addEventListener('input', applyFilters);
      categorySelect.addEventListener('change', applyFilters);
      muniSelect.addEventListener('change', applyFilters);
      sortSelect.addEventListener('change', applyFilters);
    })();
  </script>
  <script defer src="/night-ambience.js"></script>
</body>
</html>`;
}
