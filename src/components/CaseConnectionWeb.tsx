import React, { useMemo, useState } from 'react';
import { BookOpen, Compass, GitBranch, MapPin, Search, X } from 'lucide-react';
import type { CaseFile } from '../types';
import { CaseCoverPlate } from './CaseCoverPlate';

export type WebGroupMode = 'era' | 'category' | 'municipality';

interface CaseConnectionWebProps {
  cases: CaseFile[];
  onOpenCase: (caseFile: CaseFile) => void;
  reducedMotion?: boolean;
}

interface CaseEdge {
  fromId: string;
  toId: string;
  reasons: string[];
  strength: number;
  primaryType: 'direct' | 'municipality' | 'era' | 'category';
}

function classifyEra(caseFile: CaseFile): string {
  const source = `${caseFile.historicalPeriod} ${caseFile.earliestDocumentedAccount || ''} ${caseFile.timeline?.[0]?.year || ''}`;
  const years = source.match(/\b(17\d{2}|18\d{2}|19\d{2}|20\d{2})\b/g);
  const earliest = years ? Math.min(...years.map(Number)) : null;

  if (earliest !== null) {
    if (earliest < 1800) return 'Colonial & Revolutionary (1700–1799)';
    if (earliest < 1900) return '19th Century (1800–1899)';
    if (earliest < 2000) return '20th Century (1900–1999)';
    return '21st Century & Modern Lore';
  }
  const lower = source.toLowerCase();
  if (lower.includes('colonial') || lower.includes('18th') || lower.includes('revolution')) {
    return 'Colonial & Revolutionary (1700–1799)';
  }
  if (lower.includes('19th') || lower.includes('victorian') || lower.includes('civil war')) {
    return '19th Century (1800–1899)';
  }
  if (lower.includes('20th') || lower.includes('mid-century')) {
    return '20th Century (1900–1999)';
  }
  return '21st Century & Modern Lore';
}

function normalizeMunicipality(raw: string): string {
  return raw.split(/[/(,]/)[0].trim() || raw.trim();
}

function getClusterLabel(caseFile: CaseFile, mode: WebGroupMode): string {
  if (mode === 'era') return classifyEra(caseFile);
  if (mode === 'category') return caseFile.category;
  return normalizeMunicipality(caseFile.municipality);
}

export const CaseConnectionWeb: React.FC<CaseConnectionWebProps> = ({
  cases,
  onOpenCase,
  reducedMotion = false,
}) => {
  const [groupMode, setGroupMode] = useState<WebGroupMode>('era');
  const [activeCluster, setActiveCluster] = useState<string>('ALL_CORE');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Build available clusters for the current grouping mode
  const clusters = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of cases) {
      const label = getClusterLabel(c, groupMode);
      counts.set(label, (counts.get(label) || 0) + 1);
    }
    const entries = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
    // For municipality mode, keep towns with 2+ cases as explicit cluster buttons
    if (groupMode === 'municipality') {
      return entries.filter(([, count]) => count >= 2);
    }
    return entries;
  }, [cases, groupMode]);

  // Compute all pairwise archival links across the full archive
  const allEdges = useMemo<CaseEdge[]>(() => {
    const edges: CaseEdge[] = [];
    const eraMap = new Map<string, string>();
    const muniMap = new Map<string, string>();
    for (const c of cases) {
      eraMap.set(c.id, classifyEra(c));
      muniMap.set(c.id, normalizeMunicipality(c.municipality).toLowerCase());
    }

    for (let i = 0; i < cases.length; i++) {
      for (let j = i + 1; j < cases.length; j++) {
        const a = cases[i];
        const b = cases[j];
        const reasons: string[] = [];
        let strength = 0;
        let primaryType: CaseEdge['primaryType'] = 'category';

        const isDirect =
          Boolean(a.relatedCaseIds?.includes(b.id)) ||
          Boolean(b.relatedCaseIds?.includes(a.id)) ||
          Boolean(a.relatedCaseIds?.includes(b.caseNumber)) ||
          Boolean(b.relatedCaseIds?.includes(a.caseNumber));

        if (isDirect) {
          reasons.push('Direct Archival Cross-Reference');
          strength += 5;
          primaryType = 'direct';
        }
        if (muniMap.get(a.id) && muniMap.get(a.id) === muniMap.get(b.id)) {
          reasons.push(`Same Municipality · ${normalizeMunicipality(a.municipality)}`);
          strength += 3;
          if (!isDirect) primaryType = 'municipality';
        }
        if (eraMap.get(a.id) === eraMap.get(b.id)) {
          reasons.push(`Same Era · ${eraMap.get(a.id)}`);
          strength += 2;
          if (primaryType === 'category') primaryType = 'era';
        }
        if (a.category === b.category) {
          reasons.push(`Shared Phenomenon · ${a.category}`);
          strength += 1;
        }

        if (strength >= 2) {
          edges.push({
            fromId: a.id,
            toId: b.id,
            reasons,
            strength,
            primaryType,
          });
        }
      }
    }
    return edges;
  }, [cases]);

  // Degree count per case for ranking the core interconnected board
  const connectionDegree = useMemo(() => {
    const deg = new Map<string, number>();
    for (const e of allEdges) {
      deg.set(e.fromId, (deg.get(e.fromId) || 0) + e.strength);
      deg.set(e.toId, (deg.get(e.toId) || 0) + e.strength);
    }
    return deg;
  }, [allEdges]);

  // Determine visible pinned cases on the corkboard (max 16 for clear spacing & legibility)
  const visibleCases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let pool = cases;

    if (q) {
      pool = cases.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.municipality.toLowerCase().includes(q) ||
          c.caseNumber.toLowerCase().includes(q) ||
          c.category.toLowerCase().includes(q) ||
          c.historicalPeriod.toLowerCase().includes(q)
      );
    } else if (activeCluster !== 'ALL_CORE') {
      pool = cases.filter((c) => getClusterLabel(c, groupMode) === activeCluster);
    }

    const sorted = [...pool].sort(
      (a, b) => (connectionDegree.get(b.id) || 0) - (connectionDegree.get(a.id) || 0)
    );
    return sorted.slice(0, 16);
  }, [cases, activeCluster, groupMode, searchQuery, connectionDegree]);

  // Keep a valid selected node whenever visibleCases updates
  const activeCase = useMemo(() => {
    if (visibleCases.length === 0) return null;
    if (selectedId) {
      const exact = visibleCases.find((c) => c.id === selectedId);
      if (exact) return exact;
    }
    return visibleCases[0];
  }, [visibleCases, selectedId]);

  const visibleIdSet = useMemo(() => new Set(visibleCases.map((c) => c.id)), [visibleCases]);

  // Edges between currently visible nodes (keep strongest/cleanest threads so web stays legible)
  const visibleEdges = useMemo(() => {
    return allEdges
      .filter((e) => visibleIdSet.has(e.fromId) && visibleIdSet.has(e.toId))
      .filter((e) => {
        if (activeCase && (e.fromId === activeCase.id || e.toId === activeCase.id)) return true;
        return e.strength >= 3 || (groupMode === 'era' && e.primaryType === 'era' && e.strength >= 2);
      })
      .slice(0, 48);
  }, [allEdges, visibleIdSet, activeCase, groupMode]);

  // All connections in the ENTIRE archive for the activeCase (even across other clusters)
  const activeConnections = useMemo(() => {
    if (!activeCase) return [];
    const byId = new Map(cases.map((c) => [c.id, c]));
    return allEdges
      .filter((e) => e.fromId === activeCase.id || e.toId === activeCase.id)
      .sort((a, b) => b.strength - a.strength)
      .slice(0, 6)
      .map((edge) => {
        const otherId = edge.fromId === activeCase.id ? edge.toId : edge.fromId;
        return {
          caseFile: byId.get(otherId)!,
          edge,
        };
      })
      .filter((item) => Boolean(item.caseFile));
  }, [activeCase, allEdges, cases]);

  // Deterministic archival corkboard pin layout (elliptical dual-ring constellation)
  const nodePositions = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    const count = visibleCases.length;
    if (count === 0) return map;

    const cx = 420;
    const cy = 235;

    if (count === 1) {
      map.set(visibleCases[0].id, { x: cx, y: cy });
      return map;
    }

    // Place the top-connected hub(s) near center and remaining nodes around an outer evidence ring
    const innerCount = count >= 8 ? 3 : 1;
    const outerCount = count - innerCount;

    visibleCases.forEach((c, idx) => {
      if (idx < innerCount) {
        if (innerCount === 1) {
          map.set(c.id, { x: cx, y: cy });
        } else {
          const angle = (idx / innerCount) * Math.PI * 2 - Math.PI / 2;
          map.set(c.id, {
            x: cx + Math.cos(angle) * 118,
            y: cy + Math.sin(angle) * 68,
          });
        }
      } else {
        const outerIdx = idx - innerCount;
        const angle = (outerIdx / Math.max(1, outerCount)) * Math.PI * 2 - Math.PI / 2;
        // Subtle deterministic organic jitter so it feels hand-pinned, not robotic
        const jitterX = ((idx * 37) % 19) - 9;
        const jitterY = ((idx * 53) % 17) - 8;
        map.set(c.id, {
          x: Math.max(76, Math.min(764, cx + Math.cos(angle) * 326 + jitterX)),
          y: Math.max(48, Math.min(422, cy + Math.sin(angle) * 176 + jitterY)),
        });
      }
    });

    return map;
  }, [visibleCases]);

  const handleModeChange = (mode: WebGroupMode) => {
    setGroupMode(mode);
    setActiveCluster('ALL_CORE');
    setSearchQuery('');
  };

  const handleJumpToConnected = (target: CaseFile) => {
    if (!visibleIdSet.has(target.id)) {
      setSearchQuery('');
      const targetCluster = getClusterLabel(target, groupMode);
      const existsInClusters = clusters.some(([name]) => name === targetCluster);
      setActiveCluster(existsInClusters ? targetCluster : 'ALL_CORE');
    }
    setSelectedId(target.id);
  };

  const activeConnectedIds = useMemo(() => {
    const set = new Set<string>();
    if (!activeCase) return set;
    for (const e of visibleEdges) {
      if (e.fromId === activeCase.id) set.add(e.toId);
      if (e.toId === activeCase.id) set.add(e.fromId);
    }
    return set;
  }, [activeCase, visibleEdges]);

  return (
    <section aria-label="Chester County Case Connection Web" className="space-y-6">
      <div className="bg-[#15171B] border border-[#9B8050]/35 rounded-sm p-5 sm:p-7 space-y-6">
        {/* Header & Mode Switcher */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/10 pb-5">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-mono text-[#9B8050] tabular-nums">
              Archival Evidence Board · {cases.length} Indexed Cases · {allEdges.length} Documented Links
            </p>
            <h2 className="font-editorial text-2xl sm:text-4xl text-[#F5EFE3]">
              Case Connection Web
            </h2>
            <p className="text-sm text-[#E5E5E5]/75 leading-relaxed">
              Trace how Chester County hauntings, colonial taverns, and local legends connect across eras, shared phenomenon types, and township corridors. Select any pinned file to pull its threads.
            </p>
          </div>

          <div
            role="group"
            aria-label="Group evidence board by"
            className="flex flex-wrap items-center gap-1.5 p-1 bg-[#0C0E12] border border-[#9B8050]/30 rounded-sm self-start lg:self-end"
          >
            {(
              [
                { id: 'era', label: 'By Historical Era' },
                { id: 'category', label: 'By Phenomenon' },
                { id: 'municipality', label: 'By Municipality' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => handleModeChange(m.id)}
                className={`min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap transition-colors ${
                  groupMode === m.id
                    ? 'bg-[#8B0000] text-white'
                    : 'text-[#D8C7A3]/80 hover:text-[#F5EFE3] hover:bg-white/5'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* Cluster Filter Strip + Search */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter corkboard cluster">
            <button
              type="button"
              onClick={() => {
                setActiveCluster('ALL_CORE');
                setSearchQuery('');
              }}
              className={`min-h-[38px] px-3 py-1.5 text-xs rounded-sm border cursor-pointer whitespace-nowrap transition-colors ${
                activeCluster === 'ALL_CORE' && !searchQuery
                  ? 'bg-[#261F15] border-[#D8C7A3] text-[#F5EFE3]'
                  : 'bg-[#0C0E12] border-white/10 text-[#D8C7A3]/75 hover:text-white'
              }`}
            >
              Core Connected Web
            </button>
            {clusters.map(([label, count]) => {
              const active = activeCluster === label && !searchQuery;
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    setActiveCluster(label);
                    setSearchQuery('');
                  }}
                  className={`min-h-[38px] px-3 py-1.5 text-xs rounded-sm border cursor-pointer whitespace-nowrap tabular-nums transition-colors ${
                    active
                      ? 'bg-[#261F15] border-[#D8C7A3] text-[#F5EFE3]'
                      : 'bg-[#0C0E12] border-white/10 text-[#D8C7A3]/75 hover:text-white'
                  }`}
                >
                  {label} ({count})
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-60 shrink-0">
            <Search className="w-3.5 h-3.5 text-[#9B8050] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Find case or town..."
              aria-label="Filter pinned cases on connection board"
              className="w-full min-h-[40px] pl-8 pr-8 py-1.5 bg-[#0C0E12] border border-white/15 focus:border-[#D8C7A3]/70 rounded-sm text-xs text-[#F5EFE3] placeholder:text-[#9B8050]/65 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#9B8050] hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Main Corkboard + Inspector Grid */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Interactive Archival Corkboard */}
          <div className="xl:col-span-8 space-y-3">
            <div
              className="relative rounded-sm border border-[#9B8050]/40 bg-[#0B0D11] overflow-hidden shadow-inner"
              style={{
                backgroundImage:
                  'radial-gradient(rgba(155,128,80,0.14) 1px, transparent 1px), linear-gradient(180deg, rgba(21,23,27,0.94), rgba(8,9,11,0.98))',
                backgroundSize: '20px 20px, 100% 100%',
              }}
            >
              {/* Legend Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-white/10 bg-[#101218]/90 text-[11px] font-mono text-[#D8C7A3]/80">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block w-4 h-0.5 bg-[#D43B47]" aria-hidden="true" />
                    Direct Cross-Reference
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block w-4 h-0.5 bg-[#D8C7A3]" aria-hidden="true" />
                    Same Municipality
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block w-4 h-0.5 border-t border-dashed border-[#9B8050]" aria-hidden="true" />
                    Shared Era / Phenomenon
                  </span>
                </div>
                <span className="tabular-nums text-[#9B8050]">
                  Showing {visibleCases.length} pinned files
                </span>
              </div>

              {visibleCases.length === 0 ? (
                <div className="py-16 px-6 text-center space-y-2">
                  <p className="font-editorial text-2xl text-[#F5EFE3]">No matching cases pinned</p>
                  <p className="text-xs text-[#E5E5E5]/65">
                    Clear your filter or choose another Chester County cluster above.
                  </p>
                </div>
              ) : (
                <div className="w-full overflow-x-auto">
                  <svg
                    viewBox="0 0 840 470"
                    role="img"
                    aria-label={`Interactive corkboard showing ${visibleCases.length} connected Chester County case files`}
                    className="w-full min-w-[540px] h-auto block select-none"
                  >
                    {/* Subtle archival grid framing */}
                    <rect
                      x="14"
                      y="14"
                      width="812"
                      height="442"
                      fill="none"
                      stroke="rgba(155,128,80,0.18)"
                      strokeWidth="1"
                      strokeDasharray="4 6"
                    />

                    {/* Archival Red & Brass Threads */}
                    {visibleEdges.map((edge) => {
                      const p1 = nodePositions.get(edge.fromId);
                      const p2 = nodePositions.get(edge.toId);
                      if (!p1 || !p2) return null;

                      const touchesSelected =
                        Boolean(activeCase) &&
                        (edge.fromId === activeCase!.id || edge.toId === activeCase!.id);

                      const strokeColor =
                        edge.primaryType === 'direct'
                          ? '#D43B47'
                          : edge.primaryType === 'municipality'
                          ? '#D8C7A3'
                          : '#9B8050';

                      const strokeOpacity = touchesSelected ? 0.92 : 0.22;
                      const strokeWidth = touchesSelected
                        ? edge.primaryType === 'direct'
                          ? 2.4
                          : 1.8
                        : 1;
                      const dash =
                        edge.primaryType === 'direct' || edge.primaryType === 'municipality'
                          ? undefined
                          : '4 4';

                      // Slight gravity sag on crimson archival string
                      const mx = (p1.x + p2.x) / 2;
                      const my = (p1.y + p2.y) / 2 + 12;

                      return (
                        <path
                          key={`${edge.fromId}-${edge.toId}`}
                          d={`M ${p1.x} ${p1.y} Q ${mx} ${my} ${p2.x} ${p2.y}`}
                          fill="none"
                          stroke={strokeColor}
                          strokeOpacity={strokeOpacity}
                          strokeWidth={strokeWidth}
                          strokeDasharray={dash}
                          className={reducedMotion ? '' : 'transition-opacity duration-200'}
                        />
                      );
                    })}

                    {/* Pinned Case File Nodes */}
                    {visibleCases.map((cf) => {
                      const pos = nodePositions.get(cf.id);
                      if (!pos) return null;
                      const isSelected = activeCase?.id === cf.id;
                      const isNeighbor = activeConnectedIds.has(cf.id);
                      const dimmed = Boolean(activeCase) && !isSelected && !isNeighbor;
                      const shortTitle =
                        cf.title.length > 22 ? `${cf.title.slice(0, 20).trim()}…` : cf.title;

                      return (
                        <g
                          key={cf.id}
                          transform={`translate(${pos.x}, ${pos.y})`}
                          onClick={() => setSelectedId(cf.id)}
                          role="button"
                          tabIndex={0}
                          aria-label={`Select ${cf.caseNumber} ${cf.title}`}
                          aria-pressed={isSelected}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedId(cf.id);
                            }
                          }}
                          style={{ cursor: 'pointer' }}
                          opacity={dimmed ? 0.45 : 1}
                        >
                          {/* Selection Halo */}
                          {isSelected && (
                            <rect
                              x="-68"
                              y="-24"
                              width="136"
                              height="48"
                              rx="4"
                              fill="none"
                              stroke="#D43B47"
                              strokeWidth="2"
                              strokeOpacity="0.9"
                            />
                          )}

                          {/* Pinned Index Card */}
                          <rect
                            x="-64"
                            y="-20"
                            width="128"
                            height="40"
                            rx="2.5"
                            fill={isSelected ? '#231316' : isNeighbor ? '#1A1C22' : '#121419'}
                            stroke={
                              isSelected
                                ? '#E4D5B4'
                                : isNeighbor
                                ? '#C0A36A'
                                : 'rgba(155,128,80,0.38)'
                            }
                            strokeWidth={isSelected ? '1.4' : '1'}
                          />

                          {/* Red or Brass Thumbtack Pin */}
                          <circle
                            cx="0"
                            cy="-20"
                            r="4.2"
                            fill={isSelected ? '#D43B47' : isNeighbor ? '#E4D5B4' : '#9B8050'}
                            stroke="#08090B"
                            strokeWidth="1.2"
                          />

                          <text
                            x="0"
                            y="-4"
                            textAnchor="middle"
                            fill={isSelected ? '#F2A6AC' : '#9B8050'}
                            fontSize="8.5"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {cf.caseNumber}
                          </text>
                          <text
                            x="0"
                            y="10"
                            textAnchor="middle"
                            fill="#F5EFE3"
                            fontSize="10"
                            fontWeight={isSelected ? '600' : '500'}
                            fontFamily="DM Sans, sans-serif"
                          >
                            {shortTitle}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              )}
            </div>

            {/* Compact Keyboard & Mobile Quick-Pick Index */}
            {visibleCases.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {visibleCases.map((cf) => {
                  const isSelected = activeCase?.id === cf.id;
                  const isNeighbor = activeConnectedIds.has(cf.id);
                  return (
                    <button
                      key={cf.id}
                      type="button"
                      onClick={() => setSelectedId(cf.id)}
                      className={`min-h-[44px] px-2.5 py-2 text-left rounded-sm border cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[#261215] border-[#D43B47] text-[#F5EFE3]'
                          : isNeighbor
                          ? 'bg-[#1A1C22] border-[#9B8050]/55 text-[#EFE3C8]'
                          : 'bg-[#0C0E12] border-white/10 text-[#D8C7A3]/75 hover:border-[#9B8050]/45'
                      }`}
                    >
                      <p className="text-[10px] font-mono text-[#9B8050]">{cf.caseNumber}</p>
                      <p className="text-xs font-medium truncate mt-0.5">{cf.title}</p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Selected Case Inspector Panel */}
          <aside
            aria-label="Selected Case Connections"
            className="xl:col-span-4 bg-[#0C0E12] border border-[#9B8050]/35 rounded-sm overflow-hidden"
          >
            {activeCase ? (
              <div>
                <div className="h-44">
                  <CaseCoverPlate caseFile={activeCase} className="h-44" />
                </div>
                <div className="p-5 space-y-4">
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-mono text-[#C0A36A]">
                      {activeCase.caseNumber} · {activeCase.municipality} · {activeCase.historicalPeriod}
                    </p>
                    <h3 className="font-editorial text-2xl text-[#F5EFE3] leading-snug">
                      {activeCase.title}
                    </h3>
                    <p className="text-xs text-[#E5E5E5]/75 leading-relaxed line-clamp-3">
                      {activeCase.summary}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenCase(activeCase)}
                    className="w-full min-h-[44px] px-4 py-2.5 bg-[#8B0000] hover:bg-[#B32632] text-sm font-medium text-white rounded-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <BookOpen className="w-4 h-4" />
                    Open Full Dossier
                  </button>

                  {/* Connected Threads List */}
                  <div className="pt-3 border-t border-white/10 space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-mono text-[#9B8050]">
                      <span className="inline-flex items-center gap-1.5">
                        <GitBranch className="w-3.5 h-3.5 text-[#D43B47]" />
                        Connected Threads
                      </span>
                      <span className="tabular-nums">{activeConnections.length} linked</span>
                    </div>

                    {activeConnections.length === 0 ? (
                      <p className="text-xs text-[#E5E5E5]/60">
                        No strong cross-references recorded yet for this case.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {activeConnections.map(({ caseFile, edge }) => (
                          <div
                            key={caseFile.id}
                            className="p-3 rounded-sm bg-[#14161B] border border-white/10 hover:border-[#9B8050]/45 transition-colors space-y-1.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => handleJumpToConnected(caseFile)}
                                className="text-left min-w-0 flex-1 cursor-pointer group"
                              >
                                <p className="text-[10px] font-mono text-[#9B8050]">
                                  {caseFile.caseNumber} · {caseFile.municipality}
                                </p>
                                <p className="text-sm font-medium text-[#F5EFE3] group-hover:text-[#D8C7A3] transition-colors truncate">
                                  {caseFile.title}
                                </p>
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenCase(caseFile)}
                                aria-label={`Open full dossier for ${caseFile.title}`}
                                className="min-h-[34px] px-2.5 text-[11px] font-mono text-[#D8C7A3] hover:text-white bg-[#1D2027] hover:bg-[#8B0000] rounded-sm shrink-0 cursor-pointer transition-colors"
                              >
                                Read
                              </button>
                            </div>
                            <p className="text-[11px] text-[#E5E5E5]/65 flex items-center gap-1.5">
                              {edge.primaryType === 'municipality' ? (
                                <MapPin className="w-3 h-3 text-[#D8C7A3] shrink-0" />
                              ) : (
                                <Compass className="w-3 h-3 text-[#D43B47] shrink-0" />
                              )}
                              <span>{edge.reasons[0]}</span>
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-6 text-sm text-[#E5E5E5]/65">
                Select a pinned case on the evidence board to inspect its connections.
              </div>
            )}
          </aside>
        </div>
      </div>
    </section>
  );
};
