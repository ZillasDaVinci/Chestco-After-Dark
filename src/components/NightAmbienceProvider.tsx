import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bird,
  CloudLightning,
  CloudRain,
  Flame,
  Moon,
  SlidersHorizontal,
  Timer,
  Trees,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import {
  DEFAULT_SOUNDSCAPE_MIX,
  NightAmbienceEngine,
  SOUNDSCAPE_PRESETS,
  matchSoundscapePresetId,
  type SoundChannelKey,
  type SoundscapeMix,
} from '../lib/nightAmbience';
import { useNarration } from '../lib/narration';
import { AmbienceSessionTracker, normalizeAmbiencePage } from '../lib/ambienceTelemetry';

const SESSION_KEY = 'chestco_night_ambience';
const MIX_STORAGE_KEY = 'chestco_soundscape_mix_v1';

export type SleepTimerMinutes = 15 | 30 | 60;

interface NightAmbienceContextValue {
  /** User preference (default ON unless explicitly muted). */
  ambienceOn: boolean;
  /** True only when Web Audio is genuinely running and outputting sound (honest on iOS). */
  audioUnlocked: boolean;
  mix: SoundscapeMix;
  sleepMinutes: SleepTimerMinutes | null;
  sleepRemainingSec: number | null;
  toggleAmbience: () => void;
  setAmbienceOn: (enabled: boolean) => void;
  updateMix: (partial: Partial<SoundscapeMix>) => void;
  applyPreset: (presetId: string) => void;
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

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const NightAmbienceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ambienceOn, setAmbienceOnState] = useState<boolean>(readDefaultEnabled);
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(false);
  const [mix, setMixState] = useState<SoundscapeMix>(readStoredMix);
  const [sleepMinutes, setSleepMinutes] = useState<SleepTimerMinutes | null>(null);
  const [sleepEndsAt, setSleepEndsAt] = useState<number | null>(null);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);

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

  // Default ON: attempt immediate playback on load, and unlock reliably on the very first
  // iOS-blessed user gesture (touchstart / touchend / click / keydown) whenever blocked or interrupted.
  useEffect(() => {
    if (readDefaultEnabled()) {
      const engine = ensureEngine();
      engine.start(false);
      setAudioUnlocked(engine.isAudioUnlocked());
    }

    const unlockOnGesture = (event: Event) => {
      const target = event.target as HTMLElement | null;
      // Let the floating button's own click handler handle direct button taps cleanly
      if (target?.closest('[data-ambience-toggle="true"]')) return;
      if (!ambienceOnRef.current) return;
      const engine = ensureEngine();
      if (engine.isAudioUnlocked()) return;

      engine.resume();
      setAudioUnlocked(engine.isAudioUnlocked());
      window.setTimeout(() => {
        const unlocked = Boolean(engineRef.current?.isAudioUnlocked());
        setAudioUnlocked(unlocked);
        if (unlocked) {
          trackerRef.current?.recordAudioUnlocked();
        }
      }, 140);
    };

    // Keep lightweight capture listeners active so iOS autoplay blocks and interruptions
    // (locking screen, switching apps) seamlessly unlock on the very first touch.
    window.addEventListener('touchstart', unlockOnGesture, { capture: true, passive: true });
    window.addEventListener('touchend', unlockOnGesture, { capture: true, passive: true });
    window.addEventListener('click', unlockOnGesture, { capture: true, passive: true });
    window.addEventListener('keydown', unlockOnGesture, { capture: true, passive: true });

    return () => {
      window.removeEventListener('touchstart', unlockOnGesture, true);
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
      sleepMinutes,
      sleepRemainingSec,
      toggleAmbience,
      setAmbienceOn,
      updateMix,
      applyPreset,
      setSleepTimer,
      reportCurrentView,
    }),
    [
      ambienceOn,
      audioUnlocked,
      mix,
      sleepMinutes,
      sleepRemainingSec,
      toggleAmbience,
      setAmbienceOn,
      updateMix,
      applyPreset,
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
}

const SLEEP_OPTIONS: Array<{ label: string; value: SleepTimerMinutes | null }> = [
  { label: 'Off', value: null },
  { label: '15m', value: 15 },
  { label: '30m', value: 30 },
  { label: '60m', value: 60 },
];

/**
 * Persistent semi-translucent floating night ambience button + expandable Soundscape Mixer
 * & Sleep Timer popover (Wind, Crickets, Distant Rain, Crackling Fireplace).
 */
export const FloatingAmbienceButton: React.FC<FloatingAmbienceButtonProps> = ({
  onSplash = false,
  avoidMobileBottomComposer = false,
  reducedMotion = false,
}) => {
  const {
    ambienceOn,
    audioUnlocked,
    mix,
    sleepMinutes,
    sleepRemainingSec,
    toggleAmbience,
    updateMix,
    applyPreset,
    setSleepTimer,
  } = useNightAmbience();

  const [mixerOpen, setMixerOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);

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

          {/* Curated Presets */}
          <div className="grid grid-cols-2 gap-1.5">
            {SOUNDSCAPE_PRESETS.map((preset) => {
              const isMatch = activePresetId === preset.id;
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

          {/* 7-Channel Soundscape Sliders */}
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
            <div className="grid grid-cols-4 gap-1.5">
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
  );
};
