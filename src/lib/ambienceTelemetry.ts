import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  DEFAULT_SOUNDSCAPE_MIX,
  SOUND_CHANNEL_KEYS,
  matchSoundscapePresetId,
  type SoundChannelKey,
  type SoundscapeMix,
  type SoundscapePresetId,
} from './nightAmbience';

export const ALLOWED_AMBIENCE_PAGES = [
  'splash',
  'home',
  'archive',
  'case-detail',
  'map',
  'submit',
  'profile',
  'chat',
  'community',
  'archivist',
  'tiktok',
  'newspapers',
  'gallery',
  'municipalities',
  'live-cameras',
  'investigation-game',
  'podcast',
  'other',
] as const;

export type AmbiencePageKey = (typeof ALLOWED_AMBIENCE_PAGES)[number];

export const ALLOWED_DEVICE_TYPES = [
  'iphone',
  'ipad',
  'android-phone',
  'android-tablet',
  'mac',
  'windows',
  'chromebook',
  'linux',
  'other',
] as const;

export type AmbienceDeviceType = (typeof ALLOWED_DEVICE_TYPES)[number];

export const ALLOWED_AMBIENCE_PRESETS = [
  'chester-midnight',
  'thunderstorm',
  'rainy-graveyard',
  'haunted-hearth',
  'deep-woods',
  'owl-hollow',
  'custom',
] as const;

export type AmbiencePresetKey = SoundscapePresetId | 'custom';

export type SoundSecondsMap = Record<SoundChannelKey, number>;

export function emptySoundSeconds(): SoundSecondsMap {
  return {
    wind: 0,
    crickets: 0,
    rain: 0,
    thunder: 0,
    fireplace: 0,
    woods: 0,
    owls: 0,
  };
}

export function normalizeAmbiencePage(raw: string | null | undefined): AmbiencePageKey {
  const v = (raw || '').trim().toLowerCase();
  if ((ALLOWED_AMBIENCE_PAGES as readonly string[]).includes(v)) {
    return v as AmbiencePageKey;
  }
  return 'other';
}

export function normalizeDeviceType(
  raw: string | null | undefined,
  fallbackDevice: 'mobile' | 'desktop'
): AmbienceDeviceType {
  const v = (raw || '').trim().toLowerCase();
  if ((ALLOWED_DEVICE_TYPES as readonly string[]).includes(v)) {
    return v as AmbienceDeviceType;
  }
  return fallbackDevice === 'mobile' ? 'other' : 'other';
}

export function normalizeSoundChannel(raw: string | null | undefined): SoundChannelKey | null {
  const v = (raw || '').trim().toLowerCase();
  if ((SOUND_CHANNEL_KEYS as readonly string[]).includes(v)) {
    return v as SoundChannelKey;
  }
  return null;
}

export function normalizeAmbiencePreset(raw: string | null | undefined): AmbiencePresetKey | null {
  const v = (raw || '').trim().toLowerCase();
  if ((ALLOWED_AMBIENCE_PRESETS as readonly string[]).includes(v)) {
    return v as AmbiencePresetKey;
  }
  return null;
}

export function isPrivacyOptedOut(): boolean {
  if (typeof navigator === 'undefined') return true;
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  return (
    nav.globalPrivacyControl === true ||
    navigator.doNotTrack === '1' ||
    (typeof window !== 'undefined' && (window as Window & { doNotTrack?: string }).doNotTrack === '1')
  );
}

export function getEasternDateParts(now: Date = new Date()): { day: string; hourEt: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const day = `${get('year')}-${get('month')}-${get('day')}`;
  const rawHour = Number(get('hour'));
  const hourEt = Number.isInteger(rawHour) && rawHour >= 0 && rawHour <= 23 ? rawHour : 0;
  return { day, hourEt };
}

export function detectDeviceType(): AmbienceDeviceType {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent || '';
  const maxTouchPoints = typeof navigator.maxTouchPoints === 'number' ? navigator.maxTouchPoints : 0;

  if (/iPhone|iPod/i.test(ua)) return 'iphone';
  if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1)) return 'ipad';
  if (/Android/i.test(ua)) {
    return /Mobile/i.test(ua) ? 'android-phone' : 'android-tablet';
  }
  if (/CrOS/i.test(ua)) return 'chromebook';
  if (/Windows/i.test(ua)) return 'windows';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'mac';
  if (/Linux/i.test(ua)) return 'linux';
  return 'other';
}

export function detectDeviceKind(): 'mobile' | 'desktop' {
  if (typeof window === 'undefined') return 'desktop';
  const dtype = detectDeviceType();
  if (dtype === 'iphone' || dtype === 'ipad' || dtype === 'android-phone' || dtype === 'android-tablet') {
    return 'mobile';
  }
  const coarse = window.matchMedia?.('(pointer: coarse)')?.matches;
  return coarse || window.innerWidth < 768 ? 'mobile' : 'desktop';
}

export function createAmbienceSessionId(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(24);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let suffix = '';
  for (let i = 0; i < bytes.length; i++) {
    suffix += chars[bytes[i] % chars.length];
  }
  return `amb_${suffix}`;
}

export interface AmbienceSessionPayload {
  day: string;
  hourEt: number;
  topPage: AmbiencePageKey;
  pagesVisited: number;
  audioStarted: boolean;
  muted: boolean;
  instantMute: boolean;
  timeToMuteSec: number;
  unmuted: boolean;
  listenSec: number;
  maxSinglePageListenSec: number;
  asmrDetected: boolean;
  deepAsmr: boolean;
  splashLinger: boolean;
  tabBackgrounded: boolean;
  narrationUsed: boolean;
  device: 'mobile' | 'desktop';
  deviceType?: AmbienceDeviceType;
  topSound?: SoundChannelKey;
  topPreset?: AmbiencePresetKey;
  soundSec?: SoundSecondsMap;
}

function pickDominantChannelFromMix(mix: SoundscapeMix): SoundChannelKey {
  let best: SoundChannelKey = 'wind';
  let bestVal = -1;
  for (const ch of SOUND_CHANNEL_KEYS) {
    const val = mix[ch] ?? 0;
    if (val > bestVal) {
      bestVal = val;
      best = ch;
    }
  }
  return best;
}

export class AmbienceSessionTracker {
  private readonly sessionId: string;
  private readonly day: string;
  private readonly hourEt: number;
  private readonly device: 'mobile' | 'desktop';
  private readonly deviceType: AmbienceDeviceType;
  private readonly startedAtMs: number;

  private created = false;
  private writeCount = 0;
  private lastFlushMs = 0;
  private dirty = false;
  private paused = false;

  private currentPage: AmbiencePageKey = 'splash';
  private currentPageListenSec = 0;
  private topPage: AmbiencePageKey = 'splash';
  private pagesVisited = 1;
  private audioStarted = false;
  private audioFirstStartedAtMs: number | null = null;
  private muted = false;
  private instantMute = false;
  private timeToMuteSec = 0;
  private unmuted = false;
  private listenSec = 0;
  private maxSinglePageListenSec = 0;
  private asmrDetected = false;
  private deepAsmr = false;
  private splashLinger = false;
  private tabBackgrounded = false;
  private narrationUsed = false;

  private currentMix: SoundscapeMix = { ...DEFAULT_SOUNDSCAPE_MIX };
  private currentPreset: AmbiencePresetKey = 'chester-midnight';
  private soundSec: SoundSecondsMap = emptySoundSeconds();
  private soundWeightedSec: SoundSecondsMap = emptySoundSeconds();
  private presetSec: Record<AmbiencePresetKey, number> = {
    'chester-midnight': 0,
    thunderstorm: 0,
    'rainy-graveyard': 0,
    'haunted-hearth': 0,
    'deep-woods': 0,
    'owl-hollow': 0,
    custom: 0,
  };
  private topSound: SoundChannelKey = 'wind';
  private topPreset: AmbiencePresetKey = 'chester-midnight';

  private static readonly MAX_WRITES_PER_SESSION = 25;
  private static readonly MIN_PERIODIC_FLUSH_MS = 60_000;

  constructor(initialPage: AmbiencePageKey, initialMix?: SoundscapeMix) {
    this.sessionId = createAmbienceSessionId();
    const et = getEasternDateParts();
    this.day = et.day;
    this.hourEt = et.hourEt;
    this.deviceType = detectDeviceType();
    this.device = detectDeviceKind();
    this.startedAtMs = Date.now();
    this.currentPage = initialPage;
    this.topPage = initialPage;
    if (initialMix) {
      this.currentMix = { ...initialMix };
      this.currentPreset = matchSoundscapePresetId(initialMix);
      this.topPreset = this.currentPreset;
      this.topSound = pickDominantChannelFromMix(initialMix);
    }
  }

  public setPaused(paused: boolean) {
    this.paused = paused;
  }

  public setPage(nextPage: AmbiencePageKey) {
    if (this.paused || nextPage === this.currentPage) return;
    this.currentPage = nextPage;
    this.currentPageListenSec = 0;
    this.pagesVisited = Math.min(200, this.pagesVisited + 1);
    this.dirty = true;
  }

  public recordSoundMix(mix: SoundscapeMix, explicitPreset?: AmbiencePresetKey) {
    if (this.paused) return;
    const nextPreset = explicitPreset ?? matchSoundscapePresetId(mix);
    const prevPreset = this.currentPreset;
    const prevDominant = pickDominantChannelFromMix(this.currentMix);
    const nextDominant = pickDominantChannelFromMix(mix);

    this.currentMix = { ...mix };
    this.currentPreset = nextPreset;

    // If no listening ticks have accrued yet, immediately reflect the user's chosen sound/preset
    if (this.listenSec === 0) {
      this.topSound = nextDominant;
      this.topPreset = nextPreset;
    }

    if (prevPreset !== nextPreset || prevDominant !== nextDominant) {
      this.dirty = true;
    }
  }

  public recordAudioUnlocked() {
    if (this.paused) return;
    if (!this.audioStarted) {
      this.audioStarted = true;
      this.audioFirstStartedAtMs = Date.now();
      this.dirty = true;
      void this.flush(true);
    }
  }

  public recordMuted() {
    if (this.paused) return;
    const now = Date.now();
    if (!this.muted) {
      const refMs = this.audioFirstStartedAtMs ?? this.startedAtMs;
      const elapsed = Math.max(0, Math.min(86400, Math.round((now - refMs) / 1000)));
      this.muted = true;
      this.timeToMuteSec = elapsed;
      if (elapsed <= 15) {
        this.instantMute = true;
      }
      this.dirty = true;
      void this.flush(true);
    }
  }

  public recordUnmuted() {
    if (this.paused) return;
    if (this.muted && !this.unmuted) {
      this.unmuted = true;
      this.dirty = true;
    }
    if (!this.audioStarted) {
      this.audioStarted = true;
      this.audioFirstStartedAtMs = Date.now();
      this.dirty = true;
    }
    void this.flush(true);
  }

  public recordNarrationPlayed() {
    if (this.paused || this.narrationUsed) return;
    this.narrationUsed = true;
    this.dirty = true;
  }

  /**
   * Called periodically (~10s foreground, throttled in background tabs) and on visibility
   * transitions while night ambience audio is genuinely unlocked and playing.
   */
  public recordListeningTick(deltaSec: number, isTabHidden: boolean, mixSnapshot?: SoundscapeMix) {
    if (this.paused || !Number.isFinite(deltaSec) || deltaSec <= 0 || isPrivacyOptedOut()) return;
    if (mixSnapshot) {
      this.currentMix = { ...mixSnapshot };
      this.currentPreset = matchSoundscapePresetId(mixSnapshot);
    }

    // A running but silent mixer is not a listening session. Preserve sub-second
    // samples across slider adjustments and round only at the storage boundary.
    if (this.currentMix.master <= 0 || !SOUND_CHANNEL_KEYS.some(ch => this.currentMix[ch] > 0)) return;
    const safeDelta = Math.min(3600, deltaSec);
    const prevListen = this.listenSec;
    if (!this.audioStarted) {
      this.audioStarted = true;
      this.audioFirstStartedAtMs = Date.now();
    }

    const prevAsmr = this.asmrDetected;
    const prevDeep = this.deepAsmr;
    const prevSplash = this.splashLinger;
    const prevBg = this.tabBackgrounded;

    this.listenSec = Math.min(86400, this.listenSec + safeDelta);
    this.currentPageListenSec = Math.min(86400, this.currentPageListenSec + safeDelta);

    // Track per-channel active playback seconds & preset listening seconds
    if ((this.currentMix.master ?? 0) >= 0.04) {
      for (const ch of SOUND_CHANNEL_KEYS) {
        const level = this.currentMix[ch] ?? 0;
        if (level >= 0.05) {
          this.soundSec[ch] = Math.min(86400, this.soundSec[ch] + safeDelta);
          this.soundWeightedSec[ch] += safeDelta * level;
        }
      }
      this.presetSec[this.currentPreset] = Math.min(
        86400,
        (this.presetSec[this.currentPreset] || 0) + safeDelta
      );
      this.recomputeTopSoundAndPreset();
    }

    if (this.currentPageListenSec > this.maxSinglePageListenSec) {
      this.maxSinglePageListenSec = Math.min(this.listenSec, this.currentPageListenSec);
      this.topPage = this.currentPage;
    }
    if (this.currentPage === 'splash' && this.currentPageListenSec >= 45) {
      this.splashLinger = true;
    }
    if (this.maxSinglePageListenSec >= 180) {
      this.asmrDetected = true;
    }
    if (this.maxSinglePageListenSec >= 600) {
      this.deepAsmr = true;
    }
    if (isTabHidden) {
      this.tabBackgrounded = true;
    }

    this.dirty = true;

    if ((prevListen < 10 && this.listenSec >= 10) ||
        (!prevAsmr && this.asmrDetected) || (!prevDeep && this.deepAsmr)) {
      window.dispatchEvent(new CustomEvent('chestco:ambience-progress', {
        detail: { seconds: this.listenSec, pageSeconds: this.maxSinglePageListenSec },
      }));
    }

    const hitMilestone =
      (!prevAsmr && this.asmrDetected) ||
      (!prevDeep && this.deepAsmr) ||
      (!prevSplash && this.splashLinger) ||
      (!prevBg && this.tabBackgrounded);

    void this.flush(hitMilestone);
  }

  private recomputeTopSoundAndPreset() {
    let bestSound: SoundChannelKey = this.topSound;
    let bestWeighted = -1;
    for (const ch of SOUND_CHANNEL_KEYS) {
      const score = this.soundWeightedSec[ch];
      if (score > bestWeighted) {
        bestWeighted = score;
        bestSound = ch;
      }
    }
    if (bestWeighted > 0) {
      this.topSound = bestSound;
    }

    let bestPreset: AmbiencePresetKey = this.topPreset;
    let bestPresetSec = -1;
    for (const preset of ALLOWED_AMBIENCE_PRESETS) {
      const sec = this.presetSec[preset] || 0;
      if (sec > bestPresetSec) {
        bestPresetSec = sec;
        bestPreset = preset;
      }
    }
    if (bestPresetSec > 0) {
      this.topPreset = bestPreset;
    }
  }

  private buildSanitizedSoundSec(): SoundSecondsMap {
    return {
      wind: Math.max(0, Math.min(86400, Math.round(this.soundSec.wind))),
      crickets: Math.max(0, Math.min(86400, Math.round(this.soundSec.crickets))),
      rain: Math.max(0, Math.min(86400, Math.round(this.soundSec.rain))),
      thunder: Math.max(0, Math.min(86400, Math.round(this.soundSec.thunder))),
      fireplace: Math.max(0, Math.min(86400, Math.round(this.soundSec.fireplace))),
      woods: Math.max(0, Math.min(86400, Math.round(this.soundSec.woods))),
      owls: Math.max(0, Math.min(86400, Math.round(this.soundSec.owls))),
    };
  }

  public async flush(force = false): Promise<void> {
    if (this.paused || isPrivacyOptedOut()) return;
    // Skip writes if the visitor neither unlocked audio nor muted (prevents bot/crawler writes)
    if (!this.audioStarted && !this.muted) return;
    if (!this.dirty && this.created) return;
    if (this.writeCount >= AmbienceSessionTracker.MAX_WRITES_PER_SESSION) return;

    const now = Date.now();
    if (!force && this.created && now - this.lastFlushMs < AmbienceSessionTracker.MIN_PERIODIC_FLUSH_MS) {
      return;
    }

    this.lastFlushMs = now;
    this.dirty = false;
    this.writeCount += 1;

    const ref = doc(db, 'ambienceSessions', this.sessionId);
    const mutable = {
      topPage: this.topPage,
      pagesVisited: Math.max(1, Math.min(200, Math.round(this.pagesVisited))),
      audioStarted: this.audioStarted,
      muted: this.muted,
      instantMute: this.instantMute,
      timeToMuteSec: Math.max(0, Math.min(86400, Math.round(this.timeToMuteSec))),
      unmuted: this.unmuted,
      listenSec: Math.max(0, Math.min(86400, Math.round(this.listenSec))),
      maxSinglePageListenSec: Math.max(
        0,
        Math.min(86400, Math.min(Math.round(this.listenSec), Math.round(this.maxSinglePageListenSec)))
      ),
      asmrDetected: this.asmrDetected,
      deepAsmr: this.deepAsmr,
      splashLinger: this.splashLinger,
      tabBackgrounded: this.tabBackgrounded,
      narrationUsed: this.narrationUsed,
      topSound: this.topSound,
      topPreset: this.topPreset,
      soundSec: this.buildSanitizedSoundSec(),
      updatedAt: serverTimestamp(),
    };

    try {
      if (!this.created) {
        this.created = true;
        await setDoc(ref, {
          day: this.day,
          hourEt: this.hourEt,
          device: this.device,
          deviceType: this.deviceType,
          ...mutable,
          createdAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, mutable);
      }
    } catch {
      // Non-blocking telemetry: never interrupt the listener experience
    }
  }
}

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
  timeOfDay: {
    lateNight: number; // 22:00 - 04:59 ET
    evening: number; // 17:00 - 21:59 ET
    daytime: number; // 05:00 - 16:59 ET
  };
  topPages: Array<{ page: string; sessions: number; asmrSessions: number; totalMinutes: number }>;
  recentSampleLimitHit: boolean;
}

function getCutoffDayEt(range: string): string | null {
  const daysBack =
    range === 'today' || range === '24h'
      ? 1
      : range === '7d'
      ? 7
      : range === '30d'
      ? 30
      : range === '90d'
      ? 90
      : null;
  if (daysBack === null) return null;
  const d = new Date(Date.now() - (daysBack - 1) * 86_400_000);
  return getEasternDateParts(d).day;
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

export async function fetchAmbienceSummary(range: string): Promise<AmbienceSummary> {
  const snap = await getDocs(
    query(collection(db, 'ambienceSessions'), orderBy('updatedAt', 'desc'), limit(500))
  );
  // Align with the visitor report's hourly buckets. A 24h report must also
  // include the previous evening. Old rows may only have the Eastern date.
  const hours = new Map([['24h', 24], ['7d', 168], ['30d', 720], ['90d', 2160]]).get(range);
  const since = hours ? (Math.floor(Date.now() / 3_600_000) - hours + 1) * 3_600_000 : null;
  const cutoff = getCutoffDayEt(range);

  const sessions: AmbienceSessionPayload[] = [];
  snap.forEach((docSnap) => {
    const d = docSnap.data() as Partial<AmbienceSessionPayload>;
    if (!d || typeof d.day !== 'string') return;
    const created = docSnap.get('createdAt')?.toMillis?.();
    if (since !== null && Number.isFinite(created) ? created < since : cutoff && d.day < cutoff) return;
    const device: 'mobile' | 'desktop' = d.device === 'mobile' ? 'mobile' : 'desktop';
    const rawDeviceType =
      typeof d.deviceType === 'string' &&
      (ALLOWED_DEVICE_TYPES as readonly string[]).includes(d.deviceType)
        ? (d.deviceType as AmbienceDeviceType)
        : undefined;

    sessions.push({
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
    });
  });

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
    { totalSec: number; sessionsPlayed: number; topSoundSessions: number }
  > = {
    wind: { totalSec: 0, sessionsPlayed: 0, topSoundSessions: 0 },
    crickets: { totalSec: 0, sessionsPlayed: 0, topSoundSessions: 0 },
    rain: { totalSec: 0, sessionsPlayed: 0, topSoundSessions: 0 },
    thunder: { totalSec: 0, sessionsPlayed: 0, topSoundSessions: 0 },
    fireplace: { totalSec: 0, sessionsPlayed: 0, topSoundSessions: 0 },
    woods: { totalSec: 0, sessionsPlayed: 0, topSoundSessions: 0 },
    owls: { totalSec: 0, sessionsPlayed: 0, topSoundSessions: 0 },
  };
  const presetMap = new Map<AmbiencePresetKey, { sessions: number; totalSec: number }>();

  for (const s of sessions) {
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

    // Sound & preset popularity (backward-compatible with pre-mixer legacy Wind+Crickets docs)
    if (s.audioStarted) {
      if (s.soundSec) {
        for (const ch of SOUND_CHANNEL_KEYS) {
          const sec = s.soundSec[ch] || 0;
          if (sec > 0) {
            soundStats[ch].totalSec += sec;
            soundStats[ch].sessionsPlayed += 1;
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
        soundStats.crickets.totalSec += s.listenSec;
        soundStats.crickets.sessionsPlayed += 1;
      } else if (s.topSound) {
        soundStats[s.topSound].sessionsPlayed += 1;
        soundStats[s.topSound].topSoundSessions += 1;
      }

      const presetKey: AmbiencePresetKey = s.topPreset ?? 'chester-midnight';
      const pEntry = presetMap.get(presetKey) || { sessions: 0, totalSec: 0 };
      pEntry.sessions += 1;
      pEntry.totalSec += s.listenSec;
      presetMap.set(presetKey, pEntry);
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

  const totalSessions = sessions.length;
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
    timeOfDay,
    topPages,
    recentSampleLimitHit: snap.size >= 500,
  };
}
