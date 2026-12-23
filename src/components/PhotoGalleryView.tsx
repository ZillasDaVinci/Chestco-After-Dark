import React, { useMemo, useState } from 'react';
import { BookOpen, ExternalLink, ImageOff } from 'lucide-react';
import { CaseFile } from '../types';
import { CaseCoverPlate } from './CaseCoverPlate';
import { ThenVsNowSlider } from './ThenVsNowSlider';

interface PhotoGalleryViewProps {
  cases: CaseFile[];
  onOpenCase: (caseFile: CaseFile) => void;
}

export const PhotoGalleryView: React.FC<PhotoGalleryViewProps> = ({ cases, onOpenCase }) => {
  const entries = cases.flatMap((c) =>
    c.media.map((m) => ({ ...m, caseFile: c }))
  );

  const illustratedCases = useMemo(
    () => cases.filter((c) => Boolean(c.coverImage)),
    [cases]
  );

  const featuredShowcase = useMemo(
    () => illustratedCases.slice(0, 8),
    [illustratedCases]
  );

  const [selectedCompareId, setSelectedCompareId] = useState<string>(
    () => featuredShowcase[0]?.id || ''
  );

  const activeCompareCase = useMemo(
    () =>
      featuredShowcase.find((c) => c.id === selectedCompareId) ||
      featuredShowcase[0] ||
      null,
    [featuredShowcase, selectedCompareId]
  );

  return (
    <div className="space-y-12 pb-10">
      {/* Interactive Then vs. Now Featured Showcase */}
      {activeCompareCase && (
        <section aria-label="Chester County Then versus Now Comparison" className="space-y-4">
          <div className="border-b border-[#9B8050]/25 pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <p className="text-xs font-mono text-[#9B8050] uppercase tracking-widest mb-1">
                Interactive Archival Reveal
              </p>
              <h2 className="text-3xl sm:text-4xl font-editorial text-[#E5E5E5]">
                Chester County: Then vs. Now
              </h2>
              <p className="text-sm text-[#E5E5E5]/70 mt-1 max-w-2xl">
                Slide across each landmark to compare its antique sepia plate study with the modern Chester County After-Dark view.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenCase(activeCompareCase)}
              className="min-h-[42px] px-4 py-2 bg-[#8B0000] hover:bg-[#B32632] text-xs font-medium text-white rounded-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap self-start sm:self-end transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5" />
              Open {activeCompareCase.caseNumber} Dossier
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-8">
              <ThenVsNowSlider caseFile={activeCompareCase} />
            </div>
            <div className="lg:col-span-4 space-y-2">
              <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#9B8050]">
                Select Site to Compare
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-1.5">
                {featuredShowcase.map((c) => {
                  const active = c.id === activeCompareCase.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedCompareId(c.id)}
                      className={`min-h-[44px] px-3 py-2 text-left rounded-sm border cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#231417] border-[#C43C48] text-[#F5EFE3]'
                          : 'bg-[#121419] border-white/10 hover:border-[#9B8050]/50 text-[#D8C7A3]/80 hover:text-white'
                      }`}
                    >
                      <p className="text-[10px] font-mono text-[#9B8050]">
                        {c.caseNumber} · {c.municipality}
                      </p>
                      <p className="text-sm font-medium truncate">{c.title}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Generated Illustrative Case Artwork */}
      <section className="space-y-5">
        <div className="border-b border-[#9B8050]/25 pb-5">
          <p className="text-xs font-mono text-[#9B8050] uppercase tracking-widest mb-1">
            Illustrative Visual Companion
          </p>
          <h2 className="text-3xl sm:text-4xl font-editorial text-[#E5E5E5]">
            Case File Atmospheric Gallery
          </h2>
          <p className="text-sm text-[#E5E5E5]/70 mt-1 max-w-3xl">
            Every generated image in this gallery belongs exclusively to a single Chester County case file — zero photos are ever reused across cases. Currently {illustratedCases.length} of {cases.length} cases have completed one-of-a-kind illustrative artwork; the remainder display bespoke archival dossier plates until their individual generation batch runs.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {cases.map((c) => (
            <button
              key={c.id}
              onClick={() => onOpenCase(c)}
              className="archive-card-cv text-left bg-[#15171B] hover:bg-[#1D2026] border border-[#9B8050]/20 hover:border-[#9B8050]/50 rounded-sm overflow-hidden flex flex-col cursor-pointer transition-colors"
            >
              <CaseCoverPlate caseFile={c} className="h-40" />
              <div className="p-3.5 space-y-1">
                <p className="text-[10px] font-mono text-[#9B8050]">
                  {c.caseNumber} · {c.municipality}
                </p>
                <h3 className="text-lg font-editorial text-[#E5E5E5] leading-snug line-clamp-1">
                  {c.title}
                </h3>
                <p className="text-[11px] text-[#E5E5E5]/60 line-clamp-2">
                  {c.coverCaption || 'Dedicated unique artwork queued for next batch.'}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Authentic Archival Media Citations */}
      <section className="space-y-5">
        <div className="border-b border-[#9B8050]/25 pb-5">
          <p className="text-xs font-mono text-[#9B8050] uppercase tracking-widest mb-1">
            Licensing-Verified Media Catalog
          </p>
          <h2 className="text-3xl font-editorial text-[#E5E5E5]">
            Historical Photo & Document Citations
          </h2>
          <p className="text-sm text-[#E5E5E5]/70 mt-1 max-w-3xl">
            Every cataloged archival visual record cites its holding institution, reference number, and licensing status. Consult the original institution directly to view restricted historical reproductions.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {entries.map((item) => (
            <div key={item.id} className="archive-card-cv bg-[#15171B] border border-[#9B8050]/20 rounded-sm overflow-hidden flex flex-col">
              <div className="h-32 bg-[#08090B] border-b border-white/10 flex flex-col items-center justify-center p-4 text-center gap-1.5">
                <ImageOff className="w-6 h-6 text-[#9B8050]/65" />
                <p className="text-[10px] font-mono text-[#9B8050] uppercase tracking-wider">
                  {item.licensingStatus}
                </p>
                <p className="text-[11px] text-[#E5E5E5]/55">
                  Authentic archival scan held externally
                </p>
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-[11px] font-mono text-[#9B8050]">
                    {item.caseFile.caseNumber} · {item.type}
                  </p>
                  <h3 className="text-xl font-editorial text-[#E5E5E5]">{item.title}</h3>
                  <p className="text-xs text-[#D8C7A3]/80">{item.sourceInstitution}</p>
                  <p className="text-xs text-[#E5E5E5]/65 leading-relaxed">{item.notes}</p>
                </div>
                <div className="flex items-center justify-between pt-3 border-t border-white/10 text-xs">
                  <button
                    onClick={() => onOpenCase(item.caseFile)}
                    className="text-[#D8C7A3] hover:text-[#E5E5E5] underline underline-offset-4 cursor-pointer"
                  >
                    Open Case File
                  </button>
                  {item.sourceUrl && (
                    <a
                      href={item.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#9B8050] hover:text-[#D8C7A3]"
                    >
                      Archive <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
