// Test the production session tracker with offline Firestore adapters. No credentials or network.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { NightAmbienceEngine, DEFAULT_SOUNDSCAPE_MIX as mix } from '../src/lib/nightAmbience.ts';

const firestore = [
  'export const collection=()=>[],doc=()=>{},query=(base,...parts)=>[...base,...parts],serverTimestamp=()=>{};',
  'export const limit=n=>({limit:n}),orderBy=(key,dir)=>({key,dir}),startAfter=item=>({cursor:item.id});',
  'export const Timestamp={fromMillis:ms=>ms},where=(key,op,n)=>({key,op,n});',
  'export const setDoc=async(_,data)=>window.writes.push(data),updateDoc=setDoc;',
  'export const getDocsFromServer=async parts=>window.readPage(parts);',
].join('\n');
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (['./nightAmbience','./ambienceTelemetry'].includes(specifier)) return next(specifier+'.ts', context);
    if (specifier === 'firebase/firestore' || specifier === './firebase') {
      const source = specifier === './firebase' ? 'export const db={};' : firestore;
      return { url: 'data:text/javascript,' + encodeURIComponent(source), shortCircuit: true };
    }
    return next(specifier, context);
  },
});
const { AmbienceSessionTracker } = await import('../src/lib/ambienceTelemetry.ts');
const { createAmbienceReader } = await import('../src/lib/ambienceReport.ts');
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

  const HOUR=3600000, current=Math.floor(Date.now()/HOUR)*HOUR;
  const row=(id,hours)=>({
    id:String(id), time:current-hours*HOUR, get:field=>{
      assert.equal(field,'createdAt');return {toMillis:()=>current-hours*HOUR};
    },
    data:()=>({day:'2026-12-22',hourEt:hours===0?23:12,audioStarted:true,listenSec:180,
      topPage:'home',device:'mobile',deviceType:'iphone',asmrDetected:true,deepAsmr:false}),
  });
  const reads=[];
  window.readPage=parts=>{
    const from=parts.find(p=>p.op==='>='),before=parts.find(p=>p.op==='<');
    const {limit}=parts.find(p=>p.limit), cursor=parts.find(p=>p.cursor)?.cursor;
    assert.equal(from.key,'createdAt');assert.equal(before.key,'createdAt');
    assert.deepEqual(parts.find(p=>p.dir),{key:'createdAt',dir:'desc'});
    assert.equal(limit,500);
    const rows=window.docs.filter(d=>d.time>=from.n&&d.time<before.n);
    const start=cursor?rows.findIndex(d=>d.id===cursor)+1:0;
    assert(!cursor||start>0);
    const docs=rows.slice(start,start+limit);
    reads.push(docs.length);
    return {docs,size:docs.length};
  };
  window.docs=[0,23,24,167,168,719,720,2159,2160].map(n=>row(n,n));
  const read=createAmbienceReader();
  for(const [range,n] of [['24h',2],['7d',4],['30d',6],['90d',8],['7d',4],['24h',2]]){
    assert.equal((await read(range)).totalSessions,n);
  }
  assert.deepEqual(reads,[2,2,2,2],'Widening reads only older sessions and narrowing reuses totals');
  window.docs=Array.from({length:1257},(_,i)=>row(i,i<1000?0:24));
  const full=createAmbienceReader(),progress=[];
  const report=await full('90d',{progress:n=>progress.push(n)});
  assert.deepEqual(progress,[500,1000,1257]);
  assert.equal(report.totalSessions,1257);
  assert.equal(report.asmrSessions,1257);
  assert.equal(report.totalListenMinutes,3771);
  assert.equal(report.deviceBreakdown[0].sessions,1257);
  assert.equal(report.topPages[0].asmrSessions,1257);
  assert.equal(report.presetPopularity[0].totalMinutes,3771);
  assert.equal(report.soundPopularity[0].sessionsPlayed,1257);
  assert.deepEqual((await full('24h')).timeOfDay,{lateNight:1000,evening:0,daytime:0});
  assert.equal((await full('24h')).totalSessions,1000);
  assert.equal((await createAmbienceReader()('24h')).totalSessions,1000);
  assert.deepEqual(reads.slice(-3),[500,500,0]);
  const ac=new AbortController(),retry=createAmbienceReader();
  await assert.rejects(retry('90d',{signal:ac.signal,progress:()=>ac.abort()}),{name:'AbortError'});
  const page=window.readPage;
  window.readPage=parts=>{if(parts.some(p=>p.cursor))throw Error('Interrupted');return page(parts);};
  await assert.rejects(retry('90d'),/Interrupted/);
  window.readPage=page;
  assert.equal((await retry('90d')).totalSessions,1257);
  await assert.rejects(retry('all'),/Unsupported/);
  window.docs=[];
  assert.equal((await createAmbienceReader()('90d')).totalSessions,0);
  console.log('PASS: 1,257 sessions, equal timestamps, exact page boundaries, cumulative ranges, reuse, cancellation and clean retry');
  console.log('PASS: audio clock, silent mixes, same-page thresholds, app opt-outs, admin exclusion and hourly periods');
} finally {
  delete globalThis.window;
}
