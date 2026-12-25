import { trackVisitor } from '../lib/visitorIntelligence';
import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Compass,
  ExternalLink,
  Flame,
  MapPin,
  Minus,
  Navigation,
  Plus,
  RotateCcw,
  Route,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ArchiveCategory, CaseFile } from '../types';
import { CATEGORY_LIST } from '../data/caseFiles';
import {
  buildAppleMapsStopUrl,
  buildGoogleMapsRouteUrl,
  buildGoogleMapsStopUrl,
  CURATED_ROAD_TRIPS,
  estimateDriveMinutes,
  estimateRoadMiles,
  getVerifiedDirection,
  isRoadTripEligible,
  optimizeRoadTripOrder,
} from '../data/verifiedDirections';
import { CaseCoverPlate } from './CaseCoverPlate';
import { NearMeRadar } from './NearMeRadar';

interface InteractiveMapProps {
  cases: CaseFile[];
  onOpenCase: (caseFile: CaseFile) => void;
}

const MAX_ROAD_TRIP_STOPS = 5;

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
  [40.195, -75.695],
  [40.212, -75.625],
  [40.185, -75.565],
  [40.155, -75.518],
  [40.120, -75.465],
  [40.088, -75.425],
  [40.052, -75.390],
  [40.015, -75.398],
  [39.968, -75.458],
  [39.920, -75.505],
  [39.865, -75.568],
  [39.839, -75.605],
  [39.772, -75.695],
  [39.722, -75.775],
  [39.723, -76.000],
  [39.790, -76.015],
  [39.885, -75.990],
  [39.972, -75.948],
  [40.045, -75.910],
  [40.115, -75.875],
  [40.165, -75.795],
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

  // Haunted Road Trip Route Builder state
  const [roadTripOpen, setRoadTripOpen] = useState(false);
  const [routeIds, setRouteIds] = useState<string[]>([]);
  const [routeNotice, setRouteNotice] = useState<string>('');
  const [pickerCaseId, setPickerCaseId] = useState<string>('');

  // Era Activity Heatmap Overlay state
  const [heatmapOpen, setHeatmapOpen] = useState(false);
  const [heatmapEra, setHeatmapEra] = useState<'all' | 'colonial' | 'nineteenth' | 'twentieth' | 'modern'>('all');
  const [heatmapMaxYear, setHeatmapMaxYear] = useState<number>(2026);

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

  const caseById = useMemo(() => {
    const map = new Map<string, CaseFile>();
    for (const c of cases) map.set(c.id, c);
    return map;
  }, [cases]);

  const eligibleCases = useMemo(() => {
    return cases
      .filter((c) => isRoadTripEligible(c))
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [cases]);

  const routeStops = useMemo(() => {
    return routeIds
      .map((id) => caseById.get(id))
      .filter((c): c is CaseFile => Boolean(c && isRoadTripEligible(c)));
  }, [routeIds, caseById]);

  const routeStopIndexById = useMemo(() => {
    const map = new Map<string, number>();
    routeStops.forEach((stop, idx) => map.set(stop.id, idx + 1));
    return map;
  }, [routeStops]);

  const routeLegs = useMemo(() => {
    const legs: Array<{ miles: number; minutes: number }> = [];
    for (let i = 0; i < routeStops.length - 1; i++) {
      const a = getVerifiedDirection(routeStops[i]) ?? routeStops[i].coordinates;
      const b = getVerifiedDirection(routeStops[i + 1]) ?? routeStops[i + 1].coordinates;
      if (a && b) {
        const miles = estimateRoadMiles(a, b);
        legs.push({ miles, minutes: estimateDriveMinutes(miles) });
      }
    }
    return legs;
  }, [routeStops]);

  const totalRouteMiles = useMemo(
    () => routeLegs.reduce((sum, leg) => sum + leg.miles, 0),
    [routeLegs]
  );
  const totalRouteMinutes = useMemo(
    () => routeLegs.reduce((sum, leg) => sum + leg.minutes, 0),
    [routeLegs]
  );

  const routePolylinePath = useMemo(() => {
    if (routeStops.length < 2) return '';
    const pts: Array<[number, number]> = [];
    for (const stop of routeStops) {
      const v = getVerifiedDirection(stop);
      if (v) {
        pts.push([v.lat, v.lng]);
      } else if (stop.coordinates) {
        pts.push([stop.coordinates.lat, stop.coordinates.lng]);
      }
    }
    return pts.length >= 2 ? toPath(pts, false) : '';
  }, [routeStops]);

  const fullGoogleRouteUrl = useMemo(() => buildGoogleMapsRouteUrl(routeStops), [routeStops]);

  const municipalities = useMemo(() => {
    const unique = Array.from(new Set(cases.map((c) => c.municipality))).sort();
    return ['All', ...unique];
  }, [cases]);

  const getCaseEarliestYear = (c: CaseFile): number => {
    const nums: number[] = [];
    const scan = (raw?: string) => {
      if (!raw) return;
      const matches = raw.match(/\b(1[6-9]\d{2}|20[0-2]\d)\b/g);
      if (matches) matches.forEach((m) => nums.push(Number(m)));
    };
    scan(c.historicalPeriod);
    if (Array.isArray(c.timeline)) {
      for (const item of c.timeline) scan(item.year);
    }
    return nums.length > 0 ? Math.min(...nums) : 1850;
  };

  const filteredCases = useMemo(() => {
    const eraBounds: Record<typeof heatmapEra, [number, number]> = {
      all: [1650, 2026],
      colonial: [1650, 1799],
      nineteenth: [1800, 1899],
      twentieth: [1900, 1999],
      modern: [2000, 2026],
    };
    const [minY, maxY] = eraBounds[heatmapEra];
    return cases.filter((c) => {
      if (!c.coordinates) return false;
      if (selectedCategory !== 'All' && c.category !== selectedCategory) return false;
      if (selectedMunicipality !== 'All' && c.municipality !== selectedMunicipality) return false;
      if (publicOnly && c.accessStatus !== 'Public') return false;
      if (heatmapOpen) {
        const y = getCaseEarliestYear(c);
        if (y < minY || y > maxY || y > heatmapMaxYear) return false;
      }
      return true;
    });
  }, [cases, selectedCategory, selectedMunicipality, publicOnly, heatmapOpen, heatmapEra, heatmapMaxYear]);

  const countyPath = useMemo(() => toPath(COUNTY_BOUNDARY, true), []);

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const adjustZoom = (delta: number) => {
    setZoom((z) => Math.max(1, Math.min(3.5, Number((z + delta).toFixed(2)))));
  };

  const toggleStopInRoute = (caseFile: CaseFile) => {
    setRouteNotice('');
    if (!isRoadTripEligible(caseFile)) {
      setRouteNotice(
        `${caseFile.title} is ${caseFile.accessStatus} and excluded from driving itineraries for visitor safety.`
      );
      return;
    }
    setRouteIds((prev) => {
      if (prev.includes(caseFile.id)) {
        return prev.filter((id) => id !== caseFile.id);
      }
      if (prev.length >= MAX_ROAD_TRIP_STOPS) {
        setRouteNotice(`Maximum ${MAX_ROAD_TRIP_STOPS} stops per Haunted Road Trip. Remove a stop first.`);
        return prev;
      }
      setRoadTripOpen(true);
      trackVisitor('map_interaction');
      return [...prev, caseFile.id];
    });
  };

  const handleAddPickedStop = () => {
    if (!pickerCaseId) return;
    const picked = caseById.get(pickerCaseId);
    if (picked) {
      toggleStopInRoute(picked);
      setActiveCase(picked);
      setPickerCaseId('');
    }
  };

  const handleApplyPreset = (stopIds: string[], name: string) => {
    const validIds = stopIds.filter((id) => {
      const c = caseById.get(id);
      return Boolean(c && isRoadTripEligible(c));
    });
    setRouteIds(validIds);
    setRoadTripOpen(true);
    setRouteNotice(`Loaded "${name}" (${validIds.length} verified Chester County stops).`);
    const first = caseById.get(validIds[0]);
    if (first) setActiveCase(first);
    resetView();
    trackVisitor('map_interaction');
  };

  const handleOptimizeRoute = () => {
    if (routeStops.length < 3) return;
    const optimized = optimizeRoadTripOrder(routeStops);
    setRouteIds(optimized.map((s) => s.id));
    setRouteNotice('Ordered stops for shortest driving path starting from Stop 1.');
  };

  const handleMoveStop = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= routeIds.length) return;
    setRouteIds((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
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
          const miles = estimateRoadMiles(
            { lat: latitude, lng: longitude },
            getVerifiedDirection(c) ?? c.coordinates!
          );
          if (miles < minDist) {
            minDist = miles;
            nearest = c;
          }
        }
        setActiveCase(nearest);
        setNearStatus(`Nearest public site: ${nearest.title} (~${minDist.toFixed(1)} mi drive).`);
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

  const activeVerifiedDir = activeCase ? getVerifiedDirection(activeCase) : null;
  const activeEligible = activeCase ? isRoadTripEligible(activeCase) : false;
  const activeInRoute = activeCase ? routeStopIndexById.has(activeCase.id) : false;
  const externalMapsUrl = activeCase ? buildGoogleMapsStopUrl(activeCase) : null;
  const appleMapsUrl = activeCase ? buildAppleMapsStopUrl(activeCase) : null;

  return (
    <div className="space-y-5 pb-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#9B8050]/25 pb-4">
        <div>
          <p className="text-xs font-mono text-[#9B8050] uppercase tracking-widest mb-1">
            Self-Contained Cartographic Atlas · Verified Chester County Coordinates
          </p>
          <h2 className="text-3xl sm:text-4xl font-editorial text-[#E5E5E5]">
            Chester County Field Map
          </h2>
          <p className="text-xs sm:text-sm text-[#E5E5E5]/70 mt-1">
            Interactive vector atlas plotting {filteredCases.length} documented Chester County sites. Plan a verified Haunted Road Trip or open pinpoint directions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
          <button
            type="button"
            onClick={() => setHeatmapOpen((v) => !v)}
            aria-pressed={heatmapOpen}
            className={`min-h-[42px] px-4 py-2 text-xs font-medium border rounded-sm flex items-center gap-2 cursor-pointer whitespace-nowrap transition-colors ${
              heatmapOpen
                ? 'bg-[#3B1216] hover:bg-[#4D171C] border-[#B32632] text-[#F5EFE3]'
                : 'bg-[#15171B] hover:bg-[#1D2026] border-[#9B8050]/45 text-[#D8C7A3]'
            }`}
          >
            <Flame className={`w-3.5 h-3.5 ${heatmapOpen ? 'text-[#FF6B4A]' : 'text-[#C0A36A]'}`} />
            {heatmapOpen ? 'Heatmap: ON' : 'Activity Heatmap'}
          </button>

          <button
            type="button"
            onClick={() => setRoadTripOpen((v) => !v)}
            aria-expanded={roadTripOpen}
            className={`min-h-[42px] px-4 py-2 text-xs font-medium border rounded-sm flex items-center gap-2 cursor-pointer whitespace-nowrap transition-colors ${
              roadTripOpen || routeStops.length > 0
                ? 'bg-[#8B0000] hover:bg-[#A51E28] border-[#D8C7A3]/45 text-[#F4EFE4]'
                : 'bg-[#15171B] hover:bg-[#1D2026] border-[#9B8050]/45 text-[#D8C7A3]'
            }`}
          >
            <Route className="w-3.5 h-3.5" />
            Haunted Road Trip{routeStops.length > 0 ? ` (${routeStops.length}/${MAX_ROAD_TRIP_STOPS})` : ''}
          </button>

          <button
            type="button"
            onClick={handleFindNearMe}
            className="min-h-[42px] px-4 py-2 text-xs font-medium bg-[#15171B] hover:bg-[#1D2026] border border-[#9B8050]/40 text-[#D8C7A3] rounded-sm flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <Navigation className="w-3.5 h-3.5 text-[#B32632]" />
            Nearest Public Site
          </button>
        </div>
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

      {/* Interactive Era Activity Heatmap Controls */}
      {heatmapOpen && (
        <section
          aria-label="Chester County Haunting Heatmap Controls"
          className="bg-[#12141A] border border-[#B32632]/45 rounded-sm p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Flame className="w-4 h-4 text-[#FF6B4A]" />
              <span className="text-xs font-mono uppercase tracking-[0.16em] text-[#EFE3C8]">
                Chester County Haunting Density Heatmap
              </span>
            </div>
            <span className="text-xs font-mono text-[#D8C7A3] tabular-nums">
              {filteredCases.length} active hotspots through {heatmapMaxYear}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: 'All Eras (1725–Now)' },
                { id: 'colonial', label: '18th C. (1700–1799)' },
                { id: 'nineteenth', label: '19th C. (1800–1899)' },
                { id: 'twentieth', label: '20th C. (1900–1999)' },
                { id: 'modern', label: '21st C. (2000–Now)' },
              ] as const
            ).map((era) => (
              <button
                key={era.id}
                type="button"
                onClick={() => setHeatmapEra(era.id)}
                className={`min-h-[34px] px-3 py-1 rounded-sm border text-[11px] font-mono cursor-pointer whitespace-nowrap transition-colors ${
                  heatmapEra === era.id
                    ? 'bg-[#8B0000] border-[#B32632] text-white'
                    : 'bg-[#090B0F] border-white/15 text-[#D8C7A3] hover:border-[#C0A36A]/60'
                }`}
              >
                {era.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
            <label className="text-[11px] font-mono text-[#9B8050] shrink-0">
              Timeline Cutoff: <strong className="text-[#F5EFE3] tabular-nums">{heatmapMaxYear}</strong>
            </label>
            <input
              type="range"
              min={1725}
              max={2026}
              value={heatmapMaxYear}
              onChange={(e) => setHeatmapMaxYear(Number(e.target.value))}
              aria-label="Heatmap timeline cutoff year"
              className="flex-1 accent-[#B32632] cursor-pointer"
            />
            <span className="text-[11px] font-mono text-[#9B8050] shrink-0 tabular-nums">1725 — 2026</span>
          </div>
        </section>
      )}

      {/* Haunted Road Trip Route Builder Panel */}
      {roadTripOpen && (
        <section
          aria-label="Haunted Road Trip Route Builder"
          className="bg-[#121419] border border-[#C0A36A]/40 rounded-sm p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-[#9B8050]/20 pb-3.5">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#C0A36A]">
                Verified Night-Drive Itinerary Builder · Public & By-Appointment Sites Only
              </p>
              <h3 className="text-2xl font-editorial text-[#E5E5E5] mt-0.5">
                Haunted Road Trip Planner
              </h3>
              <p className="text-xs text-[#E5E5E5]/70 mt-1">
                Pick 2–5 verified Chester County landmarks from the list below or click pins on the map. Private, restricted, and rail-corridor sites are blocked automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRoadTripOpen(false)}
              aria-label="Collapse Haunted Road Trip planner"
              className="self-end sm:self-start w-9 h-9 rounded-sm border border-white/10 hover:border-[#9B8050]/50 text-[#D8C7A3] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Curated 1-Click Starter Loops */}
          <div className="space-y-2">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#9B8050]">
              Curated Chester County Loops
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {CURATED_ROAD_TRIPS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleApplyPreset(preset.stopIds, preset.name)}
                  className="text-left p-3 bg-[#181B22] hover:bg-[#1F232C] border border-[#9B8050]/25 hover:border-[#C0A36A]/65 rounded-sm transition-colors cursor-pointer"
                >
                  <p className="text-xs font-medium text-[#E5E5E5]">{preset.name}</p>
                  <p className="text-[11px] text-[#E5E5E5]/60 mt-0.5 leading-snug">
                    {preset.subtitle}
                  </p>
                  <p className="text-[10px] font-mono text-[#C0A36A] mt-1.5">
                    {preset.stopIds.length} verified stops
                  </p>
                </button>
              ))}
            </div>
          </div>

          {/* Add Stop Dropdown + Action Controls */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
            <select
              aria-label="Choose a verified Chester County stop to add"
              value={pickerCaseId}
              onChange={(e) => setPickerCaseId(e.target.value)}
              className="flex-1 min-h-[40px] bg-[#08090B] border border-white/15 rounded-sm px-3 text-xs text-[#E5E5E5] focus:outline-none focus:border-[#C0A36A]"
            >
              <option value="">Select a verified Public / By-Appointment site to add...</option>
              {eligibleCases.map((c) => {
                const alreadyAdded = routeStopIndexById.has(c.id);
                return (
                  <option key={c.id} value={c.id} disabled={alreadyAdded}>
                    {c.title} — {c.municipality} ({c.accessStatus})
                    {alreadyAdded ? ' [Added]' : ''}
                  </option>
                );
              })}
            </select>

            <button
              type="button"
              onClick={handleAddPickedStop}
              disabled={!pickerCaseId || routeStops.length >= MAX_ROAD_TRIP_STOPS}
              className="min-h-[40px] px-4 bg-[#1C2029] hover:bg-[#252A36] disabled:opacity-45 border border-[#C0A36A]/50 text-xs font-medium text-[#EFE3C8] rounded-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Stop
            </button>

            {routeStops.length >= 3 && (
              <button
                type="button"
                onClick={handleOptimizeRoute}
                className="min-h-[40px] px-3.5 bg-[#181B22] hover:bg-[#222630] border border-[#9B8050]/40 text-xs text-[#D8C7A3] rounded-sm flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#C0A36A]" />
                Optimize Order
              </button>
            )}

            {routeStops.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setRouteIds([]);
                  setRouteNotice('');
                }}
                className="min-h-[40px] px-3 bg-[#08090B] hover:bg-[#1B1D24] border border-white/15 text-xs text-[#E5E5E5]/70 hover:text-[#E5E5E5] rounded-sm flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
          </div>

          {routeNotice && (
            <p className="text-xs text-[#D8C7A3] bg-[#1A1610] border border-[#C0A36A]/35 rounded-sm px-3 py-2">
              {routeNotice}
            </p>
          )}

          {/* Ordered Stops List */}
          {routeStops.length === 0 ? (
            <div className="p-4 bg-[#0B0D11] border border-white/10 rounded-sm text-xs text-[#E5E5E5]/65">
              Choose one of the curated loops above, pick sites from the dropdown, or tap any Public marker on the map and select <strong className="text-[#D8C7A3]">Add to Road Trip</strong>. Pick at least 2 stops to unlock one-tap turn-by-turn directions.
            </div>
          ) : (
            <div className="space-y-3">
              {/* Summary & Primary Google Maps Route CTA */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-3.5 bg-[#0B0D11] border border-[#9B8050]/30 rounded-sm">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                  <span className="font-mono text-[#C0A36A] tabular-nums">
                    {routeStops.length} {routeStops.length === 1 ? 'Stop' : 'Stops'}
                  </span>
                  {routeStops.length >= 2 && (
                    <>
                      <span className="text-[#9B8050]/45" aria-hidden="true">·</span>
                      <span className="font-mono text-[#E5E5E5] tabular-nums">
                        ~{totalRouteMiles.toFixed(1)} mi total
                      </span>
                      <span className="text-[#9B8050]/45" aria-hidden="true">·</span>
                      <span className="font-mono text-[#D8C7A3] tabular-nums">
                        ~{totalRouteMinutes} min driving
                      </span>
                    </>
                  )}
                </div>

                {fullGoogleRouteUrl ? (
                  <a
                    href={fullGoogleRouteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[40px] px-4 py-2 bg-[#8B0000] hover:bg-[#B32632] text-xs font-medium uppercase tracking-wider text-[#F4EFE4] rounded-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    Start Full Route in Google Maps
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                ) : (
                  <span className="text-xs text-[#D8C7A3]/75">
                    Add at least 1 more stop to launch turn-by-turn route
                  </span>
                )}
              </div>

              {/* Stop-by-Stop Itinerary Cards */}
              <ol className="space-y-2.5">
                {routeStops.map((stop, idx) => {
                  const dir = getVerifiedDirection(stop);
                  const leg = routeLegs[idx];
                  const stopGoogleUrl = buildGoogleMapsStopUrl(stop);
                  const stopAppleUrl = buildAppleMapsStopUrl(stop);

                  return (
                    <li key={stop.id} className="space-y-2">
                      <div className="p-3.5 bg-[#171A21] border border-[#9B8050]/25 rounded-sm flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <span className="w-7 h-7 rounded-full bg-[#8B0000] border border-[#D8C7A3]/60 text-[#F4EFE4] font-mono text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                            {idx + 1}
                          </span>
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                              <button
                                type="button"
                                onClick={() => setActiveCase(stop)}
                                className="text-sm font-medium text-[#E5E5E5] hover:text-[#D8C7A3] text-left cursor-pointer"
                              >
                                {stop.title}
                              </button>
                              <span className="text-[11px] font-mono text-[#9B8050]">
                                {stop.caseNumber} · {stop.accessStatus}
                              </span>
                            </div>
                            {dir && (
                              <p className="text-xs text-[#D8C7A3] flex items-center gap-1.5">
                                <MapPin className="w-3.5 h-3.5 shrink-0 text-[#C0A36A]" />
                                <span>{dir.address}</span>
                              </p>
                            )}
                            {dir && (
                              <p className="text-[11px] text-[#E5E5E5]/70 leading-relaxed">
                                <span className="text-[#C0A36A] font-medium">Access note:</span>{' '}
                                {dir.caution}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-start">
                          {stopGoogleUrl && (
                            <a
                              href={stopGoogleUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2.5 py-1.5 text-[11px] bg-[#0B0D11] hover:bg-[#1F232C] border border-[#9B8050]/35 text-[#D8C7A3] rounded-sm whitespace-nowrap"
                            >
                              Google
                            </a>
                          )}
                          {stopAppleUrl && (
                            <a
                              href={stopAppleUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2.5 py-1.5 text-[11px] bg-[#0B0D11] hover:bg-[#1F232C] border border-[#9B8050]/35 text-[#D8C7A3] rounded-sm whitespace-nowrap"
                            >
                              Apple
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => handleMoveStop(idx, -1)}
                            disabled={idx === 0}
                            aria-label={`Move ${stop.title} up`}
                            className="w-8 h-8 rounded-sm border border-white/10 hover:border-[#9B8050]/45 disabled:opacity-30 text-[#D8C7A3] flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveStop(idx, 1)}
                            disabled={idx === routeStops.length - 1}
                            aria-label={`Move ${stop.title} down`}
                            className="w-8 h-8 rounded-sm border border-white/10 hover:border-[#9B8050]/45 disabled:opacity-30 text-[#D8C7A3] flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleStopInRoute(stop)}
                            aria-label={`Remove ${stop.title} from route`}
                            className="w-8 h-8 rounded-sm border border-white/10 hover:border-[#B32632]/60 text-[#E5E5E5]/65 hover:text-[#E5E5E5] flex items-center justify-center cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {leg && (
                        <div className="pl-6 flex items-center gap-2 text-[11px] font-mono text-[#9B8050] tabular-nums">
                          <span className="w-px h-4 bg-[#C0A36A]/45 inline-block" aria-hidden="true" />
                          <span>
                            Next leg: ~{leg.miles.toFixed(1)} mi · ~{leg.minutes} min drive
                          </span>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </section>
      )}

      {/* Map + Selected Dossier Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 relative bg-[#0B0D11] border border-[#9B8050]/35 rounded-sm overflow-hidden select-none">
          {/* Zoom Controls */}
          <div className="absolute top-3 right-3 z-20 flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => adjustZoom(0.35)}
              aria-label="Zoom in"
              className="w-9 h-9 bg-[#15171B]/95 hover:bg-[#1D2026] border border-[#9B8050]/40 rounded-sm text-[#D8C7A3] flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => adjustZoom(-0.35)}
              aria-label="Zoom out"
              className="w-9 h-9 bg-[#15171B]/95 hover:bg-[#1D2026] border border-[#9B8050]/40 rounded-sm text-[#D8C7A3] flex items-center justify-center cursor-pointer"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              type="button"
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
              <radialGradient id="heatHotspot" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FF5A36" stopOpacity="0.58" />
                <stop offset="45%" stopColor="#B32632" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#8B0000" stopOpacity="0" />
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

              {/* Haunted Road Trip Route Polyline */}
              {routePolylinePath && (
                <g pointerEvents="none">
                  <path
                    d={routePolylinePath}
                    fill="none"
                    stroke="#8B0000"
                    strokeOpacity="0.55"
                    strokeWidth={6 / Math.sqrt(zoom)}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d={routePolylinePath}
                    fill="none"
                    stroke="#E4D5B4"
                    strokeOpacity="0.95"
                    strokeWidth={2.4 / Math.sqrt(zoom)}
                    strokeDasharray={`${7 / Math.sqrt(zoom)} ${5 / Math.sqrt(zoom)}`}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>
              )}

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

              {/* Interactive Activity Heatmap Layer */}
              {heatmapOpen && (
                <g pointerEvents="none" style={{ mixBlendMode: 'screen' }}>
                  {filteredCases.map((c) => {
                    if (!c.coordinates) return null;
                    const [hx, hy] = project(c.coordinates.lat, c.coordinates.lng);
                    const weight = Math.min(1.5, 0.85 + (c.reportedActivity?.length || 1) * 0.14);
                    return (
                      <circle
                        key={`heat-${c.id}`}
                        cx={hx}
                        cy={hy}
                        r={(58 * weight) / Math.sqrt(zoom)}
                        fill="url(#heatHotspot)"
                      />
                    );
                  })}
                </g>
              )}

              {/* Plotted Case File Markers */}
              {filteredCases.map((c) => {
                if (!c.coordinates) return null;
                const [cx, cy] = project(c.coordinates.lat, c.coordinates.lng);
                const isSelected = activeCase?.id === c.id;
                const isHovered = hoveredId === c.id;
                const routeNumber = routeStopIndexById.get(c.id);
                const color = CATEGORY_COLORS[c.category] || '#D8C7A3';
                const r = (routeNumber ? 10 : isSelected ? 9 : isHovered ? 7.5 : 6) / Math.sqrt(zoom);

                return (
                  <g
                    key={c.id}
                    data-marker="true"
                    transform={`translate(${cx}, ${cy})`}
                    className="cursor-pointer"
                    onClick={() => {
                      trackVisitor('map_interaction');
                      setActiveCase(c);
                    }}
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
                        r={16 / Math.sqrt(zoom)}
                        fill="none"
                        stroke="#B32632"
                        strokeWidth={2 / Math.sqrt(zoom)}
                        strokeOpacity="0.85"
                      />
                    )}
                    <circle
                      r={r}
                      fill={routeNumber ? '#8B0000' : color}
                      stroke={routeNumber ? '#EFE3C8' : '#08090B'}
                      strokeWidth={(routeNumber ? 2.2 : 1.8) / Math.sqrt(zoom)}
                    />
                    {routeNumber && (
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill="#F4EFE4"
                        fontSize={10.5 / Math.sqrt(zoom)}
                        fontFamily="monospace"
                        fontWeight="700"
                        pointerEvents="none"
                      >
                        {routeNumber}
                      </text>
                    )}
                    {(isSelected || isHovered) && (
                      <g transform={`translate(0, ${-18 / Math.sqrt(zoom)})`} pointerEvents="none">
                        <rect
                          x={-92 / Math.sqrt(zoom)}
                          y={-22 / Math.sqrt(zoom)}
                          width={184 / Math.sqrt(zoom)}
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

                {(activeCase.accessStatus === 'Private Property' ||
                  activeCase.accessStatus === 'Restricted' ||
                  activeCase.accessStatus === 'Unknown') && (
                  <div className="p-3 bg-[#8B0000]/15 border border-[#B32632]/40 rounded-sm flex gap-2 items-start text-[11px] text-[#E5E5E5]/90">
                    <ShieldAlert className="w-4 h-4 text-[#B32632] shrink-0 mt-0.5" />
                    <span>
                      {activeCase.accessNote} Excluded from driving itineraries for visitor safety.
                    </span>
                  </div>
                )}

                {activeVerifiedDir && (
                  <div className="p-3 bg-[#0D0F14] border border-[#9B8050]/25 rounded-sm space-y-1">
                    <p className="text-[11px] text-[#E5E5E5] font-medium flex items-start gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#C0A36A] shrink-0 mt-0.5" />
                      <span>{activeVerifiedDir.address}</span>
                    </p>
                    <p className="text-[11px] text-[#E5E5E5]/65 leading-snug pl-5">
                      {activeVerifiedDir.caution}
                    </p>
                  </div>
                )}

                {activeCase.coordinates && (
                  <p className="text-[11px] font-mono text-[#9B8050] tabular-nums flex items-center gap-1.5">
                    <Compass className="w-3.5 h-3.5" />
                    {activeCase.coordinates.lat.toFixed(4)}° N, {Math.abs(activeCase.coordinates.lng).toFixed(4)}° W
                    {activeCase.coordinates.approximate ? ' (Approx.)' : ' · Verified'}
                  </p>
                )}

                <div className="flex flex-col gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => onOpenCase(activeCase)}
                    className="w-full min-h-[42px] bg-[#8B0000] hover:bg-[#B32632] text-xs font-medium uppercase tracking-wider text-[#E5E5E5] rounded-sm cursor-pointer transition-colors"
                  >
                    Open Full Case File
                  </button>

                  {activeEligible && (
                    <button
                      type="button"
                      onClick={() => toggleStopInRoute(activeCase)}
                      className={`w-full min-h-[40px] border text-xs font-medium rounded-sm flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        activeInRoute
                          ? 'bg-[#261618] hover:bg-[#331B1E] border-[#B32632]/65 text-[#F4EFE4]'
                          : 'bg-[#1A1610] hover:bg-[#241E15] border-[#C0A36A]/55 text-[#EFE3C8]'
                      }`}
                    >
                      <Route className="w-3.5 h-3.5" />
                      {activeInRoute
                        ? `Remove from Road Trip (Stop #${routeStopIndexById.get(activeCase.id)})`
                        : 'Add to Haunted Road Trip'}
                    </button>
                  )}

                  {activeEligible && externalMapsUrl && (
                    <div className="grid grid-cols-2 gap-2">
                      <a
                        href={externalMapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[38px] bg-[#08090B] hover:bg-[#1D2026] border border-[#9B8050]/35 text-xs text-[#D8C7A3] rounded-sm flex items-center justify-center gap-1.5 transition-colors"
                      >
                        Google Maps <ExternalLink className="w-3 h-3" />
                      </a>
                      {appleMapsUrl && (
                        <a
                          href={appleMapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[38px] bg-[#08090B] hover:bg-[#1D2026] border border-[#9B8050]/35 text-xs text-[#D8C7A3] rounded-sm flex items-center justify-center gap-1.5 transition-colors"
                        >
                          Apple Maps <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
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
              {filteredCases.map((c) => {
                const stopNum = routeStopIndexById.get(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      trackVisitor('map_interaction');
                      setActiveCase(c);
                    }}
                    className={`w-full text-left py-2 text-xs transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                      activeCase?.id === c.id ? 'text-[#D8C7A3]' : 'text-[#E5E5E5]/75 hover:text-[#E5E5E5]'
                    }`}
                  >
                    <span className="truncate flex items-center gap-1.5">
                      {stopNum && (
                        <span className="w-4 h-4 rounded-full bg-[#8B0000] text-[#F4EFE4] font-mono text-[10px] inline-flex items-center justify-center shrink-0">
                          {stopNum}
                        </span>
                      )}
                      <span className="truncate">{c.title}</span>
                    </span>
                    <span className="font-mono text-[10px] text-[#9B8050] shrink-0">{c.caseNumber}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>
      </div>

      {/* Integrated Near Me Now Proximity Radar */}
      <div className="pt-4 border-t border-[#9B8050]/25">
        <NearMeRadar cases={cases} onOpenCase={onOpenCase} />
      </div>
    </div>
  );
};
