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

export function normalizeAmbiencePage(raw: string | null | undefined): AmbiencePageKey {
  const v = (raw || '').trim().toLowerCase();
  if ((ALLOWED_AMBIENCE_PAGES as readonly string[]).includes(v)) {
    return v as AmbiencePageKey;
  }
  return 'other';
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

export function detectDeviceKind(): 'mobile' | 'desktop' {
  if (typeof window === 'undefined') return 'desktop';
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
}

export class AmbienceSessionTracker {
  private readonly sessionId: string;
  private readonly day: string;
  private readonly hourEt: number;
  private readonly device: 'mobile' | 'desktop';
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

  private static readonly MAX_WRITES_PER_SESSION = 25;
  private static readonly MIN_PERIODIC_FLUSH_MS = 60_000;

  constructor(initialPage: AmbiencePageKey) {
    this.sessionId = createAmbienceSessionId();
    const et = getEasternDateParts();
    this.day = et.day;
    this.hourEt = et.hourEt;
    this.device = detectDeviceKind();
    this.startedAtMs = Date.now();
    this.currentPage = initialPage;
    this.topPage = initialPage;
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
  public recordListeningTick(deltaSec: number, isTabHidden: boolean) {
    if (this.paused || deltaSec <= 0) return;
    // Allow up to 1 hour per throttled background-tab wake while guarding against clock jumps
    const safeDelta = Math.min(3600, Math.max(1, Math.round(deltaSec)));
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

    const hitMilestone =
      (!prevAsmr && this.asmrDetected) ||
      (!prevDeep && this.deepAsmr) ||
      (!prevSplash && this.splashLinger) ||
      (!prevBg && this.tabBackgrounded);

    void this.flush(hitMilestone);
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
      updatedAt: serverTimestamp(),
    };

    try {
      if (!this.created) {
        this.created = true;
        await setDoc(ref, {
          day: this.day,
          hourEt: this.hourEt,
          device: this.device,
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

export async function fetchAmbienceSummary(range: string): Promise<AmbienceSummary> {
  const snap = await getDocs(
    query(collection(db, 'ambienceSessions'), orderBy('updatedAt', 'desc'), limit(500))
  );
  const cutoff = getCutoffDayEt(range);

  const sessions: AmbienceSessionPayload[] = [];
  snap.forEach((docSnap) => {
    const d = docSnap.data() as Partial<AmbienceSessionPayload>;
    if (!d || typeof d.day !== 'string') return;
    if (cutoff && d.day < cutoff) return;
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
      device: d.device === 'mobile' ? 'mobile' : 'desktop',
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
    timeOfDay,
    topPages,
    recentSampleLimitHit: snap.size >= 500,
  };
}
