import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Layers } from 'lucide-react';
import type { CaseFile } from '../types';

interface ThenVsNowSliderProps {
  caseFile: CaseFile;
  className?: string;
  compact?: boolean;
}

export const ThenVsNowSlider: React.FC<ThenVsNowSliderProps> = ({
  caseFile,
  className = '',
  compact = false,
}) => {
  const [position, setPosition] = useState<number>(50);
  const [dragging, setDragging] = useState<boolean>(false);
  const frameRef = useRef<HTMLDivElement>(null);

  const historicalMedia = useMemo(
    () =>
      (caseFile.media || []).find(
        (m) => Boolean(m.imageUrl) && m.type === 'Historical Photograph'
      ) || null,
    [caseFile.media]
  );

  const modernImage = caseFile.coverImage || '';
  const archivalImage = historicalMedia?.imageUrl || modernImage;
  const hasSeparateHistoricalPhoto = Boolean(historicalMedia?.imageUrl);

  const updateFromClientX = useCallback((clientX: number) => {
    const el = frameRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setPosition(Math.max(4, Math.min(96, pct)));
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    updateFromClientX(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragging(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setPosition((p) => Math.max(4, p - 5));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setPosition((p) => Math.min(96, p + 5));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setPosition(4);
    } else if (e.key === 'End') {
      e.preventDefault();
      setPosition(96);
    }
  };

  if (!modernImage) return null;

  const earliestYear =
    caseFile.earliestDocumentedAccount ||
    caseFile.historicalRecord.constructionDate ||
    caseFile.historicalPeriod;

  return (
    <div className={`bg-[#15171B] border border-[#9B8050]/30 rounded-sm overflow-hidden ${className}`}>
      {/* Header Bar */}
      <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#C0A36A] flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5" />
            Then vs. Now · Interactive Plate Reveal
          </p>
          <p className="text-xs text-[#E5E5E5]/70 mt-0.5 truncate">
            {caseFile.caseNumber} · {caseFile.municipality} · {earliestYear}
          </p>
        </div>

        <div className="flex items-center gap-1 text-[11px] font-mono" role="group" aria-label="Quick comparison presets">
          <button
            type="button"
            onClick={() => setPosition(88)}
            className={`min-h-[34px] px-2.5 py-1 rounded-sm border cursor-pointer transition-colors ${
              position >= 75
                ? 'bg-[#261F15] border-[#D8C7A3] text-[#F5EFE3]'
                : 'bg-[#0C0E12] border-white/10 text-[#D8C7A3]/75 hover:text-white'
            }`}
          >
            Then
          </button>
          <button
            type="button"
            onClick={() => setPosition(50)}
            className={`min-h-[34px] px-2.5 py-1 rounded-sm border cursor-pointer transition-colors ${
              position > 25 && position < 75
                ? 'bg-[#261F15] border-[#D8C7A3] text-[#F5EFE3]'
                : 'bg-[#0C0E12] border-white/10 text-[#D8C7A3]/75 hover:text-white'
            }`}
          >
            50/50
          </button>
          <button
            type="button"
            onClick={() => setPosition(12)}
            className={`min-h-[34px] px-2.5 py-1 rounded-sm border cursor-pointer transition-colors ${
              position <= 25
                ? 'bg-[#261F15] border-[#D8C7A3] text-[#F5EFE3]'
                : 'bg-[#0C0E12] border-white/10 text-[#D8C7A3]/75 hover:text-white'
            }`}
          >
            Now
          </button>
        </div>
      </div>

      {/* Interactive Split Frame */}
      <div
        ref={frameRef}
        role="slider"
        tabIndex={0}
        aria-label={`Compare archival plate and modern after-dark scene for ${caseFile.title}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(position)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
        className={`relative w-full select-none overflow-hidden bg-[#08090B] cursor-ew-resize touch-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#D8C7A3] ${
          compact ? 'h-56 sm:h-64' : 'h-64 sm:h-80 md:h-[360px]'
        }`}
      >
        {/* Base Layer: Modern After-Dark Scene */}
        <img
          src={modernImage}
          alt={`${caseFile.title} — modern after-dark scene`}
          loading="lazy"
          decoding="async"
          draggable={false}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center scale-[1.09] pointer-events-none"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#08090B]/65 via-transparent to-[#08090B]/35 pointer-events-none" />

        {/* Clipped Top Layer: Archival Wet-Plate / Historical Comparison */}
        <div
          className="absolute inset-0 overflow-hidden pointer-events-none"
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        >
          <img
            src={archivalImage}
            alt={
              hasSeparateHistoricalPhoto
                ? `${caseFile.title} — archival historical photograph`
                : `${caseFile.title} — archival sepia plate study`
            }
            loading="lazy"
            decoding="async"
            draggable={false}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center scale-[1.09]"
            style={
              hasSeparateHistoricalPhoto
                ? { filter: 'sepia(18%) contrast(1.06)' }
                : { filter: 'grayscale(100%) sepia(56%) contrast(1.22) brightness(0.84)' }
            }
          />
          {/* Subtle antique plate vignette & scan-line patina */}
          <div
            className="absolute inset-0"
            style={{
              backgroundImage:
                'radial-gradient(circle at center, transparent 42%, rgba(16,11,6,0.72) 100%), repeating-linear-gradient(0deg, rgba(216,199,163,0.03) 0px, rgba(216,199,163,0.03) 1px, transparent 1px, transparent 3px)',
            }}
          />
        </div>

        {/* Top Corner Labels */}
        <div className="absolute top-3 left-3 z-10 pointer-events-none bg-[#08090B]/80 backdrop-blur-sm border border-[#9B8050]/45 px-2.5 py-1 rounded-sm text-[10px] font-mono uppercase tracking-[0.14em] text-[#E4D5B4]">
          {hasSeparateHistoricalPhoto
            ? `Archival Photo · ${historicalMedia?.date || caseFile.historicalPeriod}`
            : `Archival Plate · ${caseFile.historicalPeriod}`}
        </div>
        <div className="absolute top-3 right-3 z-10 pointer-events-none bg-[#08090B]/80 backdrop-blur-sm border border-white/15 px-2.5 py-1 rounded-sm text-[10px] font-mono uppercase tracking-[0.14em] text-[#F5EFE3]">
          Modern After-Dark
        </div>

        {/* Vertical Brass Divider & Drag Handle */}
        <div
          aria-hidden="true"
          className="absolute inset-y-0 z-20 pointer-events-none"
          style={{ left: `${position}%` }}
        >
          <div className="absolute inset-y-0 -translate-x-1/2 w-[2px] bg-[#E4D5B4] shadow-[0_0_12px_rgba(0,0,0,0.9)]" />
          <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 h-11 w-11 rounded-full bg-[#12141A]/95 border-2 border-[#E4D5B4] shadow-[0_6px_22px_rgba(0,0,0,0.85)] flex items-center justify-center text-[#F5EFE3]">
            <ChevronLeft className="w-3.5 h-3.5 -mr-0.5" />
            <ChevronRight className="w-3.5 h-3.5 -ml-0.5" />
          </div>
        </div>

        {/* Bottom Caption Strip */}
        <div className="absolute bottom-2.5 left-3 right-3 z-10 pointer-events-none flex items-center justify-between gap-3 text-[11px] font-mono text-[#D8C7A3]/90">
          <span className="truncate drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
            Drag or use arrow keys to compare
          </span>
          <span className="tabular-nums shrink-0 bg-[#08090B]/75 px-2 py-0.5 rounded-sm border border-white/10">
            {Math.round(position)}% / {Math.round(100 - position)}%
          </span>
        </div>
      </div>

      {/* Honest Archival Provenance Footer */}
      <div className="px-4 py-2.5 bg-[#0C0E12] border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#E5E5E5]/65">
        <span>
          {hasSeparateHistoricalPhoto
            ? `Archival source: ${historicalMedia?.sourceInstitution} (${historicalMedia?.licensingStatus}).`
            : `Atmospheric sepia plate study paired with the modern ${caseFile.caseNumber} dossier cover.`}
        </span>
        <span className="font-mono text-[#9B8050] tabular-nums">{caseFile.caseNumber}</span>
      </div>
    </div>
  );
};
