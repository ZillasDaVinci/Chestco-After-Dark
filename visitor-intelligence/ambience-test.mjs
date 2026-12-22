// Test the production session tracker with offline Firestore adapters. No credentials or network.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { NightAmbienceEngine, DEFAULT_SOUNDSCAPE_MIX as mix } from '../src/lib/nightAmbience.ts';

const firestore = [
  'export const collection=()=>{},doc=()=>{},limit=()=>{},query=()=>{},orderBy=()=>{},serverTimestamp=()=>{};',
  'export const setDoc=async(_,data)=>window.writes.push(data),updateDoc=setDoc;',
  'export const getDocs=async()=>window.docs;',
].join('\n');
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === './nightAmbience') return next('./nightAmbience.ts', context);
    if (specifier === 'firebase/firestore' || specifier === './firebase') {
      const source = specifier === './firebase' ? 'export const db={};' : firestore;
      return { url: 'data:text/javascript,' + encodeURIComponent(source), shortCircuit: true };
    }
    return next(specifier, context);
  },
});
const { AmbienceSessionTracker, fetchAmbienceSummary } = await import('../src/lib/ambienceTelemetry.ts');
hooks.deregister();

const events = [];
globalThis.window = Object.assign(new EventTarget(), { writes: [], docs: [], innerWidth: 1040 });
window.addEventListener('chestco:ambience-progress', e => events.push(e.detail));
try {
  const engine = new NightAmbienceEngine();
  engine.ctx = { currentTime: 1.25 };
  assert.equal(engine.consumePlaybackSeconds(), 0);
  engine.running = true;
  assert.equal(engine.consumePlaybackSeconds(), 1.25);
  assert.equal(engine.consumePlaybackSeconds(), 0);
  engine.ctx.currentTime = 10;
  assert.equal(engine.consumePlaybackSeconds(), 8.75);

  const tracker = new AmbienceSessionTracker('home', mix);
  const tick = (seconds, snapshot = mix) => tracker.recordListeningTick(seconds, false, snapshot);
  tracker.recordAudioUnlocked();
  tick(1000, { ...mix, master: 0 });
  tick(1000, { master: 1 });
  tracker.setPaused(true); tick(1200); tracker.setPaused(false);
  window.doNotTrack = '1'; tick(900); window.doNotTrack = '0';
  tick(9.5); tick(0.25);
  assert.equal(events.length, 0);
  tick(0.25); tick(160);
  tracker.setPage('archive'); tick(179);
  assert.deepEqual(events, [{seconds:10,pageSeconds:10}]);
  tracker.recordListeningTick(1, true, mix); tick(419);
  assert.equal(events.length, 2);
  tick(1); tick(500);
  assert.deepEqual(events.slice(1), [{seconds:350,pageSeconds:180},{seconds:770,pageSeconds:600}]);
  const last = window.writes.at(-1);
  assert(last.asmrDetected && last.deepAsmr && last.tabBackgrounded);
  assert(!window.writes.some(row => 'country' in row || 'location' in row || 'regionCode' in row));

  const current = Math.floor(Date.now()/3600000)*3600000;
  window.docs = [0,23,24,167,168,719,720,2159,2160].map(hours=>({
    get:()=>({toMillis:()=>current-hours*3600000}),
    data:()=>({day:'2000-01-01',audioStarted:true}),
  }));
  for (const [range, n] of [['24h',2],['7d',4],['30d',6],['90d',8]]) {
    assert.equal((await fetchAmbienceSummary(range)).totalSessions, n);
  }
  console.log('PASS: audio clock, silent mixes, same-page thresholds, app opt-outs, admin exclusion and hourly periods');
} finally {
  delete globalThis.window;
}
