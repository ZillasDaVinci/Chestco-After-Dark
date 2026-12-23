import React, { useEffect, useState } from 'react';
import { BookOpen, Headphones, Play, X } from 'lucide-react';
import { catalog, type CaseCard } from '../data/caseCatalog';
import {
  PROGRESS_CHANGE_EVENT,
  clearNarrationResume,
  clearReadingProgress,
  formatPlaybackClock,
  getNarrationResumeList,
  getReadingProgressList,
  type NarrationResumeEntry,
  type ReadingProgressEntry,
} from '../lib/offlineArchive';
import { trackVisitor } from '../lib/visitorIntelligence';

interface ContinueActivityStripProps {
  onOpenCase: (cf: Pick<CaseCard, 'id' | 'title' | 'caseNumber' | 'municipality'>) => void;
}

const TAB_LABELS: Record<ReadingProgressEntry['tab'], string> = {
  overview: 'Overview',
  fact: 'Fact vs. Folklore',
  timeline: 'Timeline',
  sources: 'Sources',
};

export const ContinueActivityStrip: React.FC<ContinueActivityStripProps> = ({ onOpenCase }) => {
  const [reading, setReading] = useState<ReadingProgressEntry | null>(
    () => getReadingProgressList()[0] ?? null
  );
  const [listening, setListening] = useState<NarrationResumeEntry | null>(
    () => getNarrationResumeList()[0] ?? null
  );

  useEffect(() => {
    const sync = () => {
      setReading(getReadingProgressList()[0] ?? null);
      setListening(getNarrationResumeList()[0] ?? null);
    };
    window.addEventListener(PROGRESS_CHANGE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PROGRESS_CHANGE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  if (!reading && !listening) return null;

  const listeningCase = listening?.caseId
    ? catalog.cases.find((c) => c.id.toLowerCase() === listening.caseId?.toLowerCase())
    : null;

  return (
    <section
      aria-label="Continue reading and resume listening"
      className="grid grid-cols-1 md:grid-cols-2 gap-4"
    >
      {reading && (
        <div className="bg-[#15171B] border border-[#9B8050]/35 rounded-sm p-4 sm:p-5 flex items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <p className="text-[10px] font-mono uppercase tracking-[0.16em] text-[#C0A36A] flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5" />
              Continue Reading · {TAB_LABELS[reading.tab]}
            </p>
            <h3 className="font-editorial text-xl text-[#E5E5E5] truncate">{reading.title}</h3>
            <p className="text-xs text-[#E5E5E5]/65 truncate">
              {reading.caseNumber} · {reading.municipality}
              {reading.scrollPct > 0 ? ` · ${reading.scrollPct}% through section` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                trackVisitor('eng_continue_reading');
                onOpenCase({
                  id: reading.caseId,
                  caseNumber: reading.caseNumber,
                  title: reading.title,
                  municipality: reading.municipality,
                });
              }}
              className="min-h-[40px] px-3.5 bg-[#8B0000] hover:bg-[#B32632] text-xs font-medium text-[#E5E5E5] rounded-sm cursor-pointer transition-colors whitespace-nowrap"
            >
              Resume
            </button>
            <button
              type="button"
              onClick={() => clearReadingProgress(reading.caseId)}
              aria-label="Dismiss continue reading item"
              className="w-9 h-9 flex items-center justify-center text-[#E5E5E5]/45 hover:text-[#E5E5E5] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {listening && (
        <div className="bg-[#15171B] border border-[#9B8050]/35 rounded-sm p-4 sm:p-5 flex items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <p className="text-[10px] font-mono uppercase tracking-[0.16em] text-[#C0A36A] flex items-center gap-1.5">
              <Headphones className="w-3.5 h-3.5" />
              Resume Listening · {formatPlaybackClock(listening.currentTime)}
              {listening.duration > 0 ? ` / ${formatPlaybackClock(listening.duration)}` : ''}
            </p>
            <h3 className="font-editorial text-xl text-[#E5E5E5] truncate">
              {listeningCase ? listeningCase.title : listening.title}
            </h3>
            <p className="text-xs text-[#E5E5E5]/65 truncate">
              {listening.title} · {listening.narrator === 'am_michael' ? 'Michael' : 'Heart'}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {listeningCase && (
              <button
                type="button"
                onClick={() => {
                  trackVisitor('eng_audio_resume');
                  onOpenCase({
                    id: listeningCase.id,
                    caseNumber: listeningCase.caseNumber,
                    title: listeningCase.title,
                    municipality: listeningCase.municipality,
                  });
                }}
                className="min-h-[40px] px-3.5 bg-[#1F1A12] hover:bg-[#2C2418] border border-[#C0A36A]/55 text-xs font-medium text-[#EFE3C8] rounded-sm flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Open Case
              </button>
            )}
            <button
              type="button"
              onClick={() => clearNarrationResume(listening.id)}
              aria-label="Dismiss resume listening item"
              className="w-9 h-9 flex items-center justify-center text-[#E5E5E5]/45 hover:text-[#E5E5E5] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
