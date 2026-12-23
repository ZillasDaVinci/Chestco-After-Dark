import React, { useEffect, useState } from 'react';
import { ArrowRight, ChevronDown, Eye, Monitor, SlidersHorizontal, Timer, Volume2 } from 'lucide-react';
import { ARCHIVE_CONSTANTS } from '../data/archiveMedia';
import { SOUNDSCAPE_PRESETS, matchSoundscapePresetId } from '../lib/nightAmbience';
import { MoonPhaseBadge } from './MoonPhaseBadge';
import { useNightAmbience, type SleepTimerMinutes } from './NightAmbienceProvider';

interface SplashScreenProps {
  onEnter: () => void;
  reducedMotion: boolean;
  onToggleReducedMotion: () => void;
  nightVision?: boolean;
  onToggleNightVision?: () => void;
  screenSaverMode?: boolean;
  caseCount?: number;
}

const SPLASH_BATS = [
  { id: 'b1', top: '10%', scale: 0.95, dir: 'ltr', dur: '17s', delay: '-4s', flap: '0.47s', flapDelay: '-0.1s', opacity: 0.9, w: 64 },
  { id: 'b2', top: '16%', scale: 0.62, dir: 'rtl', dur: '24s', delay: '-14s', flap: '0.38s', flapDelay: '-0.25s', opacity: 0.72, w: 44 },
  { id: 'b3', top: '22%', scale: 1.08, dir: 'ltr', dur: '15.5s', delay: '-9s', flap: '0.5s', flapDelay: '-0.05s', opacity: 0.92, w: 68 },
  { id: 'b4', top: '28%', scale: 0.56, dir: 'rtl', dur: '27s', delay: '-18s', flap: '0.35s', flapDelay: '-0.18s', opacity: 0.65, w: 40 },
  { id: 'b5', top: '34%', scale: 0.84, dir: 'rtl', dur: '19s', delay: '-7s', flap: '0.44s', flapDelay: '-0.3s', opacity: 0.84, w: 56 },
  { id: 'b6', top: '40%', scale: 0.72, dir: 'ltr', dur: '21s', delay: '-19s', flap: '0.42s', flapDelay: '-0.12s', opacity: 0.78, w: 48 },
  { id: 'b7', top: '46%', scale: 0.52, dir: 'rtl', dur: '28s', delay: '-11s', flap: '0.35s', flapDelay: '-0.08s', opacity: 0.62, w: 38 },
  { id: 'b8', top: '52%', scale: 1.14, dir: 'ltr', dur: '16s', delay: '-10.5s', flap: '0.52s', flapDelay: '-0.22s', opacity: 0.9, w: 72 },
  { id: 'b9', top: '58%', scale: 0.66, dir: 'ltr', dur: '23s', delay: '-2s', flap: '0.41s', flapDelay: '-0.15s', opacity: 0.72, w: 46 },
  { id: 'b10', top: '65%', scale: 0.78, dir: 'rtl', dur: '20s', delay: '-15.5s', flap: '0.45s', flapDelay: '-0.04s', opacity: 0.8, w: 52 },
  { id: 'b11', top: '14%', scale: 0.48, dir: 'ltr', dur: '29s', delay: '-22s', flap: '0.34s', flapDelay: '-0.2s', opacity: 0.58, w: 36 },
  { id: 'b12', top: '25%', scale: 0.9, dir: 'ltr', dur: '18.5s', delay: '-1.5s', flap: '0.46s', flapDelay: '-0.28s', opacity: 0.86, w: 60 },
  { id: 'b13', top: '37%', scale: 0.6, dir: 'ltr', dur: '25s', delay: '-13s', flap: '0.39s', flapDelay: '-0.09s', opacity: 0.68, w: 42 },
  { id: 'b14', top: '49%', scale: 0.88, dir: 'rtl', dur: '18s', delay: '-5.5s', flap: '0.46s', flapDelay: '-0.17s', opacity: 0.85, w: 58 },
  { id: 'b15', top: '61%', scale: 0.54, dir: 'rtl', dur: '26.5s', delay: '-20s', flap: '0.37s', flapDelay: '-0.24s', opacity: 0.64, w: 39 },
  { id: 'b16', top: '72%', scale: 0.76, dir: 'ltr', dur: '22s', delay: '-8s', flap: '0.43s', flapDelay: '-0.11s', opacity: 0.76, w: 50 },
] as const;

export const SplashScreen: React.FC<SplashScreenProps> = ({
  onEnter,
  reducedMotion,
  onToggleReducedMotion,
  nightVision = false,
  onToggleNightVision,
  screenSaverMode = false,
  caseCount = 28,
}) => {
  const {
    ambienceOn,
    audioUnlocked,
    mix,
    sleepMinutes,
    sleepRemainingSec,
    setAmbienceOn,
    applyPreset,
    setSleepTimer,
    setMixerOpen,
  } = useNightAmbience();
  const [wakeLocked, setWakeLocked] = useState(false);
  const [soundscapeExpanded, setSoundscapeExpanded] = useState(false);
  const activePresetId = matchSoundscapePresetId(mix);
  const activePresetLabel =
    SOUNDSCAPE_PRESETS.find((p) => p.id === activePresetId)?.label ?? 'Custom Mix';

  // Keep the screen awake while idle in Screen Saver Mode (supported on iOS 16.4+, Android, desktop)
  useEffect(() => {
    if (!screenSaverMode) {
      setWakeLocked(false);
      return;
    }
    type WakeLockSentinelLike = { release: () => Promise<void>; addEventListener?: (type: string, cb: () => void) => void };
    type NavWithWakeLock = Navigator & { wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> } };
    const nav = navigator as NavWithWakeLock;
    if (!nav.wakeLock?.request) return;

    let active = true;
    let sentinel: WakeLockSentinelLike | null = null;

    const acquire = async () => {
      if (!active || document.visibilityState !== 'visible') return;
      try {
        sentinel = await nav.wakeLock!.request('screen');
        if (!active) {
          void sentinel.release().catch(() => undefined);
          return;
        }
        setWakeLocked(true);
        sentinel.addEventListener?.('release', () => {
          if (active) setWakeLocked(false);
        });
      } catch {
        if (active) setWakeLocked(false);
      }
    };

    void acquire();
    const onVis = () => {
      if (document.visibilityState === 'visible') void acquire();
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVis);
      if (sentinel) {
        void sentinel.release().catch(() => undefined);
        sentinel = null;
      }
      setWakeLocked(false);
    };
  }, [screenSaverMode]);

  const handleEnterClick = () => {
    // Power on & unlock Web Audio synchronously inside the button tap (satisfies iOS Safari audio policy)
    if (ambienceOn && !audioUnlocked) {
      setAmbienceOn(true);
    }
    onEnter();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-start sm:justify-center bg-[#08090B] text-[#E5E5E5] overflow-y-auto px-6 py-6"
      role="dialog"
      aria-label="ChestCo. After Dark title screen"
    >
      {/* Top-right Night-Vision Red-Light Eye toggle */}
      {onToggleNightVision && (
        <button
          type="button"
          onClick={onToggleNightVision}
          aria-pressed={nightVision}
          aria-label={nightVision ? 'Disable Night-Vision Red-Light Mode' : 'Enable Night-Vision Red-Light Mode'}
          title={nightVision ? 'Night-Vision Red-Light: ON' : 'Night-Vision Red-Light Mode'}
          className={`fixed top-[max(1rem,env(safe-area-inset-top,0px))] right-4 md:top-5 md:right-5 z-[60] w-11 h-11 rounded-full backdrop-blur-md flex items-center justify-center transition-all duration-200 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D8C7A3] ${
            nightVision
              ? 'bg-[#2A0507]/85 border border-[#FF4D4D]/80 text-[#FF5E5E] shadow-[0_6px_22px_rgba(0,0,0,0.7),0_0_18px_rgba(255,60,60,0.3)]'
              : 'bg-[#0D0F14]/70 hover:bg-[#1A150E]/90 border border-[#C0A36A]/55 hover:border-[#FF5E5E]/70 text-[#E4D5B4] hover:text-[#FF6B6B] shadow-[0_6px_20px_rgba(0,0,0,0.65)]'
          }`}
        >
          <Eye className="w-[19px] h-[19px]" aria-hidden="true" />
        </button>
      )}
      {/* Atmospheric fog backdrop + flying bats (between bg & dark overlay) + centered Chester County map outline */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
        <img
          src={ARCHIVE_CONSTANTS.heroMistBg}
          alt=""
          referrerPolicy="no-referrer"
          className={`absolute inset-0 h-full w-full object-cover opacity-40 ${reducedMotion ? '' : 'fog-layer'}`}
        />

        {!reducedMotion && (
          <div className="chestco-bats-layer absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
            {SPLASH_BATS.map((bat) => (
              <div
                key={bat.id}
                className={`chestco-bat ${bat.dir === 'ltr' ? 'chestco-bat-ltr' : 'chestco-bat-rtl'}`}
                style={
                  {
                    top: bat.top,
                    opacity: bat.opacity,
                    '--bat-scale': bat.scale,
                    '--bat-duration': bat.dur,
                    '--bat-delay': bat.delay,
                    '--bat-flap': bat.flap,
                    '--bat-flap-delay': bat.flapDelay,
                  } as React.CSSProperties
                }
              >
                <svg
                  width={bat.w}
                  height={Math.round(bat.w * 0.48)}
                  viewBox="0 0 100 48"
                  fill="none"
                  className="overflow-visible drop-shadow-[0_0_5px_rgba(216,199,163,0.18)]"
                >
                  <g className="chestco-bat-wing-l">
                    <path
                      d="M47 22 C40 13, 30 9, 20 8 C13 10, 7 15, 2 20 C8 19, 13 21, 16 26 C21 23, 27 24, 30 30 C35 26, 41 27, 46 31 Z"
                      fill="#040507"
                      stroke="rgba(216, 199, 163, 0.22)"
                      strokeWidth="0.7"
                    />
                  </g>
                  <g className="chestco-bat-wing-r">
                    <path
                      d="M53 22 C60 13, 70 9, 80 8 C87 10, 93 15, 98 20 C92 19, 87 21, 84 26 C79 23, 73 24, 70 30 C65 26, 59 27, 54 31 Z"
                      fill="#040507"
                      stroke="rgba(216, 199, 163, 0.22)"
                      strokeWidth="0.7"
                    />
                  </g>
                  {/* Body + pointed ears */}
                  <path
                    d="M46.5 19 L45.5 13 L48.8 17.2 L51.2 17.2 L54.5 13 L53.5 19 C54.8 22, 54.6 28, 52.8 32.5 L50 36.5 L47.2 32.5 C45.4 28, 45.2 22, 46.5 19 Z"
                    fill="#040507"
                    stroke="rgba(216, 199, 163, 0.22)"
                    strokeWidth="0.6"
                  />
                </svg>
              </div>
            ))}
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-b from-[#08090B]/90 via-[#08090B]/60 to-[#08090B]" />
        <div className="absolute inset-0 archive-grain" />

        {/* Subtle Chester County silhouette outline centered behind text on mobile and desktop */}
        <div className="absolute inset-0 flex items-center justify-center">
          <svg
            viewBox="0 0 420 260"
            className="w-[min(92vw,420px)] sm:w-[560px] opacity-[0.16] text-[#9B8050]"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.2"
          >
            <path d="M58 175 L82 95 L138 64 L182 40 L254 44 L318 68 L368 106 L382 142 L348 168 L314 205 L268 214 L224 202 L180 218 L128 224 L84 202 Z" />
            <circle cx="218" cy="146" r="3" fill="currentColor" />
            <circle cx="292" cy="108" r="2.2" fill="currentColor" />
            <circle cx="132" cy="164" r="2.2" fill="currentColor" />
            <line x1="218" y1="146" x2="292" y2="108" strokeDasharray="3 4" opacity="0.6" />
            <line x1="218" y1="146" x2="132" y2="164" strokeDasharray="3 4" opacity="0.6" />
          </svg>
        </div>
      </div>

      <div className="relative z-10 flex flex-col items-center text-center max-w-md w-full shrink-0 my-auto">
        {screenSaverMode && (
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#C0A36A]/45 bg-[#12141A]/85 px-3.5 py-1.5 backdrop-blur-md text-[10px] font-mono uppercase tracking-[0.2em] text-[#E4D5B4] shadow-lg shadow-black/50">
            <Monitor className="w-3.5 h-3.5 text-[#D8C7A3]" aria-hidden="true" />
            <span>Screen Saver Mode{wakeLocked ? ' · Screen Awake' : ''}</span>
          </div>
        )}

        {/* Official badge logo */}
        <div className="w-36 h-36 sm:w-44 sm:h-44 rounded-[26%] overflow-hidden shadow-2xl shadow-black/95 mb-6 bg-[#08090B]">
          <img
            src={`${import.meta.env.BASE_URL}assets/aistudio/ChatGPT_Image_Dec_21__2026__05_30_47_AM_cfc23a95.jpg`}
            alt="ChestCo. After Dark official emblem"
            className="w-full h-full object-cover"
          />
        </div>

        <p className="text-[11px] font-mono tracking-[0.26em] text-[#9B8050] uppercase mb-2.5">
          Chester County, Pennsylvania
        </p>

        <h1 className="font-editorial text-4xl sm:text-5xl font-semibold tracking-tight text-[#E5E5E5] leading-none">
          ChestCo. After Dark
        </h1>

        <p className="mt-3 text-lg sm:text-xl font-editorial italic text-[#D8C7A3]">
          Where History Meets the Unknown
        </p>

        <p className="mt-2.5 text-xs text-[#E5E5E5]/55 tabular-nums">
          {caseCount} Documented Case Files · 73 Municipalities · @chestcoafterdark
        </p>

        {/* Live Chester County Moon Phase Badge */}
        <MoonPhaseBadge variant="splash" />

        {/* Hairline accent divider */}
        <div className="mt-6 w-48 h-px bg-[#E5E5E5]/15 overflow-hidden">
          <div className={`h-full bg-[#B32632] ${reducedMotion ? 'w-full' : 'unlock-bar'}`} />
        </div>

        <div className="mt-7 flex flex-col items-center gap-3.5 w-full">
          <button
            type="button"
            onClick={handleEnterClick}
            className="w-full max-w-[260px] min-h-[50px] px-8 py-3 bg-[#8B0000] hover:bg-[#B32632] active:scale-[0.99] text-[#E5E5E5] text-sm font-medium tracking-wider uppercase rounded-sm transition-all duration-150 cursor-pointer border border-[#B32632]/70 shadow-xl shadow-black/60 inline-flex items-center justify-center gap-2.5"
          >
            <span>{screenSaverMode ? 'Return to Archive' : 'Enter the Archives'}</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>

          {screenSaverMode && (
            <div className="w-full max-w-[340px] rounded-sm border border-[#9B8050]/35 bg-[#0F1116]/85 backdrop-blur-md text-left shadow-xl shadow-black/60 overflow-hidden transition-all">
              <button
                type="button"
                data-ambience-toggle="true"
                aria-expanded={soundscapeExpanded}
                aria-controls="screensaver-soundscape-mini"
                onClick={() => setSoundscapeExpanded((v) => !v)}
                className="w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-white/[0.03] cursor-pointer transition-colors"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <Volume2 className="w-3.5 h-3.5 text-[#D8C7A3] shrink-0" aria-hidden="true" />
                  <span className="text-[11px] font-mono text-[#D8C7A3] shrink-0">
                    Night Soundscape
                  </span>
                  <span className="text-[11px] text-[#E5E5E5]/60 truncate">
                    · {activePresetLabel}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 shrink-0">
                  {sleepRemainingSec !== null && !soundscapeExpanded && (
                    <span className="text-[10px] font-mono text-[#D8C7A3] tabular-nums">
                      {Math.floor(sleepRemainingSec / 60)}:{String(sleepRemainingSec % 60).padStart(2, '0')}
                    </span>
                  )}
                  <ChevronDown
                    className={`w-4 h-4 text-[#D8C7A3]/80 transition-transform duration-200 ${
                      soundscapeExpanded ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </span>
              </button>

              {soundscapeExpanded && (
                <div
                  id="screensaver-soundscape-mini"
                  className="px-3.5 pb-3.5 pt-2.5 border-t border-white/10 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono uppercase tracking-[0.16em] text-[#9B8050]">
                      Quick Presets
                    </span>
                    <button
                      type="button"
                      data-ambience-toggle="true"
                      onClick={() => setMixerOpen(true)}
                      className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#E4D5B4] hover:text-white border border-[#C0A36A]/45 bg-[#19150E]/80 px-2.5 py-1 rounded-sm cursor-pointer transition-colors"
                    >
                      <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
                      Full Mixer
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {SOUNDSCAPE_PRESETS.slice(0, 6).map((preset) => {
                      const active = activePresetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          data-ambience-toggle="true"
                          onClick={() => applyPreset(preset.id)}
                          className={`min-h-[34px] px-2 py-1 text-[11px] rounded-sm border truncate cursor-pointer transition-colors ${
                            active
                              ? 'bg-[#C0A36A]/20 border-[#C0A36A]/75 text-[#F2E6CC]'
                              : 'bg-[#151820]/80 border-white/10 text-[#E5E5E5]/75 hover:border-[#9B8050]/50'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#9B8050]">
                      <Timer className="w-3.5 h-3.5 text-[#D8C7A3]" aria-hidden="true" />
                      {sleepRemainingSec !== null
                        ? `${Math.floor(sleepRemainingSec / 60)}:${String(sleepRemainingSec % 60).padStart(2, '0')}`
                        : 'Sleep Timer'}
                    </span>
                    <div className="flex items-center gap-1">
                      {([null, 15, 30, 60] as Array<SleepTimerMinutes | null>).map((m) => (
                        <button
                          key={m ?? 'off'}
                          type="button"
                          data-ambience-toggle="true"
                          onClick={() => setSleepTimer(m)}
                          className={`min-h-[30px] px-2 text-[11px] font-mono rounded-sm border cursor-pointer transition-colors ${
                            sleepMinutes === m
                              ? 'bg-[#8B0000]/85 border-[#D8C7A3]/60 text-white'
                              : 'bg-[#151820]/80 border-white/10 text-[#D8C7A3]/75 hover:text-white'
                          }`}
                        >
                          {m ? `${m}m` : 'Off'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          <a
            href="https://www.tiktok.com/@chestcoafterdark"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Follow ChestCo. After Dark on TikTok (opens in a new tab or TikTok app)"
            className="group w-full max-w-[260px] min-h-[64px] rounded-md border border-[#9B8050]/45 bg-gradient-to-r from-[#15171B] to-[#08090B] px-3 py-2.5 flex items-center gap-3 text-left shadow-lg shadow-black/40 hover:border-[#D8C7A3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D8C7A3] transition-colors"
          >
            <svg viewBox="0 0 24 24" className="w-8 h-8 shrink-0" aria-hidden="true" fill="currentColor">
              <path className="text-[#25F4EE]" transform="translate(-.7 .6)" d="M14 2h3a5 5 0 0 0 5 5v3a8 8 0 0 1-5-1.7V16a6 6 0 1 1-6-6v3a3 3 0 1 0 3 3z"/>
              <path className="text-[#FE2C55]" transform="translate(.7 -.4)" d="M14 2h3a5 5 0 0 0 5 5v3a8 8 0 0 1-5-1.7V16a6 6 0 1 1-6-6v3a3 3 0 1 0 3 3z"/>
              <path className="text-white" d="M14 2h3a5 5 0 0 0 5 5v3a8 8 0 0 1-5-1.7V16a6 6 0 1 1-6-6v3a3 3 0 1 0 3 3z"/>
            </svg>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-semibold text-[#E5E5E5]">Follow us on TikTok</span>
              <span className="block text-xs text-[#D8C7A3]">@chestcoafterdark</span>
            </span>
            <ArrowRight className="w-4 h-4 shrink-0 text-[#D8C7A3]" />
          </a>

          <button
            type="button"
            onClick={onToggleReducedMotion}
            className="text-xs text-[#D8C7A3]/65 hover:text-[#D8C7A3] transition-colors cursor-pointer py-2"
          >
            {reducedMotion ? 'Animations reduced (tap to enable)' : 'Reduce animations'}
          </button>
        </div>

        <p className="mt-7 text-[11px] text-[#E5E5E5]/40 max-w-xs leading-relaxed">
          Real history. Documented legends. Unanswered questions. Independent archive — not affiliated with or endorsed by any historical institution.
        </p>
      </div>
    </div>
  );
};

