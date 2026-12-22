import {
  doc,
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
