import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getChesterCountyMoonPhase, type MoonPhaseInfo } from '../lib/moonPhase';

/**
 * Renders an astronomically accurate lunar disc SVG for the current phaseFraction (0..1).
 * 0 = New Moon, 0.25 = First Quarter (right lit), 0.5 = Full Moon, 0.75 = Last Quarter (left lit).
 */
export const MoonDiscSvg: React.FC<{ phaseFraction: number; size?: number; className?: string }> = ({
  phaseFraction,
  size = 18,
  className = '',
}) => {
  const r = 10;
  const cx = 12;
  const cy = 12;

  // Determine lit path geometry from phase angle
  const p = ((phaseFraction % 1) + 1) % 1;
  const waxing = p < 0.5;
  // rx of terminator ellipse: cos(2*pi*p) * r
  const cosVal = Math.cos(2 * Math.PI * p);
  const rx = Math.abs(cosVal) * r;
  // Lit semicircle sits on right when waxing, left when waning
  const outerSweep = waxing ? 1 : 0;
  // Inner terminator curves toward lit side when crescent, away when gibbous
  const isGibbous = p > 0.25 && p < 0.75;
  const innerSweep = waxing ? (isGibbous ? 1 : 0) : isGibbous ? 0 : 1;

  const isNew = p < 0.015 || p > 0.985;
  const isFull = Math.abs(p - 0.5) < 0.015;

  const litPath = `M ${cx} ${cy - r} A ${r} ${r} 0 0 ${outerSweep} ${cx} ${cy + r} A ${rx.toFixed(
    2
  )} ${r} 0 0 ${innerSweep} ${cx} ${cy - r} Z`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {/* Shadowed lunar body */}
      <circle cx={cx} cy={cy} r={r} fill="#14171E" stroke="rgba(216,199,163,0.45)" strokeWidth="1" />
      {isFull ? (
        <circle cx={cx} cy={cy} r={r - 0.4} fill="#E8D8B5" />
      ) : !isNew ? (
        <path d={litPath} fill="#E8D8B5" />
      ) : null}
      {/* Subtle lunar maria texture accents */}
      <circle cx="9.5" cy="9.5" r="1.4" fill="rgba(8,9,11,0.14)" />
      <circle cx="14.5" cy="13.5" r="1.8" fill="rgba(8,9,11,0.12)" />
    </svg>
  );
};

interface MoonPhaseBadgeProps {
  variant: 'splash' | 'header' | 'floating';
  onOpenAlmanac?: () => void;
}

export const MoonPhaseBadge: React.FC<MoonPhaseBadgeProps> = ({ variant, onOpenAlmanac }) => {
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  // Refresh lunar calculation every 15 minutes so long-open sessions stay accurate
  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 900_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointer);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const moon: MoonPhaseInfo = useMemo(() => {
    void tick;
    return getChesterCountyMoonPhase(new Date());
  }, [tick]);

  if (variant === 'splash') {
    return (
      <div
        className="mt-4 inline-flex items-center gap-2.5 rounded-full border border-[#9B8050]/35 bg-[#12141A]/80 px-3.5 py-1.5 backdrop-blur-sm shadow-lg shadow-black/40"
        title={`Chester County Tonight (${moon.chesterDateLabel}) — ${moon.phaseName}, ${moon.illuminationPct}% illumination. ${moon.fieldNote}`}
      >
        <MoonDiscSvg phaseFraction={moon.phaseFraction} size={18} />
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-left text-[11px] font-mono">
          <span className="text-[#E4D5B4] font-medium">{moon.phaseName}</span>
          <span className="text-[#9B8050]">·</span>
          <span className="text-[#D8C7A3]/80 tabular-nums">{moon.illuminationPct}% lit</span>
          <span className="hidden sm:inline text-[#9B8050]">·</span>
          <span className="hidden sm:inline text-[#E5E5E5]/55">Chester Co. Tonight</span>
        </div>
      </div>
    );
  }

  const isFloating = variant === 'floating';

  return (
    <div
      ref={wrapRef}
      className={
        isFloating
          ? 'fixed top-[calc(66px+var(--header-top-pad))] right-3.5 md:right-5 z-[55] select-none'
          : 'relative'
      }
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`Chester County moon phase: ${moon.phaseName}, ${moon.illuminationPct}% illuminated`}
        title={`Tonight in Chester County: ${moon.phaseName} (${moon.illuminationPct}% lit)`}
        className={
          isFloating
            ? 'h-11 inline-flex items-center gap-2 rounded-full backdrop-blur-md bg-[#1A150E]/75 hover:bg-[#221B11]/90 border border-[#C0A36A]/70 opacity-85 hover:opacity-100 shadow-[0_6px_22px_rgba(0,0,0,0.65),0_0_16px_rgba(192,163,106,0.18)] px-3 text-[11px] font-mono text-[#E4D5B4] transition-all duration-200 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D8C7A3]'
            : 'min-h-[38px] inline-flex items-center gap-1.5 rounded-full border border-[#9B8050]/30 bg-[#0E1015]/80 hover:border-[#C0A36A]/65 px-2 sm:px-2.5 py-1 text-[11px] font-mono text-[#D8C7A3] transition-colors cursor-pointer'
        }
      >
        <MoonDiscSvg phaseFraction={moon.phaseFraction} size={isFloating ? 18 : 16} />
        {isFloating ? (
          <>
            <span className="hidden sm:inline text-[#E4D5B4]">{moon.phaseName}</span>
            <span className="tabular-nums text-[#D8C7A3]/85">{moon.illuminationPct}%</span>
          </>
        ) : (
          <>
            <span className="hidden xl:inline text-[#E4D5B4]">{moon.phaseName}</span>
            <span className="hidden sm:inline tabular-nums text-[#D8C7A3]/80">{moon.illuminationPct}%</span>
          </>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Chester County Field Lunar Conditions"
          className={
            isFloating
              ? 'absolute right-0 top-full mt-2.5 w-[min(19rem,calc(100vw-1.75rem))] sm:w-72 z-50 rounded-md border border-[#9B8050]/45 bg-[#12141A]/95 backdrop-blur-xl p-4 shadow-[0_18px_48px_rgba(0,0,0,0.85)] text-left space-y-3'
              : 'fixed left-1/2 -translate-x-1/2 top-[calc(62px+var(--header-top-pad))] w-[min(19rem,calc(100vw-2rem))] sm:absolute sm:left-auto sm:translate-x-0 sm:right-0 sm:top-full sm:mt-2 sm:w-72 z-50 rounded-md border border-[#9B8050]/45 bg-[#12141A] p-4 shadow-[0_18px_48px_rgba(0,0,0,0.8)] text-left space-y-3'
          }
        >
          <div className="flex items-center gap-3 border-b border-white/10 pb-3">
            <MoonDiscSvg phaseFraction={moon.phaseFraction} size={36} />
            <div className="min-w-0">
              <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#C0A36A]">
                Chester County · {moon.chesterDateLabel}
              </p>
              <p className="font-editorial text-xl text-[#F1E6D1] leading-tight">{moon.phaseName}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs font-mono">
            <div className="rounded bg-[#0A0C10] border border-white/5 px-2.5 py-2">
              <p className="text-[10px] uppercase text-[#9B8050]">Illumination</p>
              <p className="text-base text-[#F1E6D1] tabular-nums mt-0.5">{moon.illuminationPct}%</p>
            </div>
            <div className="rounded bg-[#0A0C10] border border-white/5 px-2.5 py-2">
              <p className="text-[10px] uppercase text-[#9B8050]">Next Full Moon</p>
              <p className="text-sm text-[#F1E6D1] tabular-nums mt-1">
                {moon.daysToFullMoon === 0 ? 'Tonight' : `${moon.nextFullMoonLabel} (${moon.daysToFullMoon}d)`}
              </p>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-[#E5E5E5]/70">{moon.fieldNote}</p>

          {onOpenAlmanac && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenAlmanac();
              }}
              className="w-full min-h-[38px] px-3 py-1.5 rounded-sm bg-[#8B0000]/85 hover:bg-[#B32632] text-[#F1E6D1] text-[11px] font-mono uppercase tracking-wider transition-colors cursor-pointer"
            >
              Open Full Moon Almanac →
            </button>
          )}
        </div>
      )}
    </div>
  );
};
