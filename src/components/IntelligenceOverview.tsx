import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { Activity, BarChart3, Download, RefreshCw } from 'lucide-react';
import { collection, getCountFromServer, query, Timestamp, where } from 'firebase/firestore';
import { workerApiUrl } from '../lib/assets';
import { db } from '../lib/firebase';
import { analyticsCsv } from '../lib/installIntelligence';
import type { CaseFile, CommunitySubmission, CorrectionReport, ResearchDraft } from '../types';
import { INITIAL_RESEARCH_QUEUE } from '../data/caseFiles';
import { GrowthIntelligence, loadGrowth } from './GrowthIntelligence';
import { reportRows, type GrowthData, type Visitor, type SearchReport } from '../lib/growthReport';
import {
  CockpitDigitalReadout,
  CockpitLedBar,
  CockpitRadialGauge,
  CockpitSignalBars,
  type GaugeTone,
} from './CockpitGauges';

type MemberTracker = {
  profilesTotal: number | null;
  profilesPeriod: number | null;
  profiles24h: number | null;
  dmEnrolled: number | null;
  dmTotalUsers: number | null;
  dmActivePeriod: number | null;
  dmActive24h: number | null;
  chatTotalUsers: number | null;
  chatActivePeriod: number | null;
  chatActive24h: number | null;
  newsletterSubscribers: number | null;
  communityEntriesTotal: number | null;
  communityEntriesPending: number | null;
  communityPublishedTotal: number | null;
  communityVotesTotal: number | null;
};

const emptyTracker = (): MemberTracker => ({
  profilesTotal: null,
  profilesPeriod: null,
  profiles24h: null,
  dmEnrolled: null,
  dmTotalUsers: null,
  dmActivePeriod: null,
  dmActive24h: null,
  chatTotalUsers: null,
  chatActivePeriod: null,
  chatActive24h: null,
  newsletterSubscribers: null,
  communityEntriesTotal: null,
  communityEntriesPending: null,
  communityPublishedTotal: null,
  communityVotesTotal: null,
});

type Platform = {
  name: string;
  lifetime: number;
  detected: number;
  active: number;
  returning: number;
};
type Installs = {
  lifetime: number;
  detected: number;
  active: number;
  returning: number;
  platforms: Platform[];
  platformTrend: { name: string; counts: Record<string, number> }[];
  retention: { days: number; eligible: number; returned: number }[];
};
type Analytics = {
  totals?: {
    visits?: number;
    visitsAvailable?: boolean;
    pageViews?: number;
    pageViewsAvailable?: boolean;
  };
  timeSeries?: { items?: { date?: string; datetime?: string; pageViews?: number }[] };
  updatedAt?: string;
};
type Props = {
  mode: 'command' | 'growth';
  user: User;
  cases: CaseFile[];
  tiktokVideosCount?: number;
  drafts: ResearchDraft[];
  corrections: CorrectionReport[];
  submissions: CommunitySubmission[];
  queueError: string;
  queueBusy: boolean;
  onRefreshQueues: () => void;
  onNavigate: (
    tab:
      | 'analytics'
      | 'health'
      | 'operations'
      | 'activity'
      | 'capacity'
      | 'broadcast'
      | 'communications'
      | 'tiktok'
  ) => void;
};

const num = (v: number | undefined) =>
  typeof v === 'number' && Number.isFinite(v) ? v.toLocaleString() : '—';
const pct = (n: number, d: number) => (d > 0 ? ((100 * n) / d).toFixed(1) + '%' : '—');
const change = (n: number, old: number) =>
  old > 0 ? (((n - old) * 100) / old).toFixed(1) + '%' : old === 0 && n === 0 ? '0%' : '—';

async function fetchJSON(url: string, token: string, signal: AbortSignal) {
  const response = await fetch(url, {
    headers: { Authorization: 'Bearer ' + token },
    signal,
    cache: 'no-store',
  });
  if (!response.ok) throw Error('HTTP ' + response.status);
  return response.json();
}

export const IntelligenceOverview: React.FC<Props> = ({
  mode,
  user,
  cases,
  tiktokVideosCount = 0,
  drafts,
  corrections,
  submissions,
  queueError,
  queueBusy,
  onRefreshQueues,
  onNavigate,
}) => {
  const queuesAvailable = !queueBusy && !queueError;
  const [range, setRange] = useState<'7d' | '30d' | '90d'>('30d');
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [growth, setGrowth] = useState<GrowthData | null>(null);
  const [google, setGoogle] = useState<SearchReport | null>(null);
  const [visitor, setVisitor] = useState<Visitor | null>(null);
  const [installs, setInstalls] = useState<Installs | null>(null);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [baseline, setBaseline] = useState<Visitor | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [tracker, setTracker] = useState<MemberTracker>(emptyTracker);
  const [health, setHealth] = useState<{ worker: boolean | null; monitor: string }>({
    worker: null,
    monitor: 'Unknown',
  });
  const [updated, setUpdated] = useState('');

  useEffect(() => {
    setGrowth(null);
    setGoogle(null);
    setTracker(emptyTracker());
    const ctrl = new AbortController();
    setLoading(true);
    setErrors([]);
    setVisitor(null);
    setInstalls(null);
    setAnalytics(null);
    setBaseline(null);
    setHealth({ worker: null, monitor: 'Unknown' });
    void (async () => {
      try {
        const token = await user.getIdToken();
        const jobs: [string, Promise<unknown>][] = [
          [
            'First-party visitor intelligence',
            fetchJSON(workerApiUrl('/api/visitor-intelligence/summary?range=' + range), token, ctrl.signal),
          ],
          [
            'Installed-app intelligence',
            fetchJSON(workerApiUrl('/api/installations/summary?range=' + range), token, ctrl.signal),
          ],
          [
            'Cloudflare visitor analytics',
            fetchJSON(workerApiUrl('/api/analytics?range=' + range), token, ctrl.signal),
          ],
          [
            '30-day comparison',
            range === '30d'
              ? Promise.resolve(null)
              : fetchJSON(workerApiUrl('/api/visitor-intelligence/summary?range=30d'), token, ctrl.signal),
          ],
          [
            'Worker health',
            fetch(workerApiUrl('/api/health'), { signal: ctrl.signal }).then(async (r) => {
              if (!r.ok) throw Error('HTTP ' + r.status);
              return r.json();
            }),
          ],
          [
            'Scheduled monitoring',
            fetch(
              'https://api.github.com/repos/ZillasDaVinci/Chestco-After-Dark/actions/workflows/uptime.yml/runs?per_page=1',
              { signal: ctrl.signal, headers: { Accept: 'application/vnd.github+json' } }
            ).then(async (r) => {
              if (!r.ok) throw Error('HTTP ' + r.status);
              return r.json();
            }),
          ],
        ];
        if (mode === 'growth') {
          jobs.push(['Growth data', loadGrowth(user, parseInt(range, 10))]);
          jobs.push([
            'Google Search Console',
            fetchJSON(
              workerApiUrl('/api/google/search?days=' + (range === '30d' ? 28 : parseInt(range, 10))),
              token,
              ctrl.signal
            ),
          ]);
        }
        const days = parseInt(range, 10);
        const nowMs = Date.now();
        const periodTs = Timestamp.fromMillis(nowMs - days * 86400000);
        const dayTs = Timestamp.fromMillis(nowMs - 86400000);
        const countOf = async (q: ReturnType<typeof query>) =>
          (await getCountFromServer(q)).data().count;
        const trackerPromise =
          mode === 'command'
            ? Promise.allSettled([
                countOf(query(collection(db, 'users'))),
                countOf(query(collection(db, 'users'), where('createdAt', '>=', periodTs))),
                countOf(query(collection(db, 'users'), where('createdAt', '>=', dayTs))),
                countOf(query(collection(db, 'dmDirectory'))),
                countOf(query(collection(db, 'dmRate'))),
                countOf(query(collection(db, 'dmRate'), where('lastAt', '>=', periodTs))),
                countOf(query(collection(db, 'dmRate'), where('lastAt', '>=', dayTs))),
                countOf(query(collection(db, 'chatRate'))),
                countOf(query(collection(db, 'chatRate'), where('lastAt', '>=', periodTs))),
                countOf(query(collection(db, 'chatRate'), where('lastAt', '>=', dayTs))),
                countOf(query(collection(db, 'newsletterSubscribers'))),
                countOf(query(collection(db, 'communityEntries'))),
                countOf(query(collection(db, 'communityEntries'), where('status', '==', 'Pending'))),
                countOf(query(collection(db, 'communityPublished'))),
                countOf(query(collection(db, 'communityVotes'))),
              ])
            : null;
        const [results, trackerResults] = await Promise.all([
          Promise.allSettled(jobs.map((j) => j[1])),
          trackerPromise,
        ]);
        if (ctrl.signal.aborted) return;
        const warnings: string[] = [];
        results.forEach((result, i) => {
          if (result.status === 'rejected') {
            const reason = result.reason instanceof Error ? result.reason.message : '';
            warnings.push(jobs[i][0] + (reason ? ' (' + reason + ')' : ' unavailable'));
            return;
          }
          const value = result.value as any;
          if (i === 0) {
            if (Array.isArray(value?.rows) && Array.isArray(value?.trend)) setVisitor(value);
            else warnings.push('First-party visitor data invalid');
          }
          if (i === 1) {
            if (Array.isArray(value?.platforms) && Array.isArray(value?.platformTrend))
              setInstalls(value);
            else warnings.push('Installed-app data invalid');
          }
          if (i === 2) {
            if (value?.totals) setAnalytics(value);
            else warnings.push('Cloudflare visitor data invalid');
          }
          if (i === 3) {
            const comparison =
              range === '30d' && results[0].status === 'fulfilled' ? results[0].value : value;
            if (Array.isArray((comparison as any)?.trend)) setBaseline(comparison as Visitor);
            else warnings.push('30-day comparison unavailable');
          }
          if (i === 4) setHealth((h) => ({ ...h, worker: value?.provider === 'Cloudflare Workers AI' }));
          if (i === 6) setGrowth(value);
          if (i === 7 && typeof value?.connected === 'boolean') setGoogle(value);
          if (i === 5) {
            const run = value?.workflow_runs?.[0];
            setHealth((h) => ({ ...h, monitor: run?.conclusion || run?.status || 'No runs' }));
          }
        });
        if (trackerResults) {
          const val = (idx: number) => {
            const r = trackerResults[idx];
            return r && r.status === 'fulfilled' ? r.value : null;
          };
          setTracker({
            profilesTotal: val(0),
            profilesPeriod: val(1),
            profiles24h: val(2),
            dmEnrolled: val(3),
            dmTotalUsers: val(4),
            dmActivePeriod: val(5),
            dmActive24h: val(6),
            chatTotalUsers: val(7),
            chatActivePeriod: val(8),
            chatActive24h: val(9),
            newsletterSubscribers: val(10),
            communityEntriesTotal: val(11),
            communityEntriesPending: val(12),
            communityPublishedTotal: val(13),
            communityVotesTotal: val(14),
          });
          const missed = trackerResults.filter((r) => r.status === 'rejected').length;
          if (missed > 0) warnings.push(`Live Firestore trackers (${missed} unavailable)`);
        }
        setErrors(warnings);
        setUpdated(new Date().toLocaleString());
      } catch (e) {
        if (!ctrl.signal.aborted)
          setErrors([e instanceof Error ? e.message : 'Authentication unavailable']);
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    })();
    return () => ctrl.abort();
  }, [user, range, refresh, mode]);

  const growthRows = useMemo(
    () => reportRows(growth, visitor, google, parseInt(range, 10)),
    [growth, visitor, google, range]
  );
  const sum = (event: string) =>
    visitor?.rows.filter((r) => r.event === event).reduce((n, r) => n + Number(r.count || 0), 0) || 0;
  const by = (event: string) =>
    visitor?.rows.filter((r) => r.event === event).sort((a, b) => b.count - a.count) || [];

  const recent = useMemo(() => {
    const now = new Date();
    const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const values = new Map((baseline?.trend || []).map((x) => [x.day, Number(x.count) || 0]));
    const current = Array.from({ length: 7 }, (_, i) =>
      new Date(today - i * 86400000).toISOString().slice(0, 10)
    ).reduce((n, d) => n + (values.get(d) || 0), 0);
    const prior = Array.from({ length: 7 }, (_, i) =>
      new Date(today - (i + 7) * 86400000).toISOString().slice(0, 10)
    ).reduce((n, d) => n + (values.get(d) || 0), 0);
    return { current, prior, available: !!baseline };
  }, [baseline]);

  const dailySessions = useMemo(() => {
    if (!baseline) return [];
    const now = new Date();
    const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const counts = new Map(baseline.trend.map((p) => [p.day, Math.max(0, Number(p.count) || 0)]));
    return Array.from({ length: 30 }, (_, index) => {
      const day = new Date(today - (29 - index) * 86400000).toISOString().slice(0, 10);
      return { day, count: counts.get(day) || 0 };
    });
  }, [baseline]);

  const dailyTotal = dailySessions.reduce((acc, p) => acc + p.count, 0);
  const os = (name: string) => installs?.platforms.find((p) => p.name === name);
  const openCorrections = corrections.filter((c) => c.status === 'Open').length;
  const pendingSubmissions = submissions.filter(
    (s) => s.status === 'Pending' || s.status === 'Needs Info'
  ).length;
  const sources = cases.reduce((n, c) => n + c.sources.length, 0);

  const archiveStats = useMemo(() => {
    const total = cases.length;
    const mapped = cases.filter(
      (c) => c.coordinates && Number.isFinite(c.coordinates.lat) && Number.isFinite(c.coordinates.lng)
    ).length;
    const artwork = cases.filter((c) => Boolean(c.coverImage)).length;
    const featured = cases.filter((c) => Boolean(c.featured)).length;
    const municipalities = new Set(cases.map((c) => c.municipality)).size;
    const categories = new Map<string, number>();
    for (const c of cases) categories.set(c.category, (categories.get(c.category) || 0) + 1);
    const categoryRows = [...categories.entries()].sort((a, b) => b[1] - a[1]);
    return {
      total,
      mapped,
      artwork,
      featured,
      municipalities,
      avgSources: total > 0 ? (sources / total).toFixed(1) : '—',
      categoryRows,
    };
  }, [cases, sources]);

  const names = new Map(cases.map((c) => [c.caseNumber, c.title]));

  const csv = () => {
    const rows: (string | number)[][] = [['section', 'metric', 'dimension', 'value', 'period']];
    rows.push(...growthRows);
    for (const warning of growth?.warnings ?? []) rows.push(['coverage', 'warning', 'all', warning, range]);
    if (visitor) {
      for (const r of visitor.rows) rows.push(['engagement', r.event, r.dimension, r.count, range]);
      for (const r of visitor.trend) rows.push(['daily_sessions', 'session_start', r.day, r.count, range]);
    }
    if (installs) {
      for (const p of installs.platforms) {
        rows.push(
          ['platform', 'lifetime', p.name, p.lifetime, 'lifetime'],
          ['platform', 'new', p.name, p.detected, range],
          ['platform', 'active', p.name, p.active, range],
          ['platform', 'returning', p.name, p.returning, range]
        );
      }
    }
    if (analytics?.totals?.visitsAvailable)
      rows.push(['cloudflare', 'visits', 'all', analytics.totals.visits || 0, range]);
    if (analytics?.totals?.pageViewsAvailable)
      rows.push(['cloudflare', 'page_views', 'all', analytics.totals.pageViews || 0, range]);
    const safe = rows.map((row) =>
      row.map((v) => (typeof v === 'string' && /^[\s]*[=+@\-]/.test(v) ? "'" + v : v))
    );
    const url = URL.createObjectURL(new Blob([analyticsCsv(safe)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'chestco-growth-' + range + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const command = mode === 'command';
  const cockpitPanel = 'rounded-sm border border-[#1E3B4D] bg-[#0A1016] p-4 sm:p-5';
  const cockpitBtn =
    'inline-flex min-h-[40px] items-center justify-center gap-2 rounded-[2px] bg-[#050A0F] border border-[#25546D] px-3 py-1.5 font-mono text-xs text-[#7CEBFF] hover:bg-[#34D8F8]/15 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer transition-colors';

  const metric = (label: string, value: string, detail?: string, tone: GaugeTone = 'cyan') => (
    <CockpitDigitalReadout key={label} label={label} value={value} sub={detail} tone={tone} />
  );

  const nav = (
    tab:
      | 'analytics'
      | 'health'
      | 'operations'
      | 'activity'
      | 'capacity'
      | 'broadcast'
      | 'communications'
      | 'tiktok',
    label: string
  ) => (
    <button key={tab} type="button" onClick={() => onNavigate(tab)} className={cockpitBtn}>
      {label} →
    </button>
  );

  const topCasesMax = Math.max(1, ...by('dossier_view').slice(0, 10).map((r) => r.count));

  return (
    <section
      className="space-y-5"
      aria-label={mode === 'command' ? 'Administrator Command Center' : 'Growth and Performance Reporting'}
    >
      <div className="rounded-sm border border-[#1E3B4D] bg-gradient-to-br from-[#0D1A24] via-[#091118] to-[#05090E] p-4 sm:p-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[10px] font-mono tracking-[.22em] text-[#34D8F8]">
            {command ? <Activity size={14} /> : <BarChart3 size={14} />}{' '}
            {command ? 'COMMAND DECK · OPERATIONS BRIDGE' : 'AUDIENCE TELEMETRY STATION'}
          </div>
          <h3 className="mt-1.5 font-editorial text-2xl sm:text-4xl text-[#E5F4FA]">
            {mode === 'command' ? 'Administrator Command Center' : 'Growth & Performance Reporting'}
          </h3>
          <p className="mt-1.5 max-w-2xl text-xs sm:text-sm text-[#8FB1C6]">
            Live digital cockpit telemetry from Firebase, Cloudflare, and search diagnostics.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Reporting period"
            value={range}
            onChange={(e) => setRange(e.target.value as typeof range)}
            className="min-h-[40px] rounded-[2px] border border-[#25546D] bg-[#04080D] px-3 font-mono text-xs text-[#D4ECF7]"
          >
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="90d">Last 90 days</option>
          </select>
          <button
            type="button"
            disabled={loading}
            onClick={() => setRefresh((n) => n + 1)}
            className={cockpitBtn}
          >
            <RefreshCw className="w-3 h-3" />
            REFRESH
          </button>
          {mode === 'growth' && (
            <button
              type="button"
              onClick={csv}
              disabled={loading || (!growth && !google && !visitor && !installs && !analytics)}
              className={cockpitBtn}
            >
              <Download className="w-3 h-3" />
              EXPORT CSV
            </button>
          )}
        </div>
      </div>

      {loading && (
        <p role="status" className="text-xs font-mono text-[#6EE7FF]">
          POLLING OPERATIONAL TELEMETRY…
        </p>
      )}
      {!!errors.length && (
        <div role="alert" className="border border-[#F5B942]/45 bg-[#110D06] p-3 font-mono text-xs text-[#FFD479]">
          Partial data: {errors.join(' · ')}. Unavailable metrics are shown as —, not estimated.
        </div>
      )}
      <p className="text-[11px] font-mono text-[#618296]">
        {updated ? 'LAST SYNC: ' + updated : 'STANDBY'} · UTC reporting windows.
      </p>

      {/* Primary Deck Counters */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {metric(
          'Website Visits',
          analytics?.totals?.visitsAvailable ? num(analytics.totals.visits) : '—',
          'Cloudflare, selected period',
          'cyan'
        )}
        {metric(
          'Page Views',
          analytics?.totals?.pageViewsAvailable ? num(analytics.totals.pageViews) : '—',
          'Cloudflare, selected period',
          'emerald'
        )}
        {metric(
          'Detected Sessions',
          visitor ? num(sum('session_start')) : '—',
          'First-party events',
          'amber'
        )}
        {metric(
          'TikTok Visits',
          visitor
            ? num(
                visitor.rows.find((r) => r.event === 'source' && r.dimension === 'tiktok')?.count ?? 0
              )
            : '—',
          'From @chestcoafterdark',
          'cyan'
        )}
        {metric(
          'New Installed Units',
          installs ? num(installs.detected) : '—',
          'Detected PWA installs',
          'emerald'
        )}
      </div>

      {mode === 'command' ? (
        <>
          {/* Member, DM & LIVE! Chat Tracker */}
          <div className={cockpitPanel + ' space-y-4'} aria-label="Member, DM and Chat Room Tracker">
            <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[#173040] pb-3">
              <div>
                <h4 className="text-xs font-mono uppercase tracking-[0.18em] text-[#6EE7FF]">
                  Member, DM &amp; LIVE! Chat Telemetry
                </h4>
                <p className="text-xs text-[#8FB1C6] mt-0.5">
                  Live Firestore account counts. Zero private message text or sender details are read.
                </p>
              </div>
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#6BFFCA] bg-[#04080D] border border-[#1E4A3E] px-2 py-0.5 rounded-[2px]">
                WINDOW: {parseInt(range, 10)}D
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-2.5">
                <p className="text-[10px] font-mono uppercase tracking-widest text-[#FFD479]">
                  Profiles Created
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  {metric('Total Profiles', tracker.profilesTotal !== null ? num(tracker.profilesTotal) : '—', 'All-time', 'cyan')}
                  {metric('New (' + range + ')', tracker.profilesPeriod !== null ? num(tracker.profilesPeriod) : '—', 'In window', 'emerald')}
                </div>
                <p className="text-[11px] text-[#7EA3B8] font-mono tabular-nums">
                  24H DELTA: <span className="text-[#6BFFCA]">{tracker.profiles24h !== null ? num(tracker.profiles24h) : '—'}</span>
                </p>
              </div>

              <div className="space-y-2.5">
                <p className="text-[10px] font-mono uppercase tracking-widest text-[#FFD479]">
                  Direct Messages (DM)
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  {metric('Enrolled', tracker.dmEnrolled !== null ? num(tracker.dmEnrolled) : '—', 'DM opt-ins', 'cyan')}
                  {metric('Active (' + range + ')', tracker.dmActivePeriod !== null ? num(tracker.dmActivePeriod) : '—', 'Sent DM', 'amber')}
                </div>
                <p className="text-[11px] text-[#7EA3B8] font-mono tabular-nums">
                  ALL-TIME: <span className="text-[#6EE7FF]">{tracker.dmTotalUsers !== null ? num(tracker.dmTotalUsers) : '—'}</span> · 24H:{' '}
                  <span className="text-[#6BFFCA]">{tracker.dmActive24h !== null ? num(tracker.dmActive24h) : '—'}</span>
                </p>
              </div>

              <div className="space-y-2.5">
                <p className="text-[10px] font-mono uppercase tracking-widest text-[#FFD479]">
                  LIVE! Chat Room
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  {metric('Ever Posted', tracker.chatTotalUsers !== null ? num(tracker.chatTotalUsers) : '—', 'Unique users', 'cyan')}
                  {metric('Active (' + range + ')', tracker.chatActivePeriod !== null ? num(tracker.chatActivePeriod) : '—', 'Posted', 'emerald')}
                </div>
                <p className="text-[11px] text-[#7EA3B8] font-mono tabular-nums">
                  24H ACTIVE: <span className="text-[#6BFFCA]">{tracker.chatActive24h !== null ? num(tracker.chatActive24h) : '—'}</span>
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className={cockpitPanel + ' space-y-3'}>
              <h4 className="text-xs font-mono uppercase tracking-[0.18em] text-[#6EE7FF]">
                Platform Operations Bridge
              </h4>
              <div className="grid grid-cols-2 gap-3">
                <CockpitDigitalReadout
                  label="Worker API"
                  value={health.worker === null ? 'UNVERIFIED' : health.worker ? 'ONLINE' : 'CHECK'}
                  tone={health.worker === true ? 'emerald' : 'amber'}
                />
                <CockpitDigitalReadout
                  label="Uptime Monitor"
                  value={health.monitor.toUpperCase()}
                  tone={health.monitor === 'success' ? 'emerald' : 'amber'}
                />
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                {nav('broadcast', 'Broadcast Controls')}
                {nav('health', 'Platform Health')}
                {nav('capacity', 'Capacity Management')}
              </div>
            </div>

            <div className={cockpitPanel + ' space-y-3'}>
              <h4 className="text-xs font-mono uppercase tracking-[0.18em] text-[#6EE7FF]">
                Research &amp; Editorial Queue Counters
              </h4>
              <div className="grid grid-cols-2 gap-2.5">
                {metric('Open Corrections', queuesAvailable ? num(openCorrections) : '—', undefined, openCorrections > 0 ? 'amber' : 'emerald')}
                {metric('Pending Submissions', queuesAvailable ? num(pendingSubmissions) : '—', undefined, pendingSubmissions > 0 ? 'amber' : 'emerald')}
                {metric('Saved Drafts', queuesAvailable ? num(drafts.length) : '—', undefined, 'cyan')}
                {metric('Research Leads', num(INITIAL_RESEARCH_QUEUE.length), undefined, 'cyan')}
              </div>
              {queueBusy ? (
                <p role="status" className="text-xs font-mono text-[#6EE7FF]">
                  SYNCING FIRESTORE QUEUES…
                </p>
              ) : queueError ? (
                <p role="alert" className="text-xs font-mono text-[#FFD479]">
                  {queueError}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {nav('operations', 'Open Research Operations')}
                <button type="button" disabled={queueBusy} onClick={onRefreshQueues} className={cockpitBtn}>
                  REFRESH QUEUES
                </button>
              </div>
            </div>
          </div>

          {/* Community, Newsletter & Polls Tracker */}
          <div className={cockpitPanel + ' space-y-4'} aria-label="Community, Newsletter and Poll Tracker">
            <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[#173040] pb-3">
              <div>
                <h4 className="text-xs font-mono uppercase tracking-[0.18em] text-[#6EE7FF]">
                  Community, Newsletter &amp; Polls Telemetry
                </h4>
                <p className="text-xs text-[#8FB1C6] mt-0.5">
                  Live Firestore counters for subscribers, submissions, published notices, and poll ballots.
                </p>
              </div>
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#6BFFCA]">
                ALL-TIME LIVE
              </span>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              {metric('Newsletter Subs', tracker.newsletterSubscribers !== null ? num(tracker.newsletterSubscribers) : '—', 'Verified opt-ins', 'emerald')}
              {metric('Community Items', tracker.communityEntriesTotal !== null ? num(tracker.communityEntriesTotal) : '—', 'Submitted', 'cyan')}
              {metric('Pending Review', tracker.communityEntriesPending !== null ? num(tracker.communityEntriesPending) : '—', 'Awaiting approval', 'amber')}
              {metric('Published Posts', tracker.communityPublishedTotal !== null ? num(tracker.communityPublishedTotal) : '—', 'Live feed', 'emerald')}
              {metric('Poll Ballots', tracker.communityVotesTotal !== null ? num(tracker.communityVotesTotal) : '—', 'Votes cast', 'cyan')}
            </div>
            <div className="flex flex-wrap gap-2">
              {nav('communications', 'Communications Oversight')}
              {nav('tiktok', 'TikTok & Scripts')}
            </div>
          </div>

          {/* Archive Coverage & Readiness Gauges */}
          <div className={cockpitPanel + ' space-y-4'} aria-label="Archive Coverage and Readiness Tracker">
            <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[#173040] pb-3">
              <div>
                <h4 className="text-xs font-mono uppercase tracking-[0.18em] text-[#6EE7FF]">
                  Archive Coverage &amp; Readiness Gauges
                </h4>
                <p className="text-xs text-[#8FB1C6] mt-0.5">
                  Live inventory calibration across all published Chester County dossiers.
                </p>
              </div>
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#FFD479]">
                {archiveStats.municipalities} / 73 MUNICIPALITIES
              </span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <CockpitRadialGauge
                label="Mapped Coordinates"
                tag="GPS"
                valueText={pct(archiveStats.mapped, archiveStats.total)}
                ratio={archiveStats.total > 0 ? archiveStats.mapped / archiveStats.total : 0}
                tone="emerald"
                minLabel="0%"
                maxLabel="100%"
                sub={`${archiveStats.mapped} / ${archiveStats.total} pinned`}
              />
              <CockpitRadialGauge
                label="Cover Artwork"
                tag="ART"
                valueText={pct(archiveStats.artwork, archiveStats.total)}
                ratio={archiveStats.total > 0 ? archiveStats.artwork / archiveStats.total : 0}
                tone="cyan"
                minLabel="0%"
                maxLabel="100%"
                sub={`${archiveStats.artwork} / ${archiveStats.total} illustrated`}
              />
              <CockpitRadialGauge
                label="County Coverage"
                tag="MAP"
                valueText={pct(archiveStats.municipalities, 73)}
                ratio={archiveStats.municipalities / 73}
                tone="amber"
                minLabel="0"
                maxLabel="73"
                sub={`${archiveStats.municipalities} of 73 municipalities`}
              />
              <CockpitDigitalReadout
                label="Published Dossiers"
                tag="CASE"
                value={num(archiveStats.total)}
                tone="emerald"
                sub={`${archiveStats.featured} featured · ${num(sources)} citations (${archiveStats.avgSources}/case)`}
              />
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
              {metric('Linked TikTok Clips', num(tiktokVideosCount), 'Associated episodes', 'amber')}
              {metric('Active App Units', installs ? num(installs.active) : '—', 'Selected period', 'cyan')}
              {metric('Returning App Units', installs ? num(installs.returning) : '—', 'Selected period', 'emerald')}
            </div>

            {archiveStats.categoryRows.length > 0 && (
              <div className="pt-3 space-y-2.5 border-t border-[#173040]">
                <p className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#FFD479]">
                  Category Telemetry Distribution
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5">
                  {archiveStats.categoryRows.map(([cat, count]) => (
                    <div key={cat} className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-mono gap-2">
                        <span className="text-[#D4ECF7] truncate">{cat}</span>
                        <span className="text-[#6BFFCA] shrink-0 tabular-nums">
                          {count} · {pct(count, archiveStats.total)}
                        </span>
                      </div>
                      <CockpitLedBar
                        ratio={archiveStats.total > 0 ? count / archiveStats.total : 0}
                        segments={18}
                        tone="cyan"
                        heightClass="h-1.5"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {nav('analytics', 'Detailed Visitor Intelligence')}
              {nav('activity', 'Administrator Activity Journal')}
            </div>
          </div>
        </>
      ) : (
        <>
          {!loading && (
            <GrowthIntelligence
              rows={growthRows}
              warnings={growth?.warnings ?? []}
              googleConnected={google?.connected}
            />
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {metric('Android New Installs', installs ? num(os('Android')?.detected) : '—', 'Detected units', 'emerald')}
            {metric('iOS New Installs', installs ? num(os('iOS')?.detected) : '—', 'iPadOS separate', 'cyan')}
            {metric('Returning Units', installs ? num(installs.returning) : '—', 'First seen before period', 'amber')}
            {metric('7-Day Session Delta', recent.available ? change(recent.current, recent.prior) : '—', 'Recent 7d vs prior 7d', 'cyan')}
          </div>

          <div className={cockpitPanel + ' space-y-3'}>
            <h4 className="text-xs font-mono uppercase tracking-[0.18em] text-[#6EE7FF]">
              Daily Session Signal · Last 30 UTC Days
            </h4>
            {dailySessions.length > 0 ? (
              <>
                <CockpitSignalBars
                  items={dailySessions.map((p) => ({
                    key: p.day,
                    label: p.day,
                    value: p.count,
                    title: `${p.day}: ${p.count} session${p.count === 1 ? '' : 's'}`,
                  }))}
                  tone="cyan"
                  ariaLabel={`First-party sessions over the last 30 UTC dates: ${dailyTotal} total`}
                  heightClass="h-40"
                />
                <div className="flex items-center justify-between text-[10px] font-mono text-[#5F8BA3]" aria-hidden="true">
                  {[0, 9, 19, 29].map((i) => (
                    <span key={i}>
                      {new Date(dailySessions[i].day + 'T00:00:00Z').toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        timeZone: 'UTC',
                      })}
                    </span>
                  ))}
                </div>
                <p className="text-xs font-mono text-[#8FB1C6]">
                  {dailyTotal.toLocaleString()} detected sessions across 30 UTC dates.
                </p>
              </>
            ) : (
              <p className="text-xs font-mono text-[#6E92A8]">Daily session history unavailable.</p>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className={cockpitPanel + ' space-y-3'}>
              <h4 className="text-xs font-mono uppercase tracking-[0.18em] text-[#6EE7FF]">
                Installed App Adoption
              </h4>
              {['Android', 'iOS', 'iPadOS', 'Windows', 'macOS', 'ChromeOS', 'Linux', 'Unknown'].map((name) => {
                const p = os(name);
                if (!p) return null;
                return (
                  <div
                    key={name}
                    className="text-xs font-mono flex flex-wrap justify-between gap-2 rounded-[2px] border border-[#1B394B] bg-[#060B10] p-3"
                  >
                    <span className="text-[#D4ECF7]">{name}</span>
                    <span className="text-[#6BFFCA] tabular-nums">
                      {p.detected} new · {p.active} active · {pct(p.returning, p.active)} ret
                    </span>
                  </div>
                );
              })}
              {installs?.retention?.map((r) => (
                <p key={r.days} className="text-xs font-mono text-[#8FB1C6]">
                  Day {r.days} retention:{' '}
                  <span className="text-[#FFD479]">
                    {pct(r.returned, r.eligible)} ({r.returned}/{r.eligible})
                  </span>
                </p>
              ))}
            </div>

            <div className={cockpitPanel + ' space-y-3'}>
              <h4 className="text-xs font-mono uppercase tracking-[0.18em] text-[#6EE7FF]">
                Content &amp; Engagement Counters
              </h4>
              <div className="grid grid-cols-2 gap-2.5">
                {metric('Case File Opens', visitor ? num(sum('dossier_view')) : '—', undefined, 'amber')}
                {metric('Ghost Hunt Starts', visitor ? num(sum('game_start')) : '—', undefined, 'emerald')}
                {metric('Searches w/ Results', visitor ? num(sum('search_has_results')) : '—', undefined, 'cyan')}
                {metric('Zero-Result Searches', visitor ? num(sum('search_no_results')) : '—', undefined, 'crimson')}
              </div>
            </div>
          </div>

          <div className={cockpitPanel + ' space-y-3'}>
            <h4 className="text-xs font-mono uppercase tracking-[0.18em] text-[#6EE7FF]">
              Top Case Files by Detected Opens
            </h4>
            {by('dossier_view').slice(0, 10).length ? (
              <div className="space-y-2.5">
                {by('dossier_view')
                  .slice(0, 10)
                  .map((row) => (
                    <div key={row.dimension} className="space-y-1">
                      <div className="flex justify-between text-xs font-mono gap-3">
                        <span className="text-[#D4ECF7] truncate">
                          {names.get(row.dimension) || row.dimension}
                        </span>
                        <span className="text-[#FFD479] tabular-nums shrink-0">{num(row.count)}</span>
                      </div>
                      <CockpitLedBar ratio={row.count / topCasesMax} segments={20} tone="amber" heightClass="h-1.5" />
                    </div>
                  ))}
              </div>
            ) : (
              <p className="text-xs font-mono text-[#6E92A8]">
                {visitor ? 'No detected case opens in the selected period.' : 'Case opens unavailable.'}
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
};
