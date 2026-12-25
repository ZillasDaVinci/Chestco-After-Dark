import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Compass,
  Eye,
  GitBranch,
  MapPin,
  Maximize2,
  Search,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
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

const EDGE_LABEL: Record<CaseEdge['primaryType'], string> = {
  direct: 'Direct Link',
  municipality: 'Same Town',
  era: 'Shared Era',
  category: 'Phenomenon',
};

export const CaseConnectionWeb: React.FC<CaseConnectionWebProps> = ({
  cases,
  onOpenCase,
  reducedMotion = false,
}) => {
  const [groupMode, setGroupMode] = useState<WebGroupMode>('era');
  const [activeCluster, setActiveCluster] = useState<string>('ALL_CORE');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [focusThreadsOnly, setFocusThreadsOnly] = useState(false);
  const [zoom, setZoom] = useState<number>(1);

  const clusters = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of cases) {
      const label = getClusterLabel(c, groupMode);
      counts.set(label, (counts.get(label) || 0) + 1);
    }
    const entries = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
    if (groupMode === 'municipality') {
      return entries.filter(([, count]) => count >= 2);
    }
    return entries;
  }, [cases, groupMode]);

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

  const connectionDegree = useMemo(() => {
    const deg = new Map<string, number>();
    for (const e of allEdges) {
      deg.set(e.fromId, (deg.get(e.fromId) || 0) + e.strength);
      deg.set(e.toId, (deg.get(e.toId) || 0) + e.strength);
    }
    return deg;
  }, [allEdges]);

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
    return sorted.slice(0, 14);
  }, [cases, activeCluster, groupMode, searchQuery, connectionDegree]);

  const activeCase = useMemo(() => {
    if (visibleCases.length === 0) return null;
    if (selectedId) {
      const exact = visibleCases.find((c) => c.id === selectedId);
      if (exact) return exact;
    }
    return visibleCases[0];
  }, [visibleCases, selectedId]);

  const focusNodeId = hoveredId || activeCase?.id || null;
  const visibleIdSet = useMemo(() => new Set(visibleCases.map((c) => c.id)), [visibleCases]);

  const visibleEdges = useMemo(() => {
    const candidates = allEdges.filter((e) => visibleIdSet.has(e.fromId) && visibleIdSet.has(e.toId));
    if (focusThreadsOnly && focusNodeId) {
      return candidates.filter((e) => e.fromId === focusNodeId || e.toId === focusNodeId);
    }
    return candidates
      .filter((e) => {
        if (focusNodeId && (e.fromId === focusNodeId || e.toId === focusNodeId)) return true;
        return e.strength >= 3 || (groupMode === 'era' && e.primaryType === 'era' && e.strength >= 2);
      })
      .slice(0, 44);
  }, [allEdges, visibleIdSet, focusNodeId, focusThreadsOnly, groupMode]);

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

  // Spacious 920x540 constellation with central hub ring & outer dossier ring
  const nodePositions = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    const count = visibleCases.length;
    if (count === 0) return map;

    const cx = 460;
    const cy = 270;

    if (count === 1) {
      map.set(visibleCases[0].id, { x: cx, y: cy });
      return map;
    }

    const innerCount = count >= 8 ? 3 : 1;
    const outerCount = count - innerCount;

    visibleCases.forEach((c, idx) => {
      if (idx < innerCount) {
        if (innerCount === 1) {
          map.set(c.id, { x: cx, y: cy });
        } else {
          const angle = (idx / innerCount) * Math.PI * 2 - Math.PI / 2;
          map.set(c.id, {
            x: cx + Math.cos(angle) * 140,
            y: cy + Math.sin(angle) * 84,
          });
        }
      } else {
        const outerIdx = idx - innerCount;
        const angle = (outerIdx / Math.max(1, outerCount)) * Math.PI * 2 - Math.PI / 2;
        const jitterX = ((idx * 37) % 15) - 7;
        const jitterY = ((idx * 53) % 15) - 7;
        map.set(c.id, {
          x: Math.max(92, Math.min(828, cx + Math.cos(angle) * 356 + jitterX)),
          y: Math.max(60, Math.min(480, cy + Math.sin(angle) * 204 + jitterY)),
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
    if (!focusNodeId) return set;
    for (const e of visibleEdges) {
      if (e.fromId === focusNodeId) set.add(e.toId);
      if (e.toId === focusNodeId) set.add(e.fromId);
    }
    return set;
  }, [focusNodeId, visibleEdges]);

  return (
    <section aria-label="Chester County Case Connection Web" className="space-y-6">
      <div className="bg-[#12141A] border border-[#9B8050]/35 rounded-sm p-5 sm:p-7 space-y-6">
        {/* Editorial Header & Grouping Mode Switcher */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#9B8050]/20 pb-5">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-mono text-[#C0A36A] uppercase tracking-[0.18em] tabular-nums">
              Archival Investigation Desk · {cases.length} Dossiers · {allEdges.length} Verified Threads
            </p>
            <h2 className="font-editorial text-3xl sm:text-4xl text-[#F5EFE3]">
              Case Connection Web
            </h2>
            <p className="text-sm text-[#E5E5E5]/75 leading-relaxed">
              Explore how Chester County hauntings, colonial inns, and documented legends intersect across eras, phenomenon types, and shared township corridors. Hover or select any case plate to trace its red-line threads.
            </p>
          </div>

          <div
            role="group"
            aria-label="Group evidence board by"
            className="flex flex-wrap items-center gap-1 p-1 bg-[#090B0F] border border-[#9B8050]/35 rounded-sm self-start lg:self-end"
          >
            {(
              [
                { id: 'era', label: 'By Era' },
                { id: 'category', label: 'By Phenomenon' },
                { id: 'municipality', label: 'By Municipality' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => handleModeChange(m.id)}
                className={`min-h-[38px] px-3.5 py-1.5 text-xs font-mono rounded-sm cursor-pointer whitespace-nowrap transition-colors ${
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

        {/* Cluster Filter Strip + Inline Search */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter corkboard cluster">
            <button
              type="button"
              onClick={() => {
                setActiveCluster('ALL_CORE');
                setSearchQuery('');
              }}
              className={`min-h-[36px] px-3 py-1.5 text-xs font-mono rounded-sm border cursor-pointer whitespace-nowrap transition-colors ${
                activeCluster === 'ALL_CORE' && !searchQuery
                  ? 'bg-[#261D13] border-[#D8C7A3] text-[#F5EFE3]'
                  : 'bg-[#090B0F] border-white/10 text-[#D8C7A3]/75 hover:border-[#9B8050]/45 hover:text-white'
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
                  className={`min-h-[36px] px-3 py-1.5 text-xs font-mono rounded-sm border cursor-pointer whitespace-nowrap tabular-nums transition-colors ${
                    active
                      ? 'bg-[#261D13] border-[#D8C7A3] text-[#F5EFE3]'
                      : 'bg-[#090B0F] border-white/10 text-[#D8C7A3]/75 hover:border-[#9B8050]/45 hover:text-white'
                  }`}
                >
                  {label} ({count})
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-64 shrink-0">
            <Search className="w-3.5 h-3.5 text-[#9B8050] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter board by case or town..."
              aria-label="Filter pinned cases on connection board"
              className="w-full min-h-[38px] pl-8 pr-8 py-1.5 bg-[#090B0F] border border-white/15 focus:border-[#D8C7A3]/70 rounded-sm text-xs text-[#F5EFE3] placeholder:text-[#9B8050]/65 focus:outline-none"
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

        {/* Main Archival Board + Dossier Inspector */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Investigation Canvas */}
          <div className="xl:col-span-8 space-y-3">
            <div
              className="relative rounded-sm border border-[#9B8050]/45 bg-[#080A0E] overflow-hidden shadow-[inset_0_0_80px_rgba(0,0,0,0.9)]"
              style={{
                backgroundImage:
                  'radial-gradient(circle at 50% 48%, rgba(192,163,106,0.11) 0%, rgba(18,20,26,0.3) 45%, rgba(6,7,10,0.98) 100%), radial-gradient(rgba(155,128,80,0.14) 1px, transparent 1px)',
                backgroundSize: '100% 100%, 24px 24px',
              }}
            >
              {/* Top Legend & Canvas Controls Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-[#9B8050]/20 bg-[#0D0F15]/95 text-[11px] font-mono text-[#D8C7A3]/85">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block w-4 h-[2px] bg-[#E54854] shadow-[0_0_6px_#E54854]" aria-hidden="true" />
                    Direct Cross-Reference
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block w-4 h-[2px] bg-[#E4D5B4]" aria-hidden="true" />
                    Same Municipality
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block w-4 h-[2px] border-t border-dashed border-[#9B8050]" aria-hidden="true" />
                    Shared Era / Type
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-pressed={focusThreadsOnly}
                    onClick={() => setFocusThreadsOnly((v) => !v)}
                    className={`min-h-[30px] px-2.5 text-[11px] font-mono rounded-sm border inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                      focusThreadsOnly
                        ? 'bg-[#2B1014] border-[#D43B47] text-[#FFD5D9]'
                        : 'bg-[#12151C] border-white/15 text-[#D8C7A3] hover:border-[#9B8050]/60'
                    }`}
                  >
                    <Eye className="w-3 h-3" />
                    {focusThreadsOnly ? 'Focused Threads' : 'Focus Mode'}
                  </button>
                  <div className="inline-flex items-center border border-white/15 rounded-sm bg-[#12151C] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.max(0.85, Number((z - 0.15).toFixed(2))))}
                      aria-label="Zoom out board"
                      className="w-7 h-7 flex items-center justify-center text-[#D8C7A3] hover:bg-white/5 cursor-pointer"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <span className="px-1.5 text-[10px] tabular-nums text-[#9B8050]">
                      {Math.round(zoom * 100)}%
                    </span>
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.min(1.45, Number((z + 0.15).toFixed(2))))}
                      aria-label="Zoom in board"
                      className="w-7 h-7 flex items-center justify-center text-[#D8C7A3] hover:bg-white/5 cursor-pointer"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                    {zoom !== 1 && (
                      <button
                        type="button"
                        onClick={() => setZoom(1)}
                        aria-label="Reset zoom"
                        className="w-7 h-7 flex items-center justify-center text-[#9B8050] hover:text-white border-l border-white/10 cursor-pointer"
                      >
                        <Maximize2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {visibleCases.length === 0 ? (
                <div className="py-16 px-6 text-center space-y-2">
                  <p className="font-editorial text-2xl text-[#F5EFE3]">No matching cases pinned</p>
                  <p className="text-xs text-[#E5E5E5]/65">
                    Clear your filter or choose another Chester County cluster above.
                  </p>
                </div>
              ) : (
                <div className="w-full overflow-auto max-h-[580px]">
                  <svg
                    viewBox="0 0 920 540"
                    role="img"
                    aria-label={`Interactive archival board showing ${visibleCases.length} connected Chester County case files`}
                    className="h-auto block select-none transition-all duration-200"
                    style={{ width: `${Math.round(zoom * 100)}%`, minWidth: `${Math.round(580 * zoom)}px` }}
                  >
                    <defs>
                      <filter id="web-card-shadow" x="-18%" y="-18%" width="136%" height="146%">
                        <feDropShadow dx="0" dy="6" stdDeviation="6" floodColor="#000000" floodOpacity="0.65" />
                      </filter>
                      <filter id="web-thread-glow" x="-15%" y="-15%" width="130%" height="130%">
                        <feGaussianBlur stdDeviation="2.4" result="blur" />
                        <feMerge>
                          <feMergeNode in="blur" />
                          <feMergeNode in="SourceGraphic" />
                        </feMerge>
                      </filter>
                      <clipPath id="web-thumb-clip">
                        <rect x="-66" y="-21" width="36" height="42" rx="2" />
                      </clipPath>
                    </defs>

                    {/* Architectural Reticle Rings & Registration Corners */}
                    <circle cx="460" cy="270" r="142" fill="none" stroke="rgba(155,128,80,0.12)" strokeDasharray="3 6" />
                    <circle cx="460" cy="270" r="265" fill="none" stroke="rgba(155,128,80,0.09)" strokeDasharray="2 8" />
                    <rect
                      x="14"
                      y="14"
                      width="892"
                      height="512"
                      fill="none"
                      stroke="rgba(155,128,80,0.22)"
                      strokeWidth="1"
                    />
                    <text
                      x="26"
                      y="33"
                      fill="rgba(192,163,106,0.45)"
                      fontSize="9"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      CHESTER COUNTY EVIDENCE MATRIX · {visibleCases.length} PLATES PINNED
                    </text>

                    {/* Curved Red & Brass Archival Threads */}
                    {visibleEdges.map((edge) => {
                      const p1 = nodePositions.get(edge.fromId);
                      const p2 = nodePositions.get(edge.toId);
                      if (!p1 || !p2) return null;

                      const touchesFocus =
                        Boolean(focusNodeId) &&
                        (edge.fromId === focusNodeId || edge.toId === focusNodeId);

                      const strokeColor =
                        edge.primaryType === 'direct'
                          ? '#E54854'
                          : edge.primaryType === 'municipality'
                          ? '#E4D5B4'
                          : '#9B8050';

                      const strokeOpacity = touchesFocus ? 0.96 : 0.16;
                      const strokeWidth = touchesFocus
                        ? edge.primaryType === 'direct'
                          ? 2.6
                          : 1.9
                        : 1;
                      const dash =
                        edge.primaryType === 'direct' || edge.primaryType === 'municipality'
                          ? undefined
                          : '5 4';

                      const mx = (p1.x + p2.x) / 2;
                      const my = (p1.y + p2.y) / 2 + 16;

                      return (
                        <g key={`${edge.fromId}-${edge.toId}`}>
                          <path
                            d={`M ${p1.x} ${p1.y} Q ${mx} ${my} ${p2.x} ${p2.y}`}
                            fill="none"
                            stroke={strokeColor}
                            strokeOpacity={strokeOpacity}
                            strokeWidth={strokeWidth}
                            strokeDasharray={dash}
                            filter={touchesFocus && edge.primaryType === 'direct' ? 'url(#web-thread-glow)' : undefined}
                            className={reducedMotion ? '' : 'transition-opacity duration-200'}
                          />
                          {touchesFocus && (edge.primaryType === 'direct' || edge.primaryType === 'municipality') && (
                            <g transform={`translate(${mx}, ${my - 4})`}>
                              <rect
                                x="-34"
                                y="-8"
                                width="68"
                                height="15"
                                rx="2"
                                fill="#0A0C10"
                                fillOpacity="0.92"
                                stroke={strokeColor}
                                strokeOpacity="0.55"
                                strokeWidth="0.8"
                              />
                              <text
                                x="0"
                                y="2.5"
                                textAnchor="middle"
                                fill={strokeColor}
                                fontSize="7.5"
                                fontFamily="JetBrains Mono, monospace"
                              >
                                {EDGE_LABEL[edge.primaryType]}
                              </text>
                            </g>
                          )}
                        </g>
                      );
                    })}

                    {/* Pinned Dossier Plate Nodes with Cover Thumbnails */}
                    {visibleCases.map((cf) => {
                      const pos = nodePositions.get(cf.id);
                      if (!pos) return null;
                      const isSelected = activeCase?.id === cf.id;
                      const isHovered = hoveredId === cf.id;
                      const isNeighbor = activeConnectedIds.has(cf.id);
                      const dimmed = Boolean(focusNodeId) && !isSelected && !isHovered && !isNeighbor;
                      const shortTitle =
                        cf.title.length > 17 ? `${cf.title.slice(0, 15).trim()}…` : cf.title;
                      const shortTown =
                        normalizeMunicipality(cf.municipality).slice(0, 18);

                      return (
                        <g
                          key={cf.id}
                          transform={`translate(${pos.x}, ${pos.y})`}
                          onClick={() => setSelectedId(cf.id)}
                          onMouseEnter={() => setHoveredId(cf.id)}
                          onMouseLeave={() => setHoveredId((prev) => (prev === cf.id ? null : prev))}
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
                          opacity={dimmed ? 0.36 : 1}
                          filter="url(#web-card-shadow)"
                        >
                          {/* Selection Aura Frame */}
                          {isSelected && (
                            <rect
                              x="-76"
                              y="-30"
                              width="152"
                              height="60"
                              rx="4"
                              fill="none"
                              stroke="#E54854"
                              strokeWidth="2"
                              strokeOpacity="0.92"
                            />
                          )}

                          {/* Specimen Plate Body */}
                          <rect
                            x="-72"
                            y="-26"
                            width="144"
                            height="52"
                            rx="3"
                            fill={isSelected ? '#211014' : isNeighbor || isHovered ? '#181B22' : '#111319'}
                            stroke={
                              isSelected
                                ? '#E4D5B4'
                                : isNeighbor || isHovered
                                ? '#C0A36A'
                                : 'rgba(155,128,80,0.38)'
                            }
                            strokeWidth={isSelected ? '1.5' : '1'}
                          />

                          {/* Miniature Case Cover Artwork */}
                          <rect
                            x="-66"
                            y="-21"
                            width="36"
                            height="42"
                            rx="2"
                            fill="#090B0F"
                            stroke="rgba(155,128,80,0.45)"
                            strokeWidth="0.8"
                          />
                          {cf.coverImage && (
                            <image
                              href={cf.coverImage}
                              x="-66"
                              y="-21"
                              width="36"
                              height="42"
                              preserveAspectRatio="xMidYMid slice"
                              clipPath="url(#web-thumb-clip)"
                            />
                          )}

                          {/* Crimson / Brass Archival Tack Pin */}
                          <circle
                            cx="0"
                            cy="-26"
                            r="4.5"
                            fill={isSelected ? '#E54854' : isNeighbor ? '#E4D5B4' : '#9B8050'}
                            stroke="#08090B"
                            strokeWidth="1.4"
                          />

                          {/* Case Metadata & Title */}
                          <text
                            x="-22"
                            y="-10"
                            textAnchor="start"
                            fill={isSelected ? '#FF9AA2' : '#C0A36A'}
                            fontSize="8.2"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {cf.caseNumber}
                          </text>
                          <text
                            x="-22"
                            y="4"
                            textAnchor="start"
                            fill="#F5EFE3"
                            fontSize="10"
                            fontWeight={isSelected ? '600' : '500'}
                            fontFamily="DM Sans, sans-serif"
                          >
                            {shortTitle}
                          </text>
                          <text
                            x="-22"
                            y="17"
                            textAnchor="start"
                            fill="rgba(216,199,163,0.7)"
                            fontSize="7.8"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {shortTown}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              )}
            </div>

            {/* Compact Keyboard & Mobile Quick-Pick Strip */}
            {visibleCases.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                {visibleCases.map((cf) => {
                  const isSelected = activeCase?.id === cf.id;
                  const isNeighbor = activeConnectedIds.has(cf.id);
                  return (
                    <button
                      key={cf.id}
                      type="button"
                      onClick={() => setSelectedId(cf.id)}
                      className={`min-h-[44px] px-2.5 py-2 text-left rounded-sm border cursor-pointer transition-colors flex items-center gap-2 ${
                        isSelected
                          ? 'bg-[#261215] border-[#D43B47] text-[#F5EFE3]'
                          : isNeighbor
                          ? 'bg-[#191C24] border-[#9B8050]/55 text-[#EFE3C8]'
                          : 'bg-[#0A0C10] border-white/10 text-[#D8C7A3]/75 hover:border-[#9B8050]/45'
                      }`}
                    >
                      {cf.coverImage && (
                        <img
                          src={cf.coverImage}
                          alt=""
                          loading="lazy"
                          className="w-7 h-7 rounded-sm object-cover border border-[#9B8050]/35 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="text-[10px] font-mono text-[#9B8050] leading-none">{cf.caseNumber}</p>
                        <p className="text-xs font-medium truncate mt-1">{cf.title}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Selected Case Inspector Rail */}
          <aside
            aria-label="Selected Case Connections"
            className="xl:col-span-4 bg-[#0B0D12] border border-[#9B8050]/40 rounded-sm overflow-hidden"
          >
            {activeCase ? (
              <div>
                <div className="relative h-48">
                  <CaseCoverPlate caseFile={activeCase} className="h-48" showBadge={false} />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D12] via-[#0B0D12]/35 to-transparent" />
                  <div className="absolute bottom-3 left-4 right-4">
                    <p className="text-[10px] font-mono uppercase tracking-[0.16em] text-[#D8C7A3]">
                      {activeCase.caseNumber} · {activeCase.municipality}
                    </p>
                    <h3 className="font-editorial text-2xl text-[#F5EFE3] leading-tight mt-0.5">
                      {activeCase.title}
                    </h3>
                  </div>
                </div>

                <div className="p-5 space-y-4">
                  <div className="space-y-2">
                    <p className="text-[11px] font-mono text-[#9B8050]">
                      {activeCase.category} · {activeCase.historicalPeriod}
                    </p>
                    <p className="text-xs text-[#E5E5E5]/80 leading-relaxed line-clamp-3">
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

                  {/* Connected Threads with Artwork Thumbnails */}
                  <div className="pt-3 border-t border-white/10 space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-mono text-[#C0A36A]">
                      <span className="inline-flex items-center gap-1.5">
                        <GitBranch className="w-3.5 h-3.5 text-[#D43B47]" />
                        Connected Threads
                      </span>
                      <span className="tabular-nums text-[#9B8050]">{activeConnections.length} linked</span>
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
                            className="p-2.5 rounded-sm bg-[#14171E] border border-white/10 hover:border-[#9B8050]/55 transition-colors flex items-center gap-2.5"
                          >
                            {caseFile.coverImage && (
                              <img
                                src={caseFile.coverImage}
                                alt={caseFile.title}
                                loading="lazy"
                                className="w-11 h-11 rounded-sm object-cover border border-[#9B8050]/35 shrink-0"
                              />
                            )}
                            <button
                              type="button"
                              onClick={() => handleJumpToConnected(caseFile)}
                              className="text-left min-w-0 flex-1 cursor-pointer group"
                            >
                              <p className="text-[10px] font-mono text-[#9B8050] truncate">
                                {caseFile.caseNumber} · {caseFile.municipality}
                              </p>
                              <p className="text-sm font-medium text-[#F5EFE3] group-hover:text-[#D8C7A3] transition-colors truncate">
                                {caseFile.title}
                              </p>
                              <p className="text-[11px] text-[#E5E5E5]/60 flex items-center gap-1 mt-0.5 truncate">
                                {edge.primaryType === 'municipality' ? (
                                  <MapPin className="w-3 h-3 text-[#D8C7A3] shrink-0" />
                                ) : (
                                  <Compass className="w-3 h-3 text-[#E54854] shrink-0" />
                                )}
                                <span className="truncate">{edge.reasons[0]}</span>
                              </p>
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenCase(caseFile)}
                              aria-label={`Open full dossier for ${caseFile.title}`}
                              className="min-h-[34px] px-2.5 text-[11px] font-mono text-[#D8C7A3] hover:text-white bg-[#1D212B] hover:bg-[#8B0000] rounded-sm shrink-0 cursor-pointer transition-colors"
                            >
                              Read
                            </button>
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
