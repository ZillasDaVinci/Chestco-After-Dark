import React, { useMemo, useState } from 'react';
import { ArrowLeft, Clock, Search } from 'lucide-react';
import type { CaseFile } from '../types';

type TimelineEraId = 'all' | 'colonial' | 'revolutionary' | 'nineteenth' | 'twentieth' | 'modern';

const TIMELINE_ERAS: Array<{ id: TimelineEraId; label: string; min: number; max: number }> = [
  { id: 'all', label: 'All Eras (1700–Now)', min: 1700, max: 2026 },
  { id: 'colonial', label: 'Colonial (1700–1775)', min: 1700, max: 1775 },
  { id: 'revolutionary', label: 'Revolutionary (1776–1799)', min: 1776, max: 1799 },
  { id: 'nineteenth', label: '19th Century (1800–1899)', min: 1800, max: 1899 },
  { id: 'twentieth', label: '20th Century (1900–1999)', min: 1900, max: 1999 },
  { id: 'modern', label: 'Modern (2000–Present)', min: 2000, max: 2026 },
];

function extractNumericYear(raw: string | undefined): number | null {
  if (!raw) return null;
  const match = raw.match(/\b(1[6-9]\d{2}|20[0-2]\d)\b/);
  return match ? Number(match[1]) : null;
}

interface ArchiveTimelineViewProps {
  cases: CaseFile[];
  onOpenCase: (caseFile: CaseFile) => void;
  onBackToArchive: () => void;
}

export const ArchiveTimelineView: React.FC<ArchiveTimelineViewProps> = ({
  cases,
  onOpenCase,
  onBackToArchive,
}) => {
  const [timelineEra, setTimelineEra] = useState<TimelineEraId>('all');
  const [timelineMaxYear, setTimelineMaxYear] = useState<number>(2026);
  const [timelineQuery, setTimelineQuery] = useState('');

  const allTimelineEntries = useMemo(() => {
    const entries: Array<{
      id: string;
      yearNum: number;
      yearLabel: string;
      eventType: string;
      title: string;
      description: string;
      caseFile: CaseFile;
    }> = [];

    for (const c of cases) {
      if (Array.isArray(c.timeline) && c.timeline.length > 0) {
        c.timeline.forEach((ev, idx) => {
          const parsed = extractNumericYear(ev.year) ?? extractNumericYear(c.historicalPeriod) ?? 1850;
          entries.push({
            id: `${c.id}-ev-${idx}`,
            yearNum: parsed,
            yearLabel: ev.year || String(parsed),
            eventType: ev.type || 'Historical Record',
            title: ev.title,
            description: ev.description,
            caseFile: c,
          });
        });
      } else {
        const parsed = extractNumericYear(c.historicalPeriod) ?? 1850;
        entries.push({
          id: `${c.id}-fallback`,
          yearNum: parsed,
          yearLabel: c.historicalPeriod || String(parsed),
          eventType: c.category,
          title: c.title,
          description: c.summary,
          caseFile: c,
        });
      }
    }

    return entries.sort((a, b) => a.yearNum - b.yearNum || a.caseFile.caseNumber.localeCompare(b.caseFile.caseNumber));
  }, [cases]);

  const filteredTimelineEntries = useMemo(() => {
    const era = TIMELINE_ERAS.find((e) => e.id === timelineEra) ?? TIMELINE_ERAS[0];
    const q = timelineQuery.trim().toLowerCase();
    return allTimelineEntries.filter((item) => {
      if (item.yearNum < era.min || item.yearNum > era.max) return false;
      if (item.yearNum > timelineMaxYear) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.caseFile.title.toLowerCase().includes(q) ||
        item.caseFile.municipality.toLowerCase().includes(q) ||
        item.caseFile.caseNumber.toLowerCase().includes(q) ||
        item.yearLabel.toLowerCase().includes(q)
      );
    });
  }, [allTimelineEntries, timelineEra, timelineMaxYear, timelineQuery]);

  return (
    <section className="space-y-6 pb-12" aria-label="Chester County Interactive Timeline 1725 to Present">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToArchive}
          className="min-h-[40px] px-3 py-2 text-sm text-[#D8C7A3] hover:text-[#E5E5E5] inline-flex items-center gap-2 cursor-pointer transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Case Archive
        </button>
      </div>

      <div className="bg-gradient-to-br from-[#211E19] via-[#15171B] to-[#0E1014] border border-[#9B8050]/30 rounded-sm p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#C0A36A] flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              Chronological County Dossier Scrubber
            </p>
            <h2 className="font-editorial text-3xl sm:text-4xl text-[#F5EFE3] mt-1">
              Chester County Interactive Timeline (1725–Present)
            </h2>
            <p className="text-xs sm:text-sm text-[#E5E5E5]/70 mt-1 max-w-2xl">
              Scrub through three centuries of documented Chester County history, colonial taverns, Revolutionary War skirmishes, institutional records, and folklore across all {cases.length} published dossiers.
            </p>
          </div>
          <div className="text-right font-mono">
            <p className="text-[11px] uppercase tracking-wider text-[#9B8050]">Events Matching</p>
            <p className="text-2xl text-[#EFE3C8] tabular-nums">{filteredTimelineEntries.length}</p>
          </div>
        </div>

        {/* Era filter strip */}
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter timeline by historical era">
          {TIMELINE_ERAS.map((era) => {
            const active = timelineEra === era.id;
            return (
              <button
                key={era.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setTimelineEra(era.id);
                  if (timelineMaxYear < era.min) {
                    setTimelineMaxYear(era.max);
                  }
                }}
                className={`min-h-[38px] px-3 py-1.5 rounded-sm text-xs font-medium border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#8B0000] border-[#B32632] text-[#F5EFE3]'
                    : 'bg-[#0F1115] border-[#9B8050]/25 text-[#D8C7A3]/80 hover:border-[#9B8050]/55 hover:text-[#F5EFE3]'
                }`}
              >
                {era.label}
              </button>
            );
          })}
        </div>

        {/* Year scrubber slider + search */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          <div className="lg:col-span-7 bg-[#0C0E12] border border-white/10 rounded-sm p-4 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-mono">
              <label htmlFor="archive-timeline-scrubber" className="text-[#9B8050] uppercase tracking-wider">
                Timeline Ceiling Scrubber
              </label>
              <span className="text-[#EFE3C8] tabular-nums">
                Showing through year {timelineMaxYear}
              </span>
            </div>
            <input
              id="archive-timeline-scrubber"
              type="range"
              min={1725}
              max={2026}
              step={1}
              value={timelineMaxYear}
              onChange={(e) => setTimelineMaxYear(Number(e.target.value))}
              className="w-full accent-[#B32632] cursor-pointer"
            />
            <div className="flex justify-between text-[11px] font-mono text-[#9B8050]/80 tabular-nums">
              <span>1725</span>
              <span>1777</span>
              <span>1850</span>
              <span>1925</span>
              <span>2026</span>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-1.5">
            <label htmlFor="archive-timeline-search" className="block text-[11px] font-mono uppercase tracking-wider text-[#9B8050]">
              Filter by Town, Site, or Keyword
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-[#9B8050] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                id="archive-timeline-search"
                type="text"
                value={timelineQuery}
                onChange={(e) => setTimelineQuery(e.target.value)}
                placeholder="e.g. Malvern, 1777, Pennhurst, Brandywine..."
                className="w-full min-h-[42px] bg-[#0C0E12] border border-[#9B8050]/35 rounded-sm pl-9 pr-3 text-sm text-[#E5E5E5] focus:outline-none focus:border-[#B32632]"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Chronological vertical rail */}
      {filteredTimelineEntries.length === 0 ? (
        <div className="bg-[#15171B] border border-[#9B8050]/20 rounded-sm p-8 text-center space-y-3">
          <p className="text-sm text-[#D8C7A3]">No timeline records match that era and year range.</p>
          <button
            type="button"
            onClick={() => {
              setTimelineEra('all');
              setTimelineMaxYear(2026);
              setTimelineQuery('');
            }}
            className="min-h-[38px] px-4 py-1.5 rounded-sm border border-[#9B8050]/45 text-xs text-[#D8C7A3] hover:text-white cursor-pointer"
          >
            Reset Timeline Filters
          </button>
        </div>
      ) : (
        <div className="relative pl-5 sm:pl-7 border-l border-[#9B8050]/35 space-y-4">
          {filteredTimelineEntries.map((item) => (
            <article
              key={item.id}
              className="relative bg-[#15171B] border border-[#9B8050]/20 hover:border-[#9B8050]/50 rounded-sm p-4 sm:p-5 transition-colors"
            >
              <span
                className="absolute -left-[25px] sm:-left-[33px] top-6 w-2.5 h-2.5 rounded-full bg-[#B32632] ring-4 ring-[#08090B]"
                aria-hidden="true"
              />
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono">
                    <span className="text-[#F5EFE3] font-semibold tabular-nums">{item.yearLabel}</span>
                    <span className="text-[#9B8050]">·</span>
                    <span className="text-[#C0A36A]">{item.caseFile.caseNumber}</span>
                    <span className="text-[#9B8050]">·</span>
                    <span className="text-[#D8C7A3]/80">{item.caseFile.municipality}</span>
                    <span className="text-[#9B8050]">·</span>
                    <span className="text-[#9B8050]">{item.eventType}</span>
                  </div>
                  <h3 className="font-editorial text-xl sm:text-2xl text-[#F5EFE3] leading-snug">
                    {item.title}
                  </h3>
                  <p className="text-xs font-medium text-[#D8C7A3]/90">
                    Dossier: {item.caseFile.title}
                  </p>
                  <p className="text-sm text-[#E5E5E5]/78 leading-relaxed max-w-3xl">
                    {item.description}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenCase(item.caseFile)}
                  className="min-h-[38px] px-3.5 py-2 bg-[#0F1115] hover:bg-[#8B0000] border border-[#9B8050]/40 hover:border-[#B32632] text-xs font-medium text-[#D8C7A3] hover:text-white rounded-sm transition-colors cursor-pointer shrink-0 whitespace-nowrap self-start"
                >
                  Open Case File →
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
};
