import type { CaseCard } from '../data/caseCatalog';
import type { CaseFile } from '../types';

const BASE_TITLE = 'ChestCo. After Dark | Chester County Hauntings & Ghost Stories';
const BASE_DESC =
  'Explore Chester County hauntings, haunted places, ghost stories, urban legends and documented paranormal history across Chester County, Pennsylvania.';
const BASE_IMAGE =
  'https://chestcoafterdark.com/assets/aistudio/927085F8-C40B-473C-93A2-3A8828E09501_b20f1b65.png';
const JSONLD_ID = 'chestco-dynamic-jsonld';

function setMeta(selector: string, content: string) {
  if (typeof document === 'undefined') return;
  const el = document.querySelector<HTMLMetaElement>(selector);
  if (el) el.setAttribute('content', content);
}

function setDynamicJsonLd(payload: Record<string, unknown> | null) {
  if (typeof document === 'undefined') return;
  let script = document.getElementById(JSONLD_ID) as HTMLScriptElement | null;
  if (!payload) {
    if (script) script.remove();
    return;
  }
  if (!script) {
    script = document.createElement('script');
    script.id = JSONLD_ID;
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(payload);
}

export function applyDefaultArchiveSeo() {
  if (typeof document === 'undefined') return;
  document.title = BASE_TITLE;
  setMeta('meta[name="description"]', BASE_DESC);
  setMeta('meta[property="og:title"]', BASE_TITLE);
  setMeta('meta[property="og:description"]', BASE_DESC);
  setMeta('meta[property="og:image"]', BASE_IMAGE);
  setMeta('meta[name="twitter:title"]', BASE_TITLE);
  setMeta('meta[name="twitter:description"]', BASE_DESC);
  setMeta('meta[name="twitter:image"]', BASE_IMAGE);
  setDynamicJsonLd(null);
}

export function applyCaseDossierSeo(caseItem: CaseCard | CaseFile) {
  if (typeof document === 'undefined') return;
  const title = `${caseItem.title} (${caseItem.caseNumber}) | ChestCo. After Dark`;
  const desc = `${caseItem.municipality}, Chester County PA — ${caseItem.summary}`.slice(0, 158);
  const coverUrl = caseItem.coverImage
    ? caseItem.coverImage.startsWith('http')
      ? caseItem.coverImage
      : `https://chestcoafterdark.com${caseItem.coverImage.startsWith('/') ? '' : '/'}${caseItem.coverImage}`
    : BASE_IMAGE;
  const datePublished =
    'dateAdded' in caseItem && caseItem.dateAdded
      ? caseItem.dateAdded
      : caseItem.dateLastReviewed;
  const coordinates = 'coordinates' in caseItem ? caseItem.coordinates : undefined;

  document.title = title;
  setMeta('meta[name="description"]', desc);
  setMeta('meta[property="og:title"]', title);
  setMeta('meta[property="og:description"]', desc);
  setMeta('meta[property="og:image"]', coverUrl);
  setMeta('meta[name="twitter:title"]', title);
  setMeta('meta[name="twitter:description"]', desc);
  setMeta('meta[name="twitter:image"]', coverUrl);

  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: `${caseItem.title} — ${caseItem.caseNumber}`,
    description: desc,
    image: coverUrl,
    datePublished,
    dateModified: caseItem.dateLastReviewed,
    publisher: {
      '@type': 'Organization',
      name: 'ChestCo. After Dark',
      url: 'https://chestcoafterdark.com/',
    },
    about: {
      '@type': 'LandmarksOrHistoricalBuildings',
      name: caseItem.title,
      address: {
        '@type': 'PostalAddress',
        addressLocality: caseItem.municipality,
        addressRegion: 'PA',
        addressCountry: 'US',
      },
      ...(coordinates
        ? {
            geo: {
              '@type': 'GeoCoordinates',
              latitude: coordinates.lat,
              longitude: coordinates.lng,
            },
          }
        : {}),
    },
  };

  setDynamicJsonLd(schema);
}
