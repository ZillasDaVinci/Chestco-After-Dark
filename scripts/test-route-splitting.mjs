import assert from 'node:assert/strict';
import fs from 'node:fs';
const source = fs.readFileSync('src/App.tsx', 'utf8');
for (const name of ['LiveChat', 'CommunityHub', 'ArchiveIntelligence']) {
  assert.match(source, new RegExp('const '+name+' = React\\.lazy\\('), name+' must remain lazy loaded');
  assert.doesNotMatch(source, new RegExp('^import \\{ '+name+' \\} from', 'm'), name+' must not be eager loaded');
}
assert.match(source, /<Suspense\b/, 'Lazy page components require a Suspense boundary');
console.log('Community route code splitting checks passed.');
