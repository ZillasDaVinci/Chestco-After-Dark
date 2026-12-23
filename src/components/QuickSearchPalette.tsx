import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  Clock,
  Compass,
  Flame,
  GitBranch,
  Map as MapIcon,
  Radar,
  Search,
  X,
} from 'lucide-react';
import type { CaseCard } from '../data/caseCatalog';
import { fuzzyFilterCases } from '../lib/fuzzySearch';

export type QuickCommandAction =
  | 'radar'
  | 'passport'
  | 'web'
  | 'torch'
  | 'map'
  | 'timeline';

interface QuickSearchPaletteProps {
  open: boolean;
  onClose: () => void;
  cases: CaseCard[];
  onSelectCase: (caseItem: CaseCard) => void;
  onTriggerAction: (action: QuickCommandAction) => void;
}

const QUICK_TOOLS: Array<{
  id: QuickCommandAction;
  label: string;
  subtitle: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'radar',
    label: 'Near Me Now — Proximity Radar',
    subtitle: 'Find documented Chester County sites closest to you',
    icon: <Radar className="w-4 h-4 text-[#D43B47]" />,
  },
  {
    id: 'passport',
    label: 'Haunted Chester County Passport',
    subtitle: 'View your earned wax-seal field stamps & collector card',
    icon: <Award className="w-4 h-4 text-[#D8C7A3]" />,
  },
  {
    id: 'torch',
    label: 'Red-Light Field Torch & Compass',
    subtitle: 'Night-vision astronomy lantern + landmark compass',
    icon: <Flame className="w-4 h-4 text-[#F2A6AC]" />,
  },
  {
    id: 'web',
    label: 'Case Connection Web (Corkboard)',
    subtitle: 'Trace archival links across eras & townships',
    icon: <GitBranch className="w-4 h-4 text-[#C0A36A]" />,
  },
  {
    id: 'map',
    label: 'Interactive County Map',
    subtitle: 'Explore mapped locations across Chester County',
    icon: <MapIcon className="w-4 h-4 text-[#C0A36A]" />,
  },
  {
    id: 'timeline',
    label: 'Archive Timeline (1725–Now)',
    subtitle: 'Three centuries of Chester County history & folklore',
    icon: <Clock className="w-4 h-4 text-[#C0A36A]" />,
  },
];

export const QuickSearchPalette: React.FC<QuickSearchPaletteProps> = ({
  open,
  onClose,
  cases,
  onSelectCase,
  onTriggerAction,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const t = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(t);
  }, [open]);

  const caseMatches = useMemo(() => {
    const q = query.trim();
    if (!q) return cases.slice(0, 8).map((caseItem) => ({ caseItem, score: 1, matchedField: '' }));
    return fuzzyFilterCases(cases, q).slice(0, 10);
  }, [cases, query]);

  const matchingTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return QUICK_TOOLS;
    return QUICK_TOOLS.filter(
      (t) => t.label.toLowerCase().includes(q) || t.subtitle.toLowerCase().includes(q)
    );
  }, [query]);

  const totalItems = caseMatches.length + matchingTools.length;

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => (totalItems > 0 ? (i + 1) % totalItems : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => (totalItems > 0 ? (i - 1 + totalItems) % totalItems : 0));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (activeIndex < caseMatches.length) {
          const hit = caseMatches[activeIndex];
          if (hit) {
            onSelectCase(hit.caseItem);
            onClose();
          }
        } else {
          const tool = matchingTools[activeIndex - caseMatches.length];
          if (tool) {
            onTriggerAction(tool.id);
            onClose();
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, activeIndex, caseMatches, matchingTools, totalItems, onClose, onSelectCase, onTriggerAction]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quick Archive Search"
      className="fixed inset-0 z-[90] flex items-start justify-center bg-black/75 backdrop-blur-sm p-4 pt-14 sm:pt-20"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-[#111318] border border-[#9B8050]/50 rounded-md shadow-[0_24px_70px_rgba(0,0,0,0.9)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-white/10 bg-[#0B0D11]">
          <Search className="w-4 h-4 text-[#C0A36A] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search any case, town, year, or tool (typo-tolerant)..."
            aria-label="Search Chester County archive"
            className="flex-1 bg-transparent text-sm text-[#F5EFE3] placeholder:text-[#9B8050]/70 focus:outline-none min-h-[38px]"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick search"
            className="p-1.5 text-[#9B8050] hover:text-white cursor-pointer rounded-sm"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results */}
        <div className="max-h-[68vh] overflow-y-auto divide-y divide-white/10">
          {/* Matching Case Dossiers */}
          <div className="p-2.5 space-y-1">
            <p className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-[0.16em] text-[#9B8050] flex items-center justify-between">
              <span>{query.trim() ? 'Matching Case Dossiers' : 'Featured Archive Cases'}</span>
              <span className="tabular-nums">{caseMatches.length} shown</span>
            </p>
            {caseMatches.length === 0 ? (
              <p className="px-3 py-4 text-xs text-[#E5E5E5]/60">
                No case dossiers matched “{query}”. Try a town name (Malvern, Phoenixville, Oxford) or era (1777, 1832).
              </p>
            ) : (
              caseMatches.map(({ caseItem, matchedField }, idx) => {
                const selected = idx === activeIndex;
                return (
                  <button
                    key={caseItem.id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      onSelectCase(caseItem);
                      onClose();
                    }}
                    className={`w-full min-h-[48px] px-3 py-2 text-left rounded-sm flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                      selected ? 'bg-[#261215] text-[#F5EFE3]' : 'hover:bg-white/5 text-[#E5E5E5]'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2.5">
                      <BookOpen className="w-4 h-4 text-[#C0A36A] shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{caseItem.title}</p>
                        <p className="text-[11px] font-mono text-[#9B8050] truncate">
                          {caseItem.caseNumber} · {caseItem.municipality} · {caseItem.category}
                        </p>
                      </div>
                    </div>
                    {matchedField && (
                      <span className="text-[10px] font-mono text-[#D8C7A3]/80 shrink-0 hidden sm:inline">
                        {matchedField}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* Quick Field Tools */}
          {matchingTools.length > 0 && (
            <div className="p-2.5 space-y-1">
              <p className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-[0.16em] text-[#9B8050]">
                Field Tools &amp; Interactive Views
              </p>
              {matchingTools.map((tool, tIdx) => {
                const globalIdx = caseMatches.length + tIdx;
                const selected = globalIdx === activeIndex;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(globalIdx)}
                    onClick={() => {
                      onTriggerAction(tool.id);
                      onClose();
                    }}
                    className={`w-full min-h-[46px] px-3 py-2 text-left rounded-sm flex items-center gap-3 cursor-pointer transition-colors ${
                      selected ? 'bg-[#261215] text-[#F5EFE3]' : 'hover:bg-white/5 text-[#E5E5E5]'
                    }`}
                  >
                    <span className="shrink-0">{tool.icon}</span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{tool.label}</p>
                      <p className="text-[11px] text-[#E5E5E5]/60 truncate">{tool.subtitle}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Hints */}
        <div className="px-4 py-2 bg-[#0B0D11] border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#9B8050]">
          <span className="inline-flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5" />
            Tip: Press <kbd className="px-1.5 py-0.5 bg-[#191C22] rounded text-[#D8C7A3]">/</kbd> or{' '}
            <kbd className="px-1.5 py-0.5 bg-[#191C22] rounded text-[#D8C7A3]">⌘K</kbd> anytime
          </span>
          <span>↑↓ Navigate · Enter Open · Esc Close</span>
        </div>
      </div>
    </div>
  );
};
