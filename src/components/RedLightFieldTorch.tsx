import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Compass, Eye, Flame, LocateFixed, Maximize2, Minimize2, X } from 'lucide-react';
import type { CaseFile } from '../types';
import { cardinalLabel, compassBearingDeg, haversineMiles } from './NearMeRadar';

interface RedLightFieldTorchProps {
  open: boolean;
  onClose: () => void;
  cases: CaseFile[];
  onOpenCase: (caseItem: CaseFile) => void;
}

interface OrientationEventWithWebkit extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
}

interface DeviceOrientationConstructorWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

export const RedLightFieldTorch: React.FC<RedLightFieldTorchProps> = ({
  open,
  onClose,
  cases,
  onOpenCase,
}) => {
  const [intensity, setIntensity] = useState<number>(68);
  const [pureLanternMode, setPureLanternMode] = useState<boolean>(false);
  const [headingDeg, setHeadingDeg] = useState<number | null>(null);
  const [compassStatus, setCompassStatus] = useState<string>('Tap Enable Compass for live heading');
  const [coords, setCoords] = useState<{ lat: number; lng: number; isGps: boolean }>({
    lat: 39.9607,
    lng: -75.6055,
    isGps: false,
  });
  const [selectedTargetId, setSelectedTargetId] = useState<string>('AUTO_NEAREST');
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  const mappedCases = useMemo(
    () => cases.filter((c) => Boolean(c.coordinates)),
    [cases]
  );

  const rankedTargets = useMemo(() => {
    return mappedCases
      .map((c) => ({
        caseItem: c,
        miles: haversineMiles(coords.lat, coords.lng, c.coordinates!.lat, c.coordinates!.lng),
        bearing: compassBearingDeg(coords.lat, coords.lng, c.coordinates!.lat, c.coordinates!.lng),
      }))
      .sort((a, b) => a.miles - b.miles);
  }, [mappedCases, coords.lat, coords.lng]);

  const activeTarget = useMemo(() => {
    if (selectedTargetId === 'AUTO_NEAREST') return rankedTargets[0] || null;
    return rankedTargets.find((t) => t.caseItem.id === selectedTargetId) || rankedTargets[0] || null;
  }, [rankedTargets, selectedTargetId]);

  // Keep screen awake while red-light torch is open (releases cleanly on close)
  useEffect(() => {
    if (!open) return;
    let active = true;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    if (nav.wakeLock?.request) {
      void nav.wakeLock
        .request('screen')
        .then((sentinel) => {
          if (!active) {
            void sentinel.release();
          } else {
            wakeLockRef.current = sentinel;
          }
        })
        .catch(() => {
          // Ignore wake lock rejection
        });
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      active = false;
      window.removeEventListener('keydown', onKey);
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
  }, [open, onClose]);

  const enableCompassAndGps = async () => {
    // 1) Request GPS locally
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude, isGps: true });
        },
        () => {
          // Keep West Chester fallback if declined
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
    }

    // 2) Request DeviceOrientation permission (required on iOS 13+ Safari/PWA)
    try {
      const ctor = window.DeviceOrientationEvent as unknown as
        | DeviceOrientationConstructorWithPermission
        | undefined;
      if (ctor && typeof ctor.requestPermission === 'function') {
        const res = await ctor.requestPermission();
        if (res !== 'granted') {
          setCompassStatus('Compass permission denied — showing true-north bearing.');
          return;
        }
      }
      setCompassStatus('Live heading active');
    } catch {
      setCompassStatus('Showing true-north bearing (no hardware compass detected).');
    }
  };

  useEffect(() => {
    if (!open) return;
    const onOrientation = (ev: Event) => {
      const e = ev as OrientationEventWithWebkit;
      if (typeof e.webkitCompassHeading === 'number' && Number.isFinite(e.webkitCompassHeading)) {
        setHeadingDeg(e.webkitCompassHeading);
        setCompassStatus('Live compass heading');
      } else if (typeof e.alpha === 'number' && Number.isFinite(e.alpha)) {
        const heading = (360 - e.alpha) % 360;
        setHeadingDeg(heading);
        setCompassStatus('Live compass heading');
      }
    };
    window.addEventListener('deviceorientationabsolute', onOrientation, true);
    window.addEventListener('deviceorientation', onOrientation, true);
    return () => {
      window.removeEventListener('deviceorientationabsolute', onOrientation, true);
      window.removeEventListener('deviceorientation', onOrientation, true);
    };
  }, [open]);

  if (!open) return null;

  // Deep 660nm astronomy red scale (zero blue/green photons to preserve dark adaptation)
  const redChannel = Math.round(45 + (intensity / 100) * 195);
  const bgStyle = pureLanternMode
    ? { backgroundColor: `rgb(${redChannel}, 0, 0)` }
    : {
        background: `radial-gradient(circle at 50% 25%, rgba(${redChannel}, 0, 0, 0.55) 0%, rgba(16, 0, 0, 0.98) 72%)`,
      };

  const relativeArrowAngle =
    activeTarget && headingDeg !== null
      ? (activeTarget.bearing - headingDeg + 360) % 360
      : activeTarget?.bearing ?? 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Night-Vision Red-Light Field Torch and Landmark Compass"
      style={bgStyle}
      onClick={() => {
        if (pureLanternMode) setPureLanternMode(false);
      }}
      className="fixed inset-0 z-[96] flex flex-col justify-between p-4 sm:p-6 text-[#FF7A7A] overflow-y-auto select-none transition-colors duration-200"
    >
      {pureLanternMode ? (
        <div className="m-auto text-center space-y-2 opacity-65 pointer-events-none">
          <Flame className="w-8 h-8 mx-auto text-black/45" />
          <p className="text-xs font-mono uppercase tracking-[0.2em] text-black/65">
            Red-Light Lantern Active · Tap Anywhere to Show Controls
          </p>
        </div>
      ) : (
        <div className="w-full max-w-xl mx-auto my-auto space-y-5 bg-[#120102]/90 border border-[#8B0000]/70 rounded-md p-5 sm:p-6 shadow-[0_24px_80px_rgba(0,0,0,0.9)]">
          {/* Top Bar */}
          <div className="flex items-start justify-between gap-3 border-b border-[#8B0000]/45 pb-3.5">
            <div>
              <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#D44444] flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5" />
                660nm Night-Vision Field Utility
              </p>
              <h2 className="font-editorial text-2xl sm:text-3xl text-[#FF9B9B] mt-0.5">
                Red-Light Torch &amp; Compass
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Red-Light Field Torch"
              className="p-2 text-[#D44444] hover:text-[#FFB3B3] cursor-pointer rounded-sm"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Lantern Brightness Slider + Full-Screen Torch Button */}
          <div className="p-4 rounded-sm bg-[#1B0203] border border-[#8B0000]/55 space-y-3">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="inline-flex items-center gap-1.5 text-[#FF8A8A]">
                <Flame className="w-4 h-4" />
                Lantern Red Intensity
              </span>
              <span className="tabular-nums text-[#FFB5B5]">{intensity}%</span>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={intensity}
              onChange={(e) => setIntensity(Number(e.target.value))}
              aria-label="Red-light torch intensity"
              className="w-full accent-[#CC1414] cursor-pointer h-2"
            />
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPureLanternMode(true)}
                className="flex-1 min-h-[44px] px-4 py-2 bg-[#7A0000] hover:bg-[#9E0B0B] border border-[#FF5555]/45 text-xs font-mono uppercase tracking-wider text-[#FFE0E0] rounded-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Maximize2 className="w-4 h-4" />
                Full-Screen Red Lantern
              </button>
              <button
                type="button"
                onClick={() => void enableCompassAndGps()}
                className="min-h-[44px] px-3.5 py-2 bg-[#240406] hover:bg-[#35070A] border border-[#9E1C1C]/60 text-xs font-mono text-[#FFA8A8] rounded-sm inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <LocateFixed className="w-4 h-4" />
                Enable Live Compass
              </button>
            </div>
          </div>

          {/* Landmark Compass Dial */}
          {activeTarget && (
            <div className="p-4 rounded-sm bg-[#140102] border border-[#8B0000]/50 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label className="text-[11px] font-mono text-[#D44444] uppercase tracking-wider">
                  Target Landmark
                </label>
                <select
                  value={selectedTargetId}
                  onChange={(e) => setSelectedTargetId(e.target.value)}
                  aria-label="Select target Chester County landmark"
                  className="min-h-[40px] px-2.5 py-1.5 bg-[#220305] border border-[#8B0000]/65 rounded-sm text-xs text-[#FFB5B5] focus:outline-none"
                >
                  <option value="AUTO_NEAREST">
                    Nearest Site ({rankedTargets[0]?.caseItem.title})
                  </option>
                  {rankedTargets.slice(0, 25).map((t) => (
                    <option key={t.caseItem.id} value={t.caseItem.id}>
                      {t.caseItem.caseNumber} · {t.caseItem.title} ({t.miles.toFixed(1)} mi)
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-5">
                {/* Compass Rose SVG */}
                <svg
                  width="164"
                  height="164"
                  viewBox="0 0 180 180"
                  role="img"
                  aria-label={`Compass pointing toward ${activeTarget.caseItem.title}`}
                  className="shrink-0"
                >
                  <circle cx="90" cy="90" r="78" fill="#0B0001" stroke="#8B0000" strokeWidth="1.8" />
                  <circle cx="90" cy="90" r="56" fill="none" stroke="#660000" strokeWidth="1" strokeDasharray="3 4" />
                  <text x="90" y="26" textAnchor="middle" fill="#FF7A7A" fontSize="11" fontFamily="JetBrains Mono, monospace">N</text>
                  <text x="90" y="162" textAnchor="middle" fill="#A62B2B" fontSize="10" fontFamily="JetBrains Mono, monospace">S</text>
                  <text x="158" y="94" textAnchor="middle" fill="#A62B2B" fontSize="10" fontFamily="JetBrains Mono, monospace">E</text>
                  <text x="22" y="94" textAnchor="middle" fill="#A62B2B" fontSize="10" fontFamily="JetBrains Mono, monospace">W</text>

                  {/* Rotating Pointer Needle */}
                  <g transform={`rotate(${relativeArrowAngle.toFixed(1)} 90 90)`}>
                    <polygon points="90,32 81,96 90,86 99,96" fill="#E62222" />
                    <polygon points="90,140 84,96 90,104 96,96" fill="#5E0D0D" />
                    <circle cx="90" cy="90" r="5.5" fill="#FF9B9B" stroke="#120102" strokeWidth="1.5" />
                  </g>
                </svg>

                <div className="flex-1 space-y-2 text-center sm:text-left">
                  <p className="text-[11px] font-mono text-[#D44444]">
                    {activeTarget.caseItem.caseNumber} · {activeTarget.caseItem.municipality}
                  </p>
                  <h3 className="font-editorial text-2xl text-[#FFB5B5] leading-snug">
                    {activeTarget.caseItem.title}
                  </h3>
                  <div className="flex flex-wrap justify-center sm:justify-start gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-[#FF8A8A]">
                    <span>
                      Distance: <strong>{activeTarget.miles.toFixed(1)} mi</strong>
                    </span>
                    <span>
                      Bearing:{' '}
                      <strong>
                        {Math.round(activeTarget.bearing)}° {cardinalLabel(activeTarget.bearing)}
                      </strong>
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-[#B83B3B] flex items-center justify-center sm:justify-start gap-1.5">
                    <Compass className="w-3.5 h-3.5 shrink-0" />
                    {compassStatus}
                    {headingDeg !== null ? ` (${Math.round(headingDeg)}°)` : ''}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenCase(activeTarget.caseItem);
                    }}
                    className="min-h-[38px] px-3.5 py-1.5 mt-1 bg-[#2A0507] hover:bg-[#42080B] border border-[#A61C1C]/65 text-xs font-mono text-[#FFB5B5] rounded-sm cursor-pointer"
                  >
                    Open Landmark Dossier →
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between text-[11px] font-mono text-[#A62B2B]">
            <span>{coords.isGps ? 'Using on-device GPS' : 'Origin: West Chester (tap Enable Compass for GPS)'}</span>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 text-[#FF8A8A] hover:text-white cursor-pointer"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              Exit
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
