import assert from 'node:assert/strict';
import fs from 'node:fs';

const rules = fs.readFileSync('firestore.rules', 'utf8');
const chat = fs.readFileSync('src/components/LiveChat.tsx', 'utf8');
const firebase = fs.readFileSync('src/lib/firebase.ts', 'utf8');
const deploy = fs.readFileSync('.github/workflows/deploy.yml', 'utf8');
const validation = fs.readFileSync('scripts/validate-production.py', 'utf8');

assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/, 'Firestore must default-deny');
assert.match(rules, /match \/admins\/\{adminUid\} \{[\s\S]*?allow write: if false;/, 'Admin registry must reject client writes');
assert.match(rules, /match \/chatRooms\/\{room\}/, 'Chat room rules required');
assert.match(rules, /incoming\(\)\.uid == request\.auth\.uid/, 'Chat message author must match Firebase user');
assert.match(rules, /incoming\(\)\.username == chatProfile\(\)\.username/, 'Chat username must match verified profile');
assert.match(rules, /incoming\(\)\.lead == chatLead\(\)/, 'Chat admin badge must be server-authorized');
assert.match(rules, /match \/chatMutes\/\{uid\}/, 'Mute rules required');
assert.match(rules, /request\.time >= existing\(\)\.lastAt \+ duration\.value\(3,'s'\)/, 'Server rate limit required');
assert.match(chat, /user\?\.emailVerified && !user\.isAnonymous/, 'Chat must reject anonymous users');
assert.match(chat, /onSnapshot\(/, 'Chat must use live Firestore subscriptions');
assert.match(firebase, /function isVerifiedAdminEmail/, 'Frontend admin identity check required');
assert.match(deploy, /Validate generated SEO, PWA, security and podcast assets/, 'Production validation must run');
assert.match(validation, /Broken internal asset\/link:/, 'Internal link validation must run');
assert.match(validation, /Missing PWA icon asset/, 'PWA icon assets must be validated');
console.log('Production security and readiness invariants passed (static checks only).');
