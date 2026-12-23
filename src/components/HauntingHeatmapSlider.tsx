import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Clock, Flame, Pause, Play, RotateCcw } from 'lucide-react';
import type { CaseFile } from '../types';

interface HauntingHeatmapSliderProps {
  cases: CaseFile[];
  onOpenCase: (cf: CaseFile) => void;
}

const MIN_YEAR = 1725;
const MAX_YEAR = 2026;

function extractEarliestYear(cf: CaseFile): number {
  const combined = [
    cf.earliestDocumentedAccount || '',
    cf.historicalPeriod || '',
    ...(cf.timeline || []).map((t) => t.year),
  ].join(' ');
  const matches = combined.match(/\b(17\d{2}|18\d{2}|19\d{2}|20[0-2]\d)\b/g);
  if (matches && matches.length > 0) {
    const years = matches.map(Number).filter((y) => y >= 1700 && y <= MAX_YEAR);
    if (years.length > 0) return Math.min(...years);
  }
  if (/18th|colonial|revolution/i.test(combined)) return 1777;
  if (/19th|victorian|civil war/i.test(combined)) return 1850;
  if (/20th/i.test(combined)) return 1945;
  return 1975;
}

function getEraLabel(year: number): string {
  if (year < 1775) return 'Colonial Frontier & Early Taverns';
  if (year < 1800) return 'Revolutionary War Corridor (Brandywine & Paoli)';
  if (year < 1865) return 'Railroads, Canals & Underground Railroad Era';
  if (year < 1920) return 'Victorian Asylums, Mills & Folklore Boom';
  if (year < 1980) return '20th-Century Legends & Institutional Closures';
  return 'Modern Chester County Archive Era';
}

export const HauntingHeatmapSlider: React.FC<HauntingHeatmapSliderProps> = ({ cases, onOpenCase }) => {
  const [year, setYear] = useState(MAX_YEAR);
  const [playing, setPlaying] = useState(false);
  const [selectedCase, setSelectedCase] = useState<CaseFile | null>(null);

  const plottedCases = useMemo(() => {
    const withCoords = cases.filter((c) => Boolean(c.coordinates));
    if (withCoords.length === 0) return [];
    const lats = withCoords.map((c) => c.coordinates!.lat);
    const lngs = withCoords.map((c) => c.coordinates!.lng);
    const minLat = Math.min(...lats) - 0.03;
    const maxLat = Math.max(...lats) + 0.03;
    const minLng = Math.min(...lngs) - 0.04;
    const maxLng = Math.max(...lngs) + 0.04;

    return withCoords.map((cf) => {
      const originYear = extractEarliestYear(cf);
      const x = 44 + ((cf.coordinates!.lng - minLng) / Math.max(0.05, maxLng - minLng)) * 552;
      const y = 316 - ((cf.coordinates!.lat - minLat) / Math.max(0.05, maxLat - minLat)) * 272;
      return { cf, originYear, x, y };
    });
  }, [cases]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setYear((prev) => {
        if (prev >= MAX_YEAR) {
          setPlaying(false);
          return MAX_YEAR;
        }
        return Math.min(MAX_YEAR, prev + 4);
      });
    }, 120);
    return () => window.clearInterval(timer);
  }, [playing]);

  const activeNodes = useMemo(
    () => plottedCases.filter((p) => p.originYear <= year),
    [plottedCases, year],
  );

  const topTowns = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of activeNodes) {
      counts.set(n.cf.municipality, (counts.get(n.cf.municipality) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
  }, [activeNodes]);

  return (
    <section aria-label="Chester County Haunting Heatmap and Historical Era Slider" className="space-y-6">
      <div className="bg-[#15171B] border border-[#9B8050]/35 rounded-sm p-5 sm:p-7 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
          <div className="space-y-1.5">
            <p className="text-xs font-mono text-[#9B8050] flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-[#B32632]" />
              Spatial Chronology · 1725 → 2026 Chester County Evolution
            </p>
            <h2 className="font-editorial text-2xl sm:text-4xl text-[#F5EFE3]">
              Haunting Heatmap &amp; Historical Era Slider
            </h2>
            <p className="text-sm text-[#E5E5E5]/75">
              Scrub across three centuries of Chester County history to watch taverns, Revolutionary battlegrounds, railroads, and legends illuminate the county. Tap any hotspot to inspect its dossier.
            </p>
          </div>
          <div className="text-right font-mono shrink-0 bg-[#0B0D11] border border-[#9B8050]/35 px-4 py-2.5 rounded-sm">
            <p className="text-[10px] uppercase text-[#9B8050]">ARCHIVE ERA</p>
            <p className="text-3xl font-editorial text-[#F5EFE3] tabular-nums">{year}</p>
            <p className="text-[11px] text-[#D8C7A3]">{activeNodes.length} / {plottedCases.length} Sites Active</p>
          </div>
        </div>

        {/* Era Scrubber Controls */}
        <div className="bg-[#0B0D11] border border-[#9B8050]/25 rounded-sm p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (!playing && year >= MAX_YEAR) setYear(MIN_YEAR);
                  setPlaying((p) => !p);
                }}
                className="min-h-[38px] px-4 py-1.5 rounded-sm bg-[#8B0000] hover:bg-[#B32632] text-white text-xs font-mono uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
              >
                {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {playing ? 'Pause Timeline' : 'Animate 1725 → 2026'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setYear(MIN_YEAR);
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-sm bg-[#16191F] border border-[#9B8050]/30 text-xs font-mono text-[#D8C7A3] inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> 1725
              </button>
            </div>
            <p className="text-xs font-mono text-[#C0A36A] flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              {getEraLabel(year)}
            </p>
          </div>

          <input
            type="range"
            min={MIN_YEAR}
            max={MAX_YEAR}
            value={year}
            aria-label="Select historical year between 1725 and 2026"
            onChange={(e) => {
              setPlaying(false);
              setYear(Number(e.target.value));
            }}
            className="w-full accent-[#B32632] cursor-pointer"
          />

          <div className="flex justify-between text-[10px] font-mono text-[#E5E5E5]/55">
            <span>1725 Colonial</span>
            <span>1777 Revolution</span>
            <span>1832 Duffy’s Cut</span>
            <span>1908 Pennhurst</span>
            <span>1970s Legends</span>
            <span>2026 Present</span>
          </div>
        </div>

        {/* SVG County Heatmap + Selected Case Card */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-8 bg-[#080A0E] border border-[#9B8050]/30 rounded-sm p-3 relative overflow-hidden">
            <svg viewBox="0 0 640 360" className="w-full h-auto block" role="img" aria-label="Chester County Haunting Heatmap">
              <defs>
                <radialGradient id="heatCrimson" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#E63946" stopOpacity="0.62" />
                  <stop offset="55%" stopColor="#8B0000" stopOpacity="0.24" />
                  <stop offset="100%" stopColor="#8B0000" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="heatBrass" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#E6C27A" stopOpacity="0.55" />
                  <stop offset="60%" stopColor="#9B8050" stopOpacity="0.2" />
                  <stop offset="100%" stopColor="#9B8050" stopOpacity="0" />
                </radialGradient>
              </defs>

              {/* Subtle archival map grid */}
              {[60, 120, 180, 240, 300].map((gy) => (
                <line key={`h-${gy}`} x1="20" y1={gy} x2="620" y2={gy} stroke="#9B8050" strokeOpacity="0.1" strokeDasharray="3 5" />
              ))}
              {[100, 200, 300, 400, 500, 580].map((gx) => (
                <line key={`v-${gx}`} x1={gx} y1="20" x2={gx} y2="340" stroke="#9B8050" strokeOpacity="0.1" strokeDasharray="3 5" />
              ))}

              {/* Compass & County Watermark */}
              <text x="32" y="34" fill="#9B8050" fillOpacity="0.55" fontSize="10" fontFamily="monospace">
                CHESTER COUNTY, PA · NORTH ↑
              </text>
              <text x="515" y="344" fill="#9B8050" fillOpacity="0.45" fontSize="10" fontFamily="monospace">
                ERA ≤ {year}
              </text>

              {/* Heat glow layer */}
              {activeNodes.map((n) => {
                const isRecent = year - n.originYear <= 20;
                return (
                  <circle
                    key={`heat-${n.cf.id}`}
                    cx={n.x}
                    cy={n.y}
                    r={isRecent ? 38 : 26}
                    fill={isRecent ? 'url(#heatBrass)' : 'url(#heatCrimson)'}
                  />
                );
              })}

              {/* Interactive site pins */}
              {activeNodes.map((n) => {
                const isSelected = selectedCase?.id === n.cf.id;
                const isFresh = year - n.originYear <= 15;
                return (
                  <g
                    key={n.cf.id}
                    onClick={() => setSelectedCase(n.cf)}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={n.x}
                      cy={n.y}
                      r={isSelected ? 7 : 4.5}
                      fill={isSelected ? '#FFFFFF' : isFresh ? '#FFD98E' : '#E64652'}
                      stroke="#080A0E"
                      strokeWidth="1.5"
                    />
                    <title>
                      {n.cf.caseNumber} — {n.cf.title} ({n.originYear})
                    </title>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="lg:col-span-4 bg-[#0C0E12] border border-[#9B8050]/25 rounded-sm p-4 flex flex-col justify-between gap-4">
            {selectedCase ? (
              <div className="space-y-3">
                <p className="text-[11px] font-mono uppercase text-[#9B8050]">
                  {selectedCase.caseNumber} · Est. {extractEarliestYear(selectedCase)}
                </p>
                <h3 className="font-editorial text-2xl text-[#F5EFE3]">{selectedCase.title}</h3>
                <p className="text-xs font-mono text-[#D8C7A3]">
                  {selectedCase.municipality} · {selectedCase.category}
                </p>
                <p className="text-xs text-[#E5E5E5]/75 leading-relaxed line-clamp-5">
                  {selectedCase.summary}
                </p>
                <button
                  type="button"
                  onClick={() => onOpenCase(selectedCase)}
                  className="w-full min-h-[42px] px-4 py-2 bg-[#8B0000] hover:bg-[#B32632] text-xs font-mono uppercase tracking-wider text-white rounded-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  Open Full Case File
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-xs font-mono uppercase text-[#9B8050]">Hotspot Inspector</p>
                <p className="text-sm text-[#E5E5E5]/75 leading-relaxed">
                  Click any glowing hotspot on the Chester County heatmap to inspect its documented era, municipality, and dossier.
                </p>
              </div>
            )}

            <div className="pt-3 border-t border-white/10 space-y-2">
              <p className="text-[10px] font-mono uppercase tracking-wider text-[#9B8050]">
                Most Active Municipalities by {year}
              </p>
              {topTowns.length === 0 ? (
                <p className="text-xs font-mono text-[#E5E5E5]/50">Move slider forward to reveal sites.</p>
              ) : (
                <div className="space-y-1">
                  {topTowns.map(([town, count]) => (
                    <div key={town} className="flex items-center justify-between text-xs font-mono">
                      <span className="text-[#E5E5E5]/85 truncate">{town}</span>
                      <span className="text-[#C0A36A]">{count} case{count === 1 ? '' : 's'}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
