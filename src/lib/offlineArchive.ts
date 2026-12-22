import { audioUrl, withBase } from './assets';
import type { AudioManifest, NarrationSectionSlug, NarrationVoice } from './narration';

export const OFFLINE_CASES_CACHE = 'chestco-offline-cases-v1';
export const OFFLINE_DOWNLOADS_STORAGE_KEY = 'chestco_offline_downloads_v1';
export const READING_PROGRESS_STORAGE_KEY = 'chestco_reading_progress_v1';
export const NARRATION_RESUME_STORAGE_KEY = 'chestco_narration_resume_v1';
export const OFFLINE_CHANGE_EVENT = 'chestco-offline-changed';
export const PROGRESS_CHANGE_EVENT = 'chestco-progress-changed';

export type CaseDetailTab = 'overview' | 'fact' | 'timeline' | 'sources';

export interface OfflineCaseRecord {
  caseId: string;
  caseNumber: string;
  title: string;
  municipality: string;
  downloadedAt: number;
  bytes: number;
  narrators: NarrationVoice[];
  audioCount: number;
  imageCount: number;
  urls: string[];
}

export interface OfflineDownloadProgress {
  completed: number;
  total: number;
  pct: number;
  bytes: number;
  stage: 'preparing' | 'downloading' | 'saving' | 'done';
}

export interface OfflineReadinessStatus {
  online: boolean;
  swSupported: boolean;
  swActive: boolean;
  precacheReady: boolean;
  precacheEntries: number;
  allCasesTextReady: boolean;
  totalCaseCount: number;
  downloadedCasesCount: number;
  downloadedBytes: number;
  storageUsageBytes: number | null;
  storageQuotaBytes: number | null;
  checkedAt: number;
}

export interface ReadingProgressEntry {
  caseId: string;
  caseNumber: string;
  title: string;
  municipality: string;
  tab: CaseDetailTab;
  scrollY: number;
  scrollPct: number;
  updatedAt: number;
}

export interface NarrationResumeEntry {
  id: string;
  caseId?: string;
  section?: NarrationSectionSlug;
  title: string;
  narrator: NarrationVoice;
  currentTime: number;
  duration: number;
  updatedAt: number;
}

export interface DownloadableCaseMeta {
  id: string;
  caseNumber: string;
  title: string;
  municipality: string;
  coverImage?: string;
  mediaUrls?: string[];
}

function dispatchSafeEvent(name: string) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(name));
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatPlaybackClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function getOfflineDownloadsMap(): Record<string, OfflineCaseRecord> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(OFFLINE_DOWNLOADS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, OfflineCaseRecord>;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed;
  } catch {
    return {};
  }
}

export function getOfflineDownloadsList(): OfflineCaseRecord[] {
  return Object.values(getOfflineDownloadsMap()).sort((a, b) => b.downloadedAt - a.downloadedAt);
}

export function getOfflineCaseRecord(caseId: string): OfflineCaseRecord | null {
  const map = getOfflineDownloadsMap();
  return map[caseId] ?? null;
}

function writeOfflineDownloadsMap(map: Record<string, OfflineCaseRecord>) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(OFFLINE_DOWNLOADS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota / privacy errors
  }
  dispatchSafeEvent(OFFLINE_CHANGE_EVENT);
}

function buildThumbCandidate(coverImage?: string): string | null {
  if (!coverImage) return null;
  const clean = coverImage.trim();
  if (!clean) return null;
  if (clean.includes('/src/assets/images/')) {
    return resolveImageUrl(clean.replace('/src/assets/images/', '/thumbs/'));
  }
  return null;
}

function resolveImageUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return withBase(trimmed);
}

export async function fetchAndCacheAudioManifest(): Promise<AudioManifest | null> {
  const manifestUrl = audioUrl('audio/manifest.json');
  try {
    const res = await fetch(manifestUrl, { cache: 'no-cache' });
    if (res.ok && (res.headers.get('content-type') || '').includes('json')) {
      if (typeof caches !== 'undefined') {
        try {
          const cache = await caches.open(OFFLINE_CASES_CACHE);
          await cache.put(manifestUrl, res.clone());
        } catch {
          // Ignore cache write errors
        }
      }
      return (await res.json()) as AudioManifest;
    }
  } catch {
    // Offline — fall through to cached manifest
  }
  return getCachedAudioManifest();
}

export async function getCachedAudioManifest(): Promise<AudioManifest | null> {
  if (typeof caches === 'undefined') return null;
  const manifestUrl = audioUrl('audio/manifest.json');
  try {
    const cache = await caches.open(OFFLINE_CASES_CACHE);
    const match = (await cache.match(manifestUrl)) ?? (await caches.match(manifestUrl));
    if (!match) return null;
    const data = (await match.json()) as AudioManifest;
    return data && typeof data.cases === 'object' ? data : null;
  } catch {
    return null;
  }
}

/**
 * Returns a local Blob URL from browser Cache Storage if the MP3 has been downloaded
 * for offline listening. Guarantees smooth offline audio playback on iOS Safari & PWA.
 */
export async function getOfflineAudioBlobUrl(srcUrl: string): Promise<string | null> {
  if (typeof caches === 'undefined' || typeof URL === 'undefined') return null;
  try {
    const cache = await caches.open(OFFLINE_CASES_CACHE);
    const match = (await cache.match(srcUrl)) ?? (await caches.match(srcUrl));
    if (!match || !match.ok) return null;
    const blob = await match.blob();
    if (!blob || blob.size === 0) return null;
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

/**
 * Downloads a single Chester County case file (cover photos + prerecorded studio narration MP3s)
 * into persistent browser Cache Storage for offline reading and listening.
 */
export async function downloadCaseForOffline(
  caseMeta: DownloadableCaseMeta,
  options?: {
    narrators?: NarrationVoice[];
    onProgress?: (progress: OfflineDownloadProgress) => void;
  }
): Promise<OfflineCaseRecord> {
  if (typeof caches === 'undefined') {
    throw new Error('Offline storage is not supported in this browser.');
  }

  const narrators: NarrationVoice[] =
    options?.narrators && options.narrators.length > 0 ? options.narrators : ['am_michael'];

  options?.onProgress?.({ completed: 0, total: 1, pct: 4, bytes: 0, stage: 'preparing' });

  const manifest = await fetchAndCacheAudioManifest();
  const imageUrlSet = new Set<string>();
  const audioUrlSet = new Set<string>();

  if (caseMeta.coverImage) {
    const cover = resolveImageUrl(caseMeta.coverImage);
    if (cover) imageUrlSet.add(cover);
    const thumb = buildThumbCandidate(caseMeta.coverImage);
    if (thumb) imageUrlSet.add(thumb);
  }
  if (Array.isArray(caseMeta.mediaUrls)) {
    for (const u of caseMeta.mediaUrls) {
      const resolved = resolveImageUrl(u);
      if (resolved) imageUrlSet.add(resolved);
    }
  }

  const caseEntry = manifest?.cases?.[caseMeta.id.toLowerCase()];
  if (caseEntry?.sections) {
    for (const section of Object.values(caseEntry.sections)) {
      for (const narrator of narrators) {
        const voiceEntry = section.voices?.[narrator];
        if (voiceEntry && voiceEntry.status === 'ready' && voiceEntry.path) {
          audioUrlSet.add(audioUrl(voiceEntry.path));
        }
      }
    }
  }

  const queue: Array<{ url: string; kind: 'image' | 'audio' }> = [
    ...Array.from(imageUrlSet).map((url) => ({ url, kind: 'image' as const })),
    ...Array.from(audioUrlSet).map((url) => ({ url, kind: 'audio' as const })),
  ];

  const total = Math.max(queue.length, 1);
  let completed = 0;
  let totalBytes = 0;
  let cachedImages = 0;
  let cachedAudio = 0;
  const cachedUrls: string[] = [];

  const cache = await caches.open(OFFLINE_CASES_CACHE);
  const CONCURRENCY = 3;
  let cursor = 0;

  const worker = async () => {
    while (cursor < queue.length) {
      const item = queue[cursor++];
      try {
        const res = await fetch(item.url, { mode: 'cors', credentials: 'same-origin' });
        if (res.ok) {
          const cloned = res.clone();
          const blob = await cloned.blob();
          const lenHeader = Number(res.headers.get('content-length') || 0);
          const size = blob.size || (Number.isFinite(lenHeader) ? lenHeader : 0);
          await cache.put(item.url, res);
          totalBytes += size;
          cachedUrls.push(item.url);
          if (item.kind === 'audio') cachedAudio += 1;
          else cachedImages += 1;
        }
      } catch {
        // Optional thumbnail or cross-origin asset may fail without blocking the case download
      } finally {
        completed += 1;
        options?.onProgress?.({
          completed,
          total,
          pct: Math.min(98, Math.round((completed / total) * 95) + 3),
          bytes: totalBytes,
          stage: 'downloading',
        });
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length || 1) }, worker));

  if (queue.length > 0 && cachedUrls.length === 0) {
    throw new Error('Could not download files for this case. Check your internet connection and try again.');
  }

  options?.onProgress?.({
    completed: total,
    total,
    pct: 99,
    bytes: totalBytes,
    stage: 'saving',
  });

  const record: OfflineCaseRecord = {
    caseId: caseMeta.id,
    caseNumber: caseMeta.caseNumber,
    title: caseMeta.title,
    municipality: caseMeta.municipality,
    downloadedAt: Date.now(),
    bytes: totalBytes,
    narrators,
    audioCount: cachedAudio,
    imageCount: cachedImages,
    urls: cachedUrls,
  };

  const map = getOfflineDownloadsMap();
  map[caseMeta.id] = record;
  writeOfflineDownloadsMap(map);

  options?.onProgress?.({
    completed: total,
    total,
    pct: 100,
    bytes: totalBytes,
    stage: 'done',
  });

  return record;
}

export async function removeOfflineCase(caseId: string): Promise<void> {
  const map = getOfflineDownloadsMap();
  const target = map[caseId];
  delete map[caseId];

  if (target && typeof caches !== 'undefined') {
    try {
      const remainingUrls = new Set<string>();
      for (const other of Object.values(map)) {
        for (const u of other.urls) remainingUrls.add(u);
      }
      const cache = await caches.open(OFFLINE_CASES_CACHE);
      await Promise.all(
        target.urls
          .filter((u) => !remainingUrls.has(u))
          .map((u) => cache.delete(u).catch(() => false))
      );
    } catch {
      // Ignore cache delete errors
    }
  }

  writeOfflineDownloadsMap(map);
}

export async function clearAllOfflineDownloads(): Promise<void> {
  if (typeof caches !== 'undefined') {
    try {
      await caches.delete(OFFLINE_CASES_CACHE);
    } catch {
      // Ignore cache delete errors
    }
  }
  writeOfflineDownloadsMap({});
}

export async function checkOfflineReadiness(totalCaseCount: number): Promise<OfflineReadinessStatus> {
  const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
  const swSupported = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
  let swActive = false;
  let precacheReady = false;
  let precacheEntries = 0;

  if (swSupported) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      swActive = Boolean(reg?.active || navigator.serviceWorker.controller);
    } catch {
      swActive = Boolean(navigator.serviceWorker.controller);
    }
  }

  if (typeof caches !== 'undefined') {
    try {
      const keys = await caches.keys();
      const precacheNames = keys.filter((k) => k.includes('workbox-precache') || k.includes('precache'));
      for (const name of precacheNames) {
        const c = await caches.open(name);
        const reqs = await c.keys();
        precacheEntries += reqs.length;
      }
      precacheReady = precacheEntries > 0;
    } catch {
      // Ignore cache inspection error
    }
  }

  let storageUsageBytes: number | null = null;
  let storageQuotaBytes: number | null = null;
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      storageUsageBytes = typeof est.usage === 'number' ? est.usage : null;
      storageQuotaBytes = typeof est.quota === 'number' ? est.quota : null;
    } catch {
      // Ignore estimate errors
    }
  }

  const downloads = getOfflineDownloadsList();
  const downloadedBytes = downloads.reduce((sum, item) => sum + (item.bytes || 0), 0);

  return {
    online,
    swSupported,
    swActive,
    precacheReady,
    precacheEntries,
    allCasesTextReady: swActive && precacheReady,
    totalCaseCount,
    downloadedCasesCount: downloads.length,
    downloadedBytes,
    storageUsageBytes,
    storageQuotaBytes,
    checkedAt: Date.now(),
  };
}

// ============================================================
// Continue Reading Progress Store
// ============================================================

export function getReadingProgressList(): ReadingProgressEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(READING_PROGRESS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as ReadingProgressEntry[])
      .filter((e) => e && typeof e.caseId === 'string' && typeof e.title === 'string')
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export function getReadingProgressForCase(caseId: string): ReadingProgressEntry | null {
  return getReadingProgressList().find((e) => e.caseId === caseId) ?? null;
}

export function saveReadingProgress(entry: Omit<ReadingProgressEntry, 'updatedAt'>): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = getReadingProgressList().filter((e) => e.caseId !== entry.caseId);
    const next: ReadingProgressEntry[] = [
      {
        ...entry,
        scrollY: Math.max(0, Math.round(entry.scrollY)),
        scrollPct: Math.max(0, Math.min(100, Math.round(entry.scrollPct))),
        updatedAt: Date.now(),
      },
      ...existing,
    ].slice(0, 24);
    window.localStorage.setItem(READING_PROGRESS_STORAGE_KEY, JSON.stringify(next));
    dispatchSafeEvent(PROGRESS_CHANGE_EVENT);
  } catch {
    // Ignore storage errors
  }
}

export function clearReadingProgress(caseId?: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (!caseId) {
      window.localStorage.removeItem(READING_PROGRESS_STORAGE_KEY);
    } else {
      const next = getReadingProgressList().filter((e) => e.caseId !== caseId);
      window.localStorage.setItem(READING_PROGRESS_STORAGE_KEY, JSON.stringify(next));
    }
    dispatchSafeEvent(PROGRESS_CHANGE_EVENT);
  } catch {
    // Ignore storage errors
  }
}

// ============================================================
// Resume Listening Progress Store
// ============================================================

export function getNarrationResumeList(): NarrationResumeEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(NARRATION_RESUME_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as NarrationResumeEntry[])
      .filter(
        (e) =>
          e &&
          typeof e.id === 'string' &&
          typeof e.currentTime === 'number' &&
          e.currentTime >= 4
      )
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export function getNarrationResumeForTrack(id: string): NarrationResumeEntry | null {
  return getNarrationResumeList().find((e) => e.id === id) ?? null;
}

export function getNarrationResumeForCase(caseId: string): NarrationResumeEntry | null {
  const lower = caseId.toLowerCase();
  return getNarrationResumeList().find((e) => e.caseId?.toLowerCase() === lower) ?? null;
}

export function saveNarrationResume(entry: Omit<NarrationResumeEntry, 'updatedAt'>): void {
  if (typeof window === 'undefined') return;
  // Don't store trivial start (<4s) or completed tracks (>=96%)
  if (!Number.isFinite(entry.currentTime) || entry.currentTime < 4) return;
  if (entry.duration > 0 && entry.currentTime / entry.duration >= 0.96) {
    clearNarrationResume(entry.id);
    return;
  }
  try {
    const existing = getNarrationResumeList().filter((e) => e.id !== entry.id);
    const next: NarrationResumeEntry[] = [
      {
        ...entry,
        currentTime: Math.floor(entry.currentTime),
        duration: Math.max(0, Math.floor(entry.duration)),
        updatedAt: Date.now(),
      },
      ...existing,
    ].slice(0, 24);
    window.localStorage.setItem(NARRATION_RESUME_STORAGE_KEY, JSON.stringify(next));
    dispatchSafeEvent(PROGRESS_CHANGE_EVENT);
  } catch {
    // Ignore storage errors
  }
}

export function clearNarrationResume(id?: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (!id) {
      window.localStorage.removeItem(NARRATION_RESUME_STORAGE_KEY);
    } else {
      const next = getNarrationResumeList().filter((e) => e.id !== id);
      window.localStorage.setItem(NARRATION_RESUME_STORAGE_KEY, JSON.stringify(next));
    }
    dispatchSafeEvent(PROGRESS_CHANGE_EVENT);
  } catch {
    // Ignore storage errors
  }
}
