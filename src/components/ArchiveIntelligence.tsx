import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { CaseFile } from '../types';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { withBase } from '../lib/assets';
import { ArrowUpRight, Award, Bell, Clock, FileText, MapPin } from 'lucide-react';

type Notice = { id: string; title: string; kind: string; date: string; description: string };

// Chester County, PA approximate outer boundary (lat, lng)
const CHESTER_COUNTY_BOUNDARY: L.LatLngExpression[] = [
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

// Fallback approximate coordinates for municipalities whose case records lack coordinates
const MUNICIPALITY_CENTROIDS: Record<string, [number, number]> = {
  'West Chester': [39.959, -75.605],
  'Coatesville': [39.983, -75.824],
  'Downingtown': [40.006, -75.704],
  'Phoenixville': [40.130, -75.515],
  'Kennett Square': [39.846, -75.712],
  'Oxford': [39.785, -75.979],
  'Malvern': [40.036, -75.514],
  'Paoli': [40.042, -75.483],
  'Berwyn': [40.044, -75.442],
  'Devon': [40.046, -75.425],
  'Wayne': [40.044, -75.388],
  'Exton': [40.029, -75.621],
  'Honey Brook': [40.095, -75.910],
  'Parkesburg': [39.959, -75.921],
  'Spring City': [40.175, -75.545],
  'Avondale': [39.823, -75.783],
  'West Grove': [39.823, -75.827],
  'Chadds Ford': [39.873, -75.591],
  'Valley Forge': [40.099, -75.442],
  'Pocopson': [39.893, -75.623],
  'East Bradford': [39.961, -75.643],
  'West Bradford': [39.958, -75.724],
  'East Goshen': [39.984, -75.552],
  'West Goshen': [39.968, -75.592],
  'Uwchlan': [40.068, -75.662],
  'Charlestown': [40.098, -75.558],
  'Schuylkill': [40.120, -75.488],
  'Tredyffrin': [40.056, -75.441],
  'Willistown': [40.015, -75.482],
  'London Grove': [39.855, -75.792],
  'New Garden': [39.818, -75.744],
  'Pennsbury': [39.856, -75.626],
  'East Vincent': [40.165, -75.573],
  'North Coventry': [40.232, -75.654],
  'Warwick': [40.168, -75.736],
  'Atglen': [39.946, -75.973],
  'Elverson': [40.158, -75.833],
  'Modena': [39.961, -75.802],
  'South Coatesville': [39.968, -75.825],
};

interface MunicipalityCluster {
  name: string;
  accounts: number;
  lat: number;
  lng: number;
  cases: CaseFile[];
}

function heatColor(ratio: number): string {
  if (ratio >= 0.72) return '#E03543';
  if (ratio >= 0.42) return '#C62834';
  if (ratio >= 0.22) return '#C99044';
  return '#A88C54';
}

type MapStyleId = 'sat' | 'topo' | 'slate';

const MAP_STYLES: ReadonlyArray<{
  id: MapStyleId;
  label: string;
  base: string;
  baseClass: string;
  overlays: ReadonlyArray<{ url: string; opacity: number; className: string }>;
  attribution: string;
}> = [
  {
    id: 'sat',
    label: 'Night Sat',
    base: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    baseClass: 'chestco-tile-sat',
    overlays: [
      {
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
        opacity: 0.42,
        className: 'chestco-tile-ref',
      },
      {
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        opacity: 0.85,
        className: 'chestco-tile-ref',
      },
    ],
    attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics',
  },
  {
    id: 'topo',
    label: 'Topo Noir',
    base: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
    baseClass: 'chestco-tile-topo',
    overlays: [],
    attribution: 'Tiles &copy; Esri &mdash; Esri, USGS, NOAA',
  },
  {
    id: 'slate',
    label: 'Slate',
    base: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    baseClass: 'chestco-tile-slate',
    overlays: [
      {
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
        opacity: 0.85,
        className: 'chestco-tile-ref',
      },
    ],
    attribution: 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ',
  },
];

// World-sized outer ring used to cast a soft dark spotlight mask outside Chester County
const WORLD_RING: L.LatLngExpression[] = [
  [85, -180],
  [85, 180],
  [-85, 180],
  [-85, -180],
];

// Convert a normalized intensity value [0..1] to an obsidian → brass → crimson → ember RGBA color
function thermalRgba(t: number): [number, number, number, number] {
  const c = Math.max(0, Math.min(1, t));
  if (c < 0.04) return [0, 0, 0, 0];
  if (c < 0.32) {
    const k = (c - 0.04) / 0.28;
    return [
      Math.round(90 + k * 75),
      Math.round(62 + k * 66),
      Math.round(28 + k * 24),
      Math.round(k * 120),
    ];
  }
  if (c < 0.62) {
    const k = (c - 0.32) / 0.30;
    return [
      Math.round(165 + k * 48),
      Math.round(128 - k * 78),
      Math.round(52 - k * 14),
      Math.round(120 + k * 70),
    ];
  }
  if (c < 0.85) {
    const k = (c - 0.62) / 0.23;
    return [
      Math.round(213 + k * 34),
      Math.round(50 + k * 42),
      Math.round(38 + k * 18),
      Math.round(190 + k * 35),
    ];
  }
  const k = (c - 0.85) / 0.15;
  return [
    Math.round(247 + k * 8),
    Math.round(92 + k * 116),
    Math.round(56 + k * 80),
    Math.round(225 + k * 20),
  ];
}

function ChesterCountyHeatMap({
  clusters,
  selectedName,
  onSelect,
  onOpenCase,
}: {
  clusters: MunicipalityCluster[];
  selectedName: string | null;
  onSelect: (name: string) => void;
  onOpenCase: (c: CaseFile) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const heatCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const clustersRef = useRef<MunicipalityCluster[]>(clusters);

  const [mapStyle, setMapStyle] = useState<MapStyleId>('sat');
  const [showHeat, setShowHeat] = useState(true);
  const [hud, setHud] = useState({ lat: 39.97, lng: -75.68, zoom: 10 });

  const maxAccounts = useMemo(
    () => Math.max(1, ...clusters.map((c) => c.accounts)),
    [clusters]
  );
  const maxAccountsRef = useRef(maxAccounts);

  clustersRef.current = clusters;
  maxAccountsRef.current = maxAccounts;

  const drawHeatCanvas = useRef<() => void>(() => {});
  drawHeatCanvas.current = () => {
    const map = mapRef.current;
    const canvas = heatCanvasRef.current;
    if (!map || !canvas) return;
    const size = map.getSize();
    if (size.x === 0 || size.y === 0) return;

    // Anchor the canvas to the current viewport top-left inside Leaflet's mapPane
    const topLeft = map.containerPointToLayerPoint([0, 0]);
    L.DomUtil.setPosition(canvas, topLeft);
    canvas.style.width = `${size.x}px`;
    canvas.style.height = `${size.y}px`;
    canvas.style.opacity = showHeat ? '0.9' : '0';

    // Render thermal field at half resolution for silky-smooth gradients and crisp performance
    const scale = 0.5;
    const w = Math.max(1, Math.round(size.x * scale));
    const h = Math.max(1, Math.round(size.y * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);

    if (!showHeat || clustersRef.current.length === 0) return;

    // 1. Accumulate grayscale alpha density field
    const zoom = map.getZoom();
    const zoomFactor = Math.pow(2, zoom - 10);
    const maxA = maxAccountsRef.current;

    ctx.globalCompositeOperation = 'source-over';
    for (const c of clustersRef.current) {
      const pt = map.latLngToContainerPoint([c.lat, c.lng]);
      const x = pt.x * scale;
      const y = pt.y * scale;
      const ratio = c.accounts / maxA;
      const radius = Math.max(20, Math.min(145, (26 + ratio * 40) * Math.sqrt(zoomFactor) * scale * 1.45));
      if (x + radius < 0 || y + radius < 0 || x - radius > w || y - radius > h) continue;

      const intensity = 0.34 + ratio * 0.66;
      const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
      grad.addColorStop(0, `rgba(0,0,0,${intensity.toFixed(3)})`);
      grad.addColorStop(0.45, `rgba(0,0,0,${(intensity * 0.48).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Colorize the accumulated density field with our obsidian/brass/crimson thermal ramp
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3] / 255;
      if (a < 0.04) {
        d[i + 3] = 0;
        continue;
      }
      const [r, g, b, outA] = thermalRgba(Math.min(1, a * 1.18));
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
      d[i + 3] = outA;
    }
    ctx.putImageData(img, 0, 0);
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [39.97, -75.68],
      zoom: 10,
      minZoom: 8,
      maxZoom: 18,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      scrollWheelZoom: true,
      wheelPxPerZoomLevel: 90,
      wheelDebounceTime: 20,
      doubleClickZoom: true,
      attributionControl: true,
    });

    const baseGroup = L.layerGroup().addTo(map);
    baseLayerGroupRef.current = baseGroup;

    // Dedicated thermal heatmap pane placed above tiles (200) and strictly below
    // street/place labels (400), glowing beacon markers (600), tooltips (650), and popups (700)
    const heatPane = map.createPane('chestcoHeatPane');
    heatPane.style.zIndex = '350';
    heatPane.style.pointerEvents = 'none';
    heatPane.style.mixBlendMode = 'screen';
    const heatCanvas = document.createElement('canvas');
    heatCanvas.setAttribute('aria-hidden', 'true');
    heatCanvas.style.position = 'absolute';
    heatCanvas.style.pointerEvents = 'none';
    heatCanvas.style.transition = 'opacity 180ms ease';
    heatPane.appendChild(heatCanvas);
    heatCanvasRef.current = heatCanvas;

    // Softly darken outside Chester County so the county stands out as the focal dossier region
    L.polygon([WORLD_RING, CHESTER_COUNTY_BOUNDARY], {
      color: 'transparent',
      fillColor: '#050608',
      fillOpacity: 0.56,
      interactive: false,
    }).addTo(map);

    // Outer brass glow border + crisp inner dashed boundary
    L.polygon(CHESTER_COUNTY_BOUNDARY, {
      color: '#C0A36A',
      weight: 4,
      opacity: 0.16,
      fillColor: '#C0A36A',
      fillOpacity: 0.02,
      interactive: false,
    }).addTo(map);

    L.polygon(CHESTER_COUNTY_BOUNDARY, {
      color: '#D8C7A3',
      weight: 1.5,
      opacity: 0.72,
      dashArray: '6 5',
      fillColor: 'transparent',
      interactive: false,
    }).addTo(map);

    const markerGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    markerLayerRef.current = markerGroup;

    const syncView = () => {
      const center = map.getCenter();
      setHud({ lat: center.lat, lng: center.lng, zoom: map.getZoom() });
      drawHeatCanvas.current();
    };

    map.on('move zoom moveend zoomend resize', syncView);

    // Fit nicely inside Chester County bounds
    map.fitBounds(L.latLngBounds(CHESTER_COUNTY_BOUNDARY).pad(0.08));

    const t = window.setTimeout(() => {
      map.invalidateSize();
      syncView();
    }, 180);

    return () => {
      window.clearTimeout(t);
      map.off('move zoom moveend zoomend resize', syncView);
      heatCanvasRef.current = null;
      map.remove();
      mapRef.current = null;
      baseLayerGroupRef.current = null;
      markerLayerRef.current = null;
    };
  }, []);

  // Switch basemap tiles cleanly when the user selects Night Sat / Topo Noir / Slate
  useEffect(() => {
    const group = baseLayerGroupRef.current;
    if (!group) return;
    group.clearLayers();
    const spec = MAP_STYLES.find((s) => s.id === mapStyle) ?? MAP_STYLES[0];

    L.tileLayer(spec.base, {
      attribution: spec.attribution,
      maxZoom: 18,
      className: spec.baseClass,
    }).addTo(group);

    spec.overlays.forEach((ov) => {
      L.tileLayer(ov.url, {
        maxZoom: 18,
        opacity: ov.opacity,
        className: ov.className,
        pane: 'overlayPane',
      }).addTo(group);
    });
  }, [mapStyle]);

  // Redraw canvas thermal layer when clusters or toggle change
  useEffect(() => {
    drawHeatCanvas.current();
  }, [clusters, maxAccounts, showHeat]);

  // Render glowing beacon pins & safe DOM popups
  useEffect(() => {
    const map = mapRef.current;
    const group = markerLayerRef.current;
    if (!map || !group) return;
    group.clearLayers();

    clusters.forEach((cluster) => {
      const ratio = cluster.accounts / maxAccounts;
      const color = heatColor(ratio);
      const isSelected = selectedName === cluster.name;
      const coreSize = Math.round(isSelected ? 28 : 20 + ratio * 8);
      const boxSize = coreSize + 12;

      const pulseHtml =
        ratio >= 0.35 || isSelected
          ? `<span class="chestco-beacon-pulse" style="border:2px solid ${isSelected ? '#F5EAD4' : color};"></span>`
          : '';
      const ringHtml = isSelected ? '<span class="chestco-beacon-selected"></span>' : '';
      const textShadow = '0 1px 2px rgba(0,0,0,0.9)';

      const icon = L.divIcon({
        className: '',
        iconSize: [boxSize, boxSize],
        iconAnchor: [boxSize / 2, boxSize / 2],
        html: `<div class="chestco-beacon" style="width:${boxSize}px;height:${boxSize}px;">${pulseHtml}${ringHtml}<span class="chestco-beacon-core" style="width:${coreSize}px;height:${coreSize}px;background:${color};box-shadow:0 0 0 2px #08090B, 0 0 ${Math.round(10 + ratio * 12)}px ${color}, 0 3px 10px rgba(0,0,0,0.85);font-size:${coreSize >= 26 ? 11 : 10}px;text-shadow:${textShadow};">${cluster.accounts}</span></div>`,
      });

      const marker = L.marker([cluster.lat, cluster.lng], {
        icon,
        zIndexOffset: isSelected ? 1000 : Math.round(ratio * 500),
      }).addTo(group);

      // Build popup DOM safely without raw HTML injection
      const popupEl = document.createElement('div');
      popupEl.style.cssText = 'font-family: "DM Sans", sans-serif; color: #E5E5E5; min-width: 196px;';

      const firstCase = cluster.cases[0];
      if (firstCase?.coverImage) {
        const imgWrap = document.createElement('div');
        imgWrap.style.cssText =
          'width: 100%; height: 92px; overflow: hidden; border-radius: 2px; margin-bottom: 8px; border: 1px solid rgba(155,128,80,0.3); background: #08090B;';
        const img = document.createElement('img');
        img.src = withBase(firstCase.coverImage);
        img.alt = firstCase.title;
        img.style.cssText = 'width: 100%; height: 100%; object-fit: cover; display: block;';
        imgWrap.appendChild(img);
        popupEl.appendChild(imgWrap);
      }

      const title = document.createElement('p');
      title.textContent = cluster.name;
      title.style.cssText =
        'margin: 0; font-family: "Cormorant Garamond", serif; font-size: 19px; color: #E4D5B4; line-height: 1.15;';
      popupEl.appendChild(title);

      const meta = document.createElement('p');
      meta.textContent = `${cluster.accounts} report${cluster.accounts === 1 ? '' : 's'} · ${cluster.cases.length} case file${cluster.cases.length === 1 ? '' : 's'}`;
      meta.style.cssText = 'margin: 3px 0 8px; font-size: 11px; color: #B7A27B; font-family: monospace;';
      popupEl.appendChild(meta);

      if (firstCase) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = `Open ${firstCase.caseNumber}`;
        btn.style.cssText =
          'width: 100%; background: #8B0000; color: #E5E5E5; border: 1px solid rgba(179,38,50,0.65); padding: 6px 10px; font-size: 11px; cursor: pointer; border-radius: 2px;';
        btn.addEventListener('click', () => onOpenCase(firstCase));
        popupEl.appendChild(btn);
      }

      marker.bindPopup(popupEl, {
        className: 'chestco-dark-popup',
        closeButton: true,
        offset: [0, -Math.round(coreSize / 2)],
      });

      marker.bindTooltip(`${cluster.name} · ${cluster.accounts}`, {
        direction: 'top',
        offset: [0, -Math.round(boxSize / 2)],
        className: 'chestco-dark-tooltip',
      });

      marker.on('click', () => onSelect(cluster.name));
    });
  }, [clusters, maxAccounts, selectedName, onSelect, onOpenCase]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedName) return;
    const target = clusters.find((c) => c.name === selectedName);
    if (target) {
      map.flyTo([target.lat, target.lng], Math.max(map.getZoom(), 11.75), { duration: 0.55 });
    }
  }, [selectedName, clusters]);

  function resetView() {
    const map = mapRef.current;
    if (!map) return;
    map.fitBounds(L.latLngBounds(CHESTER_COUNTY_BOUNDARY).pad(0.08), { animate: true });
  }

  return (
    <div className="relative rounded-sm border border-[#9B8050]/40 overflow-hidden bg-[#08090B] shadow-[0_18px_48px_rgba(0,0,0,0.55)]">
      {/* Top control strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#08090B]/95 border-b border-[#9B8050]/25 text-[11px] font-mono">
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Map layer style">
          {MAP_STYLES.map((style) => (
            <button
              key={style.id}
              type="button"
              aria-pressed={mapStyle === style.id}
              onClick={() => setMapStyle(style.id)}
              className={`px-2.5 py-1 rounded-sm transition-colors cursor-pointer border ${
                mapStyle === style.id
                  ? 'bg-[#9B8050]/25 border-[#C0A36A] text-[#F0E4CC]'
                  : 'bg-[#12141A] border-[#9B8050]/20 text-[#D8C7A3]/70 hover:text-[#E4D5B4] hover:border-[#9B8050]/45'
              }`}
            >
              {style.label}
            </button>
          ))}
        </div>
        <div className="hidden md:flex items-center gap-2 text-[10px] text-[#D8C7A3]/75 tabular-nums">
          <span>{hud.lat.toFixed(3)}°N</span>
          <span className="text-[#9B8050]/50">·</span>
          <span>{Math.abs(hud.lng).toFixed(3)}°W</span>
          <span className="text-[#9B8050]/50">·</span>
          <span>{hud.zoom.toFixed(1)}×</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-pressed={showHeat}
            onClick={() => setShowHeat((v) => !v)}
            className={`px-2.5 py-1 rounded-sm transition-colors cursor-pointer border ${
              showHeat
                ? 'bg-[#8B0000]/45 border-[#C62834]/75 text-[#F5D6D8]'
                : 'bg-[#12141A] border-[#9B8050]/20 text-[#D8C7A3]/70 hover:text-[#E4D5B4]'
            }`}
          >
            {showHeat ? 'Heat On' : 'Heat Off'}
          </button>
          <button
            type="button"
            onClick={resetView}
            className="px-2.5 py-1 rounded-sm bg-[#12141A] border border-[#9B8050]/25 text-[#D8C7A3]/80 hover:text-[#F0E4CC] hover:border-[#C0A36A]/60 transition-colors cursor-pointer"
          >
            Reset
          </button>
        </div>
      </div>

      {/* Interactive map canvas */}
      <div className="relative isolate">
        <div
          ref={containerRef}
          className="w-full h-[400px] sm:h-[490px]"
          aria-label="Chester County reported activity heat map"
        />
        {/* Atmospheric obsidian vignette */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[410]"
          style={{
            boxShadow: 'inset 0 0 68px 18px rgba(8, 9, 11, 0.72)',
          }}
        />
      </div>

      {/* Thermal legend footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-[#08090B]/95 border-t border-[#9B8050]/20 text-[11px] font-mono text-[#E5E5E5]/70">
        <div className="flex items-center gap-2.5">
          <span className="text-[#B7A27B]">Low</span>
          <span
            aria-hidden="true"
            className="h-2 w-28 sm:w-36 rounded-full border border-white/10"
            style={{
              background: 'linear-gradient(90deg, #5A3E1C 0%, #A58034 32%, #D53226 65%, #FFAA88 100%)',
            }}
          />
          <span className="text-[#E4D5B4]">High Density</span>
        </div>
        <span className="text-[#E5E5E5]/55">Scroll to zoom · Drag to pan · Click pin for dossier</span>
      </div>
    </div>
  );
}

export function ArchiveIntelligence({
  cases,
  onOpenCase,
}: {
  cases: CaseFile[];
  onOpenCase: (c: CaseFile) => void;
}) {
  const [tab, setTab] = useState<'heat' | 'time' | 'notices' | 'rank'>('heat');
  const [decade, setDecade] = useState('all');
  const [selectedMuni, setSelectedMuni] = useState<string | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [message, setMessage] = useState('');

  const clusters = useMemo<MunicipalityCluster[]>(() => {
    const byMuni = new Map<string, { cases: CaseFile[]; accounts: number; coords: Array<[number, number]> }>();
    for (const c of cases) {
      const existing = byMuni.get(c.municipality) || { cases: [], accounts: 0, coords: [] };
      existing.cases.push(c);
      existing.accounts += c.reportedActivity.length;
      if (c.coordinates) existing.coords.push([c.coordinates.lat, c.coordinates.lng]);
      byMuni.set(c.municipality, existing);
    }

    const result: MunicipalityCluster[] = [];
    byMuni.forEach((value, name) => {
      let lat: number;
      let lng: number;
      if (value.coords.length > 0) {
        lat = value.coords.reduce((s, p) => s + p[0], 0) / value.coords.length;
        lng = value.coords.reduce((s, p) => s + p[1], 0) / value.coords.length;
      } else if (MUNICIPALITY_CENTROIDS[name]) {
        [lat, lng] = MUNICIPALITY_CENTROIDS[name];
      } else {
        return;
      }
      result.push({ name, accounts: value.accounts, lat, lng, cases: value.cases });
    });

    return result.sort((a, b) => b.accounts - a.accounts || a.name.localeCompare(b.name));
  }, [cases]);

  const maxAccounts = Math.max(1, ...clusters.map((c) => c.accounts));
  const activeCluster = clusters.find((c) => c.name === selectedMuni) || clusters[0] || null;

  const timeline = useMemo(
    () =>
      cases
        .flatMap((c) =>
          c.timeline.map((t) => ({
            ...t,
            caseFile: c,
            number: Number(t.year.match(/\b\d{4}\b/)?.[0]),
          }))
        )
        .filter((t) => Number.isFinite(t.number))
        .sort((a, b) => a.number - b.number),
    [cases]
  );
  const decades = useMemo(
    () => Array.from(new Set(timeline.map((t) => Math.floor(t.number / 10) * 10))),
    [timeline]
  );

  useEffect(() => {
    let active = true;
    getDocs(collection(db, 'communityPublished'))
      .then((s) => {
        if (active) setNotices(s.docs.map((d) => ({ id: d.id, ...d.data() } as Notice)));
      })
      .catch(() => {
        if (active) setMessage('Community updates unavailable.');
      });
    return () => {
      active = false;
    };
  }, []);

  const navTabs = [
    { id: 'heat', label: 'Activity Map', Icon: MapPin },
    { id: 'time', label: 'Time Machine', Icon: Clock },
    { id: 'notices', label: 'Archive Updates', Icon: Bell },
    { id: 'rank', label: 'Leaderboard', Icon: Award },
  ] as const;

  return (
    <section className="space-y-5 rounded-sm border border-[#9B8050]/25 bg-[#15171B] p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-[#9B8050]/20 pb-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#C0A36A]">
            Archive Intelligence
          </p>
          <h2 className="font-editorial text-2xl sm:text-3xl text-[#E4D5B4] mt-0.5">
            Community Activity &amp; History
          </h2>
        </div>

        <nav className="flex flex-wrap gap-1.5" aria-label="Archive intelligence views">
          {navTabs.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              onClick={() => setTab(id)}
              className={`min-h-[38px] px-3 py-1.5 rounded-sm text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                tab === id
                  ? 'bg-[#8B0000] text-[#E5E5E5] border border-[#B32632]/70'
                  : 'bg-[#0F1115] text-[#D8C7A3]/80 border border-[#9B8050]/25 hover:text-[#E5E5E5] hover:border-[#9B8050]/50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </nav>
      </div>

      {tab === 'heat' && (
        <div className="space-y-4">
          <p className="text-xs text-[#E5E5E5]/65">
            Geographic density of documented reports across Chester County municipalities. Reflects archive coverage — not verified paranormal activity or risk. Select a hotspot or municipality to inspect its dossiers.
          </p>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-8">
              <ChesterCountyHeatMap
                clusters={clusters}
                selectedName={selectedMuni}
                onSelect={setSelectedMuni}
                onOpenCase={onOpenCase}
              />
            </div>

            <aside className="lg:col-span-4 space-y-4">
              {activeCluster && (
                <div className="bg-[#0F1115] border border-[#9B8050]/25 rounded-sm p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-mono uppercase tracking-widest text-[#9B8050]">
                        Selected Municipality
                      </p>
                      <h3 className="font-editorial text-2xl text-[#E4D5B4] leading-tight">
                        {activeCluster.name}
                      </h3>
                    </div>
                    <span className="font-mono text-xl text-[#D8C7A3] tabular-nums">
                      {activeCluster.accounts}
                    </span>
                  </div>
                  <p className="text-xs text-[#E5E5E5]/60">
                    {activeCluster.accounts} documented report{activeCluster.accounts === 1 ? '' : 's'} across {activeCluster.cases.length} case file{activeCluster.cases.length === 1 ? '' : 's'}.
                  </p>
                  <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                    {activeCluster.cases.map((c) => {
                      const imgSrc = c.coverImage ? withBase(c.coverImage) : '';
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => onOpenCase(c)}
                          className="group w-full text-left flex items-stretch gap-3 bg-[#08090B] border border-[#9B8050]/20 hover:border-[#C0A36A]/60 rounded-sm overflow-hidden transition-colors cursor-pointer"
                        >
                          <div className="relative w-20 sm:w-24 shrink-0 bg-[#15171B] overflow-hidden">
                            {imgSrc ? (
                              <img
                                src={imgSrc}
                                alt={c.title}
                                loading="lazy"
                                className="w-full h-full object-cover min-h-[72px] opacity-90 group-hover:opacity-100 group-hover:scale-105 transition-all duration-300"
                              />
                            ) : (
                              <div className="w-full h-full min-h-[72px] grid place-items-center text-[#9B8050]/55">
                                <FileText className="w-5 h-5" />
                              </div>
                            )}
                          </div>
                          <div className="flex-1 min-w-0 py-2 pr-2.5 flex flex-col justify-between">
                            <div>
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-[10px] tracking-wider text-[#C0A36A]">
                                  {c.caseNumber}
                                </span>
                                <ArrowUpRight className="w-3.5 h-3.5 text-[#9B8050]/60 group-hover:text-[#E4D5B4] shrink-0 transition-colors" />
                              </div>
                              <p className="font-editorial text-base leading-snug text-[#E5E5E5] group-hover:text-[#E4D5B4] line-clamp-2 mt-0.5">
                                {c.title}
                              </p>
                            </div>
                            <p className="text-[10px] font-mono uppercase tracking-wider text-[#E5E5E5]/50 truncate mt-1">
                              {c.category}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="bg-[#0F1115] border border-[#9B8050]/20 rounded-sm p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-[11px] font-mono uppercase tracking-wider text-[#B7A27B]">
                    Municipalities by Reports
                  </h4>
                  <span className="text-[11px] font-mono text-[#9B8050] tabular-nums">
                    {clusters.length} mapped
                  </span>
                </div>
                <div className="space-y-2 max-h-[235px] overflow-y-auto pr-1">
                  {clusters.map((cluster) => {
                    const ratio = cluster.accounts / maxAccounts;
                    const active = activeCluster?.name === cluster.name;
                    return (
                      <button
                        key={cluster.name}
                        type="button"
                        onClick={() => setSelectedMuni(cluster.name)}
                        className={`w-full text-left py-1.5 px-2 rounded-sm transition-colors cursor-pointer ${
                          active ? 'bg-[#9B8050]/15' : 'hover:bg-white/5'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className={active ? 'text-[#E4D5B4] font-medium' : 'text-[#E5E5E5]/80'}>
                            {cluster.name}
                          </span>
                          <span className="font-mono text-[#D8C7A3] tabular-nums shrink-0">
                            {cluster.accounts}
                          </span>
                        </div>
                        <div className="h-1 mt-1 bg-white/8">
                          <div
                            className="h-1 transition-all"
                            style={{
                              width: `${Math.max(4, ratio * 100)}%`,
                              backgroundColor: heatColor(ratio),
                            }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </aside>
          </div>
        </div>
      )}

      {tab === 'time' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-xs text-[#D8C7A3]" htmlFor="decade-filter">
              Explore decade
            </label>
            <select
              id="decade-filter"
              className="min-h-[38px] rounded-sm border border-[#9B8050]/35 bg-[#0F1115] px-3 text-xs text-[#E5E5E5]"
              value={decade}
              onChange={(e) => setDecade(e.target.value)}
            >
              <option value="all">All decades</option>
              {decades.map((d) => (
                <option key={d} value={d}>
                  {d}s
                </option>
              ))}
            </select>
          </div>
          <div className="divide-y divide-white/8 max-h-[520px] overflow-y-auto pr-1">
            {timeline
              .filter((t) => decade === 'all' || Math.floor(t.number / 10) * 10 === Number(decade))
              .map((t, i) => (
                <article key={i} className="py-3.5 space-y-1">
                  <p className="text-[11px] font-mono text-[#C0A36A] tabular-nums">
                    {t.year} · {t.type}
                  </p>
                  <h4 className="font-editorial text-lg text-[#E4D5B4]">{t.title}</h4>
                  <p className="text-xs text-[#E5E5E5]/70 leading-relaxed">{t.description}</p>
                  <button
                    type="button"
                    className="mt-1 text-xs text-[#D8C7A3] hover:text-[#E5E5E5] underline underline-offset-4 cursor-pointer"
                    onClick={() => onOpenCase(t.caseFile)}
                  >
                    {t.caseFile.caseNumber} · {t.caseFile.title}
                  </button>
                </article>
              ))}
          </div>
        </div>
      )}

      {tab === 'notices' && (
        <div className="space-y-4">
          <p className="text-xs text-[#E5E5E5]/65">
            Recent archive additions and published community updates.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-[#0F1115] border border-white/8 rounded-sm p-4 space-y-1 divide-y divide-white/8">
              <h4 className="text-xs font-mono uppercase tracking-wider text-[#B7A27B] pb-2">
                Newest Case Files
              </h4>
              {cases
                .slice()
                .sort((a, b) => b.dateAdded.localeCompare(a.dateAdded))
                .slice(0, 10)
                .map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="w-full py-2.5 text-left flex items-center justify-between gap-2 text-xs text-[#E5E5E5]/85 hover:text-[#D8C7A3] cursor-pointer"
                    onClick={() => onOpenCase(c)}
                  >
                    <span className="truncate">{c.title}</span>
                    <span className="font-mono text-[10px] text-[#9B8050] shrink-0 tabular-nums">
                      {c.dateAdded}
                    </span>
                  </button>
                ))}
            </div>
            <div className="bg-[#0F1115] border border-white/8 rounded-sm p-4 space-y-2 divide-y divide-white/8">
              <h4 className="text-xs font-mono uppercase tracking-wider text-[#B7A27B] pb-2">
                Community Notices
              </h4>
              {notices.filter((n) => n.kind !== 'ranking').length === 0 ? (
                <p className="pt-3 text-xs text-[#E5E5E5]/55">No community notices published yet.</p>
              ) : (
                notices
                  .filter((n) => n.kind !== 'ranking')
                  .sort((a, b) => b.date.localeCompare(a.date))
                  .slice(0, 20)
                  .map((n) => (
                    <article key={n.id} className="pt-2.5">
                      <p className="text-sm text-[#E4D5B4]">{n.title}</p>
                      <p className="text-[11px] font-mono text-[#9B8050] mt-0.5">
                        {n.kind} · {n.date}
                      </p>
                    </article>
                  ))
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'rank' && (
        <div className="space-y-3">
          <p className="text-xs text-[#E5E5E5]/65">
            Administrator-published, opt-in recognition for verified contributions. Private account records are not exposed.
          </p>
          <div className="divide-y divide-white/8 bg-[#0F1115] border border-white/8 rounded-sm px-4">
            {notices
              .filter((n) => n.kind === 'ranking')
              .sort((a, b) => Number(b.description) - Number(a.description))
              .map((n, i) => (
                <div key={n.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                  <span className="flex items-center gap-3">
                    <span className="font-mono text-xs text-[#C0A36A] tabular-nums w-6">#{i + 1}</span>
                    <span className="text-[#E4D5B4]">{n.title}</span>
                  </span>
                  <span className="font-mono text-xs text-[#D8C7A3] tabular-nums">
                    {n.description} pts
                  </span>
                </div>
              ))}
            {!notices.some((n) => n.kind === 'ranking') && (
              <p className="py-6 text-xs text-[#E5E5E5]/55">No rankings published yet.</p>
            )}
          </div>
        </div>
      )}

      {message && (
        <p role="status" className="text-xs text-amber-200">
          {message}
        </p>
      )}
    </section>
  );
}
