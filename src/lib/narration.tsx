import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Headphones,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { audioUrl } from './assets';
import {
  clearNarrationResume,
  getCachedAudioManifest,
  getNarrationResumeForCase,
  getNarrationResumeForTrack,
  getOfflineAudioBlobUrl,
  saveNarrationResume,
  type NarrationResumeEntry,
} from './offlineArchive';
import { trackVisitor } from './visitorIntelligence';
import { isFieldSaverActive } from './fieldSaver';

export type NarrationVoice = 'am_michael' | 'af_heart';
export type NarrationDockMode = 'default' | 'chat';
export type NarrationSectionSlug =
  | 'overview'
  | 'history'
  | 'legend'
  | 'activity'
  | 'alternatives'
  | 'fact-vs-folklore'
  | 'timeline'
  | 'sources';

const NARRATION_SECTION_SEQUENCE: readonly NarrationSectionSlug[] = [
  'overview',
  'history',
  'legend',
  'activity',
  'alternatives',
  'fact-vs-folklore',
  'timeline',
  'sources',
];

export interface ManifestVoiceEntry {
  path: string;
  durationSec: number;
  bytes: number;
  scriptHash?: string;
  renderHash?: string;
  status: 'ready' | 'pending' | 'failed';
  error?: string;
  updatedAt?: string;
}

export interface AudioManifest {
  version: string;
  generatedAt: string | null;
  audioFormat?: {
    codec: string;
    channels: number;
    sampleRate: number;
    bitrate: string;
    loudnessTarget?: string;
    speed?: number;
  };
  stats?: {
    totalCases: number;
    totalSections: number;
    expectedRecordings: number;
    readyRecordings: number;
    pendingRecordings: number;
    failedRecordings: number;
    totalBytes: number;
    totalMB?: number;
    totalDurationSec: number;
    totalDurationMin?: number;
  };
  cases: Record<
    string,
    {
      caseNumber: string;
      title: string;
      sections: Record<
        string,
        {
          label: string;
          wordCount: number;
          estimatedDurationSec: number;
          voices: Partial<Record<NarrationVoice, ManifestVoiceEntry>>;
        }
      >;
    }
  >;
}

interface PlayOptions {
  isAutoPlay?: boolean;
  narrator?: NarrationVoice;
  caseId?: string;
  section?: NarrationSectionSlug;
  forceReload?: boolean;
  startTimeSec?: number;
  restart?: boolean;
}

type PlaybackMode = 'prerecorded' | 'fallback-kokoro' | 'fallback-device';

interface ActiveTrack {
  id: string;
  title: string;
  rawText: string;
  caseId?: string;
  section?: NarrationSectionSlug;
}

interface NarrationContextValue {
  activeId: string | null;
  activeTitle: string;
  isPlaying: boolean;
  isLoading: boolean;
  isBuffering: boolean;
  autoplayBlocked: boolean;
  error: string;
  playbackMode: PlaybackMode;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  playbackRate: number;
  voice: NarrationVoice;
  manifestLoaded: boolean;
  isOfflinePlayback: boolean;
  setVoice: (v: NarrationVoice) => void;
  setPlaybackRate: (rate: number) => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  seek: (timeSec: number) => void;
  skipBy: (deltaSec: number) => void;
  setDockMode: (mode: NarrationDockMode) => void;
  unlockAudio: () => void;
  getRecordingEntry: (
    id: string,
    narrator?: NarrationVoice,
    caseId?: string,
    section?: NarrationSectionSlug
  ) => ManifestVoiceEntry | null;
  getResumeEntry: (id: string) => NarrationResumeEntry | null;
  getCaseResumeEntry: (caseId: string) => NarrationResumeEntry | null;
  clearResumeEntry: (id: string) => void;
  playText: (id: string, title: string, text: string, options?: PlayOptions) => Promise<void>;
  retryPlayback: () => void;
  togglePause: () => void;
  stop: () => void;
  clearError: () => void;
}

const NarrationContext = createContext<NarrationContextValue | null>(null);

const STORAGE_KEYS = {
  voice: 'chestco-narrator-voice',
  speed: 'chestco-playback-speed',
  volume: 'chestco-audio-volume',
} as const;

const VOICE_OPTIONS: Array<{ id: NarrationVoice; label: string }> = [
  { id: 'am_michael', label: 'Michael' },
  { id: 'af_heart', label: 'Heart' },
];

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;

// Minimal valid 1-sample silent WAV used strictly to unlock HTML5 audio inside a user gesture (iOS Safari)
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

// --- Lazy legacy fallback (NEVER loaded for prerecorded MP3 archive tracks) ---
let legacyEnginePromise: Promise<any> | undefined;
function loadLegacyKokoroEngine() {
  const url = 'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.min.js';
  legacyEnginePromise ??= import(/* @vite-ignore */ url)
    .then(({ KokoroTTS }) =>
      KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8', device: 'wasm' })
    )
    .catch((err) => {
      legacyEnginePromise = undefined;
      throw err;
    });
  return legacyEnginePromise;
}

async function renderLegacySpeech(text: string, voice: string): Promise<string> {
  const tts = await loadLegacyKokoroEngine();
  const result = await tts.generate(text, { voice, speed: 0.96 });
  return URL.createObjectURL(result.toBlob());
}

function splitLegacySegments(text: string): string[] {
  const parts: string[] = [];
  let remaining = text;
  while (remaining.length > (parts.length ? 180 : 85)) {
    const head = remaining.slice(0, parts.length ? 180 : 85);
    const end = Math.max(head.lastIndexOf('. '), head.lastIndexOf('? '), head.lastIndexOf('! '));
    const cut = end >= 32 ? end + 1 : head.lastIndexOf(' ') > 0 ? head.lastIndexOf(' ') : head.length;
    parts.push(remaining.slice(0, cut));
    remaining = remaining.slice(cut).trimStart();
  }
  if (remaining) parts.push(remaining);
  return parts;
}

function stripMarkdownForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^---$/gm, ' ')
    .replace(/^[*•◆-]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseArchiveId(id: string): { caseId: string; section: NarrationSectionSlug } | null {
  const m = id.match(/^(cada-\d+)-(overview|history|legend|activity|alternatives|fvf-all|fact-vs-folklore|timeline|sources)$/i);
  if (!m) return null;
  const rawSec = m[2].toLowerCase();
  const section = (rawSec === 'fvf-all' ? 'fact-vs-folklore' : rawSec) as NarrationSectionSlug;
  return { caseId: m[1].toLowerCase(), section };
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function readStoredVoice(): NarrationVoice {
  try {
    const val = localStorage.getItem(STORAGE_KEYS.voice);
    if (val === 'am_michael' || val === 'af_heart') return val;
  } catch {
    // ignore storage errors
  }
  return 'am_michael';
}

function readStoredSpeed(): number {
  try {
    const num = Number(localStorage.getItem(STORAGE_KEYS.speed));
    if (SPEED_OPTIONS.includes(num as (typeof SPEED_OPTIONS)[number])) return num;
  } catch {
    // ignore storage errors
  }
  return 1;
}

function readStoredVolume(): number {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.volume);
    if (raw !== null) {
      const num = Number(raw);
      if (Number.isFinite(num) && num >= 0 && num <= 1) return num;
    }
  } catch {
    // ignore storage errors
  }
  return 1;
}

export const AudioNarrationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [manifest, setManifest] = useState<AudioManifest | null>(null);
  const [manifestLoaded, setManifestLoaded] = useState(false);

  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeTitle, setActiveTitle] = useState('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [error, setError] = useState('');
  const [playbackMode, setPlaybackMode] = useState<PlaybackMode>('prerecorded');

  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState<number>(readStoredVolume);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRateState] = useState<number>(readStoredSpeed);
  const [voice, setVoiceState] = useState<NarrationVoice>(readStoredVoice);
  const [dockMode, setDockMode] = useState<NarrationDockMode>('default');
  const [isOfflinePlayback, setIsOfflinePlayback] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUnlockedRef = useRef(false);
  const legacyCacheRef = useRef<Map<string, string>>(new Map());
  const offlineBlobUrlRef = useRef<string | null>(null);
  const lastSavedResumeSecRef = useRef<number>(-1);
  const requestIdRef = useRef(0);
  const activeTrackRef = useRef<ActiveTrack | null>(null);
  const activeIdRef = useRef<string | null>(null);
  const isPlayingRef = useRef(false);
  const isLoadingRef = useRef(false);
  const playbackModeRef = useRef<PlaybackMode>('prerecorded');
  const voiceRef = useRef<NarrationVoice>(voice);
  const playbackRateRef = useRef<number>(playbackRate);
  const volumeRef = useRef<number>(volume);
  const isMutedRef = useRef<boolean>(isMuted);
  const manifestPromiseRef = useRef<Promise<AudioManifest | null> | null>(null);
  const prebufferedUrlsRef = useRef<Set<string>>(new Set());

  const revokeOfflineBlob = useCallback(() => {
    if (offlineBlobUrlRef.current) {
      try {
        URL.revokeObjectURL(offlineBlobUrlRef.current);
      } catch {
        // ignore revoke errors
      }
      offlineBlobUrlRef.current = null;
    }
    setIsOfflinePlayback(false);
  }, []);

  const persistActiveResume = useCallback((force = false) => {
    const track = activeTrackRef.current;
    const audio = audioRef.current;
    if (!track || !audio || playbackModeRef.current !== 'prerecorded') return;
    const pos = audio.currentTime || 0;
    const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
    if (!force && Math.abs(pos - lastSavedResumeSecRef.current) < 3) return;
    lastSavedResumeSecRef.current = pos;
    saveNarrationResume({
      id: track.id,
      caseId: track.caseId,
      section: track.section,
      title: track.title,
      narrator: voiceRef.current,
      currentTime: pos,
      duration: dur,
    });
  }, []);

  useEffect(() => { activeIdRef.current = activeId; }, [activeId]);
  useEffect(() => { isPlayingRef.current = isPlaying; }, [isPlaying]);
  useEffect(() => { isLoadingRef.current = isLoading; }, [isLoading]);
  useEffect(() => { playbackModeRef.current = playbackMode; }, [playbackMode]);
  useEffect(() => { voiceRef.current = voice; }, [voice]);
  useEffect(() => {
    playbackRateRef.current = playbackRate;
    if (audioRef.current) audioRef.current.playbackRate = playbackRate;
  }, [playbackRate]);
  useEffect(() => {
    volumeRef.current = volume;
    if (audioRef.current) audioRef.current.volume = isMutedRef.current ? 0 : volume;
  }, [volume]);
  useEffect(() => {
    isMutedRef.current = isMuted;
    if (audioRef.current) audioRef.current.muted = isMuted;
  }, [isMuted]);

  const fetchManifest = useCallback(async (force = false): Promise<AudioManifest | null> => {
    if (!force && manifest) return manifest;
    if (force) {
      manifestPromiseRef.current = null;
    }
    if (!manifestPromiseRef.current) {
      manifestPromiseRef.current = fetch(audioUrl('audio/manifest.json'), { cache: 'no-cache' })
        .then(async (res) => {
          if (!res.ok) {
            throw new Error('Manifest HTTP error');
          }
          const ct = res.headers.get('content-type') || '';
          if (!ct.includes('json')) {
            throw new Error('Manifest non-JSON');
          }
          const data = (await res.json()) as AudioManifest;
          if (!data || typeof data.cases !== 'object') {
            throw new Error('Manifest malformed');
          }
          setManifest(data);
          return data;
        })
        .catch(async () => {
          const cached = await getCachedAudioManifest();
          if (cached) {
            setManifest(cached);
            return cached;
          }
          manifestPromiseRef.current = null;
          return null;
        })
        .finally(() => {
          setManifestLoaded(true);
        });
    }
    return manifestPromiseRef.current;
  }, [manifest]);

  // Load only the lightweight manifest JSON (never any MP3 files!)
  useEffect(() => {
    void fetchManifest();
  }, [fetchManifest]);

  const lookupRecording = useCallback(
    (
      sourceManifest: AudioManifest | null,
      id: string,
      narrator?: NarrationVoice,
      explicitCaseId?: string,
      explicitSection?: NarrationSectionSlug
    ): ManifestVoiceEntry | null => {
      if (!sourceManifest) return null;
      const parsed =
        explicitCaseId && explicitSection
          ? { caseId: explicitCaseId.toLowerCase(), section: explicitSection }
          : parseArchiveId(id);
      if (!parsed) return null;
      const entry =
        sourceManifest.cases?.[parsed.caseId]?.sections?.[parsed.section]?.voices?.[
          narrator ?? voiceRef.current
        ];
      if (entry && entry.status === 'ready' && entry.path) {
        return entry;
      }
      return null;
    },
    []
  );

  const getRecordingEntry = useCallback(
    (
      id: string,
      narrator?: NarrationVoice,
      caseId?: string,
      section?: NarrationSectionSlug
    ) => lookupRecording(manifest, id, narrator, caseId, section),
    [lookupRecording, manifest]
  );

  const ensureAudioElement = useCallback(() => {
    if (!audioRef.current) {
      const el = new Audio();
      el.preload = 'metadata';
      el.setAttribute('playsinline', 'true');
      el.setAttribute('webkit-playsinline', 'true');
      el.playbackRate = playbackRateRef.current;
      el.volume = volumeRef.current;
      el.muted = isMutedRef.current;
      audioRef.current = el;
    }
    return audioRef.current;
  }, []);

  const unlockAudio = useCallback(() => {
    if (typeof window === 'undefined') return;
    const audio = ensureAudioElement();
    if (audioUnlockedRef.current && isPlayingRef.current) return;

    try {
      const prevSrc = audio.src;
      const wasEmpty = !prevSrc || prevSrc === SILENT_WAV_DATA_URI || audio.paused;
      if (wasEmpty && !isPlayingRef.current) {
        audio.src = SILENT_WAV_DATA_URI;
        audio.muted = true;
        const p = audio.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            audio.pause();
            audio.currentTime = 0;
            audio.muted = isMutedRef.current;
            audioUnlockedRef.current = true;
          }).catch(() => {
            audio.muted = isMutedRef.current;
          });
        } else {
          audio.muted = isMutedRef.current;
          audioUnlockedRef.current = true;
        }
      }
    } catch {
      audio.muted = isMutedRef.current;
    }
  }, [ensureAudioElement]);

  const stop = useCallback(() => {
    persistActiveResume(true);
    requestIdRef.current += 1;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.onplaying = null;
      audioRef.current.onwaiting = null;
      audioRef.current.oncanplay = null;
      audioRef.current.ontimeupdate = null;
      audioRef.current.onloadedmetadata = null;
      audioRef.current.ondurationchange = null;
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      try {
        audioRef.current.currentTime = 0;
      } catch {
        // Ignore seek errors on unloaded media
      }
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
      audioRef.current.muted = isMutedRef.current;
    }
    revokeOfflineBlob();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    activeTrackRef.current = null;
    lastSavedResumeSecRef.current = -1;
    setIsPlaying(false);
    setIsLoading(false);
    setIsBuffering(false);
    setAutoplayBlocked(false);
    setCurrentTime(0);
    setDuration(0);
    setActiveId(null);
    setActiveTitle('');
    setPlaybackMode('prerecorded');
  }, [persistActiveResume, revokeOfflineBlob]);

  useEffect(() => {
    const onPageHide = () => persistActiveResume(true);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [persistActiveResume]);

  useEffect(() => {
    const cache = legacyCacheRef.current;
    return () => {
      persistActiveResume(true);
      requestIdRef.current += 1;
      if (audioRef.current) {
        audioRef.current.pause();
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      revokeOfflineBlob();
      cache.forEach((url) => URL.revokeObjectURL(url));
      cache.clear();
    };
  }, [persistActiveResume, revokeOfflineBlob]);

  const playDeviceFallback = useCallback(
    (id: string, title: string, text: string, myReq: number, note?: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setError('Voice playback is not supported in this browser.');
        setIsLoading(false);
        return;
      }
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = Math.min(Math.max(playbackRateRef.current * 0.94, 0.7), 1.8);
      utterance.volume = isMutedRef.current ? 0 : volumeRef.current;
      utterance.onstart = () => {
        if (requestIdRef.current !== myReq) return;
        setActiveId(id);
        setActiveTitle(title);
        setPlaybackMode('fallback-device');
        setAutoplayBlocked(false);
        setIsLoading(false);
        setIsBuffering(false);
        setIsPlaying(true);
        if (note) setError(note);
      };
      utterance.onend = () => {
        if (requestIdRef.current !== myReq) return;
        setIsPlaying(false);
      };
      utterance.onerror = () => {
        if (requestIdRef.current !== myReq) return;
        setIsPlaying(false);
        setIsLoading(false);
        setIsBuffering(false);
      };
      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        setAutoplayBlocked(true);
        setIsLoading(false);
      }
    },
    []
  );

  const playPrerecorded = useCallback(
    async (
      entry: ManifestVoiceEntry,
      myReq: number,
      startRatio?: number,
      startTimeSec?: number
    ): Promise<boolean> => {
      const audio = ensureAudioElement();
      const src = audioUrl(entry.path);

      revokeOfflineBlob();
      const cachedBlobUrl = await getOfflineAudioBlobUrl(src);
      if (requestIdRef.current !== myReq) {
        if (cachedBlobUrl) URL.revokeObjectURL(cachedBlobUrl);
        return true;
      }
      if (cachedBlobUrl) {
        offlineBlobUrlRef.current = cachedBlobUrl;
        setIsOfflinePlayback(true);
      }

      audio.onplaying = null;
      audio.onwaiting = null;
      audio.oncanplay = null;
      audio.ontimeupdate = null;
      audio.onloadedmetadata = null;
      audio.ondurationchange = null;
      audio.onended = null;
      audio.onerror = null;

      const initialPos =
        typeof startTimeSec === 'number' && startTimeSec > 0
          ? startTimeSec
          : startRatio && entry.durationSec
          ? entry.durationSec * startRatio
          : 0;

      lastSavedResumeSecRef.current = initialPos;
      setPlaybackMode('prerecorded');
      setDuration(entry.durationSec || 0);
      setCurrentTime(initialPos);
      setIsLoading(true);
      setIsBuffering(false);

      audio.preload = 'auto';
      audio.playbackRate = playbackRateRef.current;
      audio.volume = volumeRef.current;
      audio.muted = isMutedRef.current;
      audio.src = cachedBlobUrl || src;

      let errorOccurred = false;
      let appliedInitialSeek = false;

      const applyInitialSeek = () => {
        if (appliedInitialSeek) return;
        const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
        if (dur <= 0) return;
        let target = 0;
        if (typeof startTimeSec === 'number' && startTimeSec > 0 && startTimeSec < dur - 2) {
          target = startTimeSec;
        } else if (startRatio && startRatio > 0 && startRatio < 0.99) {
          target = dur * startRatio;
        }
        if (target > 0) {
          try {
            audio.currentTime = target;
            setCurrentTime(target);
            appliedInitialSeek = true;
          } catch {
            // Ignore seek on early metadata
          }
        } else {
          appliedInitialSeek = true;
        }
      };

      audio.onloadedmetadata = () => {
        if (requestIdRef.current !== myReq) return;
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          setDuration(audio.duration);
          applyInitialSeek();
        }
      };
      audio.ondurationchange = () => {
        if (requestIdRef.current !== myReq) return;
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          setDuration(audio.duration);
        }
      };
      audio.ontimeupdate = () => {
        if (requestIdRef.current !== myReq) return;
        const pos = audio.currentTime || 0;
        setCurrentTime(pos);
        persistActiveResume(false);

        // Pre-buffer the next chapter of this case file 12s before current chapter finishes
        const activeSection = activeTrackRef.current?.section;
        const activeCaseId = activeTrackRef.current?.caseId;
        if (
          !isFieldSaverActive() &&
          Number.isFinite(audio.duration) &&
          audio.duration > 14 &&
          audio.duration - pos <= 12 &&
          activeSection &&
          activeCaseId &&
          manifest
        ) {
          const curIdx = NARRATION_SECTION_SEQUENCE.indexOf(activeSection);
          const nextSlug = curIdx >= 0 ? NARRATION_SECTION_SEQUENCE[curIdx + 1] : undefined;
          const nextEntry = nextSlug
            ? manifest.cases?.[activeCaseId]?.sections?.[nextSlug]?.voices?.[voiceRef.current]
            : undefined;
          if (nextEntry && nextEntry.status === 'ready' && nextEntry.path) {
            const nextUrl = audioUrl(nextEntry.path);
            if (!prebufferedUrlsRef.current.has(nextUrl)) {
              prebufferedUrlsRef.current.add(nextUrl);
              void fetch(nextUrl, { cache: 'force-cache' }).catch(() => {
                // Ignore pre-buffer network failures
              });
            }
          }
        }
      };
      audio.onwaiting = () => {
        if (requestIdRef.current !== myReq) return;
        setIsBuffering(true);
      };
      audio.oncanplay = () => {
        if (requestIdRef.current !== myReq) return;
        setIsBuffering(false);
        applyInitialSeek();
      };
      audio.onplaying = () => {
        if (requestIdRef.current !== myReq) return;
        setIsLoading(false);
        setIsBuffering(false);
        setIsPlaying(true);
        setAutoplayBlocked(false);
        setError('');
      };
      audio.onended = () => {
        if (requestIdRef.current !== myReq) return;
        setIsPlaying(false);
        setIsBuffering(false);
        setCurrentTime(audio.duration || entry.durationSec || 0);
        trackVisitor('podcast_complete');
        if (activeTrackRef.current) {
          clearNarrationResume(activeTrackRef.current.id);
        }
      };
      audio.onerror = () => {
        if (requestIdRef.current !== myReq) return;
        errorOccurred = true;
        setIsLoading(false);
        setIsBuffering(false);
        setIsPlaying(false);
        const mediaErrCode = audio.error?.code;
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          setError('You are offline and this case audio has not been downloaded yet.');
        } else if (mediaErrCode === 2) {
          setError('Network error while loading this recording. Check your connection and tap Retry.');
        } else if (mediaErrCode === 3) {
          setError('Audio could not be decoded on this device. Tap Retry to try again.');
        } else if (mediaErrCode === 4) {
          setError('This recording is temporarily unavailable on the server. Tap Retry to try again.');
        } else {
          setError('Prerecorded audio failed to load. Tap Retry to try again.');
        }
      };

      try {
        await audio.play();
        if (requestIdRef.current !== myReq) return true;
        audioUnlockedRef.current = true;
        setIsLoading(false);
        setIsPlaying(true);
        setAutoplayBlocked(false);
        trackVisitor('podcast_start');
        return true;
      } catch (playErr) {
        if (requestIdRef.current !== myReq) return true;
        if (errorOccurred) return false;
        const errName = playErr instanceof DOMException ? playErr.name : '';
        setIsLoading(false);
        setIsPlaying(false);
        if (errName === 'NotAllowedError') {
          setAutoplayBlocked(true);
          setError('');
          return true;
        }
        if (errName === 'AbortError') {
          return true;
        }
        setError('Unable to start audio playback. Tap Retry to try again.');
        return false;
      }
    },
    [ensureAudioElement, persistActiveResume, revokeOfflineBlob]
  );

  const playLegacyStream = useCallback(
    async (
      id: string,
      title: string,
      text: string,
      narrator: NarrationVoice,
      myReq: number,
      isArchivePending: boolean
    ) => {
      const parts = splitLegacySegments(text);
      let ahead: Promise<string | undefined> | undefined;

      if (isArchivePending) {
        setError('Studio MP3 pending for this section — using temporary narrator fallback.');
      }

      const prepare = async (idx: number) => {
        if (myReq !== requestIdRef.current) return;
        const cacheKey = `${narrator}::${parts[idx]}`;
        const hit = legacyCacheRef.current.get(cacheKey);
        if (hit) return hit;
        const url = await renderLegacySpeech(parts[idx], narrator);
        if (myReq !== requestIdRef.current) {
          URL.revokeObjectURL(url);
          return;
        }
        legacyCacheRef.current.set(cacheKey, url);
        if (legacyCacheRef.current.size > 16) {
          const oldest = legacyCacheRef.current.keys().next().value;
          if (oldest) {
            URL.revokeObjectURL(legacyCacheRef.current.get(oldest)!);
            legacyCacheRef.current.delete(oldest);
          }
        }
        return url;
      };

      const playPart = async (index: number): Promise<void> => {
        if (myReq !== requestIdRef.current) return;
        setPlaybackMode('fallback-kokoro');
        setIsLoading(true);
        setIsPlaying(false);
        try {
          const pending = ahead;
          ahead = undefined;
          const blobUrl = (await pending) ?? (await prepare(index));
          if (!blobUrl || myReq !== requestIdRef.current) return;
          const audio = ensureAudioElement();
          audio.playbackRate = playbackRateRef.current;
          audio.volume = volumeRef.current;
          audio.muted = isMutedRef.current;
          audio.src = blobUrl;
          audio.ontimeupdate = () => {
            if (myReq === requestIdRef.current) setCurrentTime(audio.currentTime || 0);
          };
          audio.onloadedmetadata = () => {
            if (myReq === requestIdRef.current && Number.isFinite(audio.duration)) {
              setDuration(audio.duration);
            }
          };
          audio.onwaiting = () => {
            if (myReq === requestIdRef.current) setIsBuffering(true);
          };
          audio.oncanplay = () => {
            if (myReq === requestIdRef.current) setIsBuffering(false);
          };
          audio.onplaying = () => {
            if (myReq === requestIdRef.current && !ahead && index + 1 < parts.length) {
              ahead = prepare(index + 1).catch(() => undefined);
            }
          };
          audio.onended = () => {
            if (myReq !== requestIdRef.current) return;
            if (index + 1 < parts.length) void playPart(index + 1);
            else {
              setIsPlaying(false);
              setCurrentTime(0);
              setDuration(0);
              audio.removeAttribute('src');
            }
          };
          audio.onerror = () => {
            if (myReq !== requestIdRef.current) return;
            setError('Audio playback error.');
            setIsPlaying(false);
            setIsLoading(false);
          };

          try {
            await audio.play();
            if (myReq === requestIdRef.current) {
              audioUnlockedRef.current = true;
              setIsLoading(false);
              setIsBuffering(false);
              setIsPlaying(true);
              setAutoplayBlocked(false);
            }
          } catch (playErr) {
            const isNotAllowed =
              playErr instanceof DOMException &&
              (playErr.name === 'NotAllowedError' || playErr.name === 'AbortError');
            if (myReq === requestIdRef.current) {
              setIsLoading(false);
              setIsPlaying(false);
              if (isNotAllowed) {
                setAutoplayBlocked(true);
              } else {
                setError('Unable to start narration playback.');
              }
            }
          }
        } catch {
          if (myReq !== requestIdRef.current) return;
          playDeviceFallback(
            id,
            title,
            parts.slice(index).join(' '),
            myReq,
            isArchivePending
              ? 'Studio MP3 pending and live narrator unavailable — using device voice.'
              : 'Live narrator unavailable — using device voice.'
          );
        }
      };

      await playPart(0);
    },
    [ensureAudioElement, playDeviceFallback]
  );

  const playText = useCallback(
    async (id: string, title: string, rawText: string, options?: PlayOptions) => {
      const narrator = options?.narrator ?? voiceRef.current;
      const isAutoPlay = Boolean(options?.isAutoPlay);
      const parsed =
        options?.caseId && options?.section
          ? { caseId: options.caseId.toLowerCase(), section: options.section }
          : parseArchiveId(id);

      // Direct click on active item toggles pause/resume smoothly
      if (
        !isAutoPlay &&
        !options?.forceReload &&
        !options?.restart &&
        options?.startTimeSec === undefined &&
        activeIdRef.current === id &&
        !isLoadingRef.current &&
        !options?.narrator
      ) {
        if (playbackModeRef.current === 'fallback-device' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
          if (isPlayingRef.current) {
            window.speechSynthesis.pause();
            setIsPlaying(false);
          } else {
            window.speechSynthesis.resume();
            setIsPlaying(true);
          }
          return;
        }
        const audio = audioRef.current;
        if (audio && audio.src && audio.src !== SILENT_WAV_DATA_URI) {
          if (isPlayingRef.current) {
            audio.pause();
            setIsPlaying(false);
            persistActiveResume(true);
          } else {
            try {
              audio.muted = isMutedRef.current;
              if (audio.ended || (audio.duration > 0 && audio.currentTime >= audio.duration - 0.1)) {
                audio.currentTime = 0;
              }
              await audio.play();
              setAutoplayBlocked(false);
              setIsPlaying(true);
            } catch {
              setIsPlaying(false);
              setAutoplayBlocked(true);
            }
          }
          return;
        }
      }

      persistActiveResume(true);

      const startRatio =
        options?.narrator && activeIdRef.current === id && audioRef.current && audioRef.current.duration > 0
          ? Math.min(Math.max(audioRef.current.currentTime / audioRef.current.duration, 0), 0.98)
          : undefined;

      const savedResume =
        !options?.restart && startRatio === undefined && options?.startTimeSec === undefined
          ? getNarrationResumeForTrack(id)
          : null;
      const startTimeSec = options?.restart
        ? 0
        : options?.startTimeSec ?? savedResume?.currentTime;

      if (options?.restart) {
        clearNarrationResume(id);
      }

      if (!isAutoPlay) {
        unlockAudio();
      }

      if (audioRef.current) {
        audioRef.current.pause();
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }

      activeTrackRef.current = {
        id,
        title,
        rawText,
        caseId: parsed?.caseId,
        section: parsed?.section,
      };

      setError('');
      setAutoplayBlocked(false);
      setActiveId(id);
      setActiveTitle(title);
      setIsLoading(true);
      setIsBuffering(false);
      setIsPlaying(false);
      setCurrentTime(startTimeSec || 0);
      setDuration(0);

      const myReq = ++requestIdRef.current;

      // 1) ALWAYS prioritize prerecorded MP3 if available in manifest.json
      const loadedManifest = options?.forceReload
        ? await fetchManifest(true)
        : manifest ?? (await fetchManifest());
      if (requestIdRef.current !== myReq) return;

      const recorded = lookupRecording(loadedManifest, id, narrator, parsed?.caseId, parsed?.section);
      if (recorded) {
        await playPrerecorded(recorded, myReq, startRatio, startTimeSec);
        // Never silently download the 86 MB Kokoro WASM fallback when a ready studio MP3 fails;
        // leave the error message visible so the listener can tap Retry cleanly.
        return;
      }

      // 2) Safe fallback ONLY for dynamic chat messages or genuinely pending recordings
      const cleaned = stripMarkdownForSpeech(rawText);
      if (!cleaned) {
        setIsLoading(false);
        setError('No narration audio is available for this section yet.');
        return;
      }

      await playLegacyStream(id, title, cleaned, narrator, myReq, Boolean(parsed));
    },
    [fetchManifest, lookupRecording, manifest, playLegacyStream, playPrerecorded, unlockAudio]
  );

  const retryPlayback = useCallback(() => {
    const item = activeTrackRef.current;
    if (!item) return;
    unlockAudio();
    void playText(item.id, item.title, item.rawText, {
      narrator: voiceRef.current,
      caseId: item.caseId,
      section: item.section,
      forceReload: true,
    });
  }, [playText, unlockAudio]);

  const changeVoice = useCallback(
    (narrator: NarrationVoice) => {
      if (voiceRef.current === narrator) return;
      voiceRef.current = narrator;
      setVoiceState(narrator);
      try {
        localStorage.setItem(STORAGE_KEYS.voice, narrator);
      } catch {
        // ignore storage errors
      }
      const item = activeTrackRef.current;
      if (item && activeIdRef.current === item.id) {
        if (!isPlayingRef.current && !isLoadingRef.current) {
          // Update metadata cleanly without forcing unexpected autoplay
          const entry = lookupRecording(manifest, item.id, narrator, item.caseId, item.section);
          if (entry) {
            setDuration(entry.durationSec || 0);
          }
          return;
        }
        unlockAudio();
        void playText(item.id, item.title, item.rawText, {
          isAutoPlay: true,
          narrator,
          caseId: item.caseId,
          section: item.section,
        });
      }
    },
    [lookupRecording, manifest, playText, unlockAudio]
  );

  const setPlaybackRate = useCallback((rate: number) => {
    const valid = SPEED_OPTIONS.includes(rate as (typeof SPEED_OPTIONS)[number]) ? rate : 1;
    playbackRateRef.current = valid;
    setPlaybackRateState(valid);
    if (audioRef.current) {
      audioRef.current.playbackRate = valid;
    }
    try {
      localStorage.setItem(STORAGE_KEYS.speed, String(valid));
    } catch {
      // ignore storage errors
    }
  }, []);

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.min(Math.max(vol, 0), 1);
    volumeRef.current = clamped;
    setVolumeState(clamped);
    if (clamped > 0 && isMutedRef.current) {
      isMutedRef.current = false;
      setIsMuted(false);
    }
    if (audioRef.current) {
      audioRef.current.volume = clamped;
      audioRef.current.muted = clamped === 0;
    }
    try {
      localStorage.setItem(STORAGE_KEYS.volume, String(clamped));
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleMute = useCallback(() => {
    const next = !isMutedRef.current;
    isMutedRef.current = next;
    setIsMuted(next);
    if (audioRef.current) {
      audioRef.current.muted = next;
    }
  }, []);

  const seek = useCallback((timeSec: number) => {
    const audio = audioRef.current;
    if (!audio || playbackModeRef.current === 'fallback-device') return;
    const max = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
    if (max <= 0) return;
    const target = Math.min(Math.max(timeSec, 0), max);
    try {
      audio.currentTime = target;
      setCurrentTime(target);
    } catch {
      // Ignore seek error while loading
    }
  }, []);

  const skipBy = useCallback(
    (deltaSec: number) => {
      const audio = audioRef.current;
      if (!audio || playbackModeRef.current === 'fallback-device') return;
      seek((audio.currentTime || 0) + deltaSec);
    },
    [seek]
  );

  const togglePause = useCallback(() => {
    if (playbackModeRef.current === 'fallback-device' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      if (isPlayingRef.current) {
        window.speechSynthesis.pause();
        setIsPlaying(false);
      } else {
        window.speechSynthesis.resume();
        setIsPlaying(true);
      }
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlayingRef.current) {
      audio.pause();
      setIsPlaying(false);
      persistActiveResume(true);
    } else {
      audio.muted = isMutedRef.current;
      if (audio.ended || (audio.duration > 0 && audio.currentTime >= audio.duration - 0.1)) {
        audio.currentTime = 0;
      }
      audio
        .play()
        .then(() => {
          audioUnlockedRef.current = true;
          setAutoplayBlocked(false);
          setIsPlaying(true);
        })
        .catch(() => setIsPlaying(false));
    }
  }, [persistActiveResume]);

  const getResumeEntry = useCallback((id: string) => getNarrationResumeForTrack(id), []);
  const getCaseResumeEntry = useCallback((caseId: string) => getNarrationResumeForCase(caseId), []);
  const clearResumeEntry = useCallback((id: string) => clearNarrationResume(id), []);

  const contextValue = useMemo<NarrationContextValue>(
    () => ({
      activeId,
      activeTitle,
      isPlaying,
      isLoading,
      isBuffering,
      autoplayBlocked,
      error,
      playbackMode,
      currentTime,
      duration,
      volume,
      isMuted,
      playbackRate,
      voice,
      manifestLoaded,
      isOfflinePlayback,
      setVoice: changeVoice,
      setPlaybackRate,
      setVolume,
      toggleMute,
      seek,
      skipBy,
      setDockMode,
      unlockAudio,
      getRecordingEntry,
      getResumeEntry,
      getCaseResumeEntry,
      clearResumeEntry,
      playText,
      retryPlayback,
      togglePause,
      stop,
      clearError: () => setError(''),
    }),
    [
      activeId,
      activeTitle,
      autoplayBlocked,
      changeVoice,
      clearResumeEntry,
      currentTime,
      duration,
      error,
      getCaseResumeEntry,
      getRecordingEntry,
      getResumeEntry,
      isBuffering,
      isLoading,
      isMuted,
      isOfflinePlayback,
      isPlaying,
      manifestLoaded,
      playText,
      playbackMode,
      playbackRate,
      retryPlayback,
      seek,
      setPlaybackRate,
      setVolume,
      skipBy,
      stop,
      toggleMute,
      togglePause,
      unlockAudio,
      voice,
      volume,
    ]
  );

  // In chat mode on mobile, dock right below the sticky header so the player never covers the composer.
  const positionClass =
    dockMode === 'chat'
      ? 'top-[calc(62px+var(--header-top-pad))] md:top-auto md:bottom-5 left-3 right-3 md:left-auto md:right-5 md:w-[430px]'
      : 'bottom-[68px] md:bottom-5 left-3 right-3 md:left-auto md:right-5 md:w-[430px]';

  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const canSeek = playbackMode !== 'fallback-device' && duration > 0;

  return (
    <NarrationContext.Provider value={contextValue}>
      {children}
      {(activeId || error) && (
        <div
          role="region"
          aria-label="Audio narration player"
          className={`fixed ${positionClass} z-40 bg-[#15171B]/95 backdrop-blur-md border border-[#9B8050]/45 rounded-xl px-3.5 py-3 shadow-2xl space-y-2.5`}
        >
          {/* Top row: Track status, voice selector, close */}
          <div className="flex items-start justify-between gap-2.5">
            <div className="min-w-0 flex items-center gap-2.5">
              {isLoading || isBuffering ? (
                <Loader2 className="w-4 h-4 text-[#D8C7A3] animate-spin shrink-0" />
              ) : playbackMode === 'prerecorded' ? (
                <Headphones className={`w-4 h-4 shrink-0 ${autoplayBlocked ? 'text-[#D8C7A3]' : 'text-[#B32632]'}`} />
              ) : (
                <Volume2 className={`w-4 h-4 shrink-0 ${autoplayBlocked ? 'text-[#D8C7A3]' : 'text-[#9B8050]'}`} />
              )}
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-wider font-mono text-[#9B8050] truncate">
                  {isLoading
                    ? 'Loading audio…'
                    : isBuffering
                    ? 'Buffering…'
                    : autoplayBlocked
                    ? 'Ready — tap Play to listen'
                    : playbackMode === 'prerecorded'
                    ? `${isOfflinePlayback ? 'Offline Studio Audio' : 'Studio Audio'} · ${voice === 'am_michael' ? 'Michael' : 'Heart'}`
                    : playbackMode === 'fallback-device'
                    ? 'Fallback · Device Voice'
                    : `Fallback · ${voice === 'am_michael' ? 'Michael' : 'Heart'}`}
                </p>
                <p className="text-xs font-medium text-[#E5E5E5] truncate">
                  {activeTitle || 'Audio Narration'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <select
                aria-label="Select narration voice"
                value={voice}
                onChange={(e) => changeVoice(e.target.value as NarrationVoice)}
                className="bg-[#08090B] border border-white/15 rounded-lg px-2 py-1 text-[11px] text-[#D8C7A3] focus:outline-none focus:border-[#9B8050]/60 cursor-pointer"
              >
                {VOICE_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  stop();
                  setError('');
                }}
                aria-label="Close narration player"
                className="min-w-[28px] min-h-[28px] bg-[#08090B] hover:bg-[#1D2026] border border-white/15 text-[#D8C7A3] rounded-lg flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Seek bar & time */}
          {activeId && playbackMode !== 'fallback-device' && (
            <div className="space-y-1">
              <div className="relative flex items-center">
                <input
                  type="range"
                  min={0}
                  max={duration > 0 ? duration : 100}
                  step={0.1}
                  value={Math.min(currentTime, duration > 0 ? duration : 0)}
                  disabled={!canSeek}
                  onChange={(e) => seek(Number(e.target.value))}
                  aria-label="Seek narration position"
                  className="w-full h-1.5 rounded-full appearance-none cursor-pointer accent-[#B32632] bg-white/15 disabled:opacity-40"
                  style={{
                    background: `linear-gradient(to right, #B32632 ${progressPct}%, rgba(255,255,255,0.14) ${progressPct}%)`,
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-[#D8C7A3]/75">
                <span>{formatTime(currentTime)}</span>
                <span>{duration > 0 ? formatTime(duration) : '--:--'}</span>
              </div>
            </div>
          )}

          {/* Transport, speed & volume row */}
          {activeId && (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => skipBy(-10)}
                  disabled={!canSeek}
                  aria-label="Rewind 10 seconds"
                  title="Rewind 10s"
                  className="min-w-[32px] min-h-[32px] rounded-lg bg-[#08090B] hover:bg-[#1D2026] border border-white/10 text-[#D8C7A3] flex items-center justify-center cursor-pointer disabled:opacity-35"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={togglePause}
                  disabled={isLoading && !autoplayBlocked}
                  aria-label={isPlaying ? 'Pause narration' : 'Play narration'}
                  className={`min-h-[34px] rounded-lg flex items-center justify-center gap-1 cursor-pointer transition-colors disabled:opacity-50 ${
                    autoplayBlocked
                      ? 'px-3 bg-[#B32632] hover:bg-[#C92C3A] text-[#E5E5E5] text-[11px] font-medium whitespace-nowrap'
                      : 'min-w-[38px] bg-[#8B0000] hover:bg-[#B32632] text-[#E5E5E5]'
                  }`}
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {autoplayBlocked && <span>Play</span>}
                </button>
                <button
                  type="button"
                  onClick={() => skipBy(10)}
                  disabled={!canSeek}
                  aria-label="Forward 10 seconds"
                  title="Forward 10s"
                  className="min-w-[32px] min-h-[32px] rounded-lg bg-[#08090B] hover:bg-[#1D2026] border border-white/10 text-[#D8C7A3] flex items-center justify-center cursor-pointer disabled:opacity-35"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stop();
                    setError('');
                  }}
                  aria-label="Stop narration"
                  title="Stop"
                  className="min-w-[32px] min-h-[32px] rounded-lg bg-[#08090B] hover:bg-[#1D2026] border border-white/10 text-[#D8C7A3] flex items-center justify-center cursor-pointer"
                >
                  <Square className="w-3 h-3" />
                </button>
              </div>

              <div className="flex items-center gap-2">
                <select
                  aria-label="Playback speed"
                  value={playbackRate}
                  onChange={(e) => setPlaybackRate(Number(e.target.value))}
                  className="bg-[#08090B] border border-white/15 rounded-lg px-1.5 py-1 text-[11px] font-mono text-[#D8C7A3] focus:outline-none focus:border-[#9B8050]/60 cursor-pointer"
                >
                  {SPEED_OPTIONS.map((spd) => (
                    <option key={spd} value={spd}>
                      {spd}×
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={isMuted || volume === 0 ? 'Unmute audio' : 'Mute audio'}
                    className="min-w-[28px] min-h-[28px] rounded-lg bg-[#08090B] hover:bg-[#1D2026] border border-white/10 text-[#D8C7A3] flex items-center justify-center cursor-pointer"
                  >
                    {isMuted || volume === 0 ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => setVolume(Number(e.target.value))}
                    aria-label="Audio volume"
                    className="hidden sm:block w-16 h-1 rounded-full appearance-none cursor-pointer accent-[#9B8050] bg-white/15"
                  />
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="flex items-center justify-between gap-2.5 pt-0.5">
              <p className="text-[11px] text-[#D8C7A3]/85 leading-snug">{error}</p>
              {activeId && !isLoading && !isPlaying && (
                <button
                  type="button"
                  onClick={retryPlayback}
                  className="shrink-0 px-2.5 py-1 rounded-lg bg-[#8B0000] hover:bg-[#B32632] text-[#E5E5E5] text-[11px] font-medium cursor-pointer transition-colors"
                >
                  Retry
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </NarrationContext.Provider>
  );
};

export function useNarration() {
  const ctx = useContext(NarrationContext);
  if (!ctx) {
    throw new Error('useNarration must be used inside AudioNarrationProvider');
  }
  return ctx;
}

interface NarrateButtonProps {
  id: string;
  title: string;
  text: string;
  caseId?: string;
  section?: NarrationSectionSlug;
  label?: string;
  compact?: boolean;
  className?: string;
}

export const NarrateButton: React.FC<NarrateButtonProps> = ({
  id,
  title,
  text,
  caseId,
  section,
  label = 'Listen',
  compact = false,
  className = '',
}) => {
  const {
    activeId,
    isPlaying,
    isLoading,
    autoplayBlocked,
    playText,
    voice,
    setVoice,
    getRecordingEntry,
    getResumeEntry,
  } = useNarration();

  const recording = getRecordingEntry(id, voice, caseId, section);
  const resumeSaved = getResumeEntry(id);
  const isThis = activeId === id;
  const activePlaying = isThis && isPlaying;
  const activeLoading = isThis && isLoading;
  const activeReady = isThis && autoplayBlocked && !isPlaying && !isLoading;

  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-1.5">
      <button
        type="button"
        onClick={() => playText(id, title, text, { caseId, section })}
        disabled={activeLoading || (!recording && !text.trim())}
        aria-label={`${activePlaying ? 'Pause' : resumeSaved ? `Resume ${title} at ${formatTime(resumeSaved.currentTime)}` : 'Listen to'} ${title}${recording ? ' (prerecorded podcast audio)' : ''}`}
        title={recording ? `Prerecorded ${voice === 'am_michael' ? 'Michael' : 'Heart'} audio (${formatTime(recording.durationSec)})` : 'Listen'}
        className={`inline-flex items-center gap-1.5 rounded-lg border transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 ${
          compact ? 'px-2.5 py-1.5 text-[11px]' : 'min-h-[36px] px-3 py-1.5 text-xs font-medium'
        } ${
          activePlaying || activeLoading || activeReady
            ? 'bg-[#8B0000]/25 border-[#B32632] text-[#E5E5E5]'
            : 'bg-[#15171B] hover:bg-[#1D2026] border-white/10 hover:border-[#9B8050]/45 text-[#D8C7A3] hover:text-[#E5E5E5]'
        } ${className}`}
      >
        {activeLoading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
        ) : activePlaying ? (
          <Pause className="w-3.5 h-3.5 shrink-0" />
        ) : recording ? (
          <Headphones className="w-3.5 h-3.5 shrink-0 text-[#9B8050]" />
        ) : (
          <Volume2 className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>
          {activeLoading
            ? 'Loading...'
            : activePlaying
            ? 'Pause'
            : activeReady
            ? 'Play Audio'
            : resumeSaved
            ? `Resume ${formatTime(resumeSaved.currentTime)}`
            : label}
        </span>
        {recording && !activeLoading && !activePlaying && !resumeSaved && (
          <span className="font-mono text-[10px] text-[#9B8050] tabular-nums">
            {formatTime(recording.durationSec)}
          </span>
        )}
      </button>
      <select
        aria-label={`Narrator for ${title}`}
        title="Voice synchronized across all sections"
        className="rounded-lg border border-white/15 bg-[#15171B] px-2 py-1.5 text-xs text-[#D8C7A3] cursor-pointer"
        value={voice}
        onChange={(e) => setVoice(e.target.value as NarrationVoice)}
      >
        {VOICE_OPTIONS.map((v) => (
          <option key={v.id} value={v.id}>
            {v.label}
          </option>
        ))}
      </select>
    </span>
  );
};
