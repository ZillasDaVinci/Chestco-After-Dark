import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { NightAmbienceEngine } from '../lib/nightAmbience';
import { useNarration } from '../lib/narration';

const SESSION_KEY = 'chestco_night_ambience';

interface NightAmbienceContextValue {
  ambienceOn: boolean;
  toggleAmbience: () => void;
  setAmbienceOn: (enabled: boolean) => void;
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

export const NightAmbienceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ambienceOn, setAmbienceOnState] = useState<boolean>(readDefaultEnabled);
  const ambienceOnRef = useRef(ambienceOn);
  const engineRef = useRef<NightAmbienceEngine | null>(null);
  const { isPlaying: narrationPlaying } = useNarration();

  useEffect(() => {
    ambienceOnRef.current = ambienceOn;
  }, [ambienceOn]);

  const startEngine = useCallback((): boolean => {
    if (!engineRef.current) {
      engineRef.current = new NightAmbienceEngine();
    }
    const started = engineRef.current.start();
    engineRef.current.setDucked(narrationPlaying);
    ambienceOnRef.current = started;
    setAmbienceOnState(started);
    writeSessionPref(started);
    return started;
  }, [narrationPlaying]);

  const stopEngine = useCallback(() => {
    engineRef.current?.stop();
    ambienceOnRef.current = false;
    setAmbienceOnState(false);
    writeSessionPref(false);
  }, []);

  const setAmbienceOn = useCallback(
    (enabled: boolean) => {
      if (enabled) {
        startEngine();
      } else {
        stopEngine();
      }
    },
    [startEngine, stopEngine]
  );

  const toggleAmbience = useCallback(() => {
    if (ambienceOnRef.current) {
      stopEngine();
    } else {
      startEngine();
    }
  }, [startEngine, stopEngine]);

  // Gently lower night ambience while voice narration is speaking
  useEffect(() => {
    engineRef.current?.setDucked(narrationPlaying);
  }, [narrationPlaying]);

  // Default ON: attempt immediate playback on load, and unlock seamlessly on the first
  // user interaction if the browser's autoplay policy suspends Web Audio initially.
  useEffect(() => {
    if (!readDefaultEnabled()) return;

    if (!engineRef.current) {
      engineRef.current = new NightAmbienceEngine();
    }
    engineRef.current.start();

    const unlockOnGesture = (event: Event) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-ambience-toggle="true"]')) return;
      if (!ambienceOnRef.current) {
        cleanup();
        return;
      }
      if (!engineRef.current) {
        engineRef.current = new NightAmbienceEngine();
      }
      engineRef.current.resume();
      if (engineRef.current.isAudioUnlocked()) {
        cleanup();
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointerdown', unlockOnGesture, true);
      window.removeEventListener('touchstart', unlockOnGesture, true);
      window.removeEventListener('click', unlockOnGesture, true);
      window.removeEventListener('keydown', unlockOnGesture, true);
    };

    if (!engineRef.current.isAudioUnlocked()) {
      window.addEventListener('pointerdown', unlockOnGesture, { capture: true, passive: true });
      window.addEventListener('touchstart', unlockOnGesture, { capture: true, passive: true });
      window.addEventListener('click', unlockOnGesture, { capture: true, passive: true });
      window.addEventListener('keydown', unlockOnGesture, { capture: true, passive: true });
    }

    return cleanup;
  }, []);

  // Dispose cleanly only when the entire application unmounts
  useEffect(() => {
    return () => {
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  const value = useMemo(
    () => ({ ambienceOn, toggleAmbience, setAmbienceOn }),
    [ambienceOn, toggleAmbience, setAmbienceOn]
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

/**
 * Persistent semi-translucent floating night ambience button.
 * Enabled by default (can be muted anytime). Sits in the bottom-left corner on desktop
 * and safely above the mobile bottom bar (or top-left on mobile Archivist view).
 */
export const FloatingAmbienceButton: React.FC<FloatingAmbienceButtonProps> = ({
  onSplash = false,
  avoidMobileBottomComposer = false,
  reducedMotion = false,
}) => {
  const { ambienceOn, toggleAmbience } = useNightAmbience();

  const positionClass = onSplash
    ? 'bottom-5 left-4 md:bottom-5 md:left-5'
    : avoidMobileBottomComposer
    ? 'top-[calc(66px+var(--header-top-pad))] left-3 md:top-auto md:bottom-5 md:left-5'
    : 'bottom-[calc(74px+env(safe-area-inset-bottom,0px))] left-3.5 md:bottom-5 md:left-5';

  return (
    <button
      type="button"
      data-ambience-toggle="true"
      onClick={toggleAmbience}
      aria-pressed={ambienceOn}
      aria-label={ambienceOn ? 'Turn off night ambience audio' : 'Turn on night ambience audio'}
      title={
        ambienceOn
          ? 'Night ambience: On (wind & crickets) — click to mute'
          : 'Night ambience: Off — click to unmute'
      }
      className={`fixed ${positionClass} z-[60] w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-md transition-all duration-200 cursor-pointer select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D8C7A3] ${
        ambienceOn
          ? 'bg-[#1A150E]/75 hover:bg-[#221B11]/90 border border-[#C0A36A]/80 text-[#E4D5B4] opacity-85 hover:opacity-100 shadow-[0_6px_22px_rgba(0,0,0,0.65),0_0_16px_rgba(192,163,106,0.22)]'
          : 'bg-[#0D0F14]/65 hover:bg-[#151820]/85 border border-[#9B8050]/45 hover:border-[#D8C7A3]/75 text-[#D8C7A3]/80 hover:text-[#E5E5E5] opacity-75 hover:opacity-100 shadow-[0_6px_18px_rgba(0,0,0,0.55)]'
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
      {ambienceOn && (
        <span
          aria-hidden="true"
          className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#D8B468] shadow-[0_0_6px_rgba(216,180,104,0.9)]"
        />
      )}
    </button>
  );
};
