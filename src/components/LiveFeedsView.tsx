import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ExternalLink,
  Headphones,
  Radio,
  RefreshCw,
  Shield,
  SkipForward,
  Square,
  Tv,
  Video,
} from 'lucide-react';
import { withBase, workerApiUrl } from '../lib/assets';
import { trackVisitor } from '../lib/visitorIntelligence';

export interface LiveFeedCamera {
  id: string;
  slugHash: string;
  place: string;
  name: string;
  region: string;
  provider: string;
  direct: string;
  embed: string;
  desc: string;
  statusLabel: string;
  authLabel: string;
  trackingText: string;
}

const LIVE_CAMERAS: LiveFeedCamera[] = [
  {
    id: 'CAM-15',
    slugHash: 'west-chester',
    place: 'West Chester',
    name: 'Historic Chester County Courthouse',
    region: 'Chester County, PA',
    provider: 'FOX 29 / WetMet',
    direct: 'https://www.fox29.com/west-chester-webcam',
    embed: 'https://api.wetmet.net/widgets/stream/frame.php?uid=03c793d2cc56746d5a7f622d90f6a4c9',
    desc: 'Official live camera overlooking downtown West Chester and the Historic Chester County Courthouse.',
    statusLabel: 'Provider live player',
    authLabel: 'Official public embed',
    trackingText: 'Restricted — cross-origin player prevents browser-side pixel analysis.',
  },
  {
    id: 'CAM-01',
    slugHash: 'jim-thorpe',
    place: 'Jim Thorpe',
    name: 'Historic Railroad Station',
    region: 'Carbon County, PA',
    provider: 'Pocono Mountains Visitors Bureau / WMVision',
    direct: 'https://www.poconomountains.com/listing/jim-thorpe-visitors-center/11009/',
    embed: 'https://api.wetmet.net/widgets/stream/frame.php?uid=332cbf7de134369d6f773f3af9f7b365',
    desc: "Official live camera overlooking Jim Thorpe's historic railroad station and downtown. Nighttime playback verified; visibility depends on lighting and weather.",
    statusLabel: 'Provider live player',
    authLabel: 'Official public embed',
    trackingText: 'Restricted — cross-origin player prevents browser-side pixel analysis.',
  },
  {
    id: 'CAM-07',
    slugHash: 'honesdale',
    place: 'Honesdale',
    name: 'Historic Hillside & Town Panorama',
    region: 'Wayne County, PA',
    provider: 'Pocono Mountains Visitors Bureau / WMVision',
    direct: 'https://www.poconomountains.com/plan-your-vacation/explore-our-area/honesdale/',
    embed: 'https://api.wetmet.net/widgets/stream/frame.php?uid=38ff18533a334ea42efef3bc9eddf574',
    desc: 'Official live scenic panorama over historic Honesdale and the surrounding hillside. Nighttime playback verified; visibility depends on lighting and weather.',
    statusLabel: 'Provider live player',
    authLabel: 'Official public embed',
    trackingText: 'Restricted — cross-origin player prevents browser-side pixel analysis.',
  },
  {
    id: 'CAM-14',
    slugHash: 'lake-city-garden',
    place: 'Lake City',
    name: 'Lake City — Woodland Garden',
    region: 'Erie County, PA',
    provider: 'CouchTourist',
    direct: 'https://couchtourist.com/cams/united-states/pennsylvania/lake-city-garden-pennsylvania/',
    embed: 'https://couchtourist.com/embed/cam/81275/',
    desc: 'Tree-lined lawn and mature woodland vegetation, with potential wildlife activity.',
    statusLabel: 'Public Embed',
    authLabel: 'Third-party public embed',
    trackingText: 'Restricted — cross-origin iframe prevents browser-side pixel analysis.',
  },
  {
    id: 'CAM-11',
    slugHash: 'freeport-beach',
    place: 'North East',
    name: 'Freeport Beach — Lake Erie',
    region: 'Erie County, PA',
    provider: 'CouchTourist',
    direct: 'https://couchtourist.com/cams/united-states/pennsylvania/freeport-beach-north-east/',
    embed: 'https://couchtourist.com/embed/cam/79073/',
    desc: 'Open water and sky along the Pennsylvania shore of Lake Erie.',
    statusLabel: 'Public Embed',
    authLabel: 'Third-party public embed',
    trackingText: 'Restricted — cross-origin iframe prevents browser-side pixel analysis.',
  },
  {
    id: 'CAM-02',
    slugHash: 'benezette',
    place: 'Benezette',
    name: 'PA Elk Country Visitor Center - 1',
    region: 'Elk County, PA',
    provider: 'Watch This Cam',
    direct: 'https://www.watchthiscam.com/cam/pa-elk-country-visitor-center-1',
    embed: 'https://www.watchthiscam.com/embed/pa-elk-country-visitor-center-1',
    desc: 'Public wildlife overlook feed at the Keystone Elk Country Alliance Visitor Center in northern Pennsylvania.',
    statusLabel: 'Public Embed',
    authLabel: 'Third-party public embed',
    trackingText: 'Restricted — external stream player does not permit browser canvas frame extraction.',
  },
  {
    id: 'CAM-03',
    slugHash: 'gettysburg',
    place: 'Gettysburg',
    name: 'Bird Feeder & Wildlife - Gettysburg, PA',
    region: 'Adams County, PA',
    provider: 'Watch This Cam',
    direct: 'https://www.watchthiscam.com/cam/bird-feeder-wildlife-gettysburg-pa',
    embed: 'https://www.watchthiscam.com/embed/bird-feeder-wildlife-gettysburg-pa',
    desc: 'Public daylight wildlife camera located near Gettysburg, Pennsylvania.',
    statusLabel: 'Public Embed',
    authLabel: 'Third-party public embed',
    trackingText: 'Restricted — external stream player does not permit browser canvas frame extraction.',
  },
  {
    id: 'CAM-04',
    slugHash: 'sapsucker-woods',
    place: 'Sapsucker Woods',
    name: 'Cornell Lab FeederWatch Cam',
    region: 'New York, USA',
    provider: 'Watch This Cam',
    direct: 'https://www.watchthiscam.com/cam/cornell-lab-feederwatch-cam-sapsucker-wo',
    embed: 'https://www.watchthiscam.com/embed/cornell-lab-feederwatch-cam-sapsucker-wo',
    desc: 'Live woodland wildlife and bird observation from Cornell Lab Bird Cams.',
    statusLabel: 'Public Embed',
    authLabel: 'Third-party public embed',
    trackingText: 'Restricted — external stream player does not permit browser canvas frame extraction.',
  },
  {
    id: 'CAM-05',
    slugHash: 'altoona',
    place: 'Altoona',
    name: 'Horseshoe Curve, Altoona: trains',
    region: 'Blair County, PA',
    provider: 'Watch This Cam',
    direct: 'https://www.watchthiscam.com/cam/horseshoe-curve-altoona-trains',
    embed: 'https://www.watchthiscam.com/embed/horseshoe-curve-altoona-trains',
    desc: 'Historic rail overlook covering the Horseshoe Curve engineering landmark near Altoona.',
    statusLabel: 'Public Embed',
    authLabel: 'Third-party public embed',
    trackingText: 'Restricted — external stream player does not permit browser canvas frame extraction.',
  },
  {
    id: 'CAM-06',
    slugHash: 'lake-wallenpaupack',
    place: 'Tafton',
    name: 'Lake Wallenpaupack',
    region: 'Pike County, PA',
    provider: 'CouchTourist',
    direct: 'https://couchtourist.com/cams/united-states/pennsylvania/tafton-lake-wallenpaupack-pennsylvania/',
    embed: 'https://couchtourist.com/embed/cam/9278/',
    desc: 'Public camera at Lake Wallenpaupack in the Pocono Mountains.',
    statusLabel: 'Public Embed',
    authLabel: 'Third-party public embed',
    trackingText: 'Restricted — cross-origin iframe prevents browser-side pixel analysis.',
  },
  {
    id: 'CAM-08',
    slugHash: 'lake-arthur',
    place: 'Lake Arthur',
    name: 'Osprey Nest & Lake',
    region: 'Butler County, PA',
    provider: 'CouchTourist',
    direct: 'https://couchtourist.com/cams/united-states/pennsylvania/lake-arthur-osprey-nest/',
    embed: 'https://couchtourist.com/embed/cam/89780/',
    desc: 'Public osprey nest camera beside Lake Arthur in Moraine State Park.',
    statusLabel: 'Public Embed',
    authLabel: 'Third-party public embed',
    trackingText: 'Restricted — cross-origin iframe prevents browser-side pixel analysis.',
  },
  {
    id: 'CAM-09',
    slugHash: 'long-level',
    place: 'Long Level',
    name: 'Susquehanna River Marina',
    region: 'York County, PA',
    provider: 'CouchTourist',
    direct: 'https://couchtourist.com/cams/united-states/pennsylvania/long-level-marina-loading-area-wrightsville/',
    embed: 'https://couchtourist.com/embed/cam/4171/',
    desc: 'Public marina loading-area camera along the Susquehanna River.',
    statusLabel: 'Public Embed',
    authLabel: 'Third-party public embed',
    trackingText: 'Restricted — cross-origin iframe prevents browser-side pixel analysis.',
  },
  {
    id: 'CAM-10',
    slugHash: 'blue-mountain',
    place: 'Blue Mountain',
    name: 'Mountain & Sky',
    region: 'Pennsylvania',
    provider: 'Watch This Cam / WetMet',
    direct: 'https://www.watchthiscam.com/cam/blue-mountain-pennsylvania',
    embed: 'https://www.watchthiscam.com/embed/blue-mountain-pennsylvania',
    desc: 'Mountain skyline and weather conditions.',
    statusLabel: 'Public Embed',
    authLabel: 'Third-party public embed',
    trackingText: 'Restricted — cross-origin iframe prevents browser-side pixel analysis.',
  },
  {
    id: 'CAM-12',
    slugHash: 'eastern-backwoods',
    place: 'Eastern Backwoods',
    name: 'Deer and Wildlife in the Backwoods',
    region: 'USA — exact location unconfirmed',
    provider: 'Watch This Cam',
    direct: 'https://www.watchthiscam.com/cam/deer-and-wildlife-in-the-backwoods',
    embed: 'https://www.watchthiscam.com/embed/deer-and-wildlife-in-the-backwoods',
    desc: 'Public wildlife livestream from Eastern Backwoods Outdoors.',
    statusLabel: 'Public Embed',
    authLabel: 'Third-party public embed',
    trackingText: 'Restricted — external stream player does not permit browser canvas frame extraction.',
  },
  {
    id: 'CAM-13',
    slugHash: 'beaver-creek',
    place: 'Beaver Creek',
    name: 'Reservoir Lower Staff',
    region: 'Chester County, PA',
    provider: 'OpenCCTV / USGS',
    direct: 'https://www.opencctv.org/cameras/united-states/pennsylvania/beaver-creek-reservoir-lower-staff-409592',
    embed: 'https://opencctv.org/embed/409592',
    desc: 'Periodically refreshed images; provider intermittently reports feed unavailable.',
    statusLabel: 'Playback unverified',
    authLabel: 'Public source; playback unverified',
    trackingText: 'Restricted — cross-origin player prevents pixel analysis.',
  },
];

type BroadcastState = {
  blackout: boolean;
  disabled: string[];
  updated: number;
};

const isValidBroadcastState = (s: unknown): s is BroadcastState => {
  if (!s || typeof s !== 'object') return false;
  const obj = s as Partial<BroadcastState>;
  return (
    typeof obj.blackout === 'boolean' &&
    typeof obj.updated === 'number' &&
    Number.isSafeInteger(obj.updated) &&
    obj.updated >= 0 &&
    Array.isArray(obj.disabled) &&
    obj.disabled.every((id) => typeof id === 'string' && /^CAM-(0[1-9]|1[0-5])$/.test(id))
  );
};

interface LiveFeedsViewProps {
  onBack: () => void;
  onOpenPodcast: () => void;
}

export const LiveFeedsView: React.FC<LiveFeedsViewProps> = ({ onBack, onOpenPodcast }) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [feedStopped, setFeedStopped] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [broadcastState, setBroadcastState] = useState<BroadcastState | null>(null);
  const [broadcastCheck, setBroadcastCheck] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [relayConnected, setRelayConnected] = useState(false);

  const latestRevisionRef = useRef(-1);
  const mountedRef = useRef(true);

  const acceptBroadcast = useCallback((next: BroadcastState) => {
    if (!mountedRef.current) return;
    if (next.updated < latestRevisionRef.current) return;
    latestRevisionRef.current = next.updated;
    setBroadcastState(next);
    setBroadcastCheck('ready');
  }, []);

  const checkBroadcast = useCallback(async () => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 10_000);
    try {
      const endpoint = workerApiUrl('/api/visitor-intelligence?broadcast=1');
      const isSameOriginProxy = endpoint.startsWith('/');
      const resp = await fetch(endpoint, {
        method: 'GET',
        cache: 'no-store',
        credentials: isSameOriginProxy ? 'same-origin' : 'omit',
        signal: controller.signal,
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data: unknown = await resp.json();
      if (!isValidBroadcastState(data)) throw new Error('Invalid broadcast payload');
      acceptBroadcast(data);
    } catch {
      if (mountedRef.current && latestRevisionRef.current < 0) {
        setBroadcastState(null);
        setBroadcastCheck('unavailable');
      }
    } finally {
      window.clearTimeout(timer);
    }
  }, [acceptBroadcast]);

  useEffect(() => {
    mountedRef.current = true;
    latestRevisionRef.current = -1;
    void checkBroadcast();

    const poll = window.setInterval(() => {
      if (!document.hidden) void checkBroadcast();
    }, 20_000);

    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let deadlineTimer: number | null = null;
    let cancelled = false;

    const connectRelay = () => {
      if (cancelled || typeof WebSocket !== 'function') return;
      try {
        const socket = new WebSocket('wss://chestco-broadcast-relay.zillaswheelsndeals.workers.dev/broadcast');
        ws = socket;
        deadlineTimer = window.setTimeout(() => {
          try {
            socket.close();
          } catch {
            // ignore
          }
        }, 7000);

        socket.onmessage = (event) => {
          try {
            const parsed: unknown = JSON.parse(String(event.data));
            if (!isValidBroadcastState(parsed)) throw new Error('Invalid relay snapshot');
            if (deadlineTimer !== null) {
              window.clearTimeout(deadlineTimer);
              deadlineTimer = null;
            }
            if (cancelled) return;
            setRelayConnected(true);
            acceptBroadcast(parsed);
          } catch {
            try {
              socket.close();
            } catch {
              // ignore
            }
          }
        };

        socket.onerror = () => {
          try {
            socket.close();
          } catch {
            // ignore
          }
        };

        socket.onclose = () => {
          if (deadlineTimer !== null) {
            window.clearTimeout(deadlineTimer);
            deadlineTimer = null;
          }
          if (cancelled) return;
          setRelayConnected(false);
          reconnectTimer = window.setTimeout(connectRelay, 12_000);
        };
      } catch {
        reconnectTimer = window.setTimeout(connectRelay, 12_000);
      }
    };

    connectRelay();

    const onVisibility = () => {
      if (!document.hidden) void checkBroadcast();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      mountedRef.current = false;
      cancelled = true;
      window.clearInterval(poll);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (deadlineTimer !== null) window.clearTimeout(deadlineTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      try {
        ws?.close();
      } catch {
        // ignore
      }
    };
  }, [acceptBroadcast, checkBroadcast]);

  const activeCamera = LIVE_CAMERAS[activeIndex] ?? LIVE_CAMERAS[0];
  const isMasterBlackout = Boolean(broadcastState?.blackout);
  const isCameraDisabled = Boolean(broadcastState?.disabled.includes(activeCamera.id));
  const isBlocked = !broadcastState || isMasterBlackout || isCameraDisabled;
  const canRenderLiveFrame = !isBlocked && !feedStopped;

  const selectCamera = (idx: number) => {
    const cam = LIVE_CAMERAS[idx];
    if (!cam) return;
    setActiveIndex(idx);
    setFeedStopped(false);
    setReloadNonce((n) => n + 1);
    trackVisitor('camera_select', cam.id);
  };

  const handleNextFeed = () => {
    const nextIdx = (activeIndex + 1) % LIVE_CAMERAS.length;
    selectCamera(nextIdx);
  };

  const handleRetryFeed = () => {
    setFeedStopped(false);
    setReloadNonce((n) => n + 1);
    void checkBroadcast();
    trackVisitor('camera_retry', activeCamera.id);
  };

  const handleStopFeed = () => {
    setFeedStopped(true);
    trackVisitor('camera_stop', activeCamera.id);
  };

  const syncLabel = !broadcastState
    ? broadcastCheck === 'loading'
      ? 'Verifying'
      : 'Suspended'
    : isMasterBlackout
    ? 'Master Blackout'
    : isCameraDisabled
    ? 'Camera Covered'
    : relayConnected
    ? 'Verified Live · Relay'
    : 'Verified Live';

  return (
    <div className="space-y-6 pb-8">
      {/* Top Breadcrumb Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-[0.16em] text-[#D8C7A3] hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          Back to Archive
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenPodcast}
            className="inline-flex min-h-[36px] items-center gap-1.5 px-3 rounded-sm border border-[#9B8050]/35 bg-[#12141A] text-xs font-mono text-[#E8D9B9] hover:border-[#C0A36A] hover:text-white cursor-pointer"
          >
            <Headphones className="w-3.5 h-3.5 text-[#C0A36A]" aria-hidden="true" />
            After Dark Podcast
          </button>
          <a
            href={withBase('paranormal-watch-lab.html')}
            className="inline-flex min-h-[36px] items-center gap-1.5 px-3 rounded-sm border border-[#B32632]/70 bg-[#8B0000]/85 text-xs font-mono text-white hover:bg-[#B32632]"
          >
            <Radio className="w-3.5 h-3.5" aria-hidden="true" />
            Ghost Hunt Game
          </a>
        </div>
      </div>

      {/* Podcast-Style Atmospheric Studio Hero */}
      <section className="relative overflow-hidden rounded-sm border border-[#9B8050]/35 bg-[#0C0E13] min-h-[250px] flex items-end shadow-2xl">
        <img
          src={withBase('assets/live-feeds-backdrop.jpg')}
          alt=""
          aria-hidden="true"
          decoding="async"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-45 pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none bg-gradient-to-r from-[#08090B]/95 via-[#08090B]/80 to-[#08090B]/45"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none bg-gradient-to-b from-[#08090B]/20 via-transparent to-[#08090B]/95"
        />
        <div className="relative z-10 w-full p-6 sm:p-8 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <p className="text-[11px] font-mono uppercase tracking-[0.22em] text-[#C0A36A]">
                Paranormal Watch · Live Broadcast Studio
              </p>
              <h1 className="font-editorial text-4xl sm:text-5xl font-semibold text-[#F7F1E5] leading-tight">
                Live Field Surveillance Feeds
              </h1>
              <p className="text-sm text-[#CFC9BC] leading-relaxed">
                Authorized public Pennsylvania camera streams curated for the ChestCo. After Dark archive — starting
                with downtown West Chester and verified regional night feeds. Personal device cameras are never
                activated here.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-3 border-t border-[#9B8050]/25 text-[11px] font-mono uppercase tracking-[0.12em] text-[#C7BEA9]">
            <span>
              <strong className="text-[#E8D9B9]">{LIVE_CAMERAS.length}</strong> Public Feeds
            </span>
            <span className="text-[#9B8050]/60" aria-hidden="true">·</span>
            <span>
              Primary Node: <strong className="text-[#E8D9B9]">West Chester, PA</strong>
            </span>
            <span className="text-[#9B8050]/60" aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  !isBlocked ? 'bg-emerald-400' : broadcastCheck === 'loading' ? 'bg-amber-400' : 'bg-[#D43B47]'
                }`}
                aria-hidden="true"
              />
              Broadcast Sync:{' '}
              <strong className={!isBlocked ? 'text-emerald-300' : 'text-[#E8D9B9]'}>{syncLabel}</strong>
            </span>
          </div>
        </div>
      </section>

      {/* Main Broadcast Stage + Camera Inspector */}
      <section className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.55fr)_minmax(290px,0.9fr)] gap-5 items-stretch">
        {/* Live Monitor */}
        <div className="rounded-sm border border-[#9B8050]/30 bg-[#12141A] overflow-hidden flex flex-col shadow-xl">
          <div className="flex items-center justify-between gap-3 px-4 py-3 bg-[#0C0E13] border-b border-[#9B8050]/25">
            <span className="font-mono text-xs uppercase tracking-[0.16em] text-[#E8D9B9] truncate">
              {activeCamera.id} · {activeCamera.place.toUpperCase()}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.14em] shrink-0 ${
                feedStopped || isBlocked ? 'text-[#E28890]' : 'text-[#52C49A]'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  feedStopped || isBlocked ? 'bg-[#B32632]' : 'bg-[#52C49A]'
                }`}
                aria-hidden="true"
              />
              {isBlocked ? 'Covered' : feedStopped ? 'Stopped' : activeCamera.statusLabel}
            </span>
          </div>

          <div className="relative aspect-video w-full bg-[#040507] overflow-hidden">
            {canRenderLiveFrame ? (
              <iframe
                key={`${activeCamera.id}-${reloadNonce}`}
                src={activeCamera.embed}
                title={`${activeCamera.place} — ${activeCamera.name}`}
                className="absolute inset-0 w-full h-full border-0 bg-[#040507]"
                loading="eager"
                allow="autoplay; fullscreen; encrypted-media; picture-in-picture; clipboard-write"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            ) : feedStopped && !isBlocked ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 gap-2.5 bg-[#040507]">
                <Tv className="w-7 h-7 text-[#C0A36A]" aria-hidden="true" />
                <p className="font-editorial text-2xl text-[#F2ECE0]">Feed Stopped</p>
                <p className="text-xs text-[#989288] max-w-md">
                  Stream connection closed. Select Resume Feed or choose another camera from the directory below.
                </p>
              </div>
            ) : (
              <div
                role="status"
                className="absolute inset-0 z-20 flex flex-col items-center justify-center text-center p-6 gap-3 bg-black text-[#E8D9B9]"
              >
                <p className="font-mono text-xs uppercase tracking-[0.22em]">
                  {broadcastCheck === 'loading' ? 'CHECKING BROADCAST STATUS' : 'BROADCAST SUSPENDED'}
                </p>
                {broadcastCheck === 'unavailable' && (
                  <button
                    type="button"
                    onClick={handleRetryFeed}
                    className="inline-flex min-h-[36px] items-center gap-1.5 px-3.5 rounded-sm border border-[#9B8050]/50 bg-[#12141A] text-xs font-mono text-[#E8D9B9] hover:border-[#C0A36A] hover:text-white cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    Re-verify Broadcast
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 bg-[#0C0E13] border-t border-[#9B8050]/25">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleNextFeed}
                className="inline-flex min-h-[38px] items-center gap-1.5 px-3.5 rounded-sm bg-[#8B0000]/85 border border-[#B32632]/80 text-white font-mono text-xs uppercase tracking-wider hover:bg-[#B32632] cursor-pointer"
              >
                <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
                Next Feed
              </button>
              <button
                type="button"
                onClick={handleRetryFeed}
                className="inline-flex min-h-[38px] items-center gap-1.5 px-3.5 rounded-sm bg-[#12141A] border border-[#9B8050]/35 text-[#E8D9B9] font-mono text-xs uppercase tracking-wider hover:border-[#C0A36A] hover:text-white cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                {feedStopped ? 'Resume Feed' : 'Retry Feed'}
              </button>
              <button
                type="button"
                onClick={handleStopFeed}
                disabled={feedStopped}
                className="inline-flex min-h-[38px] items-center gap-1.5 px-3.5 rounded-sm bg-[#12141A] border border-[#B32632]/45 text-[#EFA3A9] font-mono text-xs uppercase tracking-wider hover:bg-[#8B0000]/35 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <Square className="w-3 h-3" aria-hidden="true" />
                Stop Feed
              </button>
            </div>

            <a
              href={activeCamera.direct}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackVisitor('camera_source', activeCamera.id)}
              className="inline-flex min-h-[38px] items-center gap-1.5 px-3.5 rounded-sm bg-[#12141A] border border-[#9B8050]/35 text-[#E8D9B9] font-mono text-xs uppercase tracking-wider hover:border-[#C0A36A] hover:text-white"
            >
              Open Official Source
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>

        {/* Camera Inspector Panel */}
        <aside className="rounded-sm border border-[#9B8050]/30 bg-gradient-to-b from-[#141720] to-[#0D0F14] p-5 flex flex-col justify-between gap-5">
          <div className="space-y-3.5">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#C0A36A]">{activeCamera.region}</p>
              <h2 className="font-editorial text-3xl font-semibold text-[#F2ECE0] leading-tight mt-1">
                {activeCamera.place}
              </h2>
            </div>
            <p className="text-sm text-[#CFC9BC] leading-relaxed">
              {activeCamera.name} — {activeCamera.desc}
            </p>

            <div className="pt-3 border-t border-[#9B8050]/20 space-y-2.5 text-xs">
              <div className="flex items-start justify-between gap-3">
                <span className="font-mono text-[11px] uppercase tracking-wider text-[#989288]">Feed Status</span>
                <strong className="text-[#E8D9B9] text-right font-medium">{activeCamera.statusLabel}</strong>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="font-mono text-[11px] uppercase tracking-wider text-[#989288]">Provider</span>
                <strong className="text-[#E8D9B9] text-right font-medium">{activeCamera.provider}</strong>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="font-mono text-[11px] uppercase tracking-wider text-[#989288]">Authorization</span>
                <strong className="text-[#E8D9B9] text-right font-medium">{activeCamera.authLabel}</strong>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-[#9B8050]/20 space-y-1.5 text-xs text-[#989288]">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#C0A36A] inline-flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5" aria-hidden="true" />
              Stream Note
            </p>
            <p className="leading-relaxed">{activeCamera.trackingText}</p>
          </div>
        </aside>
      </section>

      {/* Camera Selection Directory */}
      <section className="space-y-3.5" aria-label="Camera directory">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2.5 border-b border-[#9B8050]/25">
          <h3 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#F2ECE0]">Camera Directory</h3>
          <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#C0A36A]">
            {LIVE_CAMERAS.length} Configured Cameras
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {LIVE_CAMERAS.map((cam, idx) => {
            const selected = idx === activeIndex;
            const camCovered = Boolean(broadcastState?.blackout || broadcastState?.disabled.includes(cam.id));
            return (
              <button
                key={cam.id}
                type="button"
                aria-pressed={selected}
                onClick={() => selectCamera(idx)}
                className={`text-left rounded-sm border p-4 flex flex-col gap-1.5 transition-colors cursor-pointer ${
                  selected
                    ? 'border-[#B32632] bg-gradient-to-br from-[#8B0000]/25 to-[#12141A] shadow-[inset_0_0_0_1px_rgba(179,38,50,0.35)]'
                    : 'border-[#9B8050]/25 bg-[#12141A] hover:border-[#C0A36A]/50 hover:bg-[#181B23]'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-editorial text-xl font-semibold text-[#F2ECE0]">{cam.place}</span>
                  <span
                    className={`font-mono text-[10px] uppercase tracking-[0.14em] shrink-0 ${
                      camCovered ? 'text-[#E28890]' : 'text-[#52C49A]'
                    }`}
                  >
                    {camCovered ? 'Covered' : 'Public'}
                  </span>
                </div>
                <span className="text-xs text-[#CFC9BC] leading-snug">{cam.name}</span>
                <span className="mt-auto pt-2 border-t border-white/5 font-mono text-[10px] uppercase tracking-[0.1em] text-[#9B8050] flex items-center justify-between gap-2">
                  <span>{cam.id} · {cam.region}</span>
                  {selected && <Video className="w-3 h-3 text-[#D43B47] shrink-0" aria-hidden="true" />}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Policy & Standalone Monitor Footer Note */}
      <div className="p-4 rounded-sm bg-[#0C0E13] border border-[#9B8050]/25 text-xs text-[#989288] leading-relaxed flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-[#C0A36A] shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            <strong className="text-[#E8D9B9]">Authorization &amp; Accuracy Notice:</strong> ChestCo. After Dark only
            displays publicly embeddable third-party camera players and never invents live streams. If a third-party
            player requires interaction or is temporarily offline at the source, tap Play inside the frame, switch with
            Next Feed, or open the official source link directly.
          </span>
        </p>
        <a
          href={withBase('feed-lab.html')}
          className="font-mono text-[11px] uppercase tracking-wider text-[#D8C7A3] hover:text-white underline shrink-0"
        >
          Standalone Monitor ↗
        </a>
      </div>
    </div>
  );
};
