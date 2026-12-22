import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Calculator,
  Database,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { collection, getCountFromServer, or, query, where } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { workerApiUrl } from '../lib/assets';
import { db, isVerifiedAdminEmail } from '../lib/firebase';
import {
  DEFAULT_SCENARIO,
  QUOTAS,
  isFresh,
  parseReading,
  project,
  sanitizeReadings,
  usageStatus,
  validNumber,
  type MetricId,
  type Readings,
  type Scenario,
} from '../lib/capacityModel';
import {
  CockpitDigitalReadout,
  CockpitLedBar,
  CockpitRadialGauge,
  type GaugeTone,
} from './CockpitGauges';

const firestoreUsageUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/usage`;

const label = 'text-[11px] font-mono uppercase tracking-wider text-[#8FB1C6]';
const input =
  'w-full min-w-0 rounded-[2px] border border-[#244E66] bg-[#04080D] px-3 py-2 font-mono text-xs text-[#E5F4FA] focus:outline-none focus:border-[#34D8F8]';
const button =
  'inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-[2px] bg-[#050A0F] border border-[#25546D] px-3 py-1.5 font-mono text-xs text-[#7CEBFF] hover:bg-[#34D8F8]/15 disabled:opacity-45 transition-colors cursor-pointer';
const panel = 'rounded-sm border border-[#1E3B4D] bg-[#0A1016] p-4 sm:p-5';
const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 2 });
const dollars = (n: number) =>
  n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });

const levels = {
  unknown: 'NOT LOGGED',
  normal: 'NOMINAL',
  watch: 'WATCH · 50%',
  warning: 'WARN · 75%',
  critical: 'CRIT · 90%',
  exceeded: 'LIMIT HIT',
};

const levelTone = (level: keyof typeof levels): GaugeTone => {
  if (level === 'critical' || level === 'exceeded') return 'crimson';
  if (level === 'warning' || level === 'watch') return 'amber';
  if (level === 'normal') return 'emerald';
  return 'cyan';
};

const levelTextClass: Record<keyof typeof levels, string> = {
  unknown: 'text-[#6E92A8]',
  normal: 'text-[#6BFFCA]',
  watch: 'text-[#FFD479]',
  warning: 'text-[#FFD479]',
  critical: 'text-[#FF8591]',
  exceeded: 'text-[#FF8591]',
};

const fields: [keyof Scenario, string, string][] = [
  ['monthlyVisits', 'Monthly website visits', 'sessions/month'],
  ['mbPerVisit', 'Average transferred per visit', 'MB (include audio and images)'],
  ['dailyMembers', 'Signed-in members', 'members/day'],
  ['readsPerMember', 'Other reads per member', 'reads/day; excludes chat and DMs'],
  ['writesPerMember', 'Other writes per member', 'writes/day; excludes messages'],
  ['roomJoins', 'Chat room joins / reconnects', 'per day; up to 60 initial reads'],
  ['roomMessages', 'Public room messages', 'per day'],
  ['averageAudience', 'Average listeners in room', 'per message'],
  ['directMessages', 'Direct messages', 'per day; 4 writes each'],
  ['readsPerDirectMessage', 'Extra reads per DM', 'estimate for delivery, rules and opening'],
  ['dailyWorkerRequests', 'Worker requests', 'per day, account-wide'],
  ['dailyAiNeurons', 'AI neuron usage', 'per day, account-wide'],
  ['firestoreReadPrice', 'Firestore read price', 'USD per 100,000 excess reads'],
  ['firestoreWritePrice', 'Firestore write price', 'USD per 100,000 excess writes'],
];

type Traffic = { visits: number; pageViews: number | null; loadedAt: number };
type LiveConn = {
  analytics: Traffic | null;
  analyticsErr: string;
  visitorSessions30d: number | null;
  visitorErr: string;
  installsLifetime: number | null;
  installsActive30d: number | null;
  installsErr: string;
  workerOk: boolean | null;
  workerErr: string;
  firestore: {
    users: number | null;
    entries: number | null;
    published: number | null;
    subscribers: number | null;
  };
  firestoreErr: string;
  checkedAt: number | null;
};

const emptyLive = (): LiveConn => ({
  analytics: null,
  analyticsErr: '',
  visitorSessions30d: null,
  visitorErr: '',
  installsLifetime: null,
  installsActive30d: null,
  installsErr: '',
  workerOk: null,
  workerErr: '',
  firestore: { users: null, entries: null, published: null, subscribers: null },
  firestoreErr: '',
  checkedAt: null,
});

export function CapacityManagementCenter({ user }: { user: User }) {
  const allowed = isVerifiedAdminEmail(user.email,user.emailVerified) && !user.isAnonymous;
  if (!allowed)
    return (
      <p role="alert" className="text-sm font-mono text-[#FFD479]">
        Verified administrator access is required.
      </p>
    );
  return <CapacityPanel key={user.uid} user={user} />;
}

function CapacityPanel({ user }: { user: User }) {
  const storageKey = 'chestco-capacity-snapshots-v1:' + user.uid;
  const [readings, setReadings] = useState<Readings>(() => {
    try {
      return sanitizeReadings(JSON.parse(localStorage.getItem(storageKey) || '{}'));
    } catch {
      return {};
    }
  });
  const [draft, setDraft] = useState<Partial<Record<MetricId, string>>>(() =>
    Object.fromEntries(QUOTAS.map((q) => [q.id, readings[q.id] ? String(readings[q.id]?.value) : '']))
  );
  const [scenario, setScenario] = useState<Scenario>({ ...DEFAULT_SCENARIO });
  const [growth, setGrowth] = useState(1);
  const [notice, setNotice] = useState('');
  const [quotaNotice, setQuotaNotice] = useState('');
  const [live, setLive] = useState<LiveConn>(emptyLive);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const ctl = useRef<AbortController | null>(null);

  const loadLive = useCallback(async () => {
    if (ctl.current) ctl.current.abort();
    const controller = new AbortController();
    ctl.current = controller;
    setBusy(true);
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    const next = emptyLive();
    try {
      const token = await user.getIdToken();
      if (controller.signal.aborted) return;
      const fetchAuthed = async (path: string) => {
        const r = await fetch(workerApiUrl(path), {
          headers: { Authorization: 'Bearer ' + token },
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!r.ok) throw Error('HTTP ' + r.status);
        return r.json();
      };
      const safeCount = async (q: ReturnType<typeof query>) => {
        const snap = await getCountFromServer(q);
        return snap.data().count;
      };
      const [cfRes, visRes, instRes, healthRes, uRes, eRes, pRes, sRes] = await Promise.allSettled([
        fetchAuthed('/api/analytics?range=30d'),
        fetchAuthed('/api/visitor-intelligence/summary?range=30d'),
        fetchAuthed('/api/installations/summary?range=30d'),
        fetch(workerApiUrl('/api/health'), { cache: 'no-store', signal: controller.signal }).then(
          async (r) => {
            if (!r.ok) throw Error('HTTP ' + r.status);
            return r.json();
          }
        ),
        safeCount(query(collection(db, 'users'))),
        safeCount(query(collection(db, 'communityEntries'))),
        safeCount(query(collection(db, 'communityPublished'))),
        safeCount(
          query(
            collection(db, 'newsletterSubscribers'),
            or(where('consent', '==', true), where('subscribed', '==', true))
          )
        ),
      ]);
      if (controller.signal.aborted) return;
      if (cfRes.status === 'fulfilled') {
        const data = cfRes.value as {
          totals?: {
            visits?: number;
            visitsAvailable?: boolean;
            pageViews?: number;
            pageViewsAvailable?: boolean;
          };
        };
        if (data?.totals?.visitsAvailable === true && validNumber(data.totals.visits)) {
          next.analytics = {
            visits: data.totals.visits,
            pageViews:
              data.totals.pageViewsAvailable === true && validNumber(data.totals.pageViews)
                ? data.totals.pageViews
                : null,
            loadedAt: Date.now(),
          };
        } else {
          next.analyticsErr = 'Visit totals unavailable';
        }
      } else {
        next.analyticsErr = cfRes.reason instanceof Error ? cfRes.reason.message : 'Unavailable';
      }

      if (visRes.status === 'fulfilled') {
        const data = visRes.value as { rows?: Array<{ event?: string; count?: number }> };
        if (Array.isArray(data?.rows)) {
          next.visitorSessions30d = data.rows
            .filter((r) => r.event === 'session_start')
            .reduce((n, r) => n + Number(r.count || 0), 0);
        } else {
          next.visitorErr = 'Invalid response';
        }
      } else {
        next.visitorErr = visRes.reason instanceof Error ? visRes.reason.message : 'Unavailable';
      }

      if (instRes.status === 'fulfilled') {
        const data = instRes.value as { lifetime?: number; active?: number };
        if (validNumber(data?.lifetime) && validNumber(data?.active)) {
          next.installsLifetime = data.lifetime;
          next.installsActive30d = data.active;
        } else {
          next.installsErr = 'Invalid response';
        }
      } else {
        next.installsErr = instRes.reason instanceof Error ? instRes.reason.message : 'Unavailable';
      }

      if (healthRes.status === 'fulfilled') {
        const data = healthRes.value as { provider?: string; analyticsConfigured?: boolean };
        next.workerOk = data?.provider === 'Cloudflare Workers AI';
        if (!next.workerOk) next.workerErr = 'Unexpected health response';
      } else {
        next.workerOk = false;
        next.workerErr = healthRes.reason instanceof Error ? healthRes.reason.message : 'Unreachable';
      }

      next.firestore = {
        users: uRes.status === 'fulfilled' ? uRes.value : null,
        entries: eRes.status === 'fulfilled' ? eRes.value : null,
        published: pRes.status === 'fulfilled' ? pRes.value : null,
        subscribers: sRes.status === 'fulfilled' ? sRes.value : null,
      };
      const fsFails = [uRes, eRes, pRes, sRes].filter((x) => x.status === 'rejected').length;
      if (fsFails > 0)
        next.firestoreErr = fsFails + ' collection count' + (fsFails === 1 ? '' : 's') + ' unavailable';
      next.checkedAt = Date.now();
      setLive(next);
    } catch (e) {
      if (!controller.signal.aborted) {
        next.analyticsErr = e instanceof Error ? e.message : 'Authentication unavailable';
        setLive(next);
      }
    } finally {
      window.clearTimeout(timeout);
      if (ctl.current === controller) {
        ctl.current = null;
        setBusy(false);
      }
    }
  }, [user]);

  useEffect(() => {
    void loadLive();
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => {
      window.clearInterval(timer);
      ctl.current?.abort();
    };
  }, [loadLive]);

  const traffic = live.analytics;
  const result = project(scenario, growth);
  const fresh = QUOTAS.filter((q) => isFresh(q, readings[q.id], now));
  const alarms = fresh.filter((q) => (readings[q.id]?.value || 0) / q.limit >= 0.75);
  const liveConnected = [
    live.analytics !== null,
    live.visitorSessions30d !== null,
    live.installsLifetime !== null,
    live.workerOk === true,
    live.firestore.users !== null,
  ].filter(Boolean).length;

  function applyLiveToForecast() {
    const monthly = traffic?.visits ?? live.visitorSessions30d;
    if (monthly === null || !Number.isFinite(monthly)) {
      setNotice('No live visit totals are available to apply right now.');
      return;
    }
    setScenario((s) => ({
      ...s,
      monthlyVisits: Math.max(0, Math.round(monthly)),
      ...(live.firestore.users !== null
        ? { dailyMembers: Math.max(1, Math.min(live.firestore.users, Math.round(live.firestore.users * 0.25))) }
        : {}),
    }));
    setNotice(
      'Applied live 30-day visit totals' +
        (live.firestore.users !== null ? ' and active member estimate' : '') +
        ' to the forecast simulator.'
    );
  }

  function save(id: MetricId) {
    const value = parseReading(draft[id] || '');
    if (value === null || value > 1e15) {
      setQuotaNotice('Enter a valid nonnegative number up to 1 quadrillion; use Clear to remove a reading.');
      return;
    }
    const next = { ...readings, [id]: { value, capturedAt: Date.now() } };
    update(next, 'Usage reading saved. This is a manually recorded provider reading, not a live connection.');
  }

  function update(next: Readings, message: string) {
    setReadings(next);
    setNow(Date.now());
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setQuotaNotice(message);
    } catch {
      setQuotaNotice('Reading updated for this session only; browser storage is unavailable.');
    }
  }

  function clear(id: MetricId) {
    const next = { ...readings };
    delete next[id];
    setDraft((d) => ({ ...d, [id]: '' }));
    update(next, 'Reading cleared.');
  }

  function exportReport() {
    const report = {
      source: 'Live connected telemetry snapshots combined with manually recorded provider readings and hypothetical capacity model',
      exportedAt: new Date().toISOString(),
      live,
      readings,
      scenario,
      growth,
      projection: result,
    };
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' })
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = 'chestco-capacity-report.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section aria-label="Capacity Management Center" className="space-y-5 text-[#E5F4FA]">
      {/* Header & Top Cockpit Instruments */}
      <div className="rounded-sm border border-[#1E3B4D] bg-gradient-to-br from-[#0D1A24] via-[#091118] to-[#05090E] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-[0.22em] text-[#34D8F8]">
            <Activity size={14} /> INFRASTRUCTURE ENGINEERING DECK · REACTOR TELEMETRY
          </span>
          <div className="flex flex-wrap gap-2">
            <button className={button} type="button" onClick={() => void loadLive()} disabled={busy}>
              <RefreshCw size={13} className={busy ? 'animate-spin' : ''} />
              {busy ? 'POLLING…' : 'REFRESH LIVE'}
            </button>
            <button className={button} type="button" onClick={exportReport}>
              EXPORT REPORT
            </button>
          </div>
        </div>
        <h3 className="mt-2 font-editorial text-2xl sm:text-4xl text-[#E5F4FA]">
          Capacity Management Center
        </h3>
        <p className="mt-1.5 max-w-3xl text-xs sm:text-sm text-[#8FB1C6]">
          Live telemetry from Cloudflare Worker and Firestore alongside free-tier quota gauges and load stress simulation.
        </p>

        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <CockpitRadialGauge
            label="Live Telemetry Links"
            tag="LINK"
            valueText={`${liveConnected} / 5`}
            ratio={liveConnected / 5}
            tone={liveConnected === 5 ? 'emerald' : liveConnected >= 3 ? 'amber' : 'crimson'}
            minLabel="0"
            maxLabel="5"
            sub={live.checkedAt ? 'Synced ' + new Date(live.checkedAt).toLocaleTimeString() : 'Polling…'}
          />
          <CockpitDigitalReadout
            label="30-Day Visits"
            tag="TRAF"
            value={
              traffic
                ? fmt(traffic.visits)
                : live.visitorSessions30d !== null
                ? fmt(live.visitorSessions30d)
                : '—'
            }
            tone="cyan"
            sub={
              traffic
                ? 'Cloudflare Analytics'
                : live.visitorSessions30d !== null
                ? 'First-party sessions'
                : 'Awaiting telemetry'
            }
          />
          <CockpitRadialGauge
            label="Logged Quotas"
            tag="QUOTA"
            valueText={`${fresh.length} / ${QUOTAS.length}`}
            ratio={QUOTAS.length > 0 ? fresh.length / QUOTAS.length : 0}
            tone={alarms.length > 0 ? 'crimson' : fresh.length > 0 ? 'emerald' : 'cyan'}
            minLabel="0"
            maxLabel={String(QUOTAS.length)}
            sub={alarms.length > 0 ? `${alarms.length} active alert(s)` : 'Fresh provider logs'}
          />
          <CockpitDigitalReadout
            label="Visits @ 80% Cap"
            tag="HEADRM"
            value={result.visitsAt80 === null ? '—' : fmt(result.visitsAt80)}
            tone="amber"
            sub="GitHub monthly projection"
          />
        </div>
      </div>

      {/* Live Telemetry Bus */}
      <div className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#173040] pb-3">
          <div>
            <h4 className="text-xs font-mono uppercase tracking-[0.18em] text-[#6EE7FF]">
              Live Telemetry Bus · Connected Subsystems
            </h4>
            <p className="text-xs text-[#8FB1C6] mt-0.5">
              Real-time read-only snapshots from your deployed Cloudflare Worker and Firestore database.
            </p>
          </div>
          <button
            type="button"
            className={button}
            disabled={busy || (traffic === null && live.visitorSessions30d === null)}
            onClick={applyLiveToForecast}
          >
            LOAD LIVE INTO SIMULATOR
          </button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[
            {
              name: 'Cloudflare Analytics',
              ok: live.analytics !== null,
              val: traffic ? fmt(traffic.visits) + ' vis' : '—',
              sub:
                traffic?.pageViews !== null && traffic
                  ? fmt(traffic.pageViews) + ' views'
                  : live.analyticsErr || '30-day window',
            },
            {
              name: 'Visitor Intel',
              ok: live.visitorSessions30d !== null,
              val: live.visitorSessions30d !== null ? fmt(live.visitorSessions30d) + ' sess' : '—',
              sub: live.visitorErr || 'First-party D1 (30d)',
            },
            {
              name: 'Installed Apps',
              ok: live.installsLifetime !== null,
              val: live.installsLifetime !== null ? fmt(live.installsLifetime) + ' units' : '—',
              sub:
                live.installsActive30d !== null
                  ? fmt(live.installsActive30d) + ' active (30d)'
                  : live.installsErr || 'PWA telemetry',
            },
            {
              name: 'Cloudflare Worker',
              ok: live.workerOk,
              val: live.workerOk === true ? 'ONLINE' : live.workerOk === false ? 'ERROR' : 'SYNC',
              sub: live.workerErr || 'Workers AI + Analytics',
            },
            {
              name: 'Firestore DB',
              ok: live.firestore.users !== null,
              val: live.firestore.users !== null ? fmt(live.firestore.users) + ' users' : '—',
              sub:
                live.firestoreErr ||
                (live.firestore.entries !== null
                  ? fmt(live.firestore.entries) + ' entries · ' + fmt(live.firestore.subscribers ?? 0) + ' subs'
                  : 'Live counts'),
            },
          ].map((item) => (
            <div
              key={item.name}
              className="bg-[#060B10] border border-[#1B394B] rounded-sm p-3 min-w-0 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#8FB1C6] truncate">
                  {item.name}
                </span>
                <span
                  className={
                    'text-[10px] font-mono uppercase shrink-0 ' +
                    (item.ok === true
                      ? 'text-[#6BFFCA]'
                      : item.ok === false
                      ? 'text-[#FF8591]'
                      : 'text-[#FFD479]')
                  }
                >
                  [{item.ok === true ? 'LIVE' : item.ok === false ? 'OFF' : 'WAIT'}]
                </span>
              </div>
              <p className="mt-2 font-mono text-lg font-bold text-[#DDF6FF] tabular-nums break-words">
                {item.val}
              </p>
              <p className="mt-1 text-[10px] font-mono text-[#6E92A8] truncate" title={item.sub}>
                {item.sub}
              </p>
            </div>
          ))}
        </div>
        {notice && (
          <p role="status" className="mt-3 text-xs font-mono text-[#6BFFCA]">
            {notice}
          </p>
        )}
      </div>

      {/* Provider Quota Gauges */}
      <div className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#173040] pb-3">
          <h4 className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.18em] text-[#6EE7FF]">
            <Database size={15} /> Provider Quota Fuel Gauges
          </h4>
          <span className="border border-[#1E445A] bg-[#04080D] px-2.5 py-1 font-mono text-[10px] uppercase tracking-widest text-[#FFD479]">
            MANUAL LOGGING · ALERTS: {alarms.length}
          </span>
        </div>
        <p className="mt-2.5 text-xs text-[#8FB1C6]">
          Provider-wide quotas are not connected. Enter current figures from the Firebase, GitHub Pages, or Cloudflare consoles to calibrate each quota dial locally in your browser.
        </p>
        {quotaNotice && (
          <p role="status" className="mt-2.5 text-xs font-mono text-[#6BFFCA]">
            {quotaNotice}
          </p>
        )}

        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {QUOTAS.map((q) => {
            const r = readings[q.id];
            const isCurrent = isFresh(q, r, now);
            const status = usageStatus(isCurrent ? r?.value ?? null : null, q.limit);
            const consoleUrl = q.provider === 'Firebase' ? firestoreUsageUrl : q.url;
            const pctRatio = status.percent === null ? 0 : Math.min(1, status.percent / 100);
            const tone = levelTone(status.level);

            return (
              <article
                className="rounded-sm border border-[#1B394B] bg-[#060B10] p-3.5 space-y-3 flex flex-col justify-between"
                key={q.id}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <h5 className="text-xs font-mono font-semibold text-[#DDF6FF]">{q.name}</h5>
                    <span className={'text-[10px] font-mono uppercase shrink-0 ' + levelTextClass[status.level]}>
                      {r && !isCurrent ? 'STALE' : levels[status.level]}
                    </span>
                  </div>

                  <CockpitRadialGauge
                    label={`${q.provider} Limit`}
                    tag={q.unit.slice(0, 6).toUpperCase()}
                    valueText={status.percent === null ? '—' : fmt(status.percent) + '%'}
                    ratio={pctRatio}
                    tone={tone}
                    minLabel="0%"
                    maxLabel="100%"
                    sub={`${r ? fmt(r.value) : '—'} / ${fmt(q.limit)} ${q.unit}`}
                  />

                  <div
                    role="progressbar"
                    aria-label={q.name + ' usage'}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={status.percent === null ? undefined : Math.min(100, status.percent)}
                    aria-valuetext={status.percent === null ? 'Unknown' : fmt(status.percent) + ' percent'}
                  >
                    <CockpitLedBar ratio={pctRatio} segments={18} tone="vu" heightClass="h-1.5" />
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-[#142D3C]">
                  <div className="text-[10px] font-mono text-[#618296]">
                    {r ? 'Logged ' + new Date(r.capturedAt).toLocaleString() : 'No reading logged'}
                  </div>
                  <label className="block text-[10px] font-mono uppercase tracking-wider text-[#7EA3B8]">
                    Current {q.unit}
                    <input
                      aria-label={q.name + ' current usage'}
                      className={input + ' mt-1'}
                      type="number"
                      min="0"
                      max="1000000000000000"
                      step="any"
                      value={draft[q.id] ?? ''}
                      onChange={(e) => setDraft((d) => ({ ...d, [q.id]: e.target.value }))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          save(q.id);
                        }
                      }}
                    />
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <button className={button} type="button" onClick={() => save(q.id)}>
                      LOG
                    </button>
                    <button className={button} type="button" onClick={() => clear(q.id)}>
                      CLEAR
                    </button>
                    <a
                      href={consoleUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-auto flex items-center gap-1 font-mono text-[11px] text-[#FFD479] hover:underline"
                    >
                      {q.provider}
                      <ArrowUpRight size={13} />
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
        <p className="mt-3 text-[11px] font-mono text-[#618296]">
          Thresholds: 50% watch · 75% warning · 90% critical · 100% limit. Firestore resets midnight PT; Cloudflare midnight UTC.
        </p>
      </div>

      {/* Traffic & Cost Stress Simulator */}
      <div className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#173040] pb-3">
          <h4 className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.18em] text-[#6EE7FF]">
            <Calculator size={15} /> Load Stress &amp; Cost Simulator
          </h4>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={button} onClick={() => void loadLive()} disabled={busy}>
              <RefreshCw size={13} className={busy ? 'animate-spin' : ''} />
              {busy ? 'LOADING…' : 'SYNC 30D VISITS'}
            </button>
            {traffic && (
              <button
                type="button"
                className={button}
                onClick={() => setScenario((s) => ({ ...s, monthlyVisits: traffic.visits }))}
              >
                APPLY {fmt(traffic.visits)} VISITS
              </button>
            )}
            <button
              type="button"
              className={button}
              onClick={() => {
                setScenario({ ...DEFAULT_SCENARIO });
                setGrowth(1);
              }}
            >
              RESET
            </button>
          </div>
        </div>

        {!traffic && live.analyticsErr && (
          <p role="status" className="mt-2 text-xs font-mono text-[#FFD479]">
            Cloudflare visit totals unavailable ({live.analyticsErr}).
          </p>
        )}

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {fields.map(([key, name, description]) => (
            <label key={key} className="block bg-[#060B10] border border-[#183345] p-2.5 rounded-[2px]">
              <span className={label}>{name}</span>
              <input
                className={input + ' mt-1 tabular-nums'}
                type="number"
                min="0"
                max="1000000000"
                step="any"
                value={scenario[key]}
                onChange={(e) => {
                  const v = parseReading(e.target.value);
                  if (v !== null && v <= 1e9) setScenario((s) => ({ ...s, [key]: v }));
                  else if (e.target.value === '') setScenario((s) => ({ ...s, [key]: 0 }));
                }}
              />
              <span className="mt-1 block text-[10px] font-mono text-[#5F8BA3]">{description}</span>
            </label>
          ))}
        </div>

        {/* Throttle Growth Multiplier */}
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#FFD479] mr-1">
            THROTTLE MULTIPLIER:
          </span>
          {[1, 2, 5, 10].map((x) => (
            <button
              key={x}
              aria-pressed={growth === x}
              type="button"
              className={
                'min-h-[38px] px-3.5 rounded-[2px] font-mono text-xs border transition-colors cursor-pointer ' +
                (growth === x
                  ? 'border-[#2EF2A8] bg-[#2EF2A8]/20 text-[#7EFFCF]'
                  : 'border-[#1E445A] bg-[#04080D] text-[#7EA3B8] hover:text-white')
              }
              onClick={() => setGrowth(x)}
            >
              {x}× LOAD
            </button>
          ))}
        </div>

        {/* Projected Quota Dials */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {result.measured.map((m) => {
            const q = QUOTAS.find((item) => item.id === m.id)!;
            const amount = result.usage[m.id as keyof typeof result.usage];
            const pctVal = m.percent ?? 0;
            return (
              <CockpitRadialGauge
                key={m.id}
                label={q.name}
                tag={`${growth}X`}
                valueText={`${fmt(pctVal)}%`}
                ratio={Math.min(1, pctVal / 100)}
                tone={levelTone(m.level)}
                minLabel="0%"
                maxLabel="100%"
                sub={`${fmt(amount)} ${q.unit} · ${levels[m.level]}`}
              />
            );
          })}
        </div>

        {/* Digital Monthly Cost Readout */}
        <div className="mt-4 rounded-sm border border-[#1E445A] bg-[#050A0F] p-4 space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#8FB1C6]">
              Estimated Additional Monthly Cost
            </span>
            <span className="font-mono text-2xl sm:text-3xl font-bold text-[#6BFFCA] tabular-nums">
              {dollars(result.estimatedCost)}
            </span>
          </div>
          <p className="text-xs font-mono text-[#7EA3B8]">
            Firestore {dollars(result.dbCost)} · Workers plan {result.workerPaid ? '$5.00' : '$0.00'} · Extra Worker reqs{' '}
            {dollars(result.workerRequestsCost)} · Workers AI overage {dollars(result.aiCost)}
          </p>
          <p className="text-[11px] font-mono text-[#5D8094]">
            30-day projection based on illustrative pricing. No billing changes are triggered by this simulator.
          </p>
          {result.usage.bandwidth >= 100 && (
            <p role="alert" className="mt-2 flex items-center gap-2 font-mono text-xs text-[#FFD479]">
              <AlertTriangle size={15} /> GitHub Pages soft bandwidth threshold reached in this scenario.
            </p>
          )}
        </div>
      </div>

      {/* Resource Protection Protocols */}
      <div className={panel}>
        <h4 className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.18em] text-[#6BFFCA]">
          <ShieldCheck size={15} /> Active Resource Protection Protocols
        </h4>
        <ul className="mt-3 space-y-2 text-xs font-mono text-[#8FB1C6] list-disc pl-5">
          <li>Bounded chat &amp; mail queries, 3-second send cooldowns, lazy-loaded routes, and PWA caching remain active.</li>
          <li>On an explicit Firestore resource-exhausted error, this tab pauses community/DM sends for 60 seconds while keeping archive reading active.</li>
          <li>At 75% watch chat reconnect frequency; at 90% trim nonessential traffic and review authorized capacity upgrades.</li>
        </ul>
      </div>

      <div className="flex flex-wrap gap-4 font-mono text-[11px] text-[#6EE7FF]">
        <a href="https://firebase.google.com/docs/firestore/pricing" target="_blank" rel="noopener noreferrer" className="hover:underline">
          Firestore limits
        </a>
        <a href="https://firebase.google.com/docs/firestore/billing-example" target="_blank" rel="noopener noreferrer" className="hover:underline">
          Firestore pricing
        </a>
        <a href="https://developers.cloudflare.com/workers/platform/pricing/" target="_blank" rel="noopener noreferrer" className="hover:underline">
          Workers pricing
        </a>
        <a href="https://developers.cloudflare.com/workers-ai/platform/pricing/" target="_blank" rel="noopener noreferrer" className="hover:underline">
          AI pricing
        </a>
        <span className="text-[#5F8BA3]">Assumptions reviewed Dec 21, 2026</span>
      </div>
    </section>
  );
}