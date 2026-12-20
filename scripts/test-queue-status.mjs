import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describeQueueError } from '../src/lib/queueStatus.ts';

const scenarios = [
  [{ code: 'permission-denied' }, 'denied access'],
  [{ code: 'firestore/permission-denied' }, 'denied access'],
  [{ code: 'unauthenticated' }, 'verify your session'],
  [{ code: 'unavailable' }, 'temporarily unreachable'],
  [{ code: 'deadline-exceeded' }, 'temporarily unreachable'],
  [{ code: 'not-found' }, 'database is not available'],
  [null, 'could not load'],
  [new Error('private details'), 'could not load'],
];
for (const [error, expected] of scenarios) assert.ok(describeQueueError(error).includes(expected));
assert.ok(!describeQueueError(new Error('private details')).includes('private details'));

// Guard against drift between the intended owner and the verified-admin rules.
// This static check does not replace a Firestore rules emulator test.
const owner = readFileSync(new URL('../src/lib/firebase.ts', import.meta.url), 'utf8')
  .match(/INITIAL_ADMIN_EMAIL = '([^']+)'/)?.[1];
assert.ok(owner);
const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
assert.ok(rules.includes("request.auth.token.email == '" + owner + "'"));
assert.match(rules, /function isAdmin\(\) \{\s*return isVerifiedUser\(\) && \(/);
assert.match(rules, /request\.auth\.token\.email_verified == true/);
assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
console.log('PASS: 9 queue error checks and 4 static administrator-rule checks');
