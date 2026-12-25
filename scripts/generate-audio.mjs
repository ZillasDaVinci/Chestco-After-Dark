#!/usr/bin/env node
/**
 * Offline / Build-Time Prerecorded Podcast Audio Generator for Chestco. After Dark
 *
 * Uses FREE open-source Kokoro-82M (kokoro-js@1.2.1, ONNX q8) + FFmpeg (libmp3lame)
 * to generate normalized mono MP3 recordings for every case file, narration section,
 * and narrator voice:
 *   - michael (am_michael)
 *   - heart   (af_heart)
 *
 * Isolated tooling:
 *   kokoro-js is installed inside .audio-tools/ (gitignored) so the web application's
 *   package.json, lockfile, and visitor bundle remain completely free of AI runtimes.
 *
 * Examples:
 *   npm run generate:audio -- --dry-run
 *   npm run generate:audio -- --install-tools
 *   npm run generate:audio -- --case CADA-0001
 *   npm run generate:audio -- --range 1-10 --voice both
 *   npm run generate:audio -- --shard 0/4
 *   npm run generate:audio -- --validate-only
 *   npm run generate:audio -- --manifest-only
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const SCRIPTS_DIR = path.join(ROOT, 'audio', 'scripts');
const AUDIO_DIR = path.join(ROOT, 'public', 'audio');
const MANIFEST_PATH = path.join(AUDIO_DIR, 'manifest.json');
const TOOLS_DIR = path.join(ROOT, '.audio-tools');
const WORK_DIR = path.join(ROOT, '.audio-tmp', 'render');

const PIPELINE_VERSION = '1.0.0';
const DEFAULT_BITRATE = '64k';
const DEFAULT_SAMPLE_RATE = 24000;
const DEFAULT_SPEED = 0.96;
const BEAT_PAUSE_MS = 320;
const MAX_CHUNK_CHARS = 320;

const VOICES = {
  michael: { id: 'am_michael', slug: 'michael', label: 'Michael' },
  heart: { id: 'af_heart', slug: 'heart', label: 'Heart' },
};

const BITRATE_CHOICES = new Set(['64k', '80k', '96k']);

function parseArgs(argv) {
  const opts = {
    cases: null,
    range: null,
    voice: 'both',
    section: null,
    bitrate: DEFAULT_BITRATE,
    speed: DEFAULT_SPEED,
    shard: null,
    dryRun: false,
    force: false,
    validateOnly: false,
    manifestOnly: false,
    installTools: false,
    limit: null,
    mergeShardsDir: null,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--force') opts.force = true;
    else if (arg === '--validate-only') opts.validateOnly = true;
    else if (arg === '--manifest-only') opts.manifestOnly = true;
    else if (arg === '--install-tools') opts.installTools = true;
    else if (arg === '--case' && argv[i + 1]) {
      opts.cases = argv[++i].split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
    } else if (arg === '--range' && argv[i + 1]) {
      const m = argv[++i].match(/^(\d+)-(\d+)$/);
      if (!m) throw new Error('Invalid --range format. Expected e.g. 1-10');
      opts.range = [Number(m[1]), Number(m[2])];
    } else if (arg === '--voice' && argv[i + 1]) {
      const v = argv[++i].toLowerCase();
      if (!['michael', 'heart', 'both', 'am_michael', 'af_heart'].includes(v)) {
        throw new Error(`Invalid --voice value "${v}". Use michael, heart, or both.`);
      }
      opts.voice = v === 'am_michael' ? 'michael' : v === 'af_heart' ? 'heart' : v;
    } else if (arg === '--section' && argv[i + 1]) {
      opts.section = argv[++i].split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    } else if (arg === '--bitrate' && argv[i + 1]) {
      const br = argv[++i].toLowerCase();
      if (!BITRATE_CHOICES.has(br)) {
        throw new Error(`Invalid --bitrate "${br}". Choose 64k, 80k, or 96k.`);
      }
      opts.bitrate = br;
    } else if (arg === '--speed' && argv[i + 1]) {
      opts.speed = Number(argv[++i]);
      if (!Number.isFinite(opts.speed) || opts.speed < 0.7 || opts.speed > 1.3) {
        throw new Error('Invalid --speed. Expected 0.7 to 1.3.');
      }
    } else if (arg === '--shard' && argv[i + 1]) {
      const m = argv[++i].match(/^(\d+)\/(\d+)$/);
      if (!m) throw new Error('Invalid --shard format. Expected e.g. 0/4');
      opts.shard = [Number(m[1]), Number(m[2])];
    } else if (arg === '--limit' && argv[i + 1]) {
      opts.limit = Number(argv[++i]);
    } else if (arg === '--merge-shards' && argv[i + 1]) {
      opts.mergeShardsDir = path.resolve(argv[++i]);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return opts;
}

function sha256Short(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 16);
}

function hasBinary(name) {
  const res = spawnSync(name, ['-version'], { stdio: 'ignore' });
  return res.status === 0;
}

function ensureToolsInstalled() {
  const pkgPath = path.join(TOOLS_DIR, 'package.json');
  const kokoroEntry = path.join(TOOLS_DIR, 'node_modules', 'kokoro-js', 'dist', 'kokoro.js');
  if (fs.existsSync(kokoroEntry)) {
    return kokoroEntry;
  }
  fs.mkdirSync(TOOLS_DIR, { recursive: true });
  if (!fs.existsSync(pkgPath)) {
    fs.writeFileSync(
      pkgPath,
      JSON.stringify({ name: 'chestco-audio-tools', private: true, type: 'module' }, null, 2)
    );
  }
  console.log('Installing kokoro-js@1.2.1 into isolated .audio-tools/ directory...');
  execFileSync('npm', ['--prefix', TOOLS_DIR, 'install', '--no-audit', '--no-fund', 'kokoro-js@1.2.1'], {
    stdio: 'inherit',
  });
  return kokoroEntry;
}

function loadExistingManifest() {
  if (!fs.existsSync(MANIFEST_PATH)) {
    return {
      version: PIPELINE_VERSION,
      generatedAt: null,
      audioFormat: {
        codec: 'mp3',
        channels: 1,
        sampleRate: DEFAULT_SAMPLE_RATE,
        bitrate: DEFAULT_BITRATE,
        loudnessTarget: '-16 LUFS',
      },
      voices: {
        am_michael: { slug: 'michael', label: 'Michael' },
        af_heart: { slug: 'heart', label: 'Heart' },
      },
      stats: {
        totalCases: 0,
        totalSections: 0,
        expectedRecordings: 0,
        readyRecordings: 0,
        pendingRecordings: 0,
        failedRecordings: 0,
        totalBytes: 0,
        totalDurationSec: 0,
      },
      cases: {},
    };
  }
  return JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
}

function loadScriptFiles() {
  if (!fs.existsSync(SCRIPTS_DIR)) {
    throw new Error('audio/scripts/ not found. Run `npm run generate:scripts` first.');
  }
  const files = fs
    .readdirSync(SCRIPTS_DIR)
    .filter((f) => /^CADA-\d+\.json$/i.test(f))
    .sort();
  return files.map((f) => JSON.parse(fs.readFileSync(path.join(SCRIPTS_DIR, f), 'utf8')));
}

function caseNumberValue(caseNumber) {
  const m = caseNumber.match(/(\d+)$/);
  return m ? Number(m[1]) : 0;
}

/**
 * Splits a multi-paragraph script into speech-friendly beats that Kokoro renders cleanly
 * with natural pauses between paragraphs.
 */
function splitIntoBeats(scriptText) {
  const paragraphs = scriptText
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const beats = [];
  for (const para of paragraphs) {
    if (para.length <= MAX_CHUNK_CHARS) {
      beats.push(para);
      continue;
    }
    const sentences = para.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) || [para];
    let current = '';
    for (const s of sentences) {
      const sentence = s.trim();
      if (!sentence) continue;
      if ((current + ' ' + sentence).trim().length <= MAX_CHUNK_CHARS) {
        current = (current + ' ' + sentence).trim();
      } else {
        if (current) beats.push(current);
        if (sentence.length <= MAX_CHUNK_CHARS) {
          current = sentence;
        } else {
          // Hard split overly long clause at comma/space
          let rest = sentence;
          while (rest.length > MAX_CHUNK_CHARS) {
            const head = rest.slice(0, MAX_CHUNK_CHARS);
            const cut = Math.max(head.lastIndexOf(', '), head.lastIndexOf('; '), head.lastIndexOf(' '));
            const idx = cut > 80 ? cut + 1 : MAX_CHUNK_CHARS;
            beats.push(rest.slice(0, idx).trim());
            rest = rest.slice(idx).trim();
          }
          current = rest;
        }
      }
    }
    if (current) beats.push(current);
  }
  return beats;
}

function probeMp3(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const stat = fs.statSync(filePath);
  if (stat.size < 1024) {
    return { valid: false, reason: `File too small (${stat.size} bytes)` };
  }
  try {
    const out = execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-select_streams',
        'a:0',
        '-show_entries',
        'stream=codec_name,channels,sample_rate,bit_rate:format=duration,size',
        '-of',
        'json',
        filePath,
      ],
      { encoding: 'utf8' }
    );
    const data = JSON.parse(out);
    const stream = data.streams?.[0];
    const fmt = data.format;
    const duration = Number(fmt?.duration || 0);
    if (!stream || stream.codec_name !== 'mp3') {
      return { valid: false, reason: `Invalid codec: ${stream?.codec_name || 'none'}` };
    }
    if (Number(stream.channels) !== 1) {
      return { valid: false, reason: `Expected mono audio, found ${stream.channels} channels` };
    }
    if (!Number.isFinite(duration) || duration <= 0.4) {
      return { valid: false, reason: `Invalid duration: ${duration}` };
    }
    return {
      valid: true,
      durationSec: Number(duration.toFixed(2)),
      bytes: stat.size,
      sampleRate: Number(stream.sample_rate || 0),
      bitRate: Number(stream.bit_rate || 0),
    };
  } catch (err) {
    return { valid: false, reason: err instanceof Error ? err.message : String(err) };
  }
}

function renderHash(scriptHash, voiceId, speed, bitrate) {
  return sha256Short(`${PIPELINE_VERSION}:${scriptHash}:${voiceId}:${speed}:${bitrate}`);
}

function buildManifestFromDisk(caseDocs, existingManifest, bitrate, speed) {
  const cases = {};
  let totalSections = 0;
  let expectedRecordings = 0;
  let readyRecordings = 0;
  let failedRecordings = 0;
  let totalBytes = 0;
  let totalDurationSec = 0;

  for (const doc of caseDocs) {
    const prevCase = existingManifest.cases?.[doc.caseId] || { sections: {} };
    const sectionsOut = {};

    for (const [slug, sec] of Object.entries(doc.sections)) {
      totalSections++;
      const prevSec = prevCase.sections?.[slug] || {};
      const voicesOut = {};

      for (const vKey of ['michael', 'heart']) {
        expectedRecordings++;
        const vInfo = VOICES[vKey];
        const relPath = `audio/${doc.caseNumber}/${vInfo.slug}/${slug}.mp3`;
        const absPath = path.join(ROOT, 'public', relPath);
        const prevEntry = prevSec[vInfo.id] || prevSec[vInfo.slug];
        const expectedHash = renderHash(sec.scriptHash, vInfo.id, speed, bitrate);

        if (fs.existsSync(absPath)) {
          const info = probeMp3(absPath);
          if (info?.valid) {
            readyRecordings++;
            totalBytes += info.bytes;
            totalDurationSec += info.durationSec;
            voicesOut[vInfo.id] = {
              path: relPath,
              durationSec: info.durationSec,
              bytes: info.bytes,
              scriptHash: sec.scriptHash,
              renderHash: prevEntry?.renderHash || expectedHash,
              status: 'ready',
              updatedAt: prevEntry?.updatedAt || new Date().toISOString(),
            };
            continue;
          }
          failedRecordings++;
          voicesOut[vInfo.id] = {
            path: relPath,
            durationSec: 0,
            bytes: 0,
            scriptHash: sec.scriptHash,
            renderHash: expectedHash,
            status: 'failed',
            error: info?.reason || 'Invalid MP3',
            updatedAt: new Date().toISOString(),
          };
          continue;
        }

        if (prevEntry?.status === 'failed') {
          failedRecordings++;
          voicesOut[vInfo.id] = {
            path: relPath,
            durationSec: 0,
            bytes: 0,
            scriptHash: sec.scriptHash,
            renderHash: expectedHash,
            status: 'failed',
            error: prevEntry.error || 'Generation failed',
            updatedAt: prevEntry.updatedAt || new Date().toISOString(),
          };
        } else {
          voicesOut[vInfo.id] = {
            path: relPath,
            durationSec: 0,
            bytes: 0,
            scriptHash: sec.scriptHash,
            renderHash: expectedHash,
            status: 'pending',
          };
        }
      }

      sectionsOut[slug] = {
        label: sec.label,
        wordCount: sec.wordCount,
        estimatedDurationSec: sec.estimatedDurationSec,
        voices: voicesOut,
      };
    }

    cases[doc.caseId] = {
      caseNumber: doc.caseNumber,
      title: doc.title,
      sections: sectionsOut,
    };
  }

  return {
    version: PIPELINE_VERSION,
    generatedAt: new Date().toISOString(),
    audioFormat: {
      codec: 'mp3',
      channels: 1,
      sampleRate: DEFAULT_SAMPLE_RATE,
      bitrate,
      loudnessTarget: '-16 LUFS',
      speed,
    },
    voices: {
      am_michael: { slug: 'michael', label: 'Michael' },
      af_heart: { slug: 'heart', label: 'Heart' },
    },
    stats: {
      totalCases: caseDocs.length,
      totalSections,
      expectedRecordings,
      readyRecordings,
      pendingRecordings: expectedRecordings - readyRecordings - failedRecordings,
      failedRecordings,
      totalBytes,
      totalMB: Number((totalBytes / 1024 / 1024).toFixed(2)),
      totalDurationSec: Number(totalDurationSec.toFixed(1)),
      totalDurationMin: Number((totalDurationSec / 60).toFixed(1)),
    },
    cases,
  };
}

function writeManifest(manifest) {
  fs.mkdirSync(AUDIO_DIR, { recursive: true });
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
}

function ffmpegEncodeBeats(wavPaths, outMp3Path, bitrate) {
  const silencePath = path.join(WORK_DIR, '_pause.wav');
  execFileSync('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    `anullsrc=r=${DEFAULT_SAMPLE_RATE}:cl=mono`,
    '-t',
    String(BEAT_PAUSE_MS / 1000),
    silencePath,
  ]);

  const listPath = path.join(WORK_DIR, '_concat.txt');
  const lines = [];
  wavPaths.forEach((wav, idx) => {
    lines.push(`file '${wav.replace(/'/g, "'\\''")}'`);
    if (idx < wavPaths.length - 1) {
      lines.push(`file '${silencePath.replace(/'/g, "'\\''")}'`);
    }
  });
  fs.writeFileSync(listPath, `${lines.join('\n')}\n`, 'utf8');

  const tmpMp3 = `${outMp3Path}.tmp.mp3`;
  fs.mkdirSync(path.dirname(outMp3Path), { recursive: true });

  execFileSync('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    listPath,
    '-af',
    'silenceremove=start_periods=1:start_silence=0.10:start_threshold=-45dB,loudnorm=I=-16:TP=-1.5:LRA=11,apad=pad_dur=0.22',
    '-ac',
    '1',
    '-ar',
    String(DEFAULT_SAMPLE_RATE),
    '-c:a',
    'libmp3lame',
    '-b:a',
    bitrate,
    '-write_xing',
    '1',
    '-metadata',
    'artist=Chestco. After Dark',
    tmpMp3,
  ]);

  const check = probeMp3(tmpMp3);
  if (!check?.valid) {
    try {
      fs.unlinkSync(tmpMp3);
    } catch {
      // ignore
    }
    throw new Error(`MP3 validation failed: ${check?.reason || 'unknown error'}`);
  }
  fs.renameSync(tmpMp3, outMp3Path);
  return check;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.installTools) {
    ensureToolsInstalled();
    console.log('Isolated audio tools ready in .audio-tools/');
    return;
  }

  const caseDocs = loadScriptFiles();
  let manifest = loadExistingManifest();

  if (opts.manifestOnly) {
    manifest = buildManifestFromDisk(caseDocs, manifest, opts.bitrate, opts.speed);
    writeManifest(manifest);
    console.log('Updated public/audio/manifest.json:', manifest.stats);
    return;
  }

  if (!hasBinary('ffmpeg') || !hasBinary('ffprobe')) {
    throw new Error('ffmpeg and ffprobe are required. Install ffmpeg (e.g. apt-get install ffmpeg or brew install ffmpeg).');
  }

  if (opts.validateOnly) {
    let validCount = 0;
    let invalidCount = 0;
    let missingCount = 0;
    for (const doc of caseDocs) {
      for (const slug of Object.keys(doc.sections)) {
        for (const vKey of ['michael', 'heart']) {
          const absPath = path.join(AUDIO_DIR, doc.caseNumber, vKey, `${slug}.mp3`);
          if (!fs.existsSync(absPath)) {
            missingCount++;
            continue;
          }
          const check = probeMp3(absPath);
          if (check?.valid) {
            validCount++;
          } else {
            invalidCount++;
            console.error(`INVALID: ${doc.caseNumber}/${vKey}/${slug}.mp3 — ${check?.reason}`);
          }
        }
      }
    }
    manifest = buildManifestFromDisk(caseDocs, manifest, opts.bitrate, opts.speed);
    writeManifest(manifest);
    console.log(`Validation complete: ${validCount} valid, ${invalidCount} invalid, ${missingCount} pending.`);
    if (invalidCount > 0) process.exitCode = 1;
    return;
  }

  // Build task queue
  const voiceKeys = opts.voice === 'both' ? ['michael', 'heart'] : [opts.voice];
  let tasks = [];
  for (const doc of caseDocs) {
    if (opts.cases && !opts.cases.includes(doc.caseNumber.toUpperCase()) && !opts.cases.includes(doc.caseId.toUpperCase())) {
      continue;
    }
    if (opts.range) {
      const n = caseNumberValue(doc.caseNumber);
      if (n < opts.range[0] || n > opts.range[1]) continue;
    }
    for (const [slug, sec] of Object.entries(doc.sections)) {
      if (opts.section && !opts.section.includes(slug)) continue;
      for (const vKey of voiceKeys) {
        const vInfo = VOICES[vKey];
        const relPath = `audio/${doc.caseNumber}/${vInfo.slug}/${slug}.mp3`;
        const absPath = path.join(ROOT, 'public', relPath);
        const rHash = renderHash(sec.scriptHash, vInfo.id, opts.speed, opts.bitrate);
        const prevEntry = manifest.cases?.[doc.caseId]?.sections?.[slug]?.voices?.[vInfo.id];
        const alreadyFresh =
          !opts.force &&
          fs.existsSync(absPath) &&
          prevEntry?.status === 'ready' &&
          prevEntry?.renderHash === rHash;
        if (!alreadyFresh) {
          tasks.push({ doc, slug, sec, vInfo, relPath, absPath, rHash });
        }
      }
    }
  }

  if (opts.shard) {
    const [idx, total] = opts.shard;
    if (total < 1 || idx < 0 || idx >= total) {
      throw new Error(`Invalid shard ${idx}/${total}`);
    }
    tasks = tasks.filter((_, i) => i % total === idx);
  }

  if (opts.limit && opts.limit > 0) {
    tasks = tasks.slice(0, opts.limit);
  }

  if (opts.dryRun) {
    const totalWords = tasks.reduce((s, t) => s + t.sec.wordCount, 0);
    const estMin = totalWords / 148;
    const kbpsNum = Number(opts.bitrate.replace('k', ''));
    const estMB = (estMin * 60 * kbpsNum) / 8 / 1000;
    console.log(`[DRY RUN] Tasks needing generation: ${tasks.length}`);
    console.log(`[DRY RUN] Total words: ${totalWords.toLocaleString()} (~${estMin.toFixed(1)} min audio, ~${estMB.toFixed(1)} MB @ ${opts.bitrate} mono)`);
    console.log(`[DRY RUN] Sample:`, tasks.slice(0, 6).map((t) => `${t.doc.caseNumber}/${t.vInfo.slug}/${t.slug}.mp3`));
    manifest = buildManifestFromDisk(caseDocs, manifest, opts.bitrate, opts.speed);
    writeManifest(manifest);
    return;
  }

  if (tasks.length === 0) {
    console.log('All selected recordings are already up to date (content hashes match).');
    manifest = buildManifestFromDisk(caseDocs, manifest, opts.bitrate, opts.speed);
    writeManifest(manifest);
    return;
  }

  const kokoroEntry = ensureToolsInstalled();
  const kokoroDtype = process.env.KOKORO_DTYPE || 'q8';
  console.log(`Loading Kokoro-82M-v1.0-ONNX (${kokoroDtype} CPU) for ${tasks.length} recording(s)...`);
  const { KokoroTTS } = await import(pathToFileURL(kokoroEntry).href);
  const tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
    dtype: kokoroDtype,
    device: 'cpu',
  });

  fs.mkdirSync(WORK_DIR, { recursive: true });
  let completed = 0;
  let failed = 0;

  for (const task of tasks) {
    const label = `${task.doc.caseNumber}/${task.vInfo.slug}/${task.slug}.mp3`;
    const startedAt = Date.now();
    const beatFiles = [];
    try {
      const beats = splitIntoBeats(task.sec.script);
      for (let b = 0; b < beats.length; b++) {
        const audio = await tts.generate(beats[b], { voice: task.vInfo.id, speed: opts.speed });
        const wavPath = path.join(WORK_DIR, `beat_${b}.wav`);
        await audio.save(wavPath);
        beatFiles.push(wavPath);
      }

      const info = ffmpegEncodeBeats(beatFiles, task.absPath, opts.bitrate);
      completed++;

      // Record immediately in manifest so interrupted runs keep full progress
      manifest.cases[task.doc.caseId] ??= {
        caseNumber: task.doc.caseNumber,
        title: task.doc.title,
        sections: {},
      };
      manifest.cases[task.doc.caseId].sections[task.slug] ??= {
        label: task.sec.label,
        wordCount: task.sec.wordCount,
        estimatedDurationSec: task.sec.estimatedDurationSec,
        voices: {},
      };
      manifest.cases[task.doc.caseId].sections[task.slug].voices[task.vInfo.id] = {
        path: task.relPath,
        durationSec: info.durationSec,
        bytes: info.bytes,
        scriptHash: task.sec.scriptHash,
        renderHash: task.rHash,
        status: 'ready',
        updatedAt: new Date().toISOString(),
      };
      writeManifest(manifest);

      const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
      console.log(`[${completed + failed}/${tasks.length}] OK ${label} (${info.durationSec}s, ${(info.bytes / 1024).toFixed(1)} KB, gen ${elapsed}s)`);
    } catch (err) {
      failed++;
      console.error(`[${completed + failed}/${tasks.length}] FAIL ${label}:`, err instanceof Error ? err.message : err);
    } finally {
      for (const bf of beatFiles) {
        try {
          fs.unlinkSync(bf);
        } catch {
          // ignore
        }
      }
    }
  }

  manifest = buildManifestFromDisk(caseDocs, manifest, opts.bitrate, opts.speed);
  writeManifest(manifest);
  fs.rmSync(WORK_DIR, { recursive: true, force: true });

  console.log(`\nFinished: ${completed} generated, ${failed} failed.`);
  console.log(`Manifest stats:`, manifest.stats);
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
