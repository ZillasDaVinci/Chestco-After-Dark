// Regression checks against the actual TypeScript helpers in src/App.tsx.
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import assert from 'node:assert/strict';

const source = fs.readFileSync('src/App.tsx', 'utf8');
const start = source.indexOf('const easternCalendarDay =');
const end = source.indexOf('\n};', source.indexOf('const dailyArchiveCase =', start)) + '\n};'.length;
assert(start >= 0 && end > start, 'Daily case helpers not found');
const snippet = source.slice(start, end) + '\nexport { easternCalendarDay, dailyArchiveCase };';
const js = ts.transpileModule(snippet, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const sandbox = { exports: {}, Intl, Date, Math };
vm.runInNewContext(js, sandbox);
const { easternCalendarDay, dailyArchiveCase } = sandbox.exports;

assert.equal(easternCalendarDay(Date.parse('2026-12-21T04:59:59Z')), easternCalendarDay(Date.parse('2026-12-20T12:00:00Z')), 'Must remain previous Eastern day before midnight');
assert.equal(easternCalendarDay(Date.parse('2026-12-21T05:00:00Z')), easternCalendarDay(Date.parse('2026-12-21T12:00:00Z')), 'Must roll over at midnight EST');
assert.equal(easternCalendarDay(Date.parse('2026-07-01T03:59:59Z')), easternCalendarDay(Date.parse('2026-06-30T12:00:00Z')), 'Must respect Eastern daylight time');
assert.equal(easternCalendarDay(Date.parse('2026-07-01T04:00:00Z')), easternCalendarDay(Date.parse('2026-07-01T12:00:00Z')), 'Must roll over at midnight EDT');

for (const size of [0, 1, 2, 3, 4, 5, 46, 47, 100]) {
  const cases = Array.from({ length: size }, (_, i) => ({ caseNumber: 'CADA-' + String(i + 1).padStart(4, '0') }));
  if (!size) { assert.equal(dailyArchiveCase(cases, 20000), undefined); continue; }
  for (let day = 20000; day < 20000 + size * 4; day++) {
    const current = dailyArchiveCase(cases, day);
    assert.equal(current?.caseNumber, dailyArchiveCase([...cases].reverse(), day)?.caseNumber, 'Order must not affect daily case');
    assert.equal(current?.caseNumber, dailyArchiveCase(cases, day)?.caseNumber, 'Daily case must be deterministic');
    if (size > 1) assert.notEqual(current?.caseNumber, dailyArchiveCase(cases, day + 1)?.caseNumber, 'Adjacent days must differ');
  }
  for (let cycle = 0; cycle < 3; cycle++) {
    const day = cycle * size;
    const chosen = new Set(Array.from({ length: size }, (_, i) => dailyArchiveCase(cases, day + i)?.caseNumber));
    assert.equal(chosen.size, size, 'Every case must appear exactly once per cycle');
  }
}
assert(source.includes("document.addEventListener('visibilitychange', refreshDay)"), 'Missing PWA wake-up refresh');
assert(source.includes("window.addEventListener('pageshow', refreshDay)"), 'Missing PWA page-show refresh');
console.log('Daily case rotation regression tests passed (EST/EDT, determinism, full cycles, no repeats, PWA wake).');

// Exercise the same TypeScript projection that the build embeds in the app.
// In particular watchlist revisions must agree with the full dossier view.
const {build}=await import('esbuild');
const {outputFiles}=await build({
  stdin:{resolveDir:process.cwd(),contents:[
    "export {catalog} from './src/data/caseCatalog';",
    "export {INITIAL_CASE_FILES, INITIAL_RESEARCH_QUEUE, CATEGORY_LIST} from './src/data/caseFiles';",
    "export {caseRevision} from './src/lib/investigatorWorkspace';",
  ].join('\n')},
  bundle:true,platform:'node',format:'esm',write:false,define:{
    'import.meta.env.BASE_URL':'"/Chestco-After-Dark/"',
    'import.meta.env.VITE_API_BASE_URL':'""','import.meta.env.VITE_AUDIO_BASE_URL':'""',
  },
});
const archive=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const catalog=JSON.parse(JSON.stringify(archive.catalog));
assert.equal(catalog.cases.length,archive.INITIAL_CASE_FILES.length);
assert.deepEqual(catalog.categories,archive.CATEGORY_LIST);
assert.equal(catalog.pendingQueue,archive.INITIAL_RESEARCH_QUEUE.length);
for(const [index,card] of catalog.cases.entries()){
  const file=archive.INITIAL_CASE_FILES[index];
  for(const field of ['id','title','summary','caseNumber','municipality','category','subcategory','accessStatus','classifications','dateLastReviewed','coverImage','coverCaption','featured']){
    assert.deepEqual(card[field],file[field],file.id+' '+field);
  }
  assert.equal(card.sourceCount,file.sources.length);
  assert.equal(card.mediaCount,file.media.length);
  assert.equal(card.activityCount,file.reportedActivity.length);
  assert.equal(card.revision,archive.caseRevision(file));
  assert(!('historicalRecord' in card || 'sources' in card || 'timeline' in card));
}
console.log('PASS: compact index matches all '+catalog.cases.length+' dossiers, artwork, archive statistics and watchlist revisions');
