import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Moon, Sunrise, Sunset, X } from 'lucide-react';
import {
  getChesterCountyMoonPhase,
  getTraditionalFullMoonName,
  type MoonPhaseInfo,
} from '../lib/moonPhase';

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

const FieldConditionsPanel: React.FC<{
  moon: MoonPhaseInfo;
  monthMoonName: string;
  onClose: () => void;
  onOpenAlmanac?: () => void;
}> = ({ moon, monthMoonName, onClose, onOpenAlmanac }) => (
  <div className="space-y-3.5 text-left">
    {/* Header */}
    <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-3">
      <div className="flex items-center gap-3 min-w-0">
        <MoonDiscSvg phaseFraction={moon.phaseFraction} size={38} />
        <div className="min-w-0">
          <p className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#C0A36A]">
            Chester County · {moon.chesterDateLabel}
          </p>
          <p className="font-editorial text-xl text-[#F1E6D1] leading-tight">{moon.phaseName}</p>
          <p className="text-[11px] font-mono text-[#9B8050] mt-0.5">
            {monthMoonName} Cycle · Day {moon.ageDays}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close Tonight's Field Conditions"
        className="p-1.5 text-[#9B8050] hover:text-white rounded-sm cursor-pointer shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>

    {/* Illumination Progress Bar */}
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11px] font-mono">
        <span className="text-[#9B8050]">Lunar Illumination · {moon.sky.darkSkyRating}</span>
        <span className="text-[#F1E6D1] tabular-nums font-semibold">{moon.illuminationPct}%</span>
      </div>
      <div className="h-1.5 w-full rounded-sm bg-[#090B0E] border border-white/10 overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-[#9B8050] to-[#EFE3C8]"
          style={{ width: `${Math.max(3, moon.illuminationPct)}%` }}
        />
      </div>
    </div>

    {/* Tonight's Chester County Sky Schedule (Sunset / Dusk / True Dark / Sunrise) */}
    <div className="rounded-sm bg-[#0A0C10] border border-white/10 p-3 space-y-2">
      <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.16em] text-[#C0A36A]">
        <span>Tonight’s Field Sky (EST/EDT)</span>
        <span className={moon.sky.isAfterDarkNow ? 'text-[#F2A6AC]' : 'text-[#9B8050]'}>
          {moon.sky.isAfterDarkNow ? 'After Dark Now' : 'Daylight'}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs font-mono">
        <div className="flex items-center justify-between gap-2 py-1 border-b border-white/5">
          <span className="text-[#9B8050] inline-flex items-center gap-1">
            <Sunset className="w-3 h-3 text-[#C0A36A]" /> Sunset
          </span>
          <span className="text-[#F1E6D1] tabular-nums">{moon.sky.sunsetLabel}</span>
        </div>
        <div className="flex items-center justify-between gap-2 py-1 border-b border-white/5">
          <span className="text-[#9B8050]">Civil Dusk</span>
          <span className="text-[#F1E6D1] tabular-nums">{moon.sky.civilDuskLabel}</span>
        </div>
        <div className="flex items-center justify-between gap-2 py-1">
          <span className="text-[#9B8050] inline-flex items-center gap-1">
            <Moon className="w-3 h-3 text-[#D8C7A3]" /> Dark Sky
          </span>
          <span className="text-[#F1E6D1] tabular-nums">{moon.sky.astronomicalDarkLabel}</span>
        </div>
        <div className="flex items-center justify-between gap-2 py-1">
          <span className="text-[#9B8050] inline-flex items-center gap-1">
            <Sunrise className="w-3 h-3 text-[#C0A36A]" /> Sunrise
          </span>
          <span className="text-[#F1E6D1] tabular-nums">{moon.sky.sunriseLabel}</span>
        </div>
      </div>
    </div>

    {/* Upcoming Lunar Countdowns */}
    <div className="grid grid-cols-2 gap-2 text-xs font-mono">
      <div className="rounded-sm bg-[#0A0C10] border border-white/5 px-2.5 py-2">
        <p className="text-[10px] uppercase text-[#9B8050]">Next Full Moon</p>
        <p className="text-xs text-[#F1E6D1] tabular-nums mt-1">
          {moon.daysToFullMoon === 0 ? 'Tonight' : `${moon.nextFullMoonLabel} · ${moon.daysToFullMoon}d`}
        </p>
      </div>
      <div className="rounded-sm bg-[#0A0C10] border border-white/5 px-2.5 py-2">
        <p className="text-[10px] uppercase text-[#9B8050]">Next New Moon</p>
        <p className="text-xs text-[#F1E6D1] tabular-nums mt-1">
          {moon.daysToNewMoon === 0 ? 'Tonight' : `${moon.nextNewMoonLabel} · ${moon.daysToNewMoon}d`}
        </p>
      </div>
    </div>

    <p className="text-xs leading-relaxed text-[#E5E5E5]/75">{moon.fieldNote}</p>

    {onOpenAlmanac && (
      <button
        type="button"
        onClick={() => {
          onClose();
          onOpenAlmanac();
        }}
        className="w-full min-h-[42px] px-3 py-2 rounded-sm bg-[#8B0000] hover:bg-[#B32632] text-[#F1E6D1] text-[11px] font-mono uppercase tracking-wider transition-colors cursor-pointer"
      >
        Open Full Moon Almanac →
      </button>
    )}
  </div>
);

export const MoonPhaseBadge: React.FC<MoonPhaseBadgeProps> = ({ variant, onOpenAlmanac }) => {
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  // Refresh lunar & solar calculation every 15 minutes so long-open sessions stay accurate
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

  const { moon, monthMoonName } = useMemo(() => {
    void tick;
    const now = new Date();
    return {
      moon: getChesterCountyMoonPhase(now),
      monthMoonName: getTraditionalFullMoonName(now),
    };
  }, [tick]);

  if (variant === 'splash') {
    return (
      <div ref={wrapRef} className="relative mt-4 inline-flex flex-col items-center">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={`Tonight in Chester County: ${moon.phaseName}, ${moon.illuminationPct}% illuminated. Tap for field sky times.`}
          title={`Chester County Tonight (${moon.chesterDateLabel}) — ${moon.phaseName}, ${moon.illuminationPct}% lit. Tap for sunset & dark sky times.`}
          className="min-h-[40px] inline-flex items-center gap-2.5 rounded-full border border-[#9B8050]/45 hover:border-[#D8C7A3]/80 bg-[#12141A]/85 hover:bg-[#191C24]/95 px-4 py-1.5 backdrop-blur-sm shadow-lg shadow-black/40 cursor-pointer transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D8C7A3]"
        >
          <MoonDiscSvg phaseFraction={moon.phaseFraction} size={18} />
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-left text-[11px] font-mono">
            <span className="text-[#E4D5B4] font-medium">{moon.phaseName}</span>
            <span className="text-[#9B8050]">·</span>
            <span className="text-[#D8C7A3]/85 tabular-nums">{moon.illuminationPct}% lit</span>
            <span className="hidden sm:inline text-[#9B8050]">·</span>
            <span className="hidden sm:inline text-[#E5E5E5]/65 tabular-nums">
              Dusk {moon.sky.civilDuskLabel}
            </span>
          </div>
        </button>

        {open && (
          <div
            role="dialog"
            aria-label="Tonight in Chester County Field Conditions"
            className="absolute bottom-full mb-3 left-1/2 -translate-x-1/2 w-[min(21rem,calc(100vw-2rem))] z-50 rounded-md border border-[#9B8050]/50 bg-[#12141A]/95 backdrop-blur-xl p-4 shadow-[0_18px_48px_rgba(0,0,0,0.88)]"
          >
            <FieldConditionsPanel
              moon={moon}
              monthMoonName={monthMoonName}
              onClose={() => setOpen(false)}
              onOpenAlmanac={onOpenAlmanac}
            />
          </div>
        )}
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
        aria-label={`Chester County field conditions: ${moon.phaseName}, ${moon.illuminationPct}% illuminated, dusk at ${moon.sky.civilDuskLabel}`}
        title={`Tonight in Chester County: ${moon.phaseName} (${moon.illuminationPct}% lit) · Dusk ${moon.sky.civilDuskLabel}`}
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
              ? 'absolute right-0 top-full mt-2.5 w-[min(21rem,calc(100vw-1.75rem))] sm:w-80 z-50 rounded-md border border-[#9B8050]/45 bg-[#12141A]/95 backdrop-blur-xl p-4 shadow-[0_18px_48px_rgba(0,0,0,0.85)]'
              : 'fixed left-1/2 -translate-x-1/2 top-[calc(62px+var(--header-top-pad))] w-[min(21rem,calc(100vw-2rem))] sm:absolute sm:left-auto sm:translate-x-0 sm:right-0 sm:top-full sm:mt-2 sm:w-80 z-50 rounded-md border border-[#9B8050]/45 bg-[#12141A] p-4 shadow-[0_18px_48px_rgba(0,0,0,0.8)]'
          }
        >
          <FieldConditionsPanel
            moon={moon}
            monthMoonName={monthMoonName}
            onClose={() => setOpen(false)}
            onOpenAlmanac={onOpenAlmanac}
          />
        </div>
      )}
    </div>
  );
};
