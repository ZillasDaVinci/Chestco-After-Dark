import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const cases = fs.readFileSync('src/data/caseFiles.ts', 'utf8');
const media = fs.readFileSync('src/data/archiveMedia.ts', 'utf8');
const component = fs.readFileSync('src/components/CaseCoverPlate.tsx', 'utf8');
const ids = [...cases.matchAll(/^  '?(cada-\d{4})'?: \{/gm)].map(m => m[1]);
const artworkSection = cases.split('const ARTWORK_MAP')[1]?.split('export const INITIAL_CASE_FILES')[0] || '';
const assigned = [...artworkSection.matchAll(/'?(cada-\d{4})'?: \{/g)].map(m => m[1]);
assert(assigned.length > 0, 'No assigned artwork found');
assert.equal(new Set(assigned).size, assigned.length, 'Duplicate artwork assignments');
const imageRefs = [...(cases + '\n' + media).matchAll(/['"]\/(src\/assets\/images\/[^'"]+\.(?:jpg|jpeg|png|webp))['"]/gi)].map(m => m[1]);
const missing = [...new Set(imageRefs)].filter(p => !fs.existsSync(p));
assert.deepEqual(missing, [], 'Missing referenced artwork files');
assert.match(component, /cropPrintedBorder/, 'Border correction must be case-specific');
assert.match(component, /onError=\{\(\) => setFailure/, 'Artwork fallback must remain active');
assert.match(component, /captionInside \? 'eager' : 'lazy'/, 'Archive cards must remain lazy loaded');
console.log('Artwork audit passed: ' + assigned.length + ' assignments, ' + new Set(imageRefs).size + ' direct image paths.');
