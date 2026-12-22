import {
  collection, getDocsFromServer, limit, orderBy, query, startAfter, Timestamp, where,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  ALLOWED_DEVICE_TYPES, emptySoundSeconds, normalizeAmbiencePage, normalizeAmbiencePreset,
  normalizeSoundChannel, type AmbienceDeviceType, type AmbiencePresetKey,
  type AmbienceSessionPayload, type SoundSecondsMap,
} from './ambienceTelemetry';
import { SOUND_CHANNEL_KEYS, type SoundChannelKey } from './nightAmbience';

export interface SoundPopularityRow {
  sound: SoundChannelKey;
  totalMinutes: number;
  sessionsPlayed: number;
  topSoundSessions: number;
}

export interface PresetPopularityRow {
  preset: AmbiencePresetKey;
  sessions: number;
  totalMinutes: number;
}

export interface PresetRetentionRow {
  preset: AmbiencePresetKey;
  sessions: number;
  avgListenSec: number;
  avgMaxSinglePageSec: number;
  asmrSessions: number;
  deepAsmrSessions: number;
  asmrRatePct: number;
  deepAsmrRatePct: number;
  totalMinutes: number;
}

export interface SoundRetentionRow {
  sound: SoundChannelKey;
  sessionsPlayed: number;
  avgListenSec: number;
  asmrRatePct: number;
  totalMinutes: number;
}

export interface HeatmapCell {
  sessions: number;
  totalMinutes: number;
}

export interface ListenerHeatmap {
  /** 7 rows (0=Sun..6=Sat) x 24 columns (0..23 ET) */
  cells: HeatmapCell[][];
  maxSessions: number;
  maxMinutes: number;
  peakDayIndex: number;
  peakHourEt: number;
  peakSessions: number;
  peakLabel: string;
}

export interface DeviceBreakdownRow {
  deviceType: string;
  sessions: number;
  asmrSessions: number;
  totalMinutes: number;
}

export interface AmbienceSummary {
  totalSessions: number;
  audioStartedSessions: number;
  asmrSessions: number;
  deepAsmrSessions: number;
  pureAsmrSessions: number;
  backgroundListeners: number;
  splashLingers: number;
  mutedSessions: number;
  instantMuteSessions: number;
  unmutedSessions: number;
  muteRatePct: number;
  asmrRatePct: number;
  totalListenMinutes: number;
  avgListenSeconds: number;
  avgMaxSinglePageSeconds: number;
  avgTimeToMuteSeconds: number | null;
  mobileSessions: number;
  desktopSessions: number;
  deviceBreakdown: DeviceBreakdownRow[];
  soundPopularity: SoundPopularityRow[];
  mostPopularSound: SoundPopularityRow | null;
  presetPopularity: PresetPopularityRow[];
  presetRetention: PresetRetentionRow[];
  topRetentionPreset: PresetRetentionRow | null;
  soundRetention: SoundRetentionRow[];
  listenerHeatmap: ListenerHeatmap;
  timeOfDay: {
    lateNight: number; // 22:00 - 04:59 ET
    evening: number; // 17:00 - 21:59 ET
    daytime: number; // 05:00 - 16:59 ET
  };
  topPages: Array<{ page: string; sessions: number; asmrSessions: number; totalMinutes: number }>;
}

function sanitizeIncomingSoundSec(raw: unknown): SoundSecondsMap | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const res = emptySoundSeconds();
  let hasAnyKey = false;
  for (const ch of SOUND_CHANNEL_KEYS) {
    const val = obj[ch];
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
      res[ch] = Math.min(86400, Math.round(val));
      hasAnyKey = true;
    }
  }
  return hasAnyKey ? res : null;
}

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function parseDayOfWeek(dayStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayStr)) return null;
  const d = new Date(`${dayStr}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  return d.getUTCDay();
}

function formatHourLabel(hour: number): string {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  if (h === 0) return '12 AM';
  if (h < 12) return `${h} AM`;
  if (h === 12) return '12 PM';
  return `${h - 12} PM`;
}

// Only scalar counters and bounded page, sound, device, preset, and 7x24 heatmap
// structures survive a page. Never retain a list of listener documents in this reader.
function createTotals() {
  let totalSessions = 0;
  let audioStartedSessions = 0;
  let asmrSessions = 0;
  let deepAsmrSessions = 0;
  let pureAsmrSessions = 0;
  let backgroundListeners = 0;
  let splashLingers = 0;
  let mutedSessions = 0;
  let instantMuteSessions = 0;
  let unmutedSessions = 0;
  let totalListenSec = 0;
  let totalMaxSinglePageSec = 0;
  let totalTimeToMuteSec = 0;
  let mobileSessions = 0;
  let desktopSessions = 0;
  const timeOfDay = { lateNight: 0, evening: 0, daytime: 0 };
  const pageMap = new Map<string, { sessions: number; asmrSessions: number; totalSec: number }>();
  const deviceMap = new Map<string, { sessions: number; asmrSessions: number; totalSec: number }>();
  const soundStats: Record<
    SoundChannelKey,
    {
      totalSec: number;
      sessionsPlayed: number;
      topSoundSessions: number;
      sessionListenSec: number;
      asmrSessions: number;
    }
  > = {
    wind: { totalSec: 0, sessionsPlayed: 0, topSoundSessions: 0, sessionListenSec: 0, asmrSessions: 0 },
    crickets: { totalSec: 0, sessionsPlayed: 0, topSoundSessions: 0, sessionListenSec: 0, asmrSessions: 0 },
    rain: { totalSec: 0, sessionsPlayed: 0, topSoundSessions: 0, sessionListenSec: 0, asmrSessions: 0 },
    thunder: { totalSec: 0, sessionsPlayed: 0, topSoundSessions: 0, sessionListenSec: 0, asmrSessions: 0 },
    fireplace: { totalSec: 0, sessionsPlayed: 0, topSoundSessions: 0, sessionListenSec: 0, asmrSessions: 0 },
    woods: { totalSec: 0, sessionsPlayed: 0, topSoundSessions: 0, sessionListenSec: 0, asmrSessions: 0 },
    owls: { totalSec: 0, sessionsPlayed: 0, topSoundSessions: 0, sessionListenSec: 0, asmrSessions: 0 },
  };
  const presetMap = new Map<
    AmbiencePresetKey,
    {
      sessions: number;
      totalSec: number;
      totalMaxSinglePageSec: number;
      asmrSessions: number;
      deepAsmrSessions: number;
    }
  >();
  const heatmapGrid: Array<Array<{ sessions: number; totalSec: number }>> = Array.from(
    { length: 7 },
    () => Array.from({ length: 24 }, () => ({ sessions: 0, totalSec: 0 }))
  );

  function add(d: Partial<AmbienceSessionPayload>) {
    if (!d || typeof d.day !== 'string') return;
    totalSessions++;
    const device: 'mobile' | 'desktop' = d.device === 'mobile' ? 'mobile' : 'desktop';
    const rawDeviceType =
      typeof d.deviceType === 'string' &&
      (ALLOWED_DEVICE_TYPES as readonly string[]).includes(d.deviceType)
        ? (d.deviceType as AmbienceDeviceType)
        : undefined;

    const s: AmbienceSessionPayload = {
      day: d.day,
      hourEt: typeof d.hourEt === 'number' ? d.hourEt : 0,
      topPage: normalizeAmbiencePage(d.topPage),
      pagesVisited: typeof d.pagesVisited === 'number' ? d.pagesVisited : 1,
      audioStarted: Boolean(d.audioStarted),
      muted: Boolean(d.muted),
      instantMute: Boolean(d.instantMute),
      timeToMuteSec: typeof d.timeToMuteSec === 'number' ? d.timeToMuteSec : 0,
      unmuted: Boolean(d.unmuted),
      listenSec: typeof d.listenSec === 'number' ? d.listenSec : 0,
      maxSinglePageListenSec: typeof d.maxSinglePageListenSec === 'number' ? d.maxSinglePageListenSec : 0,
      asmrDetected: Boolean(d.asmrDetected),
      deepAsmr: Boolean(d.deepAsmr),
      splashLinger: Boolean(d.splashLinger),
      tabBackgrounded: Boolean(d.tabBackgrounded),
      narrationUsed: Boolean(d.narrationUsed),
      device,
      deviceType: rawDeviceType,
      topSound: normalizeSoundChannel(d.topSound) ?? undefined,
      topPreset: normalizeAmbiencePreset(d.topPreset) ?? undefined,
      soundSec: sanitizeIncomingSoundSec(d.soundSec) ?? undefined,
    };
    if (s.audioStarted) audioStartedSessions++;
    if (s.asmrDetected) {
      asmrSessions++;
      if (!s.narrationUsed) pureAsmrSessions++;
    }
    if (s.deepAsmr) deepAsmrSessions++;
    if (s.tabBackgrounded) backgroundListeners++;
    if (s.splashLinger) splashLingers++;
    if (s.muted) {
      mutedSessions++;
      totalTimeToMuteSec += s.timeToMuteSec;
    }
    if (s.instantMute) instantMuteSessions++;
    if (s.unmuted) unmutedSessions++;
    totalListenSec += s.listenSec;
    totalMaxSinglePageSec += s.maxSinglePageListenSec;
    if (s.device === 'mobile') mobileSessions++;
    else desktopSessions++;

    // Detailed device breakdown (falls back cleanly for pre-upgrade legacy docs)
    const deviceKey = s.deviceType ?? (s.device === 'mobile' ? 'mobile-legacy' : 'desktop-legacy');
    const devEntry = deviceMap.get(deviceKey) || { sessions: 0, asmrSessions: 0, totalSec: 0 };
    devEntry.sessions += 1;
    if (s.asmrDetected) devEntry.asmrSessions += 1;
    devEntry.totalSec += s.listenSec;
    deviceMap.set(deviceKey, devEntry);

    // Sound & preset popularity + retention (backward-compatible with legacy Wind+Crickets docs)
    if (s.audioStarted) {
      if (s.soundSec) {
        for (const ch of SOUND_CHANNEL_KEYS) {
          const sec = s.soundSec[ch] || 0;
          if (sec > 0) {
            soundStats[ch].totalSec += sec;
            soundStats[ch].sessionsPlayed += 1;
            soundStats[ch].sessionListenSec += s.listenSec;
            if (s.asmrDetected) soundStats[ch].asmrSessions += 1;
          }
        }
        if (s.topSound) {
          soundStats[s.topSound].topSoundSessions += 1;
        }
      } else if (s.listenSec > 0) {
        // Legacy sessions before multi-channel mixer only played Chester Midnight (Wind + Crickets)
        soundStats.wind.totalSec += s.listenSec;
        soundStats.wind.sessionsPlayed += 1;
        soundStats.wind.topSoundSessions += 1;
        soundStats.wind.sessionListenSec += s.listenSec;
        if (s.asmrDetected) soundStats.wind.asmrSessions += 1;
        soundStats.crickets.totalSec += s.listenSec;
        soundStats.crickets.sessionsPlayed += 1;
        soundStats.crickets.sessionListenSec += s.listenSec;
        if (s.asmrDetected) soundStats.crickets.asmrSessions += 1;
      } else if (s.topSound) {
        soundStats[s.topSound].sessionsPlayed += 1;
        soundStats[s.topSound].topSoundSessions += 1;
        soundStats[s.topSound].sessionListenSec += s.listenSec;
        if (s.asmrDetected) soundStats[s.topSound].asmrSessions += 1;
      }

      const presetKey: AmbiencePresetKey = s.topPreset ?? 'chester-midnight';
      const pEntry = presetMap.get(presetKey) || {
        sessions: 0,
        totalSec: 0,
        totalMaxSinglePageSec: 0,
        asmrSessions: 0,
        deepAsmrSessions: 0,
      };
      pEntry.sessions += 1;
      pEntry.totalSec += s.listenSec;
      pEntry.totalMaxSinglePageSec += s.maxSinglePageListenSec;
      if (s.asmrDetected) pEntry.asmrSessions += 1;
      if (s.deepAsmr) pEntry.deepAsmrSessions += 1;
      presetMap.set(presetKey, pEntry);
    }

    // 7x24 Day-by-Hour ET Listener Heatmap
    const dow = parseDayOfWeek(s.day);
    if (dow !== null) {
      const hr = Math.max(0, Math.min(23, Math.floor(s.hourEt)));
      heatmapGrid[dow][hr].sessions += 1;
      heatmapGrid[dow][hr].totalSec += s.listenSec;
    }

    if (s.hourEt >= 22 || s.hourEt <= 4) timeOfDay.lateNight++;
    else if (s.hourEt >= 17) timeOfDay.evening++;
    else timeOfDay.daytime++;

    const entry = pageMap.get(s.topPage) || { sessions: 0, asmrSessions: 0, totalSec: 0 };
    entry.sessions += 1;
    if (s.asmrDetected) entry.asmrSessions += 1;
    entry.totalSec += s.listenSec;
    pageMap.set(s.topPage, entry);
  }

  function snapshot(): AmbienceSummary {
    const topPages = Array.from(pageMap.entries())
      .map(([page, v]) => ({
        page,
        sessions: v.sessions,
        asmrSessions: v.asmrSessions,
        totalMinutes: Math.round((v.totalSec / 60) * 10) / 10,
      }))
      .sort((a, b) => b.totalMinutes - a.totalMinutes || b.sessions - a.sessions);

    const deviceBreakdown: DeviceBreakdownRow[] = Array.from(deviceMap.entries())
      .map(([deviceType, v]) => ({
        deviceType,
        sessions: v.sessions,
        asmrSessions: v.asmrSessions,
        totalMinutes: Math.round((v.totalSec / 60) * 10) / 10,
      }))
      .sort((a, b) => b.sessions - a.sessions || b.totalMinutes - a.totalMinutes);

    const soundPopularity: SoundPopularityRow[] = SOUND_CHANNEL_KEYS.map((sound) => ({
      sound,
      totalMinutes: Math.round((soundStats[sound].totalSec / 60) * 10) / 10,
      sessionsPlayed: soundStats[sound].sessionsPlayed,
      topSoundSessions: soundStats[sound].topSoundSessions,
    })).sort(
      (a, b) =>
        b.totalMinutes - a.totalMinutes ||
        b.sessionsPlayed - a.sessionsPlayed ||
        b.topSoundSessions - a.topSoundSessions
    );

    const mostPopularSound =
      soundPopularity.find((s) => s.totalMinutes > 0 || s.sessionsPlayed > 0) ?? null;

    const presetPopularity: PresetPopularityRow[] = Array.from(presetMap.entries())
      .map(([preset, v]) => ({
        preset,
        sessions: v.sessions,
        totalMinutes: Math.round((v.totalSec / 60) * 10) / 10,
      }))
      .sort((a, b) => b.totalMinutes - a.totalMinutes || b.sessions - a.sessions);

    const presetRetention: PresetRetentionRow[] = Array.from(presetMap.entries())
      .map(([preset, v]) => ({
        preset,
        sessions: v.sessions,
        avgListenSec: v.sessions > 0 ? Math.round(v.totalSec / v.sessions) : 0,
        avgMaxSinglePageSec: v.sessions > 0 ? Math.round(v.totalMaxSinglePageSec / v.sessions) : 0,
        asmrSessions: v.asmrSessions,
        deepAsmrSessions: v.deepAsmrSessions,
        asmrRatePct: v.sessions > 0 ? Math.round((v.asmrSessions / v.sessions) * 1000) / 10 : 0,
        deepAsmrRatePct: v.sessions > 0 ? Math.round((v.deepAsmrSessions / v.sessions) * 1000) / 10 : 0,
        totalMinutes: Math.round((v.totalSec / 60) * 10) / 10,
      }))
      .sort(
        (a, b) =>
          b.avgListenSec - a.avgListenSec ||
          b.asmrRatePct - a.asmrRatePct ||
          b.sessions - a.sessions
      );

    const topRetentionPreset =
      presetRetention.find((p) => p.sessions > 0 && p.avgListenSec > 0) ?? null;

    const soundRetention: SoundRetentionRow[] = SOUND_CHANNEL_KEYS.map((sound) => {
      const st = soundStats[sound];
      return {
        sound,
        sessionsPlayed: st.sessionsPlayed,
        avgListenSec: st.sessionsPlayed > 0 ? Math.round(st.sessionListenSec / st.sessionsPlayed) : 0,
        asmrRatePct: st.sessionsPlayed > 0 ? Math.round((st.asmrSessions / st.sessionsPlayed) * 1000) / 10 : 0,
        totalMinutes: Math.round((st.totalSec / 60) * 10) / 10,
      };
    }).sort(
      (a, b) =>
        b.avgListenSec - a.avgListenSec ||
        b.asmrRatePct - a.asmrRatePct ||
        b.sessionsPlayed - a.sessionsPlayed
    );

    let maxSessions = 0;
    let maxMinutes = 0;
    let peakDayIndex = 0;
    let peakHourEt = 22;
    let peakSessions = 0;
    const cells: HeatmapCell[][] = heatmapGrid.map((row, dayIdx) =>
      row.map((cell, hrIdx) => {
        const mins = Math.round((cell.totalSec / 60) * 10) / 10;
        if (cell.sessions > maxSessions) maxSessions = cell.sessions;
        if (mins > maxMinutes) maxMinutes = mins;
        if (cell.sessions > peakSessions) {
          peakSessions = cell.sessions;
          peakDayIndex = dayIdx;
          peakHourEt = hrIdx;
        }
        return { sessions: cell.sessions, totalMinutes: mins };
      })
    );

    const listenerHeatmap: ListenerHeatmap = {
      cells,
      maxSessions,
      maxMinutes,
      peakDayIndex,
      peakHourEt,
      peakSessions,
      peakLabel:
        peakSessions > 0
          ? `${WEEKDAY_NAMES[peakDayIndex]} · ${formatHourLabel(peakHourEt)} ET`
          : 'No peak recorded yet',
    };

    return {
      totalSessions,
      audioStartedSessions,
      asmrSessions,
      deepAsmrSessions,
      pureAsmrSessions,
      backgroundListeners,
      splashLingers,
      mutedSessions,
      instantMuteSessions,
      unmutedSessions,
      muteRatePct: totalSessions > 0 ? Math.round((mutedSessions / totalSessions) * 1000) / 10 : 0,
      asmrRatePct:
        audioStartedSessions > 0 ? Math.round((asmrSessions / audioStartedSessions) * 1000) / 10 : 0,
      totalListenMinutes: Math.round((totalListenSec / 60) * 10) / 10,
      avgListenSeconds: audioStartedSessions > 0 ? Math.round(totalListenSec / audioStartedSessions) : 0,
      avgMaxSinglePageSeconds:
        audioStartedSessions > 0 ? Math.round(totalMaxSinglePageSec / audioStartedSessions) : 0,
      avgTimeToMuteSeconds: mutedSessions > 0 ? Math.round(totalTimeToMuteSec / mutedSessions) : null,
      mobileSessions,
      desktopSessions,
      deviceBreakdown,
      soundPopularity,
      mostPopularSound,
      presetPopularity,
      presetRetention,
      topRetentionPreset,
      soundRetention,
      listenerHeatmap,
      timeOfDay: { ...timeOfDay },
      topPages,
    };
  }
  return { add, snapshot, count: () => totalSessions };
}

export function summarizeAmbienceSessions(
  items: ReadonlyArray<Partial<AmbienceSessionPayload>>
): AmbienceSummary {
  const totals = createTotals();
  for (const item of items) {
    totals.add(item);
  }
  return totals.snapshot();
}

const PAGE_SIZE = 500; // Firestore rules cap a single admin list request.
const HOUR = 3_600_000;
const WINDOWS = { '24h': 24, '7d': 168, '30d': 720, '90d': 2160 } as const;
const CACHE_MS = 120_000;

type ReadOptions = {
  signal?: AbortSignal;
  progress?: (count: number) => void;
};

function newReport(end: number) {
  return {
    end,
    from: end,
    startedAt: Date.now(),
    totals: createTotals(),
    reports: new Map<string, AmbienceSummary>(),
  };
}

// One reader belongs to one signed-in dashboard. A refresh creates a new
// reader. A wider window requests only the older interval still missing.
// A narrower one reuses a snapshot made before crossing its lower bound.
export function createAmbienceReader() {
  let cache: ReturnType<typeof newReport> | null = null;

  return async function read(range: string, {signal, progress}: ReadOptions = {}): Promise<AmbienceSummary> {
    if (!Object.hasOwn(WINDOWS, range)) throw new Error('Unsupported listening period.');
    const check = () => {
      if (signal?.aborted) throw new DOMException('Report cancelled', 'AbortError');
    };
    check();
    const now = Date.now();
    const end = (Math.floor(now / HOUR) + 1) * HOUR;
    const from = end - WINDOWS[range as keyof typeof WINDOWS] * HOUR;
    const state = cache && cache.end === end && now - cache.startedAt < CACHE_MS
      ? cache : newReport(end);
    const previous = state.reports.get(range);
    if (previous) return previous;

    // Detach the working counts. A cancelled or failed page must not leave
    // a partial total in the cache or enable a partial export.
    cache = null;
    const periods = Object.entries(WINDOWS)
      .map(([key, hours]) => ({ key, cutoff: end - hours * HOUR }))
      .filter(p => p.cutoff < state.from && p.cutoff >= from)
      .sort((a, b) => b.cutoff - a.cutoff);
    let next = 0;
    const closePeriods = (timestamp: number) => {
      while (next < periods.length && timestamp < periods[next].cutoff) {
        state.reports.set(periods[next++].key, state.totals.snapshot());
      }
    };

    // createdAt is immutable. A full document cursor also breaks ties for
    // identical timestamps. Changes to a playing session cannot move it
    // across the cursor as they could with updatedAt.
    const base = query(collection(db, 'ambienceSessions'),
      where('createdAt', '>=', Timestamp.fromMillis(from)),
      where('createdAt', '<', Timestamp.fromMillis(state.from)),
      orderBy('createdAt', 'desc'));
    let cursor: QueryDocumentSnapshot | undefined;
    for (;;) {
      check();
      const page = await getDocsFromServer(cursor
        ? query(base, startAfter(cursor), limit(PAGE_SIZE))
        : query(base, limit(PAGE_SIZE)));
      check();
      for (const item of page.docs) {
        closePeriods(item.get('createdAt').toMillis());
        state.totals.add(item.data());
      }
      progress?.(state.totals.count());
      if (page.size < PAGE_SIZE) break;
      const last = page.docs[page.size - 1];
      if (last.id === cursor?.id) throw new Error('Listener report did not advance. Try refreshing.');
      cursor = last;
    }
    check();
    closePeriods(-Infinity);
    state.from = from;
    cache = state;
    return state.reports.get(range)!;
  };
}
