import { trackVisitor } from '../lib/visitorIntelligence';
import React, { useMemo, useRef, useState } from 'react';
import {
  Compass,
  ExternalLink,
  MapPin,
  Minus,
  Navigation,
  Plus,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { ArchiveCategory, CaseFile } from '../types';
import { CATEGORY_LIST } from '../data/caseFiles';
import { CaseCoverPlate } from './CaseCoverPlate';

interface InteractiveMapProps {
  cases: CaseFile[];
  onOpenCase: (caseFile: CaseFile) => void;
}

const CATEGORY_COLORS: Record<ArchiveCategory, string> = {
  'Haunted Buildings': '#D8C7A3',
  'Haunted Locations': '#B32632',
  'Dark Historical Sites': '#9B8050',
  'Urban Legends': '#E5E5E5',
  'Paranormal Encounters': '#B32632',
  'Cryptids & Unexplained': '#7A9A7E',
  'Debunked Legends': '#8A94A6',
};

// Geographic projection bounds for Chester County, PA
const BOUNDS = {
  minLat: 39.70,
  maxLat: 40.25,
  minLng: -76.06,
  maxLng: -75.34,
};

const SVG_W = 1000;
const SVG_H = 720;

function project(lat: number, lng: number): [number, number] {
  const x = ((lng - BOUNDS.minLng) / (BOUNDS.maxLng - BOUNDS.minLng)) * SVG_W;
  const y = ((BOUNDS.maxLat - lat) / (BOUNDS.maxLat - BOUNDS.minLat)) * SVG_H;
  return [x, y];
}

function toPath(coords: Array<[number, number]>, close = false): string {
  return (
    coords
      .map(([lat, lng], i) => {
        const [x, y] = project(lat, lng);
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ') + (close ? ' Z' : '')
  );
}

// Approximate Chester County, PA boundary polygon (counter-clockwise real lat/lng anchor points)
const COUNTY_BOUNDARY: Array<[number, number]> = [
  [40.195, -75.695], // Northern tip (Warwick / Berks line)
  [40.212, -75.625],
  [40.185, -75.565], // Pottstown / Schuylkill edge
  [40.155, -75.518], // Phoenixville / Montco line
  [40.120, -75.465], // Valley Forge edge
  [40.088, -75.425],
  [40.052, -75.390], // Tredyffrin / Main Line eastern edge
  [40.015, -75.398],
  [39.968, -75.458], // Willistown / Delaware Co. line
  [39.920, -75.505],
  [39.865, -75.568], // Chadds Ford / Brandywine corner
  [39.839, -75.605], // DE state line / arc edge
  [39.772, -75.695], // New Garden / London Britain wedge
  [39.722, -75.775], // MD line corner
  [39.723, -76.000], // SW corner (Nottingham / Oxford / MD line)
  [39.790, -76.015], // Lancaster Co. border
  [39.885, -75.990],
  [39.972, -75.948],
  [40.045, -75.910], // Honey Brook NW edge
  [40.115, -75.875],
  [40.165, -75.795], // Berks Co. line
];

// Waterways (simplified real lat/lng paths)
const WATERWAYS: Array<{ name: string; pts: Array<[number, number]>; width: number }> = [
  {
    name: 'Schuylkill River',
    width: 3,
    pts: [
      [40.23, -75.65],
      [40.19, -75.57],
      [40.145, -75.525],
      [40.115, -75.475],
      [40.102, -75.42],
    ],
  },
  {
    name: 'French Creek',
    width: 1.8,
    pts: [
      [40.17, -75.76],
      [40.15, -75.71],
      [40.14, -75.63],
      [40.132, -75.56],
      [40.136, -75.515],
    ],
  },
  {
    name: 'West Branch Brandywine',
    width: 1.8,
    pts: [
      [40.075, -75.89],
      [40.015, -75.84],
      [39.975, -75.82],
      [39.94, -75.77],
      [39.925, -75.685],
    ],
  },
  {
    name: 'East Branch Brandywine',
    width: 1.8,
    pts: [
      [40.10, -75.75],
      [40.04, -75.71],
      [40.005, -75.705],
      [39.96, -75.685],
      [39.925, -75.645],
      [39.87, -75.595],
      [39.83, -75.57],
    ],
  },
  {
    name: 'White Clay Creek',
    width: 1.4,
    pts: [
      [39.865, -75.82],
      [39.82, -75.79],
      [39.775, -75.77],
      [39.73, -75.765],
    ],
  },
];

// Historic & modern corridor lines (US-30, US-1, PA Turnpike, PA-202)
const CORRIDORS: Array<{ label: string; pts: Array<[number, number]>; dash?: string }> = [
  {
    label: 'US-30',
    pts: [
      [39.985, -75.955],
      [39.984, -75.825],
      [40.006, -75.703],
      [40.028, -75.622],
      [40.036, -75.515],
      [40.044, -75.44],
    ],
  },
  {
    label: 'US-1',
    pts: [
      [39.745, -75.99],
      [39.785, -75.95],
      [39.82, -75.835],
      [39.845, -75.715],
      [39.868, -75.59],
    ],
  },
  {
    label: 'I-76 / Turnpike',
    dash: '6 5',
    pts: [
      [40.135, -75.88],
      [40.105, -75.75],
      [40.072, -75.64],
      [40.068, -75.54],
      [40.088, -75.41],
    ],
  },
  {
    label: 'PA-202',
    pts: [
      [39.86, -75.565],
      [39.935, -75.595],
      [39.965, -75.605],
      [40.025, -75.59],
      [40.075, -75.46],
    ],
  },
];

// Reference town labels on the cartographic sheet
const REFERENCE_TOWNS: Array<{ name: string; lat: number; lng: number }> = [
  { name: 'West Chester', lat: 39.959, lng: -75.605 },
  { name: 'Coatesville', lat: 39.983, lng: -75.824 },
  { name: 'Downingtown', lat: 40.006, lng: -75.704 },
  { name: 'Phoenixville', lat: 40.13, lng: -75.515 },
  { name: 'Kennett Square', lat: 39.846, lng: -75.712 },
  { name: 'Oxford', lat: 39.785, lng: -75.979 },
  { name: 'Malvern', lat: 40.036, lng: -75.514 },
  { name: 'Honey Brook', lat: 40.095, lng: -75.91 },
];

export const InteractiveMap: React.FC<InteractiveMapProps> = ({ cases, onOpenCase }) => {
  const [selectedCategory, setSelectedCategory] = useState<'All' | ArchiveCategory>('All');
  const [selectedMunicipality, setSelectedMunicipality] = useState<string>('All');
  const [publicOnly, setPublicOnly] = useState(false);
  const [activeCase, setActiveCase] = useState<CaseFile | null>(cases[0] || null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [nearStatus, setNearStatus] = useState<string>('');

  // Pan & Zoom state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const municipalities = useMemo(() => {
    const unique = Array.from(new Set(cases.map((c) => c.municipality))).sort();
    return ['All', ...unique];
  }, [cases]);

  const filteredCases = useMemo(() => {
    return cases.filter((c) => {
      if (!c.coordinates) return false;
      if (selectedCategory !== 'All' && c.category !== selectedCategory) return false;
      if (selectedMunicipality !== 'All' && c.municipality !== selectedMunicipality) return false;
      if (publicOnly && c.accessStatus !== 'Public') return false;
      return true;
    });
  }, [cases, selectedCategory, selectedMunicipality, publicOnly]);

  const countyPath = useMemo(() => toPath(COUNTY_BOUNDARY, true), []);

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const adjustZoom = (delta: number) => {
    setZoom((z) => Math.max(1, Math.min(3.5, Number((z + delta).toFixed(2)))));
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if ((e.target as HTMLElement).closest('g[data-marker]')) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setPan({
      x: Math.max(-320, Math.min(320, dragRef.current.origX + dx)),
      y: Math.max(-240, Math.min(240, dragRef.current.origY + dy)),
    });
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleFindNearMe = () => {
    if (!navigator.geolocation) {
      setNearStatus('Geolocation unavailable on this device.');
      return;
    }
    setNearStatus('Locating nearest public sites...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        const publicCases = filteredCases.filter((c) => c.accessStatus === 'Public' && c.coordinates);
        if (publicCases.length === 0) {
          setNearStatus('No public locations match the current filter.');
          return;
        }
        let nearest = publicCases[0];
        let minDist = Number.MAX_VALUE;
        for (const c of publicCases) {
          const dLat = c.coordinates!.lat - latitude;
          const dLng = c.coordinates!.lng - longitude;
          const dist = Math.hypot(dLat, dLng);
          if (dist < minDist) {
            minDist = dist;
            nearest = c;
          }
        }
        const miles = (minDist * 69).toFixed(1);
        setActiveCase(nearest);
        setNearStatus(`Nearest public site: ${nearest.title} (~${miles} mi away).`);
        if (nearest.coordinates) {
          const [px, py] = project(nearest.coordinates.lat, nearest.coordinates.lng);
          setZoom(1.8);
          setPan({
            x: (SVG_W / 2 - px) * 0.45,
            y: (SVG_H / 2 - py) * 0.45,
          });
        }
      },
      () => {
        setNearStatus('Location permission denied — browse Chester County sites directly.');
      },
      { timeout: 6000 }
    );
  };

  const externalMapsUrl = activeCase?.coordinates
    ? `https://www.google.com/maps/search/?api=1&query=${activeCase.coordinates.lat},${activeCase.coordinates.lng}`
    : null;

  return (
    <div className="space-y-5 pb-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#9B8050]/25 pb-4">
        <div>
          <p className="text-xs font-mono text-[#9B8050] uppercase tracking-widest mb-1">
            Self-Contained Cartographic Atlas · Instant Load
          </p>
          <h2 className="text-3xl sm:text-4xl font-editorial text-[#E5E5E5]">
            Chester County Field Map
          </h2>
          <p className="text-xs sm:text-sm text-[#E5E5E5]/70 mt-1">
            Interactive vector atlas plotting {filteredCases.length} documented Chester County sites. Drag to pan, zoom to inspect, or open coordinates externally.
          </p>
        </div>

        <button
          onClick={handleFindNearMe}
          className="min-h-[42px] px-4 py-2 text-xs font-medium bg-[#15171B] hover:bg-[#1D2026] border border-[#9B8050]/40 text-[#D8C7A3] rounded-sm flex items-center gap-2 cursor-pointer whitespace-nowrap self-start md:self-auto"
        >
          <Navigation className="w-3.5 h-3.5 text-[#B32632]" />
          Nearest Public Site
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 bg-[#15171B] border border-[#9B8050]/20 rounded-sm p-3">
        <select
          aria-label="Filter by category"
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value as 'All' | ArchiveCategory)}
          className="min-h-[38px] bg-[#08090B] border border-white/15 rounded-sm px-3 text-xs text-[#E5E5E5] focus:outline-none focus:border-[#B32632]"
        >
          <option value="All">All Categories</option>
          {CATEGORY_LIST.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by municipality"
          value={selectedMunicipality}
          onChange={(e) => setSelectedMunicipality(e.target.value)}
          className="min-h-[38px] bg-[#08090B] border border-white/15 rounded-sm px-3 text-xs text-[#E5E5E5] focus:outline-none focus:border-[#B32632]"
        >
          {municipalities.map((m) => (
            <option key={m} value={m}>
              {m === 'All' ? 'All Mapped Municipalities' : m}
            </option>
          ))}
        </select>

        <label className="flex items-center gap-2 text-xs text-[#D8C7A3] cursor-pointer ml-1">
          <input
            type="checkbox"
            checked={publicOnly}
            onChange={(e) => setPublicOnly(e.target.checked)}
            className="accent-[#8B0000]"
          />
          Public access only
        </label>

        <span className="ml-auto text-xs font-mono text-[#9B8050] tabular-nums">
          {filteredCases.length} markers plotted
        </span>
      </div>

      {nearStatus && (
        <p className="text-xs text-[#D8C7A3] bg-[#15171B] border border-[#9B8050]/25 rounded-sm px-3 py-2">
          {nearStatus}
        </p>
      )}

      {/* Map + Selected Dossier Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 relative bg-[#0B0D11] border border-[#9B8050]/35 rounded-sm overflow-hidden select-none">
          {/* Zoom Controls */}
          <div className="absolute top-3 right-3 z-20 flex flex-col gap-1.5">
            <button
              onClick={() => adjustZoom(0.35)}
              aria-label="Zoom in"
              className="w-9 h-9 bg-[#15171B]/95 hover:bg-[#1D2026] border border-[#9B8050]/40 rounded-sm text-[#D8C7A3] flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              onClick={() => adjustZoom(-0.35)}
              aria-label="Zoom out"
              className="w-9 h-9 bg-[#15171B]/95 hover:bg-[#1D2026] border border-[#9B8050]/40 rounded-sm text-[#D8C7A3] flex items-center justify-center cursor-pointer"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              onClick={resetView}
              aria-label="Reset map view"
              className="w-9 h-9 bg-[#15171B]/95 hover:bg-[#1D2026] border border-[#9B8050]/40 rounded-sm text-[#D8C7A3] flex items-center justify-center cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Compass Rose Overlay */}
          <div className="absolute top-3 left-3 z-20 pointer-events-none flex items-center gap-1.5 bg-[#08090B]/80 border border-[#9B8050]/25 rounded-sm px-2.5 py-1.5">
            <Compass className="w-4 h-4 text-[#9B8050]" />
            <span className="text-[10px] font-mono text-[#D8C7A3] tracking-widest uppercase">
              Chester County, PA · {Math.round(zoom * 100)}%
            </span>
          </div>

          <svg
            viewBox={`0 0 ${SVG_W} ${SVG_H}`}
            className="w-full h-[400px] sm:h-[500px] lg:h-[560px] touch-none cursor-grab active:cursor-grabbing block"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            onWheel={(e) => {
              e.preventDefault();
              adjustZoom(e.deltaY < 0 ? 0.2 : -0.2);
            }}
          >
            <defs>
              <pattern id="atlasGrid" width="60" height="60" patternUnits="userSpaceOnUse">
                <path d="M 60 0 L 0 0 0 60" fill="none" stroke="rgba(155,128,80,0.08)" strokeWidth="1" />
              </pattern>
              <radialGradient id="countyGlow" cx="50%" cy="48%" r="55%">
                <stop offset="0%" stopColor="#1D2028" />
                <stop offset="100%" stopColor="#101217" />
              </radialGradient>
            </defs>

            <rect width={SVG_W} height={SVG_H} fill="url(#atlasGrid)" />

            <g
              style={{
                transform: `translate(${SVG_W / 2 + pan.x}px, ${SVG_H / 2 + pan.y}px) scale(${zoom}) translate(${-SVG_W / 2}px, ${-SVG_H / 2}px)`,
                transition: dragRef.current.active ? 'none' : 'transform 200ms ease-out',
              }}
            >
              {/* Neighboring region labels */}
              <text x="105" y="210" fill="rgba(216,199,163,0.22)" fontSize="13" fontFamily="monospace" letterSpacing="3">LANCASTER CO.</text>
              <text x="315" y="55" fill="rgba(216,199,163,0.22)" fontSize="13" fontFamily="monospace" letterSpacing="3">BERKS CO.</text>
              <text x="720" y="130" fill="rgba(216,199,163,0.22)" fontSize="13" fontFamily="monospace" letterSpacing="3">MONTGOMERY CO.</text>
              <text x="770" y="455" fill="rgba(216,199,163,0.22)" fontSize="13" fontFamily="monospace" letterSpacing="3">DELAWARE CO.</text>
              <text x="470" y="695" fill="rgba(216,199,163,0.22)" fontSize="12" fontFamily="monospace" letterSpacing="3">MARYLAND / DELAWARE</text>

              {/* County Shape */}
              <path
                d={countyPath}
                fill="url(#countyGlow)"
                stroke="#9B8050"
                strokeWidth="2.2"
                strokeOpacity="0.65"
              />

              {/* Subtle inner topographic hatch border */}
              <path
                d={countyPath}
                fill="none"
                stroke="#D8C7A3"
                strokeWidth="0.6"
                strokeDasharray="3 4"
                strokeOpacity="0.25"
              />

              {/* Waterways */}
              {WATERWAYS.map((w) => (
                <path
                  key={w.name}
                  d={toPath(w.pts)}
                  fill="none"
                  stroke="#3E5C76"
                  strokeOpacity="0.7"
                  strokeWidth={w.width}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}

              {/* Highways / Historic Routes */}
              {CORRIDORS.map((r) => (
                <path
                  key={r.label}
                  d={toPath(r.pts)}
                  fill="none"
                  stroke="#9B8050"
                  strokeOpacity="0.32"
                  strokeWidth="1.2"
                  strokeDasharray={r.dash}
                />
              ))}

              {/* Town labels */}
              {REFERENCE_TOWNS.map((t) => {
                const [tx, ty] = project(t.lat, t.lng);
                return (
                  <g key={t.name} pointerEvents="none">
                    <circle cx={tx} cy={ty} r="2" fill="rgba(229,229,229,0.45)" />
                    <text
                      x={tx + 6}
                      y={ty + 3}
                      fill="rgba(229,229,229,0.48)"
                      fontSize={10 / Math.sqrt(zoom)}
                      fontFamily="sans-serif"
                    >
                      {t.name}
                    </text>
                  </g>
                );
              })}

              {/* Plotted Case File Markers */}
              {filteredCases.map((c) => {
                if (!c.coordinates) return null;
                const [cx, cy] = project(c.coordinates.lat, c.coordinates.lng);
                const isSelected = activeCase?.id === c.id;
                const isHovered = hoveredId === c.id;
                const color = CATEGORY_COLORS[c.category] || '#D8C7A3';
                const r = (isSelected ? 9 : isHovered ? 7.5 : 6) / Math.sqrt(zoom);

                return (
                  <g
                    key={c.id}
                    data-marker="true"
                    transform={`translate(${cx}, ${cy})`}
                    className="cursor-pointer"
                    onClick={() => { trackVisitor('map_interaction'); setActiveCase(c); }}
                    onMouseEnter={() => setHoveredId(c.id)}
                    onMouseLeave={() => setHoveredId(null)}
                  >
                    {c.coordinates.approximate && (
                      <circle
                        r={14 / Math.sqrt(zoom)}
                        fill={color}
                        fillOpacity="0.1"
                        stroke={color}
                        strokeOpacity="0.45"
                        strokeWidth={1 / Math.sqrt(zoom)}
                        strokeDasharray="3 3"
                      />
                    )}
                    {isSelected && (
                      <circle
                        r={15 / Math.sqrt(zoom)}
                        fill="none"
                        stroke="#B32632"
                        strokeWidth={2 / Math.sqrt(zoom)}
                        strokeOpacity="0.85"
                      />
                    )}
                    <circle
                      r={r}
                      fill={color}
                      stroke="#08090B"
                      strokeWidth={1.8 / Math.sqrt(zoom)}
                    />
                    {(isSelected || isHovered) && (
                      <g transform={`translate(0, ${-16 / Math.sqrt(zoom)})`} pointerEvents="none">
                        <rect
                          x={-90 / Math.sqrt(zoom)}
                          y={-22 / Math.sqrt(zoom)}
                          width={180 / Math.sqrt(zoom)}
                          height={20 / Math.sqrt(zoom)}
                          rx={2}
                          fill="#08090B"
                          fillOpacity="0.92"
                          stroke="#9B8050"
                          strokeWidth={0.8 / Math.sqrt(zoom)}
                        />
                        <text
                          textAnchor="middle"
                          y={-8.5 / Math.sqrt(zoom)}
                          fill="#E5E5E5"
                          fontSize={10 / Math.sqrt(zoom)}
                          fontFamily="sans-serif"
                        >
                          {c.title.length > 26 ? `${c.title.slice(0, 25)}…` : c.title}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </g>
          </svg>

          {/* Compact Legend */}
          <div className="bg-[#08090B]/92 border-t border-[#9B8050]/20 px-4 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[#E5E5E5]/75">
            {CATEGORY_LIST.slice(0, 5).map((cat) => (
              <span key={cat} className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full border border-black"
                  style={{ backgroundColor: CATEGORY_COLORS[cat] }}
                />
                {cat}
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5 text-[#9B8050] ml-auto">
              <span className="w-3 h-3 rounded-full border border-dashed border-[#9B8050]" />
              Approximate Area
            </span>
          </div>
        </div>

        {/* Selected Site Panel */}
        <aside className="lg:col-span-4 space-y-4">
          {activeCase ? (
            <div className="bg-[#15171B] border border-[#9B8050]/35 rounded-sm overflow-hidden">
              <CaseCoverPlate caseFile={activeCase} className="h-44" />

              <div className="p-5 space-y-3">
                <div>
                  <p className="text-xs font-mono text-[#9B8050]">
                    {activeCase.caseNumber} · {activeCase.municipality}
                  </p>
                  <h3 className="text-2xl font-editorial text-[#E5E5E5] leading-snug mt-0.5">
                    {activeCase.title}
                  </h3>
                  <p className="text-xs text-[#D8C7A3]/80 mt-1">
                    {activeCase.category} · {activeCase.accessStatus}
                  </p>
                </div>

                <p className="text-xs text-[#E5E5E5]/75 leading-relaxed">
                  {activeCase.summary}
                </p>

                {(activeCase.accessStatus === 'Private Property' || activeCase.accessStatus === 'Restricted') && (
                  <div className="p-3 bg-[#8B0000]/15 border border-[#B32632]/40 rounded-sm flex gap-2 items-start text-[11px] text-[#E5E5E5]/90">
                    <ShieldAlert className="w-4 h-4 text-[#B32632] shrink-0 mt-0.5" />
                    <span>{activeCase.accessNote}</span>
                  </div>
                )}

                {activeCase.coordinates && (
                  <p className="text-[11px] font-mono text-[#9B8050] tabular-nums flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" />
                    {activeCase.coordinates.lat.toFixed(4)}° N, {Math.abs(activeCase.coordinates.lng).toFixed(4)}° W
                    {activeCase.coordinates.approximate ? ' (Approx.)' : ''}
                  </p>
                )}

                <div className="flex flex-col gap-2 pt-2">
                  <button
                    onClick={() => onOpenCase(activeCase)}
                    className="w-full min-h-[42px] bg-[#8B0000] hover:bg-[#B32632] text-xs font-medium uppercase tracking-wider text-[#E5E5E5] rounded-sm cursor-pointer transition-colors"
                  >
                    Open Full Case File
                  </button>
                  {externalMapsUrl && (
                    <a
                      href={externalMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[40px] bg-[#08090B] hover:bg-[#1D2026] border border-[#9B8050]/35 text-xs text-[#D8C7A3] rounded-sm flex items-center justify-center gap-1.5 transition-colors"
                    >
                      Open in Google Maps <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="p-6 bg-[#15171B] border border-[#9B8050]/20 rounded-sm text-sm text-[#E5E5E5]/65">
              Select any plotted marker on the atlas to inspect its historical record, access status, and case file.
            </div>
          )}

          {/* Scrollable Quick Site Jump List */}
          <div className="bg-[#15171B] border border-[#9B8050]/20 rounded-sm p-4 space-y-2 max-h-64 overflow-y-auto">
            <p className="text-[11px] font-mono text-[#9B8050] uppercase tracking-wider">
              Quick Jump ({filteredCases.length})
            </p>
            <div className="divide-y divide-white/5">
              {filteredCases.map((c) => (
                <button
                  key={c.id}
                  onClick={() => { trackVisitor('map_interaction'); setActiveCase(c); }}
                  className={`w-full text-left py-2 text-xs transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                    activeCase?.id === c.id ? 'text-[#D8C7A3]' : 'text-[#E5E5E5]/75 hover:text-[#E5E5E5]'
                  }`}
                >
                  <span className="truncate">{c.title}</span>
                  <span className="font-mono text-[10px] text-[#9B8050] shrink-0">{c.caseNumber}</span>
                </button>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
