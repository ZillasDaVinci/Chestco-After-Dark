import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bird,
  BookmarkPlus,
  Check,
  CloudLightning,
  CloudRain,
  Eye,
  Flame,
  Moon,
  Share2,
  SlidersHorizontal,
  Timer,
  Trash2,
  Trees,
  Volume2,
  VolumeX,
  Waves,
  Wind,
  X,
} from 'lucide-react';
import {
  DEFAULT_SOUNDSCAPE_MIX,
  NightAmbienceEngine,
  SOUNDSCAPE_PRESETS,
  buildShareableSoundscapeUrl,
  matchSoundscapePresetId,
  readSharedSoundscapeFromLocation,
  type CustomSoundscapePreset,
  type SoundChannelKey,
  type SoundscapeMix,
} from '../lib/nightAmbience';
import { useNarration } from '../lib/narration';
import { AmbienceSessionTracker, normalizeAmbiencePage } from '../lib/ambienceTelemetry';
import { trackVisitor } from '../lib/visitorIntelligence';

const SESSION_KEY = 'chestco_night_ambience';
const MIX_STORAGE_KEY = 'chestco_soundscape_mix_v1';
const CUSTOM_PRESETS_KEY = 'chestco_custom_asmr_presets_v1';
const MAX_CUSTOM_PRESETS = 12;

export type SleepTimerMinutes = 15 | 30 | 45 | 60 | 90;

interface NightAmbienceContextValue {
  /** User preference (default ON unless explicitly muted). */
  ambienceOn: boolean;
  /** True only when Web Audio is genuinely running and outputting sound (honest on iOS). */
  audioUnlocked: boolean;
  mix: SoundscapeMix;
  customPresets: CustomSoundscapePreset[];
  activeCustomPresetId: string | null;
  sharedMixLabel: string | null;
  sleepMinutes: SleepTimerMinutes | null;
  sleepRemainingSec: number | null;
  mixerOpen: boolean;
  setMixerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  toggleAmbience: () => void;
  setAmbienceOn: (enabled: boolean) => void;
  updateMix: (partial: Partial<SoundscapeMix>) => void;
  applyPreset: (presetId: string) => void;
  saveCustomPreset: (label: string) => CustomSoundscapePreset | null;
  applyCustomPreset: (presetId: string) => void;
  deleteCustomPreset: (presetId: string) => void;
  getShareMixUrl: (label?: string) => string;
  dismissSharedMixLabel: () => void;
  setSleepTimer: (minutes: SleepTimerMinutes | null) => void;
  reportCurrentView: (view: string) => void;
}

const NightAmbienceContext = createContext<NightAmbienceContextValue | null>(null);

/** Defaults to ON unless the visitor explicitly muted it during this session. */
function readDefaultEnabled(): boolean {
  try {
    return window.sessionStorage.getItem(SESSION_KEY) !== 'off';
  } catch {
    return true;
  }
}

function writeSessionPref(enabled: boolean) {
  try {
    window.sessionStorage.setItem(SESSION_KEY, enabled ? 'on' : 'off');
  } catch {
    // Ignore storage access errors in private browsing
  }
}

function readStoredMix(): SoundscapeMix {
  try {
    const raw = window.localStorage.getItem(MIX_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SOUNDSCAPE_MIX };
    const parsed = JSON.parse(raw) as Partial<SoundscapeMix>;
    const pick = (v: unknown, fallback: number) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback;
    return {
      master: pick(parsed.master, DEFAULT_SOUNDSCAPE_MIX.master),
      wind: pick(parsed.wind, DEFAULT_SOUNDSCAPE_MIX.wind),
      crickets: pick(parsed.crickets, DEFAULT_SOUNDSCAPE_MIX.crickets),
      rain: pick(parsed.rain, DEFAULT_SOUNDSCAPE_MIX.rain),
      thunder: pick(parsed.thunder, DEFAULT_SOUNDSCAPE_MIX.thunder),
      fireplace: pick(parsed.fireplace, DEFAULT_SOUNDSCAPE_MIX.fireplace),
      woods: pick(parsed.woods, DEFAULT_SOUNDSCAPE_MIX.woods),
      owls: pick(parsed.owls, DEFAULT_SOUNDSCAPE_MIX.owls),
      frogs: pick(parsed.frogs, 0),
    };
  } catch {
    return { ...DEFAULT_SOUNDSCAPE_MIX };
  }
}

function writeStoredMix(mix: SoundscapeMix) {
  try {
    window.localStorage.setItem(MIX_STORAGE_KEY, JSON.stringify(mix));
  } catch {
    // Ignore storage quota / privacy errors
  }
}

function readCustomPresets(): CustomSoundscapePreset[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const pick = (v: unknown, fallback: number) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback;
    return parsed
      .filter((item): item is CustomSoundscapePreset => Boolean(item && typeof item.id === 'string' && typeof item.label === 'string' && item.mix))
      .slice(0, MAX_CUSTOM_PRESETS)
      .map((item) => ({
        id: item.id,
        label: item.label.trim().slice(0, 40) || 'Saved Mix',
        createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
        mix: {
          master: pick(item.mix.master, DEFAULT_SOUNDSCAPE_MIX.master),
          wind: pick(item.mix.wind, 0),
          crickets: pick(item.mix.crickets, 0),
          rain: pick(item.mix.rain, 0),
          thunder: pick(item.mix.thunder, 0),
          fireplace: pick(item.mix.fireplace, 0),
          woods: pick(item.mix.woods, 0),
          owls: pick(item.mix.owls, 0),
          frogs: pick(item.mix.frogs, 0),
        },
      }));
  } catch {
    return [];
  }
}

function writeCustomPresets(presets: CustomSoundscapePreset[]) {
  try {
    window.localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(presets.slice(0, MAX_CUSTOM_PRESETS)));
  } catch {
    // Ignore storage errors
  }
}

function readInitialMixAndShared(): { mix: SoundscapeMix; sharedLabel: string | null } {
  if (typeof window !== 'undefined') {
    const shared = readSharedSoundscapeFromLocation();
    if (shared) {
      writeStoredMix(shared.mix);
      return { mix: shared.mix, sharedLabel: shared.label || 'Shared ASMR Mix' };
    }
  }
  return { mix: readStoredMix(), sharedLabel: null };
}

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const NightAmbienceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [initialMixState] = useState(readInitialMixAndShared);
  const [ambienceOn, setAmbienceOnState] = useState<boolean>(readDefaultEnabled);
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(false);
  const [mix, setMixState] = useState<SoundscapeMix>(initialMixState.mix);
  const [customPresets, setCustomPresets] = useState<CustomSoundscapePreset[]>(readCustomPresets);
  const [activeCustomPresetId, setActiveCustomPresetId] = useState<string | null>(null);
  const [sharedMixLabel, setSharedMixLabel] = useState<string | null>(initialMixState.sharedLabel);
  const [sleepMinutes, setSleepMinutes] = useState<SleepTimerMinutes | null>(null);
  const [sleepEndsAt, setSleepEndsAt] = useState<number | null>(null);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);
  const [mixerOpen, setMixerOpen] = useState<boolean>(false);

  const ambienceOnRef = useRef(ambienceOn);
  const mixRef = useRef(mix);
  const engineRef = useRef<NightAmbienceEngine | null>(null);
  const trackerRef = useRef<AmbienceSessionTracker | null>(null);
  const { isPlaying: narrationPlaying } = useNarration();

  if (!trackerRef.current && typeof window !== 'undefined') {
    trackerRef.current = new AmbienceSessionTracker('splash', mixRef.current);
  }

  useEffect(() => {
    ambienceOnRef.current = ambienceOn;
  }, [ambienceOn]);

  useEffect(() => {
    mixRef.current = mix;
  }, [mix]);

  const ensureEngine = useCallback(() => {
    if (!engineRef.current) {
      engineRef.current = new NightAmbienceEngine(mixRef.current, (unlocked) => {
        setAudioUnlocked(unlocked);
        if (unlocked) {
          trackerRef.current?.recordAudioUnlocked();
        }
      });
    }
    return engineRef.current;
  }, []);

  const sampleTick = useCallback((isHiddenOverride?: boolean) => {
    const seconds = engineRef.current?.consumePlaybackSeconds() ?? 0;
    if (ambienceOnRef.current && seconds > 0) {
      const hidden = isHiddenOverride ?? (document.visibilityState === 'hidden');
      trackerRef.current?.recordListeningTick(seconds, hidden, mixRef.current);
    }
  }, []);

  const startEngine = useCallback(
    (isExplicitUnmute = false, fromUserGesture = false): boolean => {
      const engine = ensureEngine();
      engine.setMix(mixRef.current);
      const started = engine.start(fromUserGesture);
      engine.setDucked(narrationPlaying);
      ambienceOnRef.current = started;
      setAmbienceOnState(started);
      writeSessionPref(started);
      const unlocked = engine.isAudioUnlocked();
      setAudioUnlocked(unlocked);
      if (started) {
        if (isExplicitUnmute) {
          trackerRef.current?.recordUnmuted();
        } else if (unlocked) {
          trackerRef.current?.recordAudioUnlocked();
        }
      }
      return started;
    },
    [ensureEngine, narrationPlaying]
  );

  const stopEngine = useCallback((smoothSleepFade = false) => {
    sampleTick();
    if (smoothSleepFade) {
      engineRef.current?.fadeOutAndStop(6);
    } else {
      engineRef.current?.stop();
    }
    ambienceOnRef.current = false;
    setAmbienceOnState(false);
    setAudioUnlocked(false);
    writeSessionPref(false);
    setSleepMinutes(null);
    setSleepEndsAt(null);
    setSleepRemainingSec(null);
    trackerRef.current?.recordMuted();
  }, [sampleTick]);

  const setAmbienceOn = useCallback(
    (enabled: boolean) => {
      if (enabled) {
        startEngine(true, true);
      } else {
        stopEngine(false);
      }
    },
    [startEngine, stopEngine]
  );

  /**
   * Smart iOS-friendly toggle:
   * - If audio is genuinely playing, mutes it.
   * - If audio is muted OR waiting on iOS autoplay unlock, starts/unlocks it immediately on FIRST tap!
   */
  const toggleAmbience = useCallback(() => {
    if (ambienceOnRef.current && engineRef.current?.isAudioUnlocked()) {
      stopEngine(false);
    } else {
      startEngine(true, true);
    }
  }, [startEngine, stopEngine]);

  const updateMix = useCallback(
    (partial: Partial<SoundscapeMix>) => {
      sampleTick();
      const next: SoundscapeMix = { ...mixRef.current, ...partial };
      mixRef.current = next;
      setMixState(next);
      setActiveCustomPresetId(null);
      writeStoredMix(next);
      trackerRef.current?.recordSoundMix(next);

      if (!ambienceOnRef.current || !engineRef.current?.isAudioUnlocked()) {
        // Adjusting a soundscape slider inside a user gesture immediately wakes audio on iOS & desktop
        startEngine(true, true);
      } else {
        engineRef.current.setMix(next);
        engineRef.current.resume();
      }
    },
    [startEngine, sampleTick]
  );

  const applyPreset = useCallback(
    (presetId: string) => {
      const preset = SOUNDSCAPE_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      sampleTick();
      const next: SoundscapeMix = { ...mixRef.current, ...preset.mix };
      mixRef.current = next;
      setMixState(next);
      setActiveCustomPresetId(null);
      writeStoredMix(next);
      trackerRef.current?.recordSoundMix(next, preset.id);

      if (!ambienceOnRef.current || !engineRef.current?.isAudioUnlocked()) {
        startEngine(true, true);
      } else {
        engineRef.current.setMix(next);
        engineRef.current.resume();
      }
    },
    [startEngine, sampleTick]
  );

  const saveCustomPreset = useCallback((label: string): CustomSoundscapePreset | null => {
    const clean = label.trim().slice(0, 40);
    if (!clean) return null;
    const created: CustomSoundscapePreset = {
      id: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      label: clean,
      mix: { ...mixRef.current },
      createdAt: Date.now(),
    };
    setCustomPresets((prev) => {
      const filtered = prev.filter((p) => p.label.toLowerCase() !== clean.toLowerCase());
      const next = [created, ...filtered].slice(0, MAX_CUSTOM_PRESETS);
      writeCustomPresets(next);
      return next;
    });
    setActiveCustomPresetId(created.id);
    return created;
  }, []);

  const applyCustomPreset = useCallback(
    (presetId: string) => {
      const target = customPresets.find((p) => p.id === presetId);
      if (!target) return;
      sampleTick();
      const next: SoundscapeMix = { ...target.mix };
      mixRef.current = next;
      setMixState(next);
      setActiveCustomPresetId(target.id);
      writeStoredMix(next);
      trackerRef.current?.recordSoundMix(next, 'custom');

      if (!ambienceOnRef.current || !engineRef.current?.isAudioUnlocked()) {
        startEngine(true, true);
      } else {
        engineRef.current.setMix(next);
        engineRef.current.resume();
      }
    },
    [customPresets, sampleTick, startEngine]
  );

  const deleteCustomPreset = useCallback((presetId: string) => {
    setCustomPresets((prev) => {
      const next = prev.filter((p) => p.id !== presetId);
      writeCustomPresets(next);
      return next;
    });
    setActiveCustomPresetId((cur) => (cur === presetId ? null : cur));
  }, []);

  const getShareMixUrl = useCallback(
    (label?: string) => {
      const activeCustom = customPresets.find((p) => p.id === activeCustomPresetId);
      const matchedBuiltIn = SOUNDSCAPE_PRESETS.find((p) => p.id === matchSoundscapePresetId(mixRef.current));
      const resolvedLabel = label?.trim() || activeCustom?.label || matchedBuiltIn?.label || 'Custom Night Mix';
      return buildShareableSoundscapeUrl(mixRef.current, resolvedLabel);
    },
    [activeCustomPresetId, customPresets]
  );

  const dismissSharedMixLabel = useCallback(() => {
    setSharedMixLabel(null);
  }, []);

  const setSleepTimer = useCallback(
    (minutes: SleepTimerMinutes | null) => {
      if (!minutes) {
        setSleepMinutes(null);
        setSleepEndsAt(null);
        setSleepRemainingSec(null);
        return;
      }
      if (!ambienceOnRef.current || !engineRef.current?.isAudioUnlocked()) {
        startEngine(true, true);
      }
      const totalSec = minutes * 60;
      setSleepMinutes(minutes);
      setSleepEndsAt(Date.now() + totalSec * 1000);
      setSleepRemainingSec(totalSec);
    },
    [startEngine]
  );

  // Live 1-second sleep timer countdown with gentle 6-second ASMR fade-out at completion
  useEffect(() => {
    if (!sleepEndsAt) return;
    const tick = () => {
      const remaining = Math.ceil((sleepEndsAt - Date.now()) / 1000);
      if (remaining <= 0) {
        stopEngine(true);
      } else {
        setSleepRemainingSec(remaining);
      }
    };
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [sleepEndsAt, stopEngine]);

  const reportCurrentView = useCallback((view: string) => {
    sampleTick();
    const tracker = trackerRef.current;
    if (!tracker) return;
    if (view === 'admin') {
      tracker.setPaused(true);
      return;
    }
    tracker.setPaused(false);
    tracker.setPage(normalizeAmbiencePage(view));
  }, [sampleTick]);

  // Gently lower night ambience while voice narration is speaking, and mark narration usage
  useEffect(() => {
    engineRef.current?.setDucked(narrationPlaying);
    if (narrationPlaying) {
      trackerRef.current?.recordNarrationPlayed();
    }
  }, [narrationPlaying]);

  // Power ON immediately on app launch in code; on iOS Safari (which blocks sound until the first
  // screen tap), seamlessly start/unlock inside the very first touchend / click / keydown gesture.
  useEffect(() => {
    if (readDefaultEnabled()) {
      const engine = ensureEngine();
      engine.start(false);
      setAudioUnlocked(engine.isAudioUnlocked());
    }

    const unlockOnGesture = (event: Event) => {
      const target = event.target as HTMLElement | null;
      // Let explicit ambience power switches handle direct button taps cleanly
      if (target?.closest('[data-ambience-toggle="true"]')) return;
      if (!ambienceOnRef.current) return;
      const engine = ensureEngine();
      if (engine.isAudioUnlocked()) return;

      engine.start(true);
      setAudioUnlocked(engine.isAudioUnlocked());
      window.setTimeout(() => {
        const unlocked = Boolean(engineRef.current?.isAudioUnlocked());
        setAudioUnlocked(unlocked);
        if (unlocked) {
          trackerRef.current?.recordAudioUnlocked();
        }
      }, 140);
    };

    window.addEventListener('touchend', unlockOnGesture, { capture: true, passive: true });
    window.addEventListener('click', unlockOnGesture, { capture: true, passive: true });
    window.addEventListener('keydown', unlockOnGesture, { capture: true, passive: true });

    return () => {
      window.removeEventListener('touchend', unlockOnGesture, true);
      window.removeEventListener('click', unlockOnGesture, true);
      window.removeEventListener('keydown', unlockOnGesture, true);
    };
  }, [ensureEngine]);

  // Track active listening duration, single-page ASMR dwell, and background tab listening
  useEffect(() => {
    const interval = window.setInterval(() => sampleTick(), 10_000);

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        sampleTick(false);
        void trackerRef.current?.flush(true);
      } else {
        // Re-sync actual hardware AudioContext state when returning on iOS
        setAudioUnlocked(Boolean(engineRef.current?.isAudioUnlocked()));
        sampleTick(true);
        void trackerRef.current?.flush(true);
      }
    };
    const onPageHide = () => {
      sampleTick();
      void trackerRef.current?.flush(true);
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [sampleTick]);

  // Dispose cleanly only when the entire application unmounts
  useEffect(() => {
    return () => {
      void trackerRef.current?.flush(true);
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  const value = useMemo(
    () => ({
      ambienceOn,
      audioUnlocked,
      mix,
      customPresets,
      activeCustomPresetId,
      sharedMixLabel,
      sleepMinutes,
      sleepRemainingSec,
      mixerOpen,
      setMixerOpen,
      toggleAmbience,
      setAmbienceOn,
      updateMix,
      applyPreset,
      saveCustomPreset,
      applyCustomPreset,
      deleteCustomPreset,
      getShareMixUrl,
      dismissSharedMixLabel,
      setSleepTimer,
      reportCurrentView,
    }),
    [
      ambienceOn,
      audioUnlocked,
      mix,
      customPresets,
      activeCustomPresetId,
      sharedMixLabel,
      sleepMinutes,
      sleepRemainingSec,
      mixerOpen,
      toggleAmbience,
      setAmbienceOn,
      updateMix,
      applyPreset,
      saveCustomPreset,
      applyCustomPreset,
      deleteCustomPreset,
      getShareMixUrl,
      dismissSharedMixLabel,
      setSleepTimer,
      reportCurrentView,
    ]
  );

  return <NightAmbienceContext.Provider value={value}>{children}</NightAmbienceContext.Provider>;
};

export function useNightAmbience(): NightAmbienceContextValue {
  const ctx = useContext(NightAmbienceContext);
  if (!ctx) {
    throw new Error('useNightAmbience must be used inside NightAmbienceProvider');
  }
  return ctx;
}

interface FloatingAmbienceButtonProps {
  /** Whether the splash screen is currently visible (no mobile bottom bar). */
  onSplash?: boolean;
  /** Shift above the mobile composer in full-height chat/archivist views. */
  avoidMobileBottomComposer?: boolean;
  /** Respect user's reduced-motion setting. */
  reducedMotion?: boolean;
  /** Night-Vision Red-Light filter state (rendered directly above the sound icon). */
  nightVision?: boolean;
  /** Toggle handler for Night-Vision Red-Light filter. */
  onToggleNightVision?: () => void;
}

const SLEEP_OPTIONS: Array<{ label: string; value: SleepTimerMinutes | null }> = [
  { label: 'Off', value: null },
  { label: '15m', value: 15 },
  { label: '30m', value: 30 },
  { label: '45m', value: 45 },
  { label: '60m', value: 60 },
  { label: '90m', value: 90 },
];

/**
 * Persistent semi-translucent floating night ambience button + expandable Soundscape Mixer
 * & Sleep Timer popover (Wind, Crickets, Distant Rain, Thunder, Hearth, Woods, Owls & Tavern Creaks).
 */
export const FloatingAmbienceButton: React.FC<FloatingAmbienceButtonProps> = ({
  onSplash = false,
  avoidMobileBottomComposer = false,
  reducedMotion = false,
  nightVision = false,
  onToggleNightVision,
}) => {
  const {
    ambienceOn,
    audioUnlocked,
    mix,
    customPresets,
    activeCustomPresetId,
    sharedMixLabel,
    sleepMinutes,
    sleepRemainingSec,
    mixerOpen,
    setMixerOpen,
    toggleAmbience,
    updateMix,
    applyPreset,
    saveCustomPreset,
    applyCustomPreset,
    deleteCustomPreset,
    getShareMixUrl,
    dismissSharedMixLabel,
    setSleepTimer,
  } = useNightAmbience();

  const [saveFormOpen, setSaveFormOpen] = useState(false);
  const [presetNameInput, setPresetNameInput] = useState('');
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [fallbackShareUrl, setFallbackShareUrl] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);

  const handleSaveCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const saved = saveCustomPreset(presetNameInput);
    if (saved) {
      trackVisitor('eng_preset_save');
      setPresetNameInput('');
      setSaveFormOpen(false);
      setShareFeedback(`Saved "${saved.label}"`);
      window.setTimeout(() => setShareFeedback(null), 2400);
    }
  };

  const handleShareMix = async () => {
    const url = getShareMixUrl();
    trackVisitor('share_click');
    trackVisitor('eng_mix_share');
    setFallbackShareUrl(null);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'ChestCo. After Dark — Night Soundscape',
          text: 'Listen to my custom Chester County After Dark ASMR mix:',
          url,
        });
        setShareFeedback('Mix link shared');
        window.setTimeout(() => setShareFeedback(null), 2400);
        return;
      } catch {
        // User canceled or Web Share unavailable — fall through to clipboard
      }
    }
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setShareFeedback('Share link copied');
        window.setTimeout(() => setShareFeedback(null), 2400);
        return;
      }
    } catch {
      // Clipboard blocked in iframe/iOS — show selectable URL
    }
    setFallbackShareUrl(url);
  };

  // Honest playing state: never show "playing" on iOS until Web Audio is genuinely unlocked
  const isActuallyPlaying = ambienceOn && audioUnlocked;
  const isWaitingForTap = ambienceOn && !audioUnlocked;

  // Close mixer on outside click or Escape key
  useEffect(() => {
    if (!mixerOpen) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMixerOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMixerOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mixerOpen]);

  const handleMutePointerDown = () => {
    longPressFiredRef.current = false;
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
    }
    longPressTimerRef.current = window.setTimeout(() => {
      longPressFiredRef.current = true;
      setMixerOpen((prev) => !prev);
    }, 450);
  };

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleMuteClick = () => {
    if (longPressFiredRef.current) {
      longPressFiredRef.current = false;
      return;
    }
    toggleAmbience();
  };

  const isTopAnchoredOnMobile = !onSplash && avoidMobileBottomComposer;

  const positionClass = onSplash
    ? 'bottom-5 left-4 md:bottom-5 md:left-5'
    : avoidMobileBottomComposer
    ? 'top-[calc(66px+var(--header-top-pad))] left-3 md:top-auto md:bottom-5 md:left-5'
    : 'bottom-[calc(74px+env(safe-area-inset-bottom,0px))] left-3.5 md:bottom-5 md:left-5';

  const popoverPlacementClass = isTopAnchoredOnMobile
    ? 'top-full mt-2.5 left-0 md:top-auto md:mt-0 md:bottom-full md:mb-2.5'
    : 'bottom-full mb-2.5 left-0';

  const activePresetId = matchSoundscapePresetId(mix);

  const channels: Array<{
    key: SoundChannelKey;
    label: string;
    icon: React.ReactNode;
  }> = [
    { key: 'wind', label: 'Night Wind', icon: <Wind className="w-3.5 h-3.5 text-[#D8C7A3]" /> },
    { key: 'crickets', label: 'Crickets', icon: <Moon className="w-3.5 h-3.5 text-[#D8C7A3]" /> },
    { key: 'rain', label: 'Distant Rain', icon: <CloudRain className="w-3.5 h-3.5 text-[#88A8C2]" /> },
    { key: 'thunder', label: 'Distant Thunder', icon: <CloudLightning className="w-3.5 h-3.5 text-[#A7B9D9]" /> },
    { key: 'fireplace', label: 'Crackling Hearth', icon: <Flame className="w-3.5 h-3.5 text-[#D98A4E]" /> },
    { key: 'woods', label: 'Deep Woods', icon: <Trees className="w-3.5 h-3.5 text-[#84A98C]" /> },
    { key: 'owls', label: 'Owls', icon: <Bird className="w-3.5 h-3.5 text-[#D4B483]" /> },
  ];

  return (
    <div ref={containerRef} className={`fixed ${positionClass} z-[60] select-none`}>
      {/* Soundscape Mixer + Sleep Timer Popover */}
      {mixerOpen && (
        <div
          role="dialog"
          aria-label="Night Soundscape Mixer and Sleep Timer"
          data-ambience-toggle="true"
          className={`absolute ${popoverPlacementClass} w-[min(320px,calc(100vw-24px))] max-h-[min(78vh,640px)] overflow-y-auto bg-[#101216]/95 backdrop-blur-xl border border-[#C0A36A]/45 rounded-sm shadow-[0_18px_48px_rgba(0,0,0,0.85)] p-4 text-[#E5E5E5] space-y-3.5`}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#9B8050]/20">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#C0A36A]">
                Night Soundscape
              </p>
              <p className="text-xs text-[#E5E5E5]/65 mt-0.5">
                {isActuallyPlaying
                  ? 'Live procedural audio mix'
                  : isWaitingForTap
                  ? 'Tap any control to start sound'
                  : 'Muted — move any slider to resume'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMixerOpen(false)}
              aria-label="Close soundscape mixer"
              className="w-8 h-8 rounded-sm hover:bg-white/10 text-[#D8C7A3]/80 hover:text-[#E5E5E5] flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Shared Mix Loaded Notice */}
          {sharedMixLabel && (
            <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-sm bg-[#C0A36A]/15 border border-[#C0A36A]/45 text-[11px] text-[#EFE3C8]">
              <span className="truncate">Loaded shared mix: {sharedMixLabel}</span>
              <button
                type="button"
                onClick={dismissSharedMixLabel}
                aria-label="Dismiss shared mix notice"
                className="text-[#D8C7A3]/80 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Curated Presets */}
          <div className="grid grid-cols-2 gap-1.5">
            {SOUNDSCAPE_PRESETS.map((preset) => {
              const isMatch = !activeCustomPresetId && activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                  className={`px-2.5 py-1.5 text-[11px] rounded-sm border text-left transition-colors cursor-pointer whitespace-nowrap truncate ${
                    isMatch
                      ? 'bg-[#C0A36A]/20 border-[#C0A36A]/70 text-[#EFE3C8]'
                      : 'bg-[#171A21]/80 border-white/10 hover:border-[#9B8050]/45 text-[#E5E5E5]/75 hover:text-[#E5E5E5]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {/* Saved Custom ASMR Presets + Save / Share Actions */}
          <div className="space-y-2 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#9B8050]">
                My Presets ({customPresets.length}/{MAX_CUSTOM_PRESETS})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setSaveFormOpen((v) => !v);
                    setFallbackShareUrl(null);
                  }}
                  className="px-2 py-1 text-[11px] rounded-sm border border-[#9B8050]/45 bg-[#171A21] hover:border-[#C0A36A] text-[#D8C7A3] flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <BookmarkPlus className="w-3 h-3" />
                  Save Mix
                </button>
                <button
                  type="button"
                  onClick={() => void handleShareMix()}
                  className="px-2 py-1 text-[11px] rounded-sm border border-[#9B8050]/45 bg-[#171A21] hover:border-[#C0A36A] text-[#D8C7A3] flex items-center gap-1 cursor-pointer transition-colors"
                >
                  {shareFeedback === 'Share link copied' || shareFeedback === 'Mix link shared' ? (
                    <Check className="w-3 h-3 text-[#7AC79C]" />
                  ) : (
                    <Share2 className="w-3 h-3" />
                  )}
                  Share
                </button>
              </div>
            </div>

            {shareFeedback && (
              <p className="text-[11px] text-[#7AC79C] font-mono">{shareFeedback}</p>
            )}

            {fallbackShareUrl && (
              <div className="space-y-1">
                <label className="block text-[10px] text-[#D8C7A3]/80">
                  Copy this shareable mix link:
                </label>
                <input
                  type="text"
                  readOnly
                  value={fallbackShareUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full bg-[#08090B] border border-[#9B8050]/45 rounded-sm px-2 py-1 text-[11px] font-mono text-[#E5E5E5]"
                />
              </div>
            )}

            {saveFormOpen && (
              <form onSubmit={handleSaveCustom} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={presetNameInput}
                  onChange={(e) => setPresetNameInput(e.target.value)}
                  placeholder="Name this mix (e.g. Valley Fog)..."
                  maxLength={40}
                  aria-label="Custom preset name"
                  className="flex-1 min-w-0 bg-[#08090B] border border-[#9B8050]/45 rounded-sm px-2.5 py-1.5 text-xs text-[#E5E5E5] focus:outline-none focus:border-[#C0A36A]"
                />
                <button
                  type="submit"
                  disabled={!presetNameInput.trim()}
                  className="px-2.5 py-1.5 text-xs rounded-sm bg-[#8B0000] hover:bg-[#B32632] disabled:opacity-45 text-[#E5E5E5] cursor-pointer shrink-0"
                >
                  Save
                </button>
              </form>
            )}

            {customPresets.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {customPresets.map((cp) => {
                  const isActive = activeCustomPresetId === cp.id;
                  return (
                    <div
                      key={cp.id}
                      className={`inline-flex items-center rounded-sm border text-[11px] max-w-full ${
                        isActive
                          ? 'bg-[#C0A36A]/20 border-[#C0A36A]/70 text-[#EFE3C8]'
                          : 'bg-[#171A21]/80 border-white/10 text-[#E5E5E5]/80'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => applyCustomPreset(cp.id)}
                        className="px-2 py-1 truncate max-w-[165px] cursor-pointer hover:text-white"
                      >
                        {cp.label}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteCustomPreset(cp.id)}
                        aria-label={`Delete preset ${cp.label}`}
                        className="px-1.5 py-1 border-l border-white/10 text-[#E5E5E5]/50 hover:text-[#F2A6AC] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Master Volume */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#D8C7A3] flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5" />
                Master Volume
              </span>
              <span className="font-mono text-[11px] text-[#9B8050] tabular-nums">
                {Math.round(mix.master * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(mix.master * 100)}
              aria-label="Master Volume"
              onChange={(e) => updateMix({ master: Number(e.target.value) / 100 })}
              className="w-full h-1.5 accent-[#C0A36A] bg-white/10 rounded-sm cursor-pointer"
            />
          </div>

          {/* 8-Channel Soundscape Sliders */}
          <div className="space-y-2.5 pt-1 border-t border-white/10">
            {channels.map((ch) => {
              const pct = Math.round(mix[ch.key] * 100);
              return (
                <div key={ch.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#E5E5E5]/85 flex items-center gap-1.5">
                      {ch.icon}
                      {ch.label}
                    </span>
                    <span className="font-mono text-[11px] text-[#9B8050] tabular-nums">
                      {pct}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={pct}
                    aria-label={`${ch.label} level`}
                    onChange={(e) => updateMix({ [ch.key]: Number(e.target.value) / 100 })}
                    className="w-full h-1.5 accent-[#C0A36A] bg-white/10 rounded-sm cursor-pointer"
                  />
                </div>
              );
            })}

            {/* 8th channel: Frogs at Night (Chester County creek & marsh chorus) */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#E5E5E5]/85 flex items-center gap-1.5">
                  <Waves className="w-3.5 h-3.5 text-[#7AC79C]" />
                  Frogs at Night
                </span>
                <span className="font-mono text-[11px] text-[#9B8050] tabular-nums">
                  {Math.round((mix.frogs ?? 0) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round((mix.frogs ?? 0) * 100)}
                aria-label="Frogs at Night level"
                onChange={(e) => updateMix({ frogs: Number(e.target.value) / 100 })}
                className="w-full h-1.5 accent-[#C0A36A] bg-white/10 rounded-sm cursor-pointer"
              />
            </div>
          </div>

          {/* Sleep Timer */}
          <div className="pt-2.5 border-t border-white/10 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#D8C7A3] flex items-center gap-1.5 font-medium">
                <Timer className="w-3.5 h-3.5" />
                Sleep Timer
              </span>
              <span className="font-mono text-[11px] text-[#C0A36A] tabular-nums">
                {sleepRemainingSec !== null ? `Fades in ${formatCountdown(sleepRemainingSec)}` : 'Off'}
              </span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {SLEEP_OPTIONS.map((opt) => {
                const active = sleepMinutes === opt.value;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setSleepTimer(opt.value)}
                    className={`min-h-[34px] text-xs font-mono rounded-sm border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#8B0000]/80 border-[#D8C7A3]/60 text-[#EFE3C8]'
                        : 'bg-[#171A21]/80 border-white/10 hover:border-[#9B8050]/45 text-[#E5E5E5]/75'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[#E5E5E5]/50 leading-snug">
              Gently fades audio out to silence when the timer finishes.
            </p>
          </div>
        </div>
      )}

      {/* Vertical stack: Night-Vision Red-Light Eye directly above the floating Soundscape button */}
      <div className="flex flex-col items-start gap-2">
        {onToggleNightVision && (
          <button
            type="button"
            data-ambience-toggle="true"
            onClick={onToggleNightVision}
            aria-pressed={nightVision}
            aria-label={nightVision ? 'Disable Night-Vision Red-Light Mode' : 'Enable Night-Vision Red-Light Mode'}
            title={nightVision ? 'Night-Vision Red-Light: ON' : 'Night-Vision Red-Light Mode'}
            className={`w-11 h-11 rounded-full backdrop-blur-md flex items-center justify-center transition-all duration-200 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D8C7A3] ${
              nightVision
                ? 'bg-[#2A0507]/85 border border-[#FF4D4D]/80 text-[#FF5E5E] shadow-[0_6px_22px_rgba(0,0,0,0.7),0_0_18px_rgba(255,60,60,0.3)]'
                : 'bg-[#0D0F14]/70 hover:bg-[#1A150E]/90 border border-[#C0A36A]/55 hover:border-[#FF5E5E]/70 text-[#E4D5B4] hover:text-[#FF6B6B] shadow-[0_6px_20px_rgba(0,0,0,0.65)]'
            }`}
          >
            <Eye className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>
        )}

      {/* Floating Compact Dual Control (Mute/Unmute + Mixer/Timer Toggle) */}
      <div
        className={`flex items-center rounded-full backdrop-blur-md transition-all duration-200 ${
          ambienceOn
            ? 'bg-[#1A150E]/75 hover:bg-[#221B11]/90 border border-[#C0A36A]/75 opacity-85 hover:opacity-100 shadow-[0_6px_22px_rgba(0,0,0,0.65),0_0_16px_rgba(192,163,106,0.2)]'
            : 'bg-[#0D0F14]/65 hover:bg-[#151820]/85 border border-[#9B8050]/45 hover:border-[#D8C7A3]/75 opacity-75 hover:opacity-100 shadow-[0_6px_18px_rgba(0,0,0,0.55)]'
        }`}
      >
        <button
          type="button"
          data-ambience-toggle="true"
          onClick={handleMuteClick}
          onPointerDown={handleMutePointerDown}
          onPointerUp={clearLongPress}
          onPointerLeave={clearLongPress}
          onPointerCancel={clearLongPress}
          aria-pressed={ambienceOn}
          aria-label={
            ambienceOn
              ? isActuallyPlaying
                ? 'Turn off night ambience audio'
                : 'Start night ambience audio'
              : 'Turn on night ambience audio'
          }
          title={
            isActuallyPlaying
              ? 'Night ambience: Playing — tap to mute, hold to mix'
              : isWaitingForTap
              ? 'Night ambience: On — tap to start sound on mobile'
              : 'Night ambience: Off — tap to unmute, hold to mix'
          }
          className={`relative w-11 h-11 rounded-full flex items-center justify-center cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D8C7A3] ${
            ambienceOn ? 'text-[#E4D5B4]' : 'text-[#D8C7A3]/80 hover:text-[#E5E5E5]'
          }`}
        >
          {ambienceOn && !reducedMotion && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full border border-[#C0A36A]/45 animate-ping [animation-duration:2.8s]"
            />
          )}
          {ambienceOn ? (
            <Volume2 className="w-[18px] h-[18px] relative z-10" aria-hidden="true" />
          ) : (
            <VolumeX className="w-[18px] h-[18px] relative z-10" aria-hidden="true" />
          )}
        </button>

        <span aria-hidden="true" className="w-px h-5 bg-[#C0A36A]/25" />

        <button
          type="button"
          data-ambience-toggle="true"
          onClick={() => setMixerOpen((prev) => !prev)}
          aria-expanded={mixerOpen}
          aria-label="Open soundscape mixer and sleep timer"
          title="Soundscape Mixer & Sleep Timer"
          className={`h-11 rounded-r-full flex items-center justify-center gap-1.5 cursor-pointer transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D8C7A3] ${
            sleepRemainingSec !== null ? 'pl-2.5 pr-3.5' : 'w-10'
          } ${
            mixerOpen
              ? 'text-[#EFE3C8] bg-[#C0A36A]/20'
              : 'text-[#D8C7A3]/80 hover:text-[#EFE3C8]'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4 shrink-0" aria-hidden="true" />
          {sleepRemainingSec !== null && (
            <span className="font-mono text-[11px] tabular-nums text-[#E4D5B4] whitespace-nowrap">
              {formatCountdown(sleepRemainingSec)}
            </span>
          )}
        </button>
      </div>
      </div>
    </div>
  );
};
