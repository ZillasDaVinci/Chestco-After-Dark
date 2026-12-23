import React, { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { workerApiUrl, withBase } from '../lib/assets';
import { Activity, AlertTriangle, ExternalLink, RefreshCw, Trash2 } from 'lucide-react';
import { CockpitDigitalReadout, CockpitLedBar, CockpitRadialGauge } from './CockpitGauges';

type ClientErrorItem = {
  id: string;
  message: string;
  source: string;
  context: string;
  route: string;
  platform: string;
  createdAt?: unknown;
};

type ProbeState = 'checking' | 'online' | 'degraded' | 'unavailable';
type Probe = { name: string; state: ProbeState; detail: string; ms?: number };
type Workflow = {
  name: string;
  status: string;
  conclusion: string | null;
  created_at: string;
  html_url: string;
  run_number: number;
  head_sha?: string;
  updated_at?: string;
};

const DEPLOY_RUNS =
  'https://api.github.com/repos/ZillasDaVinci/Chestco-After-Dark/actions/workflows/deploy.yml/runs?per_page=5';

type BuildEvidence = {
  release: string;
  builtAt: string;
  publishedCases: number;
  sitemapPages: number;
  archiveWarnings: number;
  startupGzipBytes: number;
  files: number;
  images: number;
  audio: number;
  uncompressedBytes: number;
  buildGates: string;
};

type SessionSample = {
  navigationMs: number | null;
  transferBytes: number;
  observedResources: number;
  measuredResources: number;
};

function sampleSession(): SessionSample {
  const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
  const navigation = performance.getEntriesByType('navigation')[0] as
    | PerformanceNavigationTiming
    | undefined;
  const own = resources.filter((r) => {
    try {
      return new URL(r.name).origin === location.origin;
    } catch {
      return false;
    }
  });
  const measured = own.filter((r) => r.transferSize > 0);
  return {
    navigationMs:
      navigation && navigation.loadEventEnd > 0
        ? Math.round(navigation.loadEventEnd - navigation.startTime)
        : null,
    transferBytes:
      measured.reduce((sum, r) => sum + r.transferSize, 0) + (navigation?.transferSize || 0),
    observedResources: own.length,
    measuredResources: measured.length,
  };
}

function validBuild(value: unknown): value is BuildEvidence {
  if (!value || typeof value !== 'object') return false;
  const x = value as BuildEvidence;
  return (
    /^[a-f0-9]{40}$/.test(x.release) &&
    x.buildGates === 'automated-build-gates-passed' &&
    typeof x.builtAt === 'string' &&
    [
      'publishedCases',
      'sitemapPages',
      'archiveWarnings',
      'startupGzipBytes',
      'files',
      'images',
      'audio',
      'uncompressedBytes',
    ].every((k) => {
      const v = x[k as keyof BuildEvidence];
      return typeof v === 'number' && Number.isFinite(v) && v >= 0;
    })
  );
}

const GITHUB =
  'https://api.github.com/repos/ZillasDaVinci/Chestco-After-Dark/actions/workflows/uptime.yml/runs?per_page=5';

const initial: Probe[] = [
  { name: 'Public website', state: 'checking', detail: 'Awaiting browser probe' },
  { name: 'Search sitemap', state: 'checking', detail: 'Awaiting browser probe' },
  { name: 'Podcast/audio manifest', state: 'checking', detail: 'Awaiting browser probe' },
  { name: 'Cloudflare Worker', state: 'checking', detail: 'Awaiting browser probe' },
  { name: 'Podcast RSS', state: 'checking', detail: 'Awaiting browser probe' },
  { name: 'Archive index', state: 'checking', detail: 'Awaiting browser probe' },
  { name: 'PWA manifest', state: 'checking', detail: 'Awaiting browser probe' },
  { name: 'Camera directory', state: 'checking', detail: 'Awaiting browser probe' },
];

async function check(
  name: string,
  url: string,
  validate: (response: Response) => Promise<boolean>,
  signal: AbortSignal
): Promise<Probe> {
  const started = performance.now();
  try {
    const response = await fetch(url, { cache: 'no-store', signal });
    const valid = response.ok && (await validate(response));
    return {
      name,
      state: valid ? 'online' : 'degraded',
      ms: Math.round(performance.now() - started),
      detail: valid
        ? 'Response and expected content verified'
        : 'Unexpected response or content (HTTP ' + response.status + ')',
    };
  } catch (error) {
    return {
      name,
      state: 'unavailable',
      detail:
        error instanceof Error && error.name === 'AbortError'
          ? 'Request timed out or cancelled'
          : 'Browser could not verify this endpoint (network or CORS restriction)',
    };
  }
}

const toneClass = (state: ProbeState) =>
  state === 'online'
    ? 'text-[#6BFFCA]'
    : state === 'checking'
    ? 'text-[#6EE7FF]'
    : state === 'degraded'
    ? 'text-[#FFD479]'
    : 'text-[#FF8591]';

export const PlatformHealth: React.FC = () => {
  const [refresh, setRefresh] = useState(0);
  const [probes, setProbes] = useState<Probe[]>(initial);
  const [runs, setRuns] = useState<Workflow[]>([]);
  const [runError, setRunError] = useState('');
  const [checkedAt, setCheckedAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [deployRuns, setDeployRuns] = useState<Workflow[]>([]);
  const [build, setBuild] = useState<BuildEvidence | null>(null);
  const [releaseError, setReleaseError] = useState('');
  const [session, setSession] = useState<SessionSample | null>(null);
  const [deployError, setDeployError] = useState('');
  const [clientErrors, setClientErrors] = useState<ClientErrorItem[]>([]);

  useEffect(() => {
    let alive = true;
    void getDocs(query(collection(db, 'clientErrors'), orderBy('createdAt', 'desc'), limit(25)))
      .then((snap) => {
        if (!alive) return;
        setClientErrors(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ClientErrorItem, 'id'>),
          })),
        );
      })
      .catch(() => {
        if (alive) setClientErrors([]);
      });
    return () => {
      alive = false;
    };
  }, [refresh]);

  const dismissClientError = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'clientErrors', id));
      setClientErrors((prev) => prev.filter((e) => e.id !== id));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    setProbes(initial);
    setRunError('');
    setBuild(null);
    setReleaseError('');
    setDeployError('');
    setSession(null);
    setDeployRuns([]);
    setBusy(true);
    const base = new URL(withBase('app-release.json'), window.location.origin);
    const checks = [
      check(
        'Public website',
        new URL(withBase('index.html'), window.location.origin).href,
        async (r) => {
          const html = await r.text();
          return /<html\b/i.test(html) && /ChestCo\. After Dark/i.test(html);
        },
        controller.signal
      ),
      check(
        'Search sitemap',
        new URL(withBase('sitemap.xml'), window.location.origin).href,
        async (r) => (await r.text()).includes('<urlset'),
        controller.signal
      ),
      check(
        'Podcast/audio manifest',
        new URL(withBase('audio/manifest.json'), window.location.origin).href,
        async (r) => {
          const data = await r.json();
          return Number.isInteger(data?.stats?.readyRecordings) && data.stats.readyRecordings > 0;
        },
        controller.signal
      ),
      check(
        'Cloudflare Worker',
        workerApiUrl('/api/health'),
        async (r) => {
          const data = await r.json();
          return data.provider === 'Cloudflare Workers AI' && typeof data.aiConfigured === 'boolean';
        },
        controller.signal
      ),
      check(
        'Podcast RSS',
        withBase('podcast/feed.xml'),
        async (r) => {
          const t = await r.text();
          return t.includes('<rss') && t.includes('<enclosure') && t.includes('audio/mpeg');
        },
        controller.signal
      ),
      check(
        'Archive index',
        withBase('archive-index.json'),
        async (r) => {
          const d = await r.json();
          return (
            Array.isArray(d.cases) &&
            d.cases.length > 0 &&
            d.cases.every((x: any) => x.title && x.sources?.length)
          );
        },
        controller.signal
      ),
      check(
        'PWA manifest',
        withBase('manifest.webmanifest'),
        async (r) => {
          const d = await r.json();
          return d.display === 'standalone' && d.icons?.length > 0;
        },
        controller.signal
      ),
      check(
        'Camera directory',
        withBase('feed-lab.html'),
        async (r) => {
          const t = await r.text();
          return t.includes('Field Surveillance Station') && t.includes('const cams');
        },
        controller.signal
      ),
    ];
    const workflow = fetch(GITHUB, {
      signal: controller.signal,
      headers: { Accept: 'application/vnd.github+json' },
    }).then(async (r) => {
      if (!r.ok) throw new Error('GitHub returned HTTP ' + r.status);
      const data = await r.json();
      return (Array.isArray(data.workflow_runs) ? data.workflow_runs : []) as Workflow[];
    });
    const deployments = fetch(DEPLOY_RUNS, {
      signal: controller.signal,
      headers: { Accept: 'application/vnd.github+json' },
    }).then(async (r) => {
      if (!r.ok) throw Error('GitHub returned HTTP ' + r.status);
      const d = await r.json();
      if (!Array.isArray(d.workflow_runs)) throw Error('Invalid deployment history');
      return d.workflow_runs as Workflow[];
    });
    const evidence = Promise.all([
      fetch(base.href, { signal: controller.signal, cache: 'no-store' }),
      fetch(withBase('operations-release.json'), { signal: controller.signal, cache: 'no-store' }),
    ]).then(async ([a, b]) => {
      if (!a.ok || !b.ok) throw Error('Release evidence unavailable');
      const [current, metadata] = await Promise.all([a.json(), b.json()]);
      if (!validBuild(metadata) || current.version !== metadata.release)
        throw Error('Release mismatch; try again after propagation');
      return metadata;
    });

    void Promise.allSettled([...checks, workflow, deployments, evidence])
      .then((results) => {
        if(!active)return;
        const count = checks.length;
        setProbes(
          results.slice(0, count).map((r, i): Probe =>
            r.status === 'fulfilled'
              ? (r.value as Probe)
              : { ...initial[i], state: 'unavailable', detail: 'Unable to complete browser probe' }
          )
        );
        const history = results[count];
        if (history.status === 'fulfilled') setRuns(history.value as Workflow[]);
        else {
          setRuns([]);
          setRunError('GitHub Actions history unavailable (API rate limit or network restriction).');
        }
        const deploy = results[count + 1];
        if (deploy.status === 'fulfilled') setDeployRuns(deploy.value as Workflow[]);
        else setDeployError('Latest deployment history unavailable.');
        const report = results[count + 2];
        if (report.status === 'fulfilled') setBuild(report.value as BuildEvidence);
        else setReleaseError('Matching build metadata unavailable. This is not evidence of failure.');
        setSession(sampleSession());
        setCheckedAt(new Date().toLocaleString());
        setBusy(false);
      })
      .finally(() => window.clearTimeout(timeout));

    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [refresh]);

  const passed = probes.filter((p) => p.state === 'online').length;
  const healthRatio = probes.length > 0 ? passed / probes.length : 0;
  const avgLatency = (() => {
    const measured = probes.filter((p) => typeof p.ms === 'number');
    if (!measured.length) return null;
    return Math.round(measured.reduce((s, p) => s + (p.ms || 0), 0) / measured.length);
  })();

  return (
    <section className="space-y-5" aria-label="Platform Health Monitoring">
      <div className="rounded-sm border border-[#1E3B4D] bg-gradient-to-br from-[#0D1A24] via-[#091118] to-[#05090E] p-5 sm:p-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[10px] font-mono tracking-[.22em] text-[#34D8F8]">
            <Activity size={14} /> SYSTEM DIAGNOSTICS CONSOLE
          </div>
          <h3 className="mt-1.5 font-editorial text-2xl sm:text-3xl text-[#E5F4FA]">
            Platform Health Monitoring
          </h3>
          <p className="mt-1.5 max-w-2xl text-xs sm:text-sm text-[#8FB1C6]">
            Live probe telemetry across public endpoints, Cloudflare Worker API, audio feeds, and automated monitoring runs.
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => setRefresh((n) => n + 1)}
          className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-[2px] bg-[#04080D] border border-[#25546D] px-3.5 py-2 font-mono text-xs text-[#7CEBFF] hover:bg-[#34D8F8]/15 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          {busy ? 'SCANNING…' : 'RUN DIAGNOSTICS'}
        </button>
      </div>

      {/* Top Cockpit Health Gauges */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <CockpitRadialGauge
          label="Systems Nominal"
          tag="HLTH"
          valueText={busy ? 'SCAN' : `${Math.round(healthRatio * 100)}%`}
          ratio={busy ? 0.5 : healthRatio}
          tone={healthRatio === 1 ? 'emerald' : healthRatio >= 0.7 ? 'amber' : 'crimson'}
          minLabel="0%"
          maxLabel="100%"
          sub={busy ? 'Probing endpoints…' : `${passed} of ${probes.length} endpoints verified`}
        />
        <CockpitRadialGauge
          label="Mean Probe Latency"
          tag="PING"
          valueText={avgLatency !== null ? `${avgLatency}ms` : '—'}
          ratio={avgLatency !== null ? Math.min(1, avgLatency / 1000) : 0}
          tone={avgLatency !== null && avgLatency > 600 ? 'crimson' : avgLatency !== null && avgLatency > 300 ? 'amber' : 'cyan'}
          minLabel="0ms"
          maxLabel="1000ms"
          sub={checkedAt ? `Checked ${checkedAt}` : 'Awaiting scan'}
        />
        <CockpitRadialGauge
          label="Browser performance sample"
          tag="NAV"
          valueText={session?.navigationMs !== null && session ? `${session.navigationMs}ms` : '—'}
          ratio={session?.navigationMs ? Math.min(1, session.navigationMs / 3000) : 0}
          tone="emerald"
          minLabel="0ms"
          maxLabel="3000ms"
          sub={
            session
              ? `${(session.transferBytes / 1e6).toFixed(2)} MB · ${session.measuredResources}/${session.observedResources} resources`
              : 'Measuring tab performance'
          }
        />
      </div>

      {/* Individual Subsystem Probes */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {probes.map((p) => (
          <div
            key={p.name}
            className="rounded-sm border border-[#1B394B] bg-[#060B10] p-3.5 min-w-0 flex flex-col justify-between gap-2"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-mono font-semibold text-[#DDF6FF]">{p.name}</p>
              <span className={'text-[10px] font-mono uppercase tracking-wider shrink-0 ' + toneClass(p.state)}>
                [{p.state}]
              </span>
            </div>
            <p className="text-[11px] font-mono text-[#7EA3B8]">{p.detail}</p>
            {typeof p.ms === 'number' && (
              <div className="space-y-1 pt-1 border-t border-[#142D3C]">
                <div className="flex justify-between text-[10px] font-mono text-[#8FB1C6] tabular-nums">
                  <span>RESPONSE</span>
                  <span className="text-[#6EE7FF]">{p.ms} ms</span>
                </div>
                <CockpitLedBar
                  ratio={Math.min(1, p.ms / 800)}
                  segments={12}
                  tone={p.ms > 500 ? 'amber' : 'emerald'}
                  heightClass="h-1"
                />
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Automated Monitoring History */}
      <div className="rounded-sm border border-[#1E3B4D] bg-[#0A1016] p-4 sm:p-5 space-y-3">
        <h4 className="text-xs font-mono uppercase tracking-[0.16em] text-[#6EE7FF]">
          Automated Monitoring History
        </h4>
        <p className="text-xs text-[#8FB1C6]">
          Scheduled checks run every 6 hours verifying public routes, artwork, SEO/RSS, podcast audio, and camera availability.
        </p>
        {runError && (
          <p role="alert" className="text-xs font-mono text-[#FFD479] flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5" />
            {runError}
          </p>
        )}
        {runs.length ? (
          <div className="divide-y divide-[#142D3C]">
            {runs.map((run) => (
              <a
                key={run.html_url}
                href={run.html_url}
                target="_blank"
                rel="noopener noreferrer"
                className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-mono hover:text-white text-[#C8E9F7]"
              >
                <span className="tabular-nums">
                  Run #{run.run_number} · {new Date(run.created_at).toLocaleString()}
                </span>
                <span
                  className={
                    'flex gap-1.5 items-center uppercase tracking-wider ' +
                    (run.conclusion === 'success'
                      ? 'text-[#6BFFCA]'
                      : run.conclusion === 'failure'
                      ? 'text-[#FF8591]'
                      : 'text-[#FFD479]')
                  }
                >
                  {run.conclusion || run.status}
                  <ExternalLink className="w-3 h-3" />
                </span>
              </a>
            ))}
          </div>
        ) : (
          !runError && <p className="text-xs font-mono text-[#6E92A8]">No monitoring runs returned.</p>
        )}
      </div>

      {/* Live Release Intelligence */}
      <div className="rounded-sm border border-[#1E3B4D] bg-[#0A1016] p-4 sm:p-5 space-y-3">
        <h4 className="text-xs font-mono uppercase tracking-[0.16em] text-[#6EE7FF]">
          Live release intelligence
        </h4>
        {releaseError && (
          <p role="status" className="text-xs font-mono text-[#FFD479]">
            {releaseError}
          </p>
        )}
        {build && (
          <>
            <div className="flex flex-wrap gap-2 items-center font-mono text-xs">
              <span className="rounded-[2px] border border-[#2EF2A8]/50 bg-[#040A08] px-2 py-0.5 text-[#6BFFCA]">
                BUILD GATES PASSED
              </span>
              <a
                className="text-[#6EE7FF] underline"
                href={'https://github.com/ZillasDaVinci/Chestco-After-Dark/commit/' + build.release}
                target="_blank"
                rel="noopener noreferrer"
              >
                {build.release.slice(0, 12)}
              </a>
              <span className="text-[#7EA3B8]">Built {new Date(build.builtAt).toLocaleString()}</span>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              {(
                [
                  [build.publishedCases, 'Published Cases', 'emerald'],
                  [build.sitemapPages, 'Sitemap Pages', 'cyan'],
                  [build.archiveWarnings, 'Archive Warnings', build.archiveWarnings > 0 ? 'crimson' : 'emerald'],
                  [(build.startupGzipBytes / 1000).toFixed(1) + ' kB', 'Startup Gzip', 'cyan'],
                  [(build.uncompressedBytes / 1e6).toFixed(1) + ' MB', 'Build Payload', 'amber'],
                  [build.files, 'Deployed Files', 'cyan'],
                  [build.images, 'Image Assets', 'cyan'],
                  [build.audio, 'MP3 Assets', 'amber'],
                ] as const
              ).map(([v, label, tone]) => (
                <CockpitDigitalReadout key={label} label={label} value={v} tone={tone} />
              ))}
            </div>
          </>
        )}
        {deployError && (
          <p role="status" className="text-xs font-mono text-[#FFD479]">
            {deployError}
          </p>
        )}
        {deployRuns.map((run) => (
          <a
            key={run.html_url}
            href={run.html_url}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-[2px] border border-[#1B394B] bg-[#060B10] flex flex-wrap justify-between gap-2 p-3 font-mono text-xs text-[#C8E9F7]"
          >
            <span>
              Deploy #{run.run_number} · {run.head_sha?.slice(0, 8)} ·{' '}
              {new Date(run.created_at).toLocaleString()}
              {build && run.head_sha === build.release ? ' · CURRENT' : ''}
            </span>
            <span
              className={
                run.conclusion === 'failure'
                  ? 'text-[#FF8591]'
                  : run.conclusion === 'success'
                  ? 'text-[#6BFFCA]'
                  : 'text-[#FFD479]'
              }
            >
              {run.conclusion || run.status} <ExternalLink className="inline w-3 h-3" />
            </span>
          </a>
        ))}
      </div>

      {/* Incident Review Queue */}
      <div className="rounded-sm border border-[#1E3B4D] bg-[#0A1016] p-4 sm:p-5 space-y-3">
        <h4 className="text-xs font-mono uppercase tracking-[0.16em] text-[#FF8591]">
          Incident review queue
        </h4>
        {[...runs, ...deployRuns]
          .filter((r) => r.status === 'completed' && r.conclusion === 'failure')
          .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
          .map((r) => (
            <a
              key={r.html_url}
              href={r.html_url}
              target="_blank"
              rel="noopener noreferrer"
              className="block rounded-[2px] bg-[#12080A] border border-[#FF5263]/45 p-3 font-mono text-xs text-[#FF8591]"
            >
              {r.name} #{r.run_number} · {new Date(r.created_at).toLocaleString()}{' '}
              <ExternalLink className="inline w-3 h-3" />
            </a>
          ))}
        {!runError &&
          !deployError &&
          !busy &&
          ![...runs, ...deployRuns].some((r) => r.conclusion === 'failure') && (
            <p className="text-xs font-mono text-[#6BFFCA]">
              ALL CLEAR — NO FAILURES IN RETURNED WORKFLOW HISTORY.
            </p>
          )}
        <a
          className="inline-flex min-h-10 items-center gap-2 font-mono text-xs text-[#6EE7FF] underline"
          href="https://github.com/ZillasDaVinci/Chestco-After-Dark/actions/workflows/uptime.yml"
          target="_blank"
          rel="noopener noreferrer"
        >
          Open scheduled service reports <ExternalLink size={13} />
        </a>
      </div>

      {/* Live Client Runtime Error Telemetry (Zero-PII) */}
      <div className="rounded-sm border border-[#1E3B4D] bg-[#0A1016] p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-mono uppercase tracking-[0.16em] text-[#6EE7FF]">
            Browser &amp; iOS Runtime Crash Telemetry ({clientErrors.length})
          </h4>
          <span className="text-[10px] font-mono text-[#7C9BB0]">Zero-PII · Auto-captured</span>
        </div>
        {clientErrors.length === 0 ? (
          <p className="text-xs font-mono text-[#6BFFCA]">
            NO CLIENT RUNTIME ERRORS RECORDED — iOS &amp; DESKTOP SESSIONS CLEAN.
          </p>
        ) : (
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {clientErrors.map((err) => (
              <div
                key={err.id}
                className="rounded-[2px] border border-[#FF5263]/35 bg-[#12080A] p-3 flex items-start justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-[#FFD479]">
                    <span className="uppercase px-1.5 py-0.5 rounded bg-[#1B1208] border border-[#FFD479]/35">
                      {err.platform}
                    </span>
                    <span>{err.source}</span>
                    <span className="text-[#8FB1C6]">{err.route}</span>
                    {err.context && <span className="text-[#7C9BB0]">{err.context}</span>}
                  </div>
                  <p className="text-xs font-mono text-[#FFADB6] break-words">{err.message}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void dismissClientError(err.id)}
                  className="p-1.5 text-[#8FB1C6] hover:text-[#FF8591] cursor-pointer shrink-0"
                  title="Clear resolved error"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
