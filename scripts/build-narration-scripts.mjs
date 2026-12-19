#!/usr/bin/env node
/**
 * Builds separate, spoken documentary-style podcast narration scripts for every
 * Chester County case file and narration section.
 *
 * - Reads live case data from src/data/caseFiles.ts and src/data/additionalCaseFiles.ts
 *   without altering any displayed archive text.
 * - Expands abbreviations, strips raw URLs/formatting symbols/UI labels, and converts
 *   structured archive fields into atmospheric, natural spoken storytelling.
 * - Applies curated editorial script overrides from scripts/narration-overrides.json
 *   when present.
 * - Computes deterministic SHA-256 content hashes and storage projections.
 *
 * Output:
 *   audio/scripts/CADA-XXXX.json  (per-case documentary narration scripts)
 *   audio/scripts/index.json      (archive summary, hashes, and storage projections)
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'audio', 'scripts');
const OVERRIDES_PATH = path.join(__dirname, 'narration-overrides.json');
const TEMP_DIR = path.join(ROOT, '.audio-tmp');

const SCRIPT_VERSION = '1.0.0';
const ESTIMATED_WPM = 148;

export const SECTION_ORDER = [
  'overview',
  'history',
  'legend',
  'activity',
  'alternatives',
  'fact-vs-folklore',
  'timeline',
  'sources',
];

const SECTION_LABELS = {
  overview: 'Overview',
  history: 'Historical Record',
  legend: 'The Legend',
  activity: 'Reported Activity',
  alternatives: 'Alternative Explanations',
  'fact-vs-folklore': 'Fact vs. Folklore',
  timeline: 'Timeline',
  sources: 'Sources',
};

/**
 * Loads INITIAL_CASE_FILES safely in Node via tsx without requiring Vite's import.meta.env.
 */
function loadCaseFiles() {
  fs.mkdirSync(TEMP_DIR, { recursive: true });
  const tempMedia = path.join(TEMP_DIR, '_archiveMedia.ts');
  const tempAdditional = path.join(TEMP_DIR, '_additionalCaseFiles.ts');
  const tempCaseFiles = path.join(TEMP_DIR, '_caseFiles.ts');
  const typesPath = path.join(ROOT, 'src', 'types.ts').replace(/\\/g, '/');

  try {
    const mediaSrc = fs
      .readFileSync(path.join(ROOT, 'src', 'data', 'archiveMedia.ts'), 'utf8')
      .replace(/import\s+\{\s*withBase\s*\}\s+from\s+['"]\.\.\/lib\/assets['"];?/, 'const withBase = (p: string) => p;');
    fs.writeFileSync(tempMedia, mediaSrc, 'utf8');

    const additionalSrc = fs
      .readFileSync(path.join(ROOT, 'src', 'data', 'additionalCaseFiles.ts'), 'utf8')
      .replace(/from\s+['"]\.\.\/types['"]/g, `from '${typesPath}'`);
    fs.writeFileSync(tempAdditional, additionalSrc, 'utf8');

    const caseSrc = fs
      .readFileSync(path.join(ROOT, 'src', 'data', 'caseFiles.ts'), 'utf8')
      .replace(/from\s+['"]\.\.\/types['"]/g, `from '${typesPath}'`)
      .replace(/from\s+['"]\.\/archiveMedia['"]/g, `from '${tempMedia.replace(/\\/g, '/')}'`)
      .replace(/from\s+['"]\.\/additionalCaseFiles['"]/g, `from '${tempAdditional.replace(/\\/g, '/')}'`)
      .replace(/import\s+\{\s*withBase\s*\}\s+from\s+['"]\.\.\/lib\/assets['"];?/, 'const withBase = (p: string) => p;');
    fs.writeFileSync(tempCaseFiles, caseSrc, 'utf8');

    const require = createRequire(import.meta.url);
    require('tsx/cjs');
    const mod = require(tempCaseFiles);
    if (!Array.isArray(mod.INITIAL_CASE_FILES)) {
      throw new Error('Could not load INITIAL_CASE_FILES from src/data/caseFiles.ts');
    }
    return mod.INITIAL_CASE_FILES;
  } finally {
    for (const f of [tempMedia, tempAdditional, tempCaseFiles]) {
      try {
        fs.unlinkSync(f);
      } catch {
        // Ignore cleanup failure
      }
    }
  }
}

/**
 * Cleans text for natural spoken narration — no raw URLs, markdown, or cryptic abbreviations.
 */
function cleanForSpeech(input) {
  if (!input) return '';
  let text = String(input);

  // Strip markdown links and raw URLs
  text = text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  text = text.replace(/https?:\/\/\S+/g, '');
  text = text.replace(/www\.\S+/g, '');

  // Strip markdown symbols & bullet markers
  text = text.replace(/[`*_#]+/g, '');
  text = text.replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
  text = text.replace(/(\b(?:\d{4}|century))\s*[—–-]\s*present\b/gi, '$1 to the present');
  text = text.replace(/[—–]/g, ', ');
  text = text.replace(/\|/g, ', ');
  text = text.replace(/\s*·\s*/g, ', ');

  // Expand common archive/historical abbreviations for natural voice synthesis
  const replacements = [
    [/\bNRHP\s*#?(\d+)/g, 'National Register of Historic Places number $1'],
    [/\bNRHP\b/g, 'National Register of Historic Places'],
    [/\bPHMC\b/g, 'Pennsylvania Historical and Museum Commission'],
    [/\bHMDB\b/g, 'Historical Marker Database'],
    [/\bBFRO\s*#?(\d+)/g, 'Bigfoot Field Researchers Organization report number $1'],
    [/\bBFRO\b/g, 'Bigfoot Field Researchers Organization'],
    [/\bWCU\b/g, 'West Chester University'],
    [/\bCCHC\b/g, 'Chester County History Center'],
    [/\bSEPTA\b/g, 'Septa'],
    [/\bPa\.\b/g, 'Pennsylvania'],
    [/\bPA\b/g, 'Pennsylvania'],
    [/\bDE\b/g, 'Delaware'],
    [/\bU\.S\./g, 'United States'],
    [/\bSept\./g, 'September'],
    [/\bOct\./g, 'October'],
    [/\bNov\./g, 'November'],
    [/\bDec\./g, 'December'],
    [/\bJan\./g, 'January'],
    [/\bFeb\./g, 'February'],
    [/\bApr\./g, 'April'],
    [/\bAug\./g, 'August'],
    [/\bLt\./g, 'Lieutenant'],
    [/\bGen\./g, 'General'],
    [/\bCol\./g, 'Colonel'],
    [/\bMaj\./g, 'Major'],
    [/\bSgt\./g, 'Sergeant'],
    [/\bDr\./g, 'Doctor'],
    [/\bSt\.\s+/g, 'Saint '],
    [/\bFt\.\s+/g, 'Fort '],
    [/\bRd\./g, 'Road'],
    [/\bAve\./g, 'Avenue'],
    [/\bpp\.\s*/g, 'pages '],
    [/\bc\.\s*(\d{3,4})/g, 'around $1'],
    [/\bapprox\.\s*/gi, 'approximately '],
    [/(\d{4})[–-](\d{4})/g, '$1 to $2'],
    [/(\d{1,2})[–-](\d{1,2}),\s*(\d{4})/g, '$1 and $2, $3'],
    [/\bNo\.\s*(\d+)/g, 'Number $1'],
    [/\s*&\s*/g, ' and '],
    [/\s*\/\s*/g, ' or '],
    [/\s*\([^)]{0,2}\)\s*/g, ' '],
  ];

  for (const [pattern, replacement] of replacements) {
    text = text.replace(pattern, replacement);
  }

  // Collapse whitespace and tidy punctuation
  text = text.replace(/\s+/g, ' ');
  text = text.replace(/\s+([,.;:!?])/g, '$1');
  text = text.replace(/,\s*,+/g, ',');
  text = text.replace(/\.\s*\.+/g, '.');
  text = text.replace(/,\s*\./g, '.');
  text = text.replace(/:\s*\./g, '.');
  return text.trim();
}

function ensureSentence(text) {
  const cleaned = cleanForSpeech(text);
  if (!cleaned) return '';
  return /[.!?]$/.test(cleaned) ? cleaned : `${cleaned}.`;
}

function lowerFirst(str) {
  if (!str) return '';
  // Preserve acronyms or proper nouns like "Pennsylvania" if clearly capitalized sentence start
  if (/^[A-Z]{2,}/.test(str)) return str;
  if (/^(The|A|An|In|On|At|During|After|Before|Because|While|When|Over|Under|Between|Near|Along|Local|Modern|Oral|Stories|Tales|Visitors|Accounts|Reports|Early|Late)\b/.test(str)) {
    return str.charAt(0).toLowerCase() + str.slice(1);
  }
  return str;
}

function joinNatural(items) {
  const clean = items.map((s) => cleanForSpeech(s).replace(/\.$/, '')).filter(Boolean);
  if (clean.length === 0) return '';
  if (clean.length === 1) return clean[0];
  if (clean.length === 2) return `${clean[0]} and ${clean[1]}`;
  return `${clean.slice(0, -1).join(', ')}, and ${clean[clean.length - 1]}`;
}

function buildOverviewScript(cf) {
  const place = cf.historicVillage && cf.historicVillage !== cf.municipality
    ? `${cf.historicVillage}, in ${cf.municipality}`
    : cf.municipality;
  const period = cf.historicalPeriod ? cleanForSpeech(cf.historicalPeriod) : '';
  const beats = [];

  if (period) {
    beats.push(`In ${cleanForSpeech(place)}, Chester County, Pennsylvania, there is a place shaped by the era of ${period}. This is ${cleanForSpeech(cf.title)}.`);
  } else {
    beats.push(`In ${cleanForSpeech(place)}, Chester County, Pennsylvania, stands a location known as ${cleanForSpeech(cf.title)}.`);
  }

  beats.push(ensureSentence(cf.summary));

  if (cf.alternateNames && cf.alternateNames.length > 0) {
    beats.push(`Over the years, local memory has also referred to it as ${joinNatural(cf.alternateNames.slice(0, 3))}.`);
  }

  if (cf.accessStatus === 'Private Property' || cf.accessStatus === 'Restricted') {
    beats.push(`A quick archival note before you go exploring. This location is marked ${cf.accessStatus.toLowerCase()}, so please respect posted boundaries and observe only from public access points.`);
  } else if (cf.accessStatus === 'Public') {
    beats.push(`Today, visitors can still stand near the ground where both documented history and local memory endure.`);
  }

  return beats.filter(Boolean).join('\n\n');
}

function buildHistoryScript(cf) {
  const hr = cf.historicalRecord || {};
  const beats = [];

  beats.push(`Before the stories took on a life of their own, ${cleanForSpeech(cf.title)} began in the historical record.`);

  if (hr.significance) {
    beats.push(ensureSentence(hr.significance));
  }

  const contextParts = [];
  if (hr.constructionDate) {
    contextParts.push(`Its key dates trace back to ${cleanForSpeech(hr.constructionDate)}`);
  }
  if (hr.originalPurpose) {
    contextParts.push(`originally established as ${lowerFirst(cleanForSpeech(hr.originalPurpose))}`);
  }
  if (contextParts.length > 0) {
    beats.push(`${contextParts.join(', ')}.`);
  }

  if (hr.formerOwners) {
    beats.push(`Historical stewardship and ownership included ${cleanForSpeech(hr.formerOwners)}.`);
  }

  if (hr.architecture) {
    beats.push(`Physically, the site is remembered for ${lowerFirst(cleanForSpeech(hr.architecture))}.`);
  }

  if (Array.isArray(hr.documentedEvents) && hr.documentedEvents.length > 0) {
    const eventSentences = hr.documentedEvents.map((ev) => ensureSentence(ev)).filter(Boolean);
    beats.push(`Here is what primary records confirm. ${eventSentences.join(' ')}`);
  }

  if (hr.currentCondition) {
    beats.push(`As it stands today: ${ensureSentence(hr.currentCondition)}`);
  }

  return beats.filter(Boolean).join('\n\n');
}

function buildLegendScript(cf) {
  const leg = cf.legend || {};
  const beats = [];

  if (!leg.overview) return '';

  beats.push(`Where the ledger ends, folklore begins.`);
  beats.push(ensureSentence(leg.overview));

  if (leg.earliestPublished) {
    beats.push(`Tracing when the story first surfaced: ${ensureSentence(leg.earliestPublished)}`);
  }

  if (Array.isArray(leg.variations) && leg.variations.length > 0) {
    beats.push(`As retold across Chester County, several variations have taken hold. ${leg.variations.map(ensureSentence).join(' ')}`);
  }

  if (leg.evolution) {
    beats.push(ensureSentence(leg.evolution));
  }

  return beats.filter(Boolean).join('\n\n');
}

function buildActivityScript(cf) {
  if (!Array.isArray(cf.reportedActivity) || cf.reportedActivity.length === 0) {
    return '';
  }

  const beats = [];
  beats.push(`What follows are reported experiences connected to ${cleanForSpeech(cf.title)}. Remember, a reported account reflects what someone described, not scientific proof.`);

  for (const acc of cf.reportedActivity) {
    const parts = [ensureSentence(acc.summary)];
    const meta = [];
    if (acc.period) meta.push(`reported across ${cleanForSpeech(acc.period)}`);
    if (acc.attribution) meta.push(`attributed to ${lowerFirst(cleanForSpeech(acc.attribution))}`);
    if (meta.length > 0) {
      parts.push(`This account is ${meta.join(', and ')}.`);
    }
    if (acc.evidenceType) {
      parts.push(`In the archive, it rests on ${lowerFirst(cleanForSpeech(acc.evidenceType))}.`);
    }
    beats.push(parts.join(' '));
  }

  return beats.filter(Boolean).join('\n\n');
}

function buildAlternativesScript(cf) {
  if (!Array.isArray(cf.alternativeExplanations) || cf.alternativeExplanations.length === 0) {
    return '';
  }

  const beats = [];
  beats.push(`Before jumping to supernatural conclusions, careful history asks what else could explain the stories surrounding ${cleanForSpeech(cf.title)}.`);
  beats.push(cf.alternativeExplanations.map(ensureSentence).join('\n\n'));
  beats.push(`Weighing those ordinary factors does not erase local folklore. It simply keeps the mystery honest.`);

  return beats.filter(Boolean).join('\n\n');
}

function buildFactVsFolkloreScript(cf) {
  const fvf = cf.factVsFolklore || {};
  const beats = [];

  beats.push(`Every dossier in Chestco After Dark separates what history proves from what tradition repeats. Here is where ${cleanForSpeech(cf.title)} stands.`);

  if (Array.isArray(fvf.historicalFact) && fvf.historicalFact.length > 0) {
    beats.push(`First, documented historical fact. ${fvf.historicalFact.map(ensureSentence).join(' ')}`);
  }

  if (Array.isArray(fvf.documentedFolklore) && fvf.documentedFolklore.length > 0) {
    beats.push(`Next, documented folklore that appears in published sources or collected tradition. ${fvf.documentedFolklore.map(ensureSentence).join(' ')}`);
  }

  if (Array.isArray(fvf.reportedExperience) && fvf.reportedExperience.length > 0) {
    beats.push(`Then, reported experiences, which remain personal accounts rather than verified phenomena. ${fvf.reportedExperience.map(ensureSentence).join(' ')}`);
  }

  if (Array.isArray(fvf.disputedClaim) && fvf.disputedClaim.length > 0) {
    beats.push(`There are also disputed claims that clash with surviving records or lack primary backup. ${fvf.disputedClaim.map(ensureSentence).join(' ')}`);
  }

  if (Array.isArray(fvf.unknown) && fvf.unknown.length > 0) {
    beats.push(`Finally, what remains unknown. ${fvf.unknown.map(ensureSentence).join(' ')}`);
  }

  return beats.filter(Boolean).join('\n\n');
}

function buildTimelineScript(cf) {
  if (!Array.isArray(cf.timeline) || cf.timeline.length === 0) {
    return '';
  }

  const beats = [];
  beats.push(`To see how history and legend unfolded side by side, follow the timeline for ${cleanForSpeech(cf.title)}.`);

  for (const entry of cf.timeline) {
    const year = cleanForSpeech(entry.year);
    const title = cleanForSpeech(entry.title);
    const desc = ensureSentence(entry.description);
    beats.push(`In ${year}, ${title}. ${desc}`);
  }

  return beats.filter(Boolean).join('\n\n');
}

function buildSourcesScript(cf) {
  if (!Array.isArray(cf.sources) || cf.sources.length === 0) {
    return '';
  }

  const beats = [];
  beats.push(`A good mystery deserves verifiable footnotes. The record for ${cleanForSpeech(cf.title)} draws on ${cf.sources.length === 1 ? 'one cited source' : `${cf.sources.length} cited sources`}.`);

  for (const src of cf.sources) {
    const title = cleanForSpeech(src.title);
    const publisher = cleanForSpeech(src.publisher);
    const author = src.author ? `by ${cleanForSpeech(src.author)}, ` : '';
    const pubDate = src.publicationDate ? `, from ${cleanForSpeech(src.publicationDate)}` : '';
    const cls = src.sourceClassification ? `classified as ${lowerFirst(cleanForSpeech(src.sourceClassification))}` : '';
    const claims = src.claimsSupported ? `It supports details on ${lowerFirst(ensureSentence(src.claimsSupported))}` : '';
    const sentence = `${title}, ${author}published by ${publisher}${pubDate}${cls ? `, ${cls}` : ''}. ${claims}`.replace(/\s+/g, ' ').trim();
    beats.push(sentence);
  }

  beats.push(`Full citation records and holding archives are listed directly below this file.`);
  return beats.filter(Boolean).join('\n\n');
}

function sha256(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 16);
}

function countWords(text) {
  return text ? text.trim().split(/\s+/).filter(Boolean).length : 0;
}

function loadOverrides() {
  if (!fs.existsSync(OVERRIDES_PATH)) return {};
  return JSON.parse(fs.readFileSync(OVERRIDES_PATH, 'utf8'));
}

function main() {
  const cases = loadCaseFiles();
  const overrides = loadOverrides();
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const builders = {
    overview: buildOverviewScript,
    history: buildHistoryScript,
    legend: buildLegendScript,
    activity: buildActivityScript,
    alternatives: buildAlternativesScript,
    'fact-vs-folklore': buildFactVsFolkloreScript,
    timeline: buildTimelineScript,
    sources: buildSourcesScript,
  };

  let totalSections = 0;
  let totalWords = 0;
  let totalEditorialOverrides = 0;
  const sectionTotals = {};
  const indexCases = [];

  for (const cf of cases) {
    const caseOverride = overrides[cf.caseNumber] || overrides[cf.id] || {};
    const sections = {};

    for (const slug of SECTION_ORDER) {
      const overrideText = typeof caseOverride[slug] === 'string' ? caseOverride[slug].trim() : '';
      const generatedText = builders[slug](cf).trim();
      const scriptText = overrideText || generatedText;
      if (!scriptText) continue;

      const isEditorial = Boolean(overrideText);
      if (isEditorial) totalEditorialOverrides++;

      const words = countWords(scriptText);
      const estDurationSec = Math.round((words / ESTIMATED_WPM) * 60);
      const hash = sha256(`${SCRIPT_VERSION}:${cf.caseNumber}:${slug}:${scriptText}`);

      sections[slug] = {
        label: SECTION_LABELS[slug],
        source: isEditorial ? 'editorial' : 'documentary-generated',
        scriptHash: hash,
        wordCount: words,
        estimatedDurationSec: estDurationSec,
        script: scriptText,
      };

      totalSections++;
      totalWords += words;
      sectionTotals[slug] = (sectionTotals[slug] || 0) + 1;
    }

    const caseDoc = {
      caseId: cf.id,
      caseNumber: cf.caseNumber,
      title: cf.title,
      municipality: cf.municipality,
      scriptVersion: SCRIPT_VERSION,
      generatedAt: new Date().toISOString(),
      sections,
    };

    fs.writeFileSync(
      path.join(OUT_DIR, `${cf.caseNumber}.json`),
      `${JSON.stringify(caseDoc, null, 2)}\n`,
      'utf8'
    );

    indexCases.push({
      caseId: cf.id,
      caseNumber: cf.caseNumber,
      title: cf.title,
      sectionCount: Object.keys(sections).length,
      wordCount: Object.values(sections).reduce((sum, s) => sum + s.wordCount, 0),
      sections: Object.fromEntries(
        Object.entries(sections).map(([k, v]) => [k, { scriptHash: v.scriptHash, wordCount: v.wordCount, estimatedDurationSec: v.estimatedDurationSec, source: v.source }])
      ),
    });
  }

  const estMinutesOneVoice = (totalWords / ESTIMATED_WPM);
  const estMinutesTwoVoices = estMinutesOneVoice * 2;
  const mbAtBitrate = (kbps) => Number(((estMinutesTwoVoices * 60 * kbps) / 8 / 1000).toFixed(1));

  const index = {
    version: SCRIPT_VERSION,
    updatedAt: new Date().toISOString(),
    totalCases: cases.length,
    totalSections,
    totalRecordingsBothVoices: totalSections * 2,
    editorialOverrides: totalEditorialOverrides,
    totalWords,
    sectionCounts: sectionTotals,
    storageProjection: {
      estimatedMinutesOneVoice: Number(estMinutesOneVoice.toFixed(1)),
      estimatedMinutesBothVoices: Number(estMinutesTwoVoices.toFixed(1)),
      estimatedMB64kbpsMono: mbAtBitrate(64),
      estimatedMB80kbpsMono: mbAtBitrate(80),
      estimatedMB96kbpsMono: mbAtBitrate(96),
      githubPagesLimitMB: 1024,
      githubIndividualFileLimitMB: 100,
      githubMonthlyBandwidthSoftLimitGB: 100,
      fitsGitHubPages: mbAtBitrate(64) < 850,
    },
    cases: indexCases,
  };

  fs.writeFileSync(path.join(OUT_DIR, 'index.json'), `${JSON.stringify(index, null, 2)}\n`, 'utf8');

  console.log(`Built documentary narration scripts:`);
  console.log(`  Cases: ${cases.length}`);
  console.log(`  Sections: ${totalSections} (${totalEditorialOverrides} editorial overrides)`);
  console.log(`  Total MP3 recordings (2 voices): ${totalSections * 2}`);
  console.log(`  Total words: ${totalWords.toLocaleString()}`);
  console.log(`  Est. duration (1 voice / 2 voices): ${estMinutesOneVoice.toFixed(1)} min / ${estMinutesTwoVoices.toFixed(1)} min`);
  console.log(`  Projected size @ 64 / 80 / 96 kbps mono: ${mbAtBitrate(64)} / ${mbAtBitrate(80)} / ${mbAtBitrate(96)} MB`);
  console.log(`  Output: audio/scripts/`);
}

main();
