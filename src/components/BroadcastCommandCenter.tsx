import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BarChart3,
  ExternalLink,
  Eye,
  EyeOff,
  History,
  Power,
  Radio,
  RefreshCw,
  Search,
  Shield,
  Video,
  X,
} from 'lucide-react';
import { workerApiUrl } from '../lib/assets';
import {
  CockpitDigitalReadout,
  CockpitLedBar,
  CockpitRadialGauge,
  CockpitSignalBars,
} from './CockpitGauges';

type Camera = {
  id: string;
  place: string;
  name: string;
  region: string;
  provider: string;
  source: string;
  embed: string;
  providerNote: string;
  verifiedAt?: string;
};

const CAMERAS: Camera[] = [
  {
    "id": "CAM-15",
    "place": "West Chester",
    "name": "Historic Chester County Courthouse",
    "region": "Chester County, PA",
    "provider": "FOX 29 / WetMet",
    "source": "https://www.fox29.com/west-chester-webcam",
    "embed": "https://api.wetmet.net/widgets/stream/frame.php?uid=03c793d2cc56746d5a7f622d90f6a4c9",
    "providerNote": "Primary Chester County live feed (FOX 29 / WetMet)",
    "verifiedAt": "2026-12-24"
  },
  {
    "id": "CAM-01",
    "place": "Jim Thorpe",
    "name": "Historic Railroad Station",
    "region": "Carbon County, PA",
    "provider": "Pocono Mountains Visitors Bureau / WMVision",
    "source": "https://www.poconomountains.com/listing/jim-thorpe-visitors-center/11009/",
    "embed": "https://api.wetmet.net/widgets/stream/frame.php?uid=332cbf7de134369d6f773f3af9f7b365",
    "providerNote": "Nighttime playback previously verified",
    "verifiedAt": "2026-12-20"
  },
  {
    "id": "CAM-07",
    "place": "Honesdale",
    "name": "Historic Hillside & Town Panorama",
    "region": "Wayne County, PA",
    "provider": "Pocono Mountains Visitors Bureau / WMVision",
    "source": "https://www.poconomountains.com/plan-your-vacation/explore-our-area/honesdale/",
    "embed": "https://api.wetmet.net/widgets/stream/frame.php?uid=38ff18533a334ea42efef3bc9eddf574",
    "providerNote": "Nighttime playback previously verified",
    "verifiedAt": "2026-12-20"
  },
  {
    "id": "CAM-14",
    "place": "Lake City",
    "name": "Lake City — Woodland Garden",
    "region": "Erie County, PA",
    "provider": "CouchTourist",
    "source": "https://couchtourist.com/cams/united-states/pennsylvania/lake-city-garden-pennsylvania/",
    "embed": "https://couchtourist.com/embed/cam/81275/",
    "providerNote": "Current playback unverified"
  },
  {
    "id": "CAM-11",
    "place": "North East",
    "name": "Freeport Beach — Lake Erie",
    "region": "Erie County, PA",
    "provider": "CouchTourist",
    "source": "https://couchtourist.com/cams/united-states/pennsylvania/freeport-beach-north-east/",
    "embed": "https://couchtourist.com/embed/cam/79073/",
    "providerNote": "Current playback unverified"
  },
  {
    "id": "CAM-02",
    "place": "Benezette",
    "name": "PA Elk Country Visitor Center - 1",
    "region": "Elk County, PA",
    "provider": "Watch This Cam",
    "source": "https://www.watchthiscam.com/cam/pa-elk-country-visitor-center-1",
    "embed": "https://www.watchthiscam.com/embed/pa-elk-country-visitor-center-1",
    "providerNote": "Current playback unverified"
  },
  {
    "id": "CAM-03",
    "place": "Gettysburg",
    "name": "Bird Feeder & Wildlife - Gettysburg, PA",
    "region": "Adams County, PA",
    "provider": "Watch This Cam",
    "source": "https://www.watchthiscam.com/cam/bird-feeder-wildlife-gettysburg-pa",
    "embed": "https://www.watchthiscam.com/embed/bird-feeder-wildlife-gettysburg-pa",
    "providerNote": "Current playback unverified"
  },
  {
    "id": "CAM-04",
    "place": "Sapsucker Woods",
    "name": "Cornell Lab FeederWatch Cam",
    "region": "New York, USA",
    "provider": "Watch This Cam",
    "source": "https://www.watchthiscam.com/cam/cornell-lab-feederwatch-cam-sapsucker-wo",
    "embed": "https://www.watchthiscam.com/embed/cornell-lab-feederwatch-cam-sapsucker-wo",
    "providerNote": "Current playback unverified"
  },
  {
    "id": "CAM-05",
    "place": "Altoona",
    "name": "Horseshoe Curve, Altoona: trains",
    "region": "Blair County, PA",
    "provider": "Watch This Cam",
    "source": "https://www.watchthiscam.com/cam/horseshoe-curve-altoona-trains",
    "embed": "https://www.watchthiscam.com/embed/horseshoe-curve-altoona-trains",
    "providerNote": "Current playback unverified"
  },
  {
    "id": "CAM-06",
    "place": "Tafton",
    "name": "Lake Wallenpaupack",
    "region": "Pike County, PA",
    "provider": "CouchTourist",
    "source": "https://couchtourist.com/cams/united-states/pennsylvania/tafton-lake-wallenpaupack-pennsylvania/",
    "embed": "https://couchtourist.com/embed/cam/9278/",
    "providerNote": "Current playback unverified"
  },
  {
    "id": "CAM-08",
    "place": "Lake Arthur",
    "name": "Osprey Nest & Lake",
    "region": "Butler County, PA",
    "provider": "CouchTourist",
    "source": "https://couchtourist.com/cams/united-states/pennsylvania/lake-arthur-osprey-nest/",
    "embed": "https://couchtourist.com/embed/cam/89780/",
    "providerNote": "Current playback unverified"
  },
  {
    "id": "CAM-09",
    "place": "Long Level",
    "name": "Susquehanna River Marina",
    "region": "York County, PA",
    "provider": "CouchTourist",
    "source": "https://couchtourist.com/cams/united-states/pennsylvania/long-level-marina-loading-area-wrightsville/",
    "embed": "https://couchtourist.com/embed/cam/4171/",
    "providerNote": "Current playback unverified"
  },
  {
    "id": "CAM-10",
    "place": "Blue Mountain",
    "name": "Mountain & Sky",
    "region": "Pennsylvania",
    "provider": "Watch This Cam / WetMet",
    "source": "https://www.watchthiscam.com/cam/blue-mountain-pennsylvania",
    "embed": "https://www.watchthiscam.com/embed/blue-mountain-pennsylvania",
    "providerNote": "Current playback unverified"
  },
  {
    "id": "CAM-12",
    "place": "Eastern Backwoods",
    "name": "Deer and Wildlife in the Backwoods",
    "region": "USA — exact location unconfirmed",
    "provider": "Watch This Cam",
    "source": "https://www.watchthiscam.com/cam/deer-and-wildlife-in-the-backwoods",
    "embed": "https://www.watchthiscam.com/embed/deer-and-wildlife-in-the-backwoods",
    "providerNote": "Current playback unverified"
  },
  {
    "id": "CAM-13",
    "place": "Beaver Creek",
    "name": "Reservoir Lower Staff",
    "region": "Chester County, PA",
    "provider": "OpenCCTV / USGS",
    "source": "https://www.opencctv.org/cameras/united-states/pennsylvania/beaver-creek-reservoir-lower-staff-409592",
    "embed": "https://opencctv.org/embed/409592",
    "providerNote": "Provider intermittently unavailable; playback unverified"
  }
];

type Control = { blackout: boolean; disabled: string[]; updated: number; journalRecorded?: boolean };
type Action = 'suspend-all' | 'restore-all' | 'suspend-camera' | 'restore-camera';
type Row = { event: string; dimension: string; count: number; total: number };
type HistoryRow = {
  revision: number;
  at: number;
  action: Action;
  cameraId: string | null;
  blackout: number;
  disabledMask: number;
};
type Report = {
  range: string;
  updated: number;
  rows: Row[];
  hourly: { hour: number; count: number }[];
  journal: HistoryRow[];
};

const ranges = {
  '24h': 'Last 24 hours',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
};

const validState = (s: any): s is Control =>
  !!s &&
  typeof s.blackout === 'boolean' &&
  Number.isSafeInteger(s.updated) &&
  s.updated >= 0 &&
  Array.isArray(s.disabled) &&
  s.disabled.every((id: unknown) => typeof id === 'string' && /^CAM-(0[1-9]|1[0-5])$/.test(id));

const actions: Record<Action, string> = {
  'suspend-all': 'MASTER BLACKOUT',
  'restore-all': 'RESTORE ALL FEEDS',
  'suspend-camera': 'CAMERA COVERED',
  'restore-camera': 'CAMERA RESTORED',
};

const num = (n: number) => n.toLocaleString();
const time = (n: number) => (n ? new Date(n).toLocaleString() : 'No change recorded');
const panel = 'rounded-sm border border-[#1E3B4D] bg-[#0A1016]';
const button =
  'inline-flex min-h-[38px] items-center justify-center gap-2 rounded-[2px] bg-[#050A0F] border border-[#25546D] px-3 py-1.5 font-mono text-xs text-[#7CEBFF] hover:bg-[#34D8F8]/15 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer transition-colors';

async function request(
  user: User,
  path: string,
  action?: Action,
  cameraId?: string,
  signal?: AbortSignal
) {
  const token = await user.getIdToken();
  const response = await fetch(workerApiUrl(path), {
    method: action ? 'POST' : 'GET',
    cache: 'no-store',
    signal,
    headers: {
      Authorization: 'Bearer ' + token,
      ...(action ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(action ? { body: JSON.stringify({ action, ...(cameraId ? { cameraId } : {}) }) } : {}),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    if (response.status === 403)
      throw Error(
        body?.error ||
          'Administrator authorization required (HTTP 403). Sign in with an authorized admin account.'
      );
    if (response.status === 401)
      throw Error('Session could not be verified (HTTP 401). Sign out and sign in again.');
    if (response.status === 429) throw Error('Rate limit reached (HTTP 429). Wait a moment and retry.');
    if (response.status === 503)
      throw Error('Broadcast control reporting is not configured on the Worker (HTTP 503).');
    throw Error(body?.error || 'Broadcast control service returned HTTP ' + response.status + '. Try refreshing.');
  }
  return response.json();
}

export function BroadcastCommandCenter({ user }: { user: User }) {
  const [state, setState] = useState<Control | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [stale, setStale] = useState(false);
  const [synced, setSynced] = useState(0);
  const [relay, setRelay] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('id');
  const [range, setRange] = useState<keyof typeof ranges>('7d');
  const [report, setReport] = useState<Report | null>(null);
  const [reportError, setReportError] = useState('');
  const [reportRefresh, setReportRefresh] = useState(0);

  const busyRef = useRef(false);
  const revision = useRef(-1);
  const active = useRef(true);
  const authenticated = useRef(false);
  const controllerRef = useRef<AbortController | null>(null);

  function receive(s: Control) {
    if (s.updated < revision.current) return;
    revision.current = s.updated;
    setState(s);
    setSynced(Date.now());
    setStale(false);
  }

  async function control(action?: Action, cameraId?: string) {
    if (busyRef.current || (action && !authenticated.current)) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    if (action) setNotice('');
    const controller = new AbortController();
    controllerRef.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const data = await request(
        user,
        '/api/visitor-intelligence?broadcast=1&admin=1',
        action,
        cameraId,
        controller.signal
      );
      if (!validState(data)) throw Error('Invalid broadcast status response.');
      if (!active.current || controller.signal.aborted) return;
      authenticated.current = true;
      receive(data);
      if (action) {
        setNotice(
          data.journalRecorded === false
            ? 'Control saved; history entry unavailable.'
            : 'Control saved and confirmed.'
        );
        setReportRefresh((x) => x + 1);
      }
    } catch (e) {
      if (active.current && controllerRef.current === controller) {
        const msg =
          e instanceof Error && e.name === 'AbortError'
            ? 'Broadcast control request timed out.'
            : e instanceof Error
            ? e.message
            : 'Control could not be confirmed.';
        const isAuthFail = /401|403|authorization|Session/i.test(msg);
        if (isAuthFail) {
          authenticated.current = false;
          setState(null);
          setStale(false);
        } else if (authenticated.current) {
          setStale(true);
        }
        setError(msg);
      }
    } finally {
      clearTimeout(timeout);
      if (controllerRef.current === controller) {
        busyRef.current = false;
        controllerRef.current = null;
        if (active.current) setBusy(false);
      }
    }
  }

  useEffect(() => {
    active.current = true;
    revision.current = -1;
    authenticated.current = false;
    setState(null);
    setStale(false);
    void control();
    const poll = setInterval(() => {
      if (!document.hidden) void control();
    }, 30000);
    let socket: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout>;
    let deadline: ReturnType<typeof setTimeout>;
    let cancelled = false;

    function connect() {
      if (cancelled) return;
      try {
        const ws = new WebSocket(
          'wss://chestco-broadcast-relay.zillaswheelsndeals.workers.dev/broadcast'
        );
        socket = ws;
        deadline = setTimeout(() => ws.close(), 7000);
        ws.onmessage = (e) => {
          try {
            const s = JSON.parse(e.data);
            if (!validState(s)) throw Error('Invalid relay');
            clearTimeout(deadline);
            if (cancelled) return;
            setRelay(true);
            if (authenticated.current) receive(s);
          } catch {
            ws.close();
          }
        };
        ws.onerror = () => ws.close();
        ws.onclose = () => {
          clearTimeout(deadline);
          if (cancelled) return;
          setRelay(false);
          timer = setTimeout(connect, 10000);
        };
      } catch {
        timer = setTimeout(connect, 10000);
      }
    }
    connect();
    return () => {
      active.current = false;
      authenticated.current = false;
      controllerRef.current?.abort();
      controllerRef.current = null;
      busyRef.current = false;
      cancelled = true;
      clearInterval(poll);
      clearTimeout(timer);
      clearTimeout(deadline);
      socket?.close();
    };
  }, [user]);

  useEffect(() => {
    const controller = new AbortController();
    let alive = true;
    setReport(null);
    setReportError('');
    const timeout = setTimeout(() => controller.abort(), 15000);
    void request(
      user,
      '/api/visitor-intelligence/summary?cameras=1&range=' + range,
      undefined,
      undefined,
      controller.signal
    )
      .then((r: Report) => {
        if (
          r.range !== range ||
          !Array.isArray(r.rows) ||
          !Array.isArray(r.hourly) ||
          !Array.isArray(r.journal)
        )
          throw Error('Camera analytics not available.');
        if (alive) setReport(r);
      })
      .catch((e) => {
        if (alive) setReportError(e instanceof Error ? e.message : 'Analytics unavailable.');
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      alive = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [user, range, reportRefresh]);

  const metric = (event: string, id?: string, total = false) =>
    report?.rows
      .filter((r) => r.event === event && (!id || r.dimension === id))
      .reduce((n, r) => n + Number(total ? r.total : r.count), 0) ?? 0;
  const display = (event: string, id?: string) => (report ? num(metric(event, id)) : '—');
  const minutes = (id?: string) =>
    report ? num(Math.round(metric('camera_seconds', id, true) / 60)) : '—';

  const enabled = state ? (state.blackout ? 0 : CAMERAS.length - state.disabled.length) : null;
  const coveredCount = enabled === null ? null : CAMERAS.length - enabled;
  const selected = CAMERAS.find((c) => c.id === preview);
  const activePreview =
    selected && state && !state.blackout&&!state.disabled.includes(selected.id);

  const cameras = useMemo(
    () =>
      CAMERAS.filter((c) => {
        const blocked = !!state && (state.blackout || state.disabled.includes(c.id));
        return (
          (filter === 'all' ||
            (filter === 'visible' && state && !blocked) ||
            (filter === 'suspended' && blocked) ||
            (filter === 'unverified' && !c.verifiedAt)) &&
          [c.id, c.place, c.name, c.region, c.provider]
            .join(' ')
            .toLowerCase()
            .includes(query.toLowerCase().trim())
        );
      }).sort((a, b) =>
        sort === 'popular'
          ? metric('camera_select', b.id) - metric('camera_select', a.id) || a.id.localeCompare(b.id)
          : sort === 'name'
          ? a.place.localeCompare(b.place)
          : a.id.localeCompare(b.id)
      ),
    [state, query, filter, sort, report]
  );

  const ranked = [...CAMERAS].sort((a, b) => metric('camera_select', b.id) - metric('camera_select', a.id));
  const top = report && metric('camera_select') > 0 ? ranked[0].place : report ? 'No selections' : '—';
  const hourly = Array.from(
    { length: 24 },
    (_, hour) => report?.hourly.find((h) => Number(h.hour) === hour)?.count || 0
  );
  const deviceCounts = ['phone', 'tablet', 'desktop', 'unknown'].map((d) => ({
    key: d,
    count: metric('camera_device', d),
  }));
  const maxDevice = Math.max(1, ...deviceCounts.map((d) => d.count));

  return (
    <section aria-label="Broadcast Control Center" className="space-y-5 text-[#E5F4FA]">
      {/* Tactical Bridge Header + Master Kill Switch */}
      <header className={panel + ' overflow-hidden'}>
        <div className="bg-gradient-to-br from-[#0D1A24] via-[#091118] to-[#05090E] p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[10px] font-mono tracking-[.22em] text-[#34D8F8]">
                <Radio size={14} /> FIELD SURVEILLANCE BRIDGE · BROADCAST OVERRIDE
              </div>
              <h3 className="mt-1.5 font-editorial text-2xl sm:text-4xl text-[#E5F4FA]">
                Broadcast Command Center
              </h3>
              <p className="mt-1.5 max-w-2xl text-xs sm:text-sm text-[#8FB1C6]">
                Control public video covers, monitor live camera engagement, and audit confirmed broadcast state changes.
              </p>
            </div>
            <button
              className={button}
              disabled={busy}
              onClick={() => {
                void control();
                setReportRefresh((x) => x + 1);
              }}
            >
              <RefreshCw size={14} className={busy ? 'animate-spin' : ''} /> SYNC STATUS
            </button>
          </div>

          <div
            className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-mono bg-[#04080D] border border-[#183547] px-3 py-2 rounded-[2px]"
            role="status"
          >
            <span
              className={
                'inline-flex items-center gap-2 ' +
                (state && !state.blackout && !stale
                  ? 'text-[#6BFFCA]'
                  : state && state.blackout
                  ? 'text-[#FF8591]'
                  : 'text-[#FFD479]')
              }
            >
              <span className="h-2 w-2 bg-current inline-block" aria-hidden="true" />
              {!state
                ? 'STATUS: UNVERIFIED'
                : stale
                ? 'LAST CONFIRMED (RECONNECTING)'
                : state.blackout
                ? 'MASTER BLACKOUT ACTIVE'
                : 'PUBLIC CONTROLS VERIFIED'}
            </span>
            <span className={relay ? 'text-[#6EE7FF]' : 'text-[#7EA3B8]'}>
              {relay ? 'RELAY: LOCKED' : 'HTTP SYNC · RELAY RECONNECTING'}
            </span>
            <span className="text-[#5F8BA3] tabular-nums">
              CONFIRMED: {synced ? time(synced) : '—'}
            </span>
          </div>
        </div>

        <div className="grid gap-3 border-t border-[#173040] p-4 sm:grid-cols-2 sm:p-5 bg-[#060B10]">
          <button
            disabled={!state || busy || state.blackout}
            onClick={() => void control('suspend-all')}
            className="min-h-[76px] rounded-[2px] border border-[#FF5263]/70 bg-[#2A090F] p-4 text-left text-[#FFE5E8] hover:bg-[#4A0F1A] disabled:opacity-40 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-3 font-mono text-sm sm:text-base font-bold tracking-wider text-[#FF8591]">
              <Power size={20} /> MASTER KILL SWITCH
            </span>
            <span className="mt-1 block font-mono text-[11px] text-[#E8B4BA]">
              Cover every public camera overlay immediately
            </span>
          </button>

          <button
            disabled={!state || busy || (!state.blackout && !state.disabled.length)}
            onClick={() => void control('restore-all')}
            className="min-h-[76px] rounded-[2px] border border-[#2EF2A8]/55 bg-[#071D17] p-4 text-left text-[#D6FFEF] hover:bg-[#0D3026] disabled:opacity-40 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-3 font-mono text-sm sm:text-base font-bold tracking-wider text-[#6BFFCA]">
              <Shield size={20} /> RESTORE ALL FEEDS
            </span>
            <span className="mt-1 block font-mono text-[11px] text-[#98D9C3]">
              Clear master and individual camera blackouts
            </span>
          </button>

          {state?.blackout && (
            <p className="font-mono text-xs text-[#FF8591] sm:col-span-2">
              ALERT: Master blackout overrides every individual camera control until restored.
            </p>
          )}
          {error && (
            <p role="alert" className="font-mono text-xs text-[#FF8591] sm:col-span-2">
              {error}
              {stale ? ' Using last confirmed status until sync resumes.' : ' Refresh before acting.'}
            </p>
          )}
          {notice && (
            <p role="status" className="font-mono text-xs text-[#6BFFCA] sm:col-span-2">
              {notice}
            </p>
          )}
        </div>
      </header>

      {/* Top 4 Cockpit Camera Status Gauges */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <CockpitRadialGauge
          label="Uncovered Feeds"
          tag="LIVE"
          valueText={enabled === null ? '—' : `${enabled} / ${CAMERAS.length}`}
          ratio={enabled === null ? 0 : enabled / CAMERAS.length}
          tone={state?.blackout ? 'crimson' : 'emerald'}
          minLabel="0"
          maxLabel={String(CAMERAS.length)}
          sub="Public visibility setting"
        />
        <CockpitRadialGauge
          label="Covered Feeds"
          tag="BLKT"
          valueText={coveredCount === null ? '—' : String(coveredCount)}
          ratio={coveredCount === null ? 0 : coveredCount / CAMERAS.length}
          tone={coveredCount && coveredCount > 0 ? 'crimson' : 'cyan'}
          minLabel="0"
          maxLabel={String(CAMERAS.length)}
          sub={state?.blackout ? 'Master blackout active' : 'Active camera covers'}
        />
        <CockpitDigitalReadout
          label="Configured Cameras"
          tag="ARRAY"
          value={CAMERAS.length}
          tone="cyan"
          sub="Total surveillance nodes"
        />
        <CockpitDigitalReadout
          label="Individual Covers"
          tag="NODE"
          value={state ? state.disabled.length : '—'}
          tone={state && state.disabled.length > 0 ? 'amber' : 'emerald'}
          sub="Single-feed overrides"
        />
      </div>

      {/* Camera Surveillance Directory */}
      <div className={panel + ' p-4 sm:p-5'}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#173040] pb-3">
          <h4 className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.18em] text-[#6EE7FF]">
            <Video size={15} /> Camera Surveillance Bay
          </h4>
          <p className="text-[11px] font-mono text-[#6E92A8] tabular-nums">
            LAST CHANGE: {state ? time(state.updated) : '—'}
          </p>
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
          <label className="flex min-h-[40px] items-center gap-2 rounded-[2px] border border-[#244E66] bg-[#04080D] px-3">
            <Search size={14} className="shrink-0 text-[#34D8F8]" />
            <input
              aria-label="Search cameras"
              className="min-w-0 w-full bg-transparent font-mono text-xs text-[#E5F4FA] outline-none placeholder:text-[#54758A]"
              placeholder="Search camera ID, place or provider"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <select
            aria-label="Filter cameras"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="min-h-[40px] rounded-[2px] border border-[#244E66] bg-[#04080D] px-3 font-mono text-xs text-[#D4ECF7]"
          >
            <option value="all">All cameras</option>
            <option value="visible">Uncovered</option>
            <option value="suspended">Covered</option>
            <option value="unverified">Playback unverified</option>
          </select>
          <select
            aria-label="Sort cameras"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="min-h-[40px] rounded-[2px] border border-[#244E66] bg-[#04080D] px-3 font-mono text-xs text-[#D4ECF7]"
          >
            <option value="id">Camera ID</option>
            <option value="name">Location</option>
            <option value="popular">Most selected</option>
          </select>
        </div>

        {selected && (
          <div className="mt-4 overflow-hidden rounded-sm border border-[#28B7D4]/55 bg-[#020508]">
            <div className="flex items-center justify-between gap-3 border-b border-[#163446] p-3">
              <div>
                <p className="font-mono text-[10px] tracking-widest text-[#34D8F8]">
                  {selected.id} · LIVE MONITOR PREVIEW
                </p>
                <p className="text-sm font-mono text-white">{selected.place}</p>
              </div>
              <button className={button} onClick={() => setPreview(null)}>
                <X size={14} /> CLOSE
              </button>
            </div>
            {activePreview ? (
              <iframe
                key={selected.id}
                src={selected.embed}
                title={selected.place + ' provider preview'}
                className="aspect-video w-full border-0"
                allow="autoplay; encrypted-media; picture-in-picture"
                referrerPolicy="strict-origin-when-cross-origin"
              />
            ) : (
              <div className="flex aspect-video items-center justify-center font-mono text-sm text-[#FF8591]">
                BROADCAST SUSPENDED
              </div>
            )}
            <p className="p-2.5 font-mono text-[11px] text-[#6E92A8]">
              On-demand provider preview. Player loading does not prove live playback.
            </p>
          </div>
        )}

        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {cameras.map((c) => {
            const individual = !!state?.disabled.includes(c.id);
            const blocked = !!state && (state.blackout || individual);
            return (
              <article
                key={c.id}
                className={
                  'min-w-0 rounded-sm border bg-[#060B10] p-4 flex flex-col justify-between ' +
                  (blocked ? 'border-[#FF5263]/50' : 'border-[#1B394B]')
                }
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#142D3C] pb-2">
                    <span className="font-mono text-xs font-bold tracking-widest text-[#34D8F8]">
                      {c.id}
                    </span>
                    <span
                      className={
                        'inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider ' +
                        (!state ? 'text-[#FFD479]' : blocked ? 'text-[#FF8591]' : 'text-[#6BFFCA]')
                      }
                    >
                      <span className="h-1.5 w-1.5 bg-current" aria-hidden="true" />
                      {!state
                        ? 'UNKNOWN'
                        : state.blackout
                        ? 'MASTER COVER'
                        : individual
                        ? 'COVERED'
                        : 'UNCOVERED'}
                    </span>
                  </div>

                  <h5 className="mt-2.5 text-lg font-editorial text-[#E5F4FA]">{c.place}</h5>
                  <p className="min-h-[34px] text-xs text-[#9CC0D4]">{c.name}</p>
                  <p className="mt-1 font-mono text-[10px] text-[#5F8BA3]">
                    {c.region} · {c.provider}
                  </p>
                  <p className="mt-2.5 pt-2 border-t border-[#142D3C] text-[11px] font-mono text-[#7EA3B8]">
                    {c.providerNote}
                    {c.verifiedAt && (
                      <span className="block text-[#54758A]">Verified: {c.verifiedAt}</span>
                    )}
                  </p>

                  <div className="mt-3 grid grid-cols-3 gap-1.5 bg-[#03070B] border border-[#142D3C] p-2 rounded-[2px] font-mono text-[10px] text-[#6E92A8] tabular-nums">
                    <div>
                      SEL <strong className="block text-xs text-[#6EE7FF]">{display('camera_select', c.id)}</strong>
                    </div>
                    <div>
                      MIN <strong className="block text-xs text-[#6BFFCA]">{minutes(c.id)}</strong>
                    </div>
                    <div>
                      RTRY <strong className="block text-xs text-[#FFD479]">{display('camera_retry', c.id)}</strong>
                    </div>
                    <div>
                      STOP <strong className="text-[#D4ECF7]">{display('camera_stop', c.id)}</strong>
                    </div>
                    <div className="col-span-2">
                      SRC <strong className="text-[#D4ECF7]">{display('camera_source', c.id)}</strong>
                    </div>
                  </div>
                </div>

                <div className="mt-3.5 space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      aria-label={(individual ? 'Restore ' : 'Blackout ') + c.id}
                      disabled={!state || busy}
                      className={
                        button +
                        ' ' +
                        (individual
                          ? 'border-[#2EF2A8]/55 text-[#6BFFCA]'
                          : 'border-[#FF5263]/55 text-[#FF8591]')
                      }
                      onClick={() => void control(individual ? 'restore-camera' : 'suspend-camera', c.id)}
                    >
                      {individual ? <Eye size={13} /> : <EyeOff size={13} />}{' '}
                      {individual ? 'RESTORE' : 'BLACKOUT'}
                    </button>
                    <button
                      className={button}
                      disabled={!state || blocked}
                      onClick={() => setPreview(preview === c.id ? null : c.id)}
                    >
                      <Video size={13} /> PREVIEW
                    </button>
                  </div>
                  <a
                    href={c.source}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[26px] items-center gap-1.5 font-mono text-[11px] text-[#FFD479] hover:underline"
                  >
                    <ExternalLink size={12} /> Open provider source
                  </a>
                </div>
              </article>
            );
          })}
        </div>
        {!cameras.length && (
          <p className="py-8 text-center font-mono text-xs text-[#6E92A8]">NO MATCHING CAMERAS.</p>
        )}
      </div>

      {/* Broadcast Engagement Telemetry */}
      <section className={panel + ' p-4 sm:p-5 space-y-4'} aria-label="Camera engagement">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#173040] pb-3">
          <h4 className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.18em] text-[#6EE7FF]">
            <BarChart3 size={15} /> Broadcast Engagement Telemetry
          </h4>
          <select
            aria-label="Analytics reporting period"
            className="min-h-[38px] rounded-[2px] border border-[#244E66] bg-[#04080D] px-3 font-mono text-xs text-[#D4ECF7]"
            value={range}
            onChange={(e) => setRange(e.target.value as keyof typeof ranges)}
          >
            {Object.entries(ranges).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>

        <p className="text-[11px] font-mono text-[#6E92A8]">
          {report ? 'SYNCED ' + time(report.updated) : reportError || 'ACQUIRING CAMERA TELEMETRY…'}
        </p>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <CockpitDigitalReadout label="Station Visits" value={display('live_cameras')} tone="cyan" />
          <CockpitDigitalReadout label="Camera Selections" value={display('camera_select')} tone="emerald" />
          <CockpitDigitalReadout label="Est. Viewing Minutes" value={minutes()} tone="amber" />
          <CockpitDigitalReadout label="Top Selected Feed" value={top} tone="cyan" />
          <CockpitDigitalReadout label="Feed Retries" value={display('camera_retry')} tone="amber" />
          <CockpitDigitalReadout
            label="Source Clicks / Stops"
            value={report ? display('camera_source') + ' / ' + display('camera_stop') : '—'}
            tone="cyan"
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-sm border border-[#1B394B] bg-[#060B10] p-4 space-y-2">
            <h5 className="text-xs font-mono uppercase tracking-[0.14em] text-[#6EE7FF]">
              Selections by Hour (UTC)
            </h5>
            <CockpitSignalBars
              items={hourly.map((v, i) => ({
                key: String(i),
                label: `${String(i).padStart(2, '0')}:00`,
                value: report ? v : 0,
                title: `${String(i).padStart(2, '0')}:00 UTC: ${report ? v : 'Unavailable'}`,
              }))}
              tone="cyan"
              ariaLabel="Selections by UTC hour"
              heightClass="h-28"
            />
            <div className="flex justify-between font-mono text-[10px] text-[#5F8BA3]">
              <span>00:00</span>
              <span>06:00</span>
              <span>12:00</span>
              <span>18:00</span>
              <span>23:00</span>
            </div>
          </div>

          <div className="rounded-sm border border-[#1B394B] bg-[#060B10] p-4 space-y-3">
            <h5 className="text-xs font-mono uppercase tracking-[0.14em] text-[#6EE7FF]">
              Station Visits by Device
            </h5>
            {deviceCounts.map((d) => (
              <div key={d.key} className="space-y-1">
                <div className="flex justify-between font-mono text-xs capitalize text-[#D4ECF7]">
                  <span>{d.key}</span>
                  <span className="text-[#6BFFCA] tabular-nums">{display('camera_device', d.key)}</span>
                </div>
                <CockpitLedBar
                  ratio={report && d.count > 0 ? d.count / maxDevice : 0}
                  segments={18}
                  tone="emerald"
                  heightClass="h-1.5"
                />
              </div>
            ))}
          </div>
        </div>

        <p className="text-[11px] font-mono text-[#618296]">
          Selections measure feed clicks, not unique viewers. Viewing minutes estimate active foreground dwell.
        </p>
      </section>

      {/* Broadcast Control Log */}
      <section className={panel + ' p-4 sm:p-5'} aria-label="Broadcast control history">
        <h4 className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.18em] text-[#6EE7FF] border-b border-[#173040] pb-2.5">
          <History size={15} /> Tactical Control Audit Log
        </h4>
        <p className="mt-2 text-[11px] font-mono text-[#6E92A8]">
          Latest 50 confirmed broadcast overrides, independent of analytics window.
        </p>
        {!report ? (
          <p className="mt-4 font-mono text-xs text-[#6E92A8]">
            {reportError ? 'History unavailable.' : 'LOADING AUDIT LOG…'}
          </p>
        ) : !report.journal.length ? (
          <p className="mt-4 font-mono text-xs text-[#6E92A8]">No recorded control changes yet.</p>
        ) : (
          <div className="mt-3 divide-y divide-[#142D3C]">
            {report.journal.map((h) => (
              <div
                key={h.revision}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 font-mono text-xs"
              >
                <div>
                  <p className={h.blackout ? 'text-[#FF8591]' : 'text-[#DDF6FF]'}>
                    {actions[h.action] || h.action} {h.cameraId && '· ' + h.cameraId}
                  </p>
                  <p className="text-[10px] text-[#5F8BA3]">{time(h.at)}</p>
                </div>
                <span className="text-[11px] text-[#6BFFCA]">
                  {h.blackout
                    ? 'MASTER COVERED'
                    : CAMERAS.length - CAMERAS.filter((_, i) => h.disabledMask & (1 << i)).length + ' UNCOVERED'}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </section>
  );
}
