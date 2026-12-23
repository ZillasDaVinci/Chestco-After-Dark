import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Compass, ExternalLink, LocateFixed, MapPin, Navigation, ShieldAlert, X } from 'lucide-react';
import type { CaseFile } from '../types';

interface AnchorPoint {
  id: string;
  label: string;
  lat: number;
  lng: number;
}

const CHESTER_ANCHORS: AnchorPoint[] = [
  { id: 'west-chester', label: 'West Chester', lat: 39.9607, lng: -75.6055 },
  { id: 'malvern', label: 'Malvern / Paoli', lat: 40.0362, lng: -75.5138 },
  { id: 'phoenixville', label: 'Phoenixville / Spring City', lat: 40.1304, lng: -75.5149 },
  { id: 'downingtown', label: 'Downingtown', lat: 40.0065, lng: -75.7033 },
  { id: 'kennett', label: 'Kennett Square', lat: 39.8468, lng: -75.7116 },
  { id: 'oxford', label: 'Oxford', lat: 39.7854, lng: -75.9788 },
  { id: 'coatesville', label: 'Coatesville', lat: 39.9834, lng: -75.8238 },
];

type RadiusMiles = 5 | 10 | 25 | 999;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function haversineMiles(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 3958.8;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function compassBearingDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLambda = toRad(lon2 - lon1);
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

export function cardinalLabel(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

interface NearMeRadarProps {
  cases: CaseFile[];
  onOpenCase: (caseFile: CaseFile) => void;
  reducedMotion?: boolean;
}

export const NearMeRadar: React.FC<NearMeRadarProps> = ({
  cases,
  onOpenCase,
  reducedMotion = false,
}) => {
  const [origin, setOrigin] = useState<{ lat: number; lng: number; label: string; isGps: boolean }>(
    () => ({
      lat: CHESTER_ANCHORS[0].lat,
      lng: CHESTER_ANCHORS[0].lng,
      label: `${CHESTER_ANCHORS[0].label} (County Seat)`,
      isGps: false,
    })
  );
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState('');
  const [radius, setRadius] = useState<RadiusMiles>(10);
  const [publicOnly, setPublicOnly] = useState(false);
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [popupCaseId, setPopupCaseId] = useState<string | null>(null);

  useEffect(() => {
    if (!popupCaseId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPopupCaseId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [popupCaseId]);

  const requestGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError('GPS location is not available in this browser. Pick a Chester County town below.');
      return;
    }
    setLocating(true);
    setGeoError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setOrigin({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          label: 'Your Live Location',
          isGps: true,
        });
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGeoError('Location permission was declined. Pick any Chester County town below to scan from there.');
        } else {
          setGeoError('Could not lock GPS signal right now. Pick any Chester County town below.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const rankedSites = useMemo(() => {
    return cases
      .filter((c) => Boolean(c.coordinates))
      .filter((c) => (!publicOnly ? true : c.accessStatus === 'Public' || c.accessStatus === 'By Appointment'))
      .map((c) => {
        const dist = haversineMiles(origin.lat, origin.lng, c.coordinates!.lat, c.coordinates!.lng);
        const bearing = compassBearingDeg(origin.lat, origin.lng, c.coordinates!.lat, c.coordinates!.lng);
        return {
          caseFile: c,
          miles: dist,
          bearing,
          cardinal: cardinalLabel(bearing),
        };
      })
      .sort((a, b) => a.miles - b.miles);
  }, [cases, origin.lat, origin.lng, publicOnly]);

  const inRangeSites = useMemo(
    () => (radius === 999 ? rankedSites : rankedSites.filter((s) => s.miles <= radius)),
    [rankedSites, radius]
  );

  const effectiveRadarRadius = useMemo(() => {
    if (radius !== 999) return radius;
    const farthest = rankedSites[Math.min(rankedSites.length - 1, 18)]?.miles || 25;
    return Math.max(10, Math.ceil(farthest));
  }, [radius, rankedSites]);

  const activeSite = useMemo(() => {
    const list = inRangeSites.length > 0 ? inRangeSites : rankedSites.slice(0, 1);
    if (selectedCaseId) {
      const hit = list.find((s) => s.caseFile.id === selectedCaseId);
      if (hit) return hit;
    }
    return list[0] || null;
  }, [inRangeSites, rankedSites, selectedCaseId]);

  const popupSite = useMemo(() => {
    if (!popupCaseId) return null;
    return rankedSites.find((s) => s.caseFile.id === popupCaseId) || null;
  }, [rankedSites, popupCaseId]);

  const radarBlips = useMemo(() => {
    const cx = 170;
    const cy = 170;
    const maxR = 138;
    return inRangeSites.slice(0, 22).map((site) => {
      const normDist = Math.min(0.95, site.miles / Math.max(1, effectiveRadarRadius));
      const rad = toRad(site.bearing - 90);
      return {
        ...site,
        x: cx + Math.cos(rad) * normDist * maxR,
        y: cy + Math.sin(rad) * normDist * maxR,
      };
    });
  }, [inRangeSites, effectiveRadarRadius]);

  return (
    <section aria-label="Near Me Now Chester County Proximity Radar" className="space-y-6">
      <div className="bg-[#15171B] border border-[#9B8050]/35 rounded-sm p-5 sm:p-7 space-y-6">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/10 pb-5">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-mono text-[#9B8050]">
              On-Device Proximity Scan · Zero Server Location Tracking · {rankedSites.length} Mapped Sites
            </p>
            <h2 className="font-editorial text-2xl sm:text-4xl text-[#F5EFE3]">
              Near Me Now — Chester County Radar
            </h2>
            <p className="text-sm text-[#E5E5E5]/75 leading-relaxed">
              See which documented hauntings, colonial taverns, and historical landmarks are closest to your position right now—or sweep from any Chester County town.
            </p>
          </div>

          <button
            type="button"
            onClick={requestGps}
            disabled={locating}
            className="min-h-[46px] px-5 py-2.5 bg-[#8B0000] hover:bg-[#B32632] disabled:opacity-60 text-sm font-medium text-white rounded-sm inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          >
            <LocateFixed className={`w-4 h-4 ${locating ? 'animate-spin' : ''}`} />
            {locating ? 'Locking GPS...' : 'Use My Live GPS'}
          </button>
        </div>

        {geoError && (
          <p className="text-xs font-mono text-[#F2A6AC] bg-[#261215] border border-[#B32632]/45 rounded-sm px-3.5 py-2.5">
            {geoError}
          </p>
        )}

        {/* Town Anchor Selector + Radius & Public Access Controls */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Scan center town">
            <span className="text-[11px] font-mono text-[#9B8050] mr-1">Scan From:</span>
            {CHESTER_ANCHORS.map((anchor) => {
              const active = !origin.isGps && origin.lat === anchor.lat && origin.lng === anchor.lng;
              return (
                <button
                  key={anchor.id}
                  type="button"
                  onClick={() => {
                    setGeoError('');
                    setOrigin({ lat: anchor.lat, lng: anchor.lng, label: anchor.label, isGps: false });
                  }}
                  className={`min-h-[38px] px-3 py-1.5 text-xs rounded-sm border cursor-pointer whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#261F15] border-[#D8C7A3] text-[#F5EFE3]'
                      : 'bg-[#0C0E12] border-white/10 text-[#D8C7A3]/75 hover:text-white'
                  }`}
                >
                  {anchor.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-[#0C0E12] border border-white/10 rounded-sm" role="group" aria-label="Radius filter">
              {(
                [
                  [5, '5 mi'],
                  [10, '10 mi'],
                  [25, '25 mi'],
                  [999, 'All'],
                ] as const
              ).map(([miles, label]) => (
                <button
                  key={miles}
                  type="button"
                  onClick={() => setRadius(miles)}
                  className={`min-h-[36px] px-2.5 py-1 text-xs font-mono rounded-sm cursor-pointer transition-colors ${
                    radius === miles
                      ? 'bg-[#8B0000] text-white'
                      : 'text-[#D8C7A3]/80 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setPublicOnly((v) => !v)}
              aria-pressed={publicOnly}
              className={`min-h-[42px] px-3 py-1.5 text-xs font-mono rounded-sm border cursor-pointer whitespace-nowrap transition-colors ${
                publicOnly
                  ? 'bg-[#173626] border-[#7AC79C] text-[#E6F8EE]'
                  : 'bg-[#0C0E12] border-white/15 text-[#D8C7A3]/80 hover:text-white'
              }`}
            >
              {publicOnly ? 'Public Access Only: ON' : 'Public Access Only'}
            </button>
          </div>
        </div>

        {/* Radar Visual + Active Blip Card */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Circular Radar Display */}
          <div className="lg:col-span-5 bg-[#0A0C10] border border-[#9B8050]/35 rounded-sm p-4 flex flex-col items-center space-y-3">
            <div className="w-full flex items-center justify-between text-[11px] font-mono text-[#9B8050]">
              <span className="truncate">Origin: {origin.label}</span>
              <span className="tabular-nums shrink-0">
                {inRangeSites.length} within {radius === 999 ? 'county' : `${radius} mi`}
              </span>
            </div>

            <svg
              viewBox="0 0 340 340"
              role="img"
              aria-label={`Proximity radar centered on ${origin.label} showing ${radarBlips.length} Chester County sites`}
              className="w-full max-w-[320px] h-auto select-none"
            >
              <defs>
                <radialGradient id="radarBg" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#1B1214" />
                  <stop offset="100%" stopColor="#08090B" />
                </radialGradient>
              </defs>

              <g pointerEvents="none">
                <circle cx="170" cy="170" r="146" fill="url(#radarBg)" stroke="rgba(155,128,80,0.45)" strokeWidth="1.2" />
                <circle cx="170" cy="170" r="98" fill="none" stroke="rgba(155,128,80,0.22)" strokeWidth="1" strokeDasharray="3 4" />
                <circle cx="170" cy="170" r="50" fill="none" stroke="rgba(155,128,80,0.22)" strokeWidth="1" strokeDasharray="3 4" />

                {/* Crosshairs */}
                <line x1="170" y1="24" x2="170" y2="316" stroke="rgba(155,128,80,0.18)" strokeWidth="1" />
                <line x1="24" y1="170" x2="316" y2="170" stroke="rgba(155,128,80,0.18)" strokeWidth="1" />

                {/* Cardinal Labels */}
                <text x="170" y="17" textAnchor="middle" fill="#D8C7A3" fontSize="10" fontFamily="JetBrains Mono, monospace">N</text>
                <text x="170" y="333" textAnchor="middle" fill="#9B8050" fontSize="10" fontFamily="JetBrains Mono, monospace">S</text>
                <text x="327" y="174" textAnchor="middle" fill="#9B8050" fontSize="10" fontFamily="JetBrains Mono, monospace">E</text>
                <text x="13" y="174" textAnchor="middle" fill="#9B8050" fontSize="10" fontFamily="JetBrains Mono, monospace">W</text>

                {/* Rotating Sweep Sector */}
                {!reducedMotion && (
                  <g>
                    <path
                      d="M 170 170 L 170 26 A 144 144 0 0 1 255 54 Z"
                      fill="rgba(179,38,50,0.14)"
                    >
                      <animateTransform
                        attributeName="transform"
                        type="rotate"
                        from="0 170 170"
                        to="360 170 170"
                        dur="8s"
                        repeatCount="indefinite"
                      />
                    </path>
                  </g>
                )}

                {/* Origin Cross */}
                <circle cx="170" cy="170" r="4.5" fill="#E4D5B4" stroke="#08090B" strokeWidth="1.5" />
              </g>

              {/* Case Blips (large transparent hit target for effortless mobile & desktop taps) */}
              {radarBlips.map((blip) => {
                const isSelected = activeSite?.caseFile.id === blip.caseFile.id;
                const isPublic =
                  blip.caseFile.accessStatus === 'Public' ||
                  blip.caseFile.accessStatus === 'By Appointment';
                const handleSelectNode = () => {
                  setSelectedCaseId(blip.caseFile.id);
                  setPopupCaseId(blip.caseFile.id);
                };
                return (
                  <g
                    key={blip.caseFile.id}
                    transform={`translate(${blip.x}, ${blip.y})`}
                    onClick={handleSelectNode}
                    role="button"
                    tabIndex={0}
                    aria-label={`Open preview for ${blip.caseFile.title}, ${blip.miles.toFixed(1)} miles ${blip.cardinal}`}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleSelectNode();
                      }
                    }}
                    className="cursor-pointer group"
                  >
                    <title>{`${blip.caseFile.title} (${blip.miles.toFixed(1)} mi ${blip.cardinal})`}</title>
                    {/* Generous invisible hit area so tapping any node registers reliably */}
                    <circle cx="0" cy="0" r="16" fill="transparent" />
                    {isSelected && (
                      <circle cx="0" cy="0" r="11" fill="none" stroke="#E4D5B4" strokeWidth="1.5" />
                    )}
                    <circle
                      cx="0"
                      cy="0"
                      r={isSelected ? 6.5 : 5}
                      fill={isSelected ? '#D43B47' : isPublic ? '#7AC79C' : '#C0A36A'}
                      stroke="#08090B"
                      strokeWidth="1.4"
                    />
                  </g>
                );
              })}
            </svg>
            <p className="text-[11px] text-[#E5E5E5]/55 text-center">
              Tap any glowing node on the radar to preview its case file.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] font-mono text-[#9B8050]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#7AC79C]" aria-hidden="true" /> Public / Appt
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#C0A36A]" aria-hidden="true" /> Private / Restricted
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#D43B47]" aria-hidden="true" /> Selected
              </span>
            </div>
          </div>

          {/* Nearest Ranked Results */}
          <div className="lg:col-span-7 space-y-3">
            {inRangeSites.length === 0 ? (
              <div className="p-6 bg-[#0C0E12] border border-white/10 rounded-sm space-y-3">
                <p className="font-editorial text-2xl text-[#F5EFE3]">
                  No mapped cases within {radius} miles
                </p>
                <p className="text-xs text-[#E5E5E5]/70">
                  {rankedSites[0]
                    ? `The nearest documented Chester County site is ${rankedSites[0].caseFile.title} (${rankedSites[0].miles.toFixed(1)} mi ${rankedSites[0].cardinal}).`
                    : 'Try expanding the scan radius or selecting a Chester County anchor town.'}
                </p>
                <button
                  type="button"
                  onClick={() => setRadius(999)}
                  className="min-h-[42px] px-4 py-2 bg-[#8B0000] hover:bg-[#B32632] text-xs font-mono uppercase tracking-wider text-white rounded-sm cursor-pointer"
                >
                  Show All Nearest County Sites
                </button>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
                {inRangeSites.slice(0, 15).map((site) => {
                  const selected = activeSite?.caseFile.id === site.caseFile.id;
                  const isRestricted =
                    site.caseFile.accessStatus === 'Private Property' ||
                    site.caseFile.accessStatus === 'Restricted';
                  const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${site.caseFile.coordinates!.lat.toFixed(5)},${site.caseFile.coordinates!.lng.toFixed(5)}&travelmode=driving`;

                  return (
                    <div
                      key={site.caseFile.id}
                      onClick={() => setSelectedCaseId(site.caseFile.id)}
                      className={`p-4 rounded-sm border transition-colors cursor-pointer space-y-2.5 ${
                        selected
                          ? 'bg-[#1D1215] border-[#C43C48]'
                          : 'bg-[#0C0E12] border-white/10 hover:border-[#9B8050]/50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-[11px] font-mono text-[#9B8050]">
                            {site.caseFile.caseNumber} · {site.caseFile.municipality} · {site.caseFile.accessStatus}
                          </p>
                          <h3 className="font-editorial text-xl text-[#F5EFE3] leading-snug">
                            {site.caseFile.title}
                          </h3>
                        </div>
                        <div className="text-right shrink-0 font-mono">
                          <p className="text-base font-semibold text-[#E4D5B4] tabular-nums">
                            {site.miles < 10 ? site.miles.toFixed(1) : Math.round(site.miles)} mi
                          </p>
                          <p className="text-[11px] text-[#9B8050] inline-flex items-center gap-1 justify-end">
                            <Compass className="w-3 h-3" /> {site.cardinal} ({Math.round(site.bearing)}°)
                          </p>
                        </div>
                      </div>

                      <p className="text-xs text-[#E5E5E5]/70 line-clamp-2 leading-relaxed">
                        {site.caseFile.summary}
                      </p>

                      {isRestricted && (
                        <p className="text-[11px] text-[#F2A6AC]/85 flex items-center gap-1.5">
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                          Respect private/restricted property — view from public roads or read the archive dossier.
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenCase(site.caseFile);
                          }}
                          className="min-h-[40px] px-3.5 py-1.5 bg-[#8B0000] hover:bg-[#B32632] text-xs font-medium text-white rounded-sm inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          Open Dossier
                        </button>
                        {!isRestricted && (
                          <a
                            href={mapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="min-h-[40px] px-3.5 py-1.5 bg-[#16191F] hover:bg-[#22262F] border border-[#9B8050]/45 text-xs font-mono text-[#D8C7A3] rounded-sm inline-flex items-center gap-1.5 transition-colors"
                          >
                            <Navigation className="w-3.5 h-3.5 text-[#7AC79C]" />
                            Directions
                            <ExternalLink className="w-3 h-3 opacity-70" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
      {/* Radar Node Case Preview Popup */}
      {popupSite && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Case file preview: ${popupSite.caseFile.title}`}
          onClick={() => setPopupCaseId(null)}
          className="fixed inset-0 z-[85] bg-black/80 backdrop-blur-sm p-4 flex items-center justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[88dvh] overflow-y-auto bg-[#15171B] border border-[#C0A36A]/55 rounded-sm shadow-[0_24px_64px_rgba(0,0,0,0.88)] text-[#E5E5E5]"
          >
            {popupSite.caseFile.coverImage && (
              <div className="relative h-44 w-full bg-[#08090B] overflow-hidden border-b border-white/10">
                <img
                  src={popupSite.caseFile.coverImage}
                  alt={popupSite.caseFile.title}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#15171B] via-[#15171B]/30 to-transparent" />
                <button
                  type="button"
                  onClick={() => setPopupCaseId(null)}
                  aria-label="Close case preview"
                  className="absolute top-3 right-3 w-10 h-10 rounded-full bg-[#08090B]/80 hover:bg-[#15171B] border border-[#9B8050]/50 text-[#E4D5B4] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <p className="text-[11px] font-mono text-[#9B8050]">
                    {popupSite.caseFile.caseNumber} · {popupSite.caseFile.municipality} · {popupSite.caseFile.accessStatus}
                  </p>
                  <h3 className="font-editorial text-2xl sm:text-3xl text-[#F5EFE3] leading-snug">
                    {popupSite.caseFile.title}
                  </h3>
                </div>
                {!popupSite.caseFile.coverImage && (
                  <button
                    type="button"
                    onClick={() => setPopupCaseId(null)}
                    aria-label="Close case preview"
                    className="w-10 h-10 rounded-sm border border-white/15 hover:border-[#D8C7A3] text-[#D8C7A3] hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-[#D8C7A3] bg-[#0B0D11] border border-white/10 rounded-sm px-3.5 py-2.5">
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <MapPin className="w-3.5 h-3.5 text-[#D43B47]" />
                  {popupSite.miles < 10 ? popupSite.miles.toFixed(1) : Math.round(popupSite.miles)} mi from {origin.label}
                </span>
                <span className="text-white/20">·</span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Compass className="w-3.5 h-3.5 text-[#9B8050]" />
                  {popupSite.cardinal} ({Math.round(popupSite.bearing)}°)
                </span>
              </div>

              <p className="text-sm text-[#E5E5E5]/85 leading-relaxed">
                {popupSite.caseFile.summary}
              </p>

              {(popupSite.caseFile.accessStatus === 'Private Property' ||
                popupSite.caseFile.accessStatus === 'Restricted') && (
                <p className="text-xs text-[#F2A6AC] bg-[#261215] border border-[#B32632]/45 rounded-sm px-3 py-2 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  Private or restricted site — view only from public roadways or explore the archival dossier.
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    const target = popupSite.caseFile;
                    setPopupCaseId(null);
                    onOpenCase(target);
                  }}
                  className="flex-1 min-h-[44px] px-4 py-2.5 bg-[#8B0000] hover:bg-[#B32632] text-sm font-medium text-white rounded-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <BookOpen className="w-4 h-4" />
                  Open Full Case Dossier
                </button>
                {popupSite.caseFile.accessStatus !== 'Private Property' &&
                  popupSite.caseFile.accessStatus !== 'Restricted' &&
                  popupSite.caseFile.coordinates && (
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${popupSite.caseFile.coordinates.lat.toFixed(5)},${popupSite.caseFile.coordinates.lng.toFixed(5)}&travelmode=driving`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[44px] px-4 py-2.5 bg-[#0C0E12] hover:bg-[#1D2026] border border-[#9B8050]/50 text-xs font-mono text-[#D8C7A3] rounded-sm inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Navigation className="w-3.5 h-3.5 text-[#7AC79C]" />
                      Directions
                      <ExternalLink className="w-3 h-3 opacity-70" />
                    </a>
                  )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
