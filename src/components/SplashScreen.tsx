import React from 'react';
import { ArrowRight } from 'lucide-react';
import { ARCHIVE_CONSTANTS } from '../data/archiveMedia';

interface SplashScreenProps {
  onEnter: () => void;
  reducedMotion: boolean;
  onToggleReducedMotion: () => void;
  caseCount?: number;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  onEnter,
  reducedMotion,
  onToggleReducedMotion,
  caseCount = 28,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-start sm:justify-center bg-[#08090B] text-[#E5E5E5] overflow-y-auto px-6 py-6"
      role="dialog"
      aria-label="ChestCo. After Dark title screen"
    >
      {/* Atmospheric fog backdrop + centered Chester County map outline */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
        <img
          src={ARCHIVE_CONSTANTS.heroMistBg}
          alt=""
          referrerPolicy="no-referrer"
          className={`absolute inset-0 h-full w-full object-cover opacity-40 ${reducedMotion ? '' : 'fog-layer'}`}
        />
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
        {/* Official badge logo */}
        <div className="w-36 h-36 sm:w-44 sm:h-44 rounded-[26%] overflow-hidden shadow-2xl shadow-black/95 mb-7 bg-[#08090B]">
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

        {/* Hairline accent divider */}
        <div className="mt-7 w-48 h-px bg-[#E5E5E5]/15 overflow-hidden">
          <div className={`h-full bg-[#B32632] ${reducedMotion ? 'w-full' : 'unlock-bar'}`} />
        </div>

        <div className="mt-8 flex flex-col items-center gap-3.5 w-full">
          <button
            type="button"
            onClick={onEnter}
            className="w-full max-w-[260px] min-h-[50px] px-8 py-3 bg-[#8B0000] hover:bg-[#B32632] active:scale-[0.99] text-[#E5E5E5] text-sm font-medium tracking-wider uppercase rounded-sm transition-all duration-150 cursor-pointer border border-[#B32632]/70 shadow-xl shadow-black/60 inline-flex items-center justify-center gap-2.5"
          >
            <span>Enter the Archives</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>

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

        <p className="mt-8 text-[11px] text-[#E5E5E5]/40 max-w-xs leading-relaxed">
          Real history. Documented legends. Unanswered questions. Independent archive — not affiliated with or endorsed by any historical institution.
        </p>
      </div>
    </div>
  );
};
