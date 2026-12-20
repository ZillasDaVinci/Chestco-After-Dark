import React, { useEffect, useState } from 'react';
import { Activity, AlertTriangle, ExternalLink, RefreshCw } from 'lucide-react';

type ProbeState = 'checking' | 'online' | 'degraded' | 'unavailable';
type Probe = { name: string; state: ProbeState; detail: string; ms?: number };
type Workflow = { name: string; status: string; conclusion: string | null; created_at: string; html_url: string; run_number: number };
const WORKER = 'https://chestco-ai-archivist.zillaswheelsndeals.workers.dev';
const GITHUB = 'https://api.github.com/repos/ZillasDaVinci/Chestco-After-Dark/actions/workflows/uptime.yml/runs?per_page=5';
const initial: Probe[] = [
  { name: 'Public website', state: 'checking', detail: 'Awaiting browser probe' },
  { name: 'Search sitemap', state: 'checking', detail: 'Awaiting browser probe' },
  { name: 'Podcast/audio manifest', state: 'checking', detail: 'Awaiting browser probe' },
  { name: 'Cloudflare Worker', state: 'checking', detail: 'Awaiting browser probe' },
];

async function check(name: string, url: string, validate: (response: Response) => Promise<boolean>, signal: AbortSignal): Promise<Probe> {
  const started = performance.now();
  try {
    const response = await fetch(url, { cache: 'no-store', signal });
    const valid = response.ok && await validate(response);
    return { name, state: valid ? 'online' : 'degraded', ms: Math.round(performance.now() - started),
      detail: valid ? 'Response and expected content verified' : 'Unexpected response or content (HTTP ' + response.status + ')' };
  } catch (error) {
    return { name, state: 'unavailable', detail: error instanceof Error && error.name === 'AbortError'
      ? 'Request timed out or cancelled' : 'Browser could not verify this endpoint (network or CORS restriction)' };
  }
}

const tone = (state: ProbeState) => state === 'online' ? 'text-emerald-300' : state === 'checking' ? 'text-[#D8C7A3]' : 'text-amber-300';

export const PlatformHealth: React.FC = () => {
  const [refresh, setRefresh] = useState(0);
  const [probes, setProbes] = useState<Probe[]>(initial);
  const [runs, setRuns] = useState<Workflow[]>([]);
  const [runError, setRunError] = useState('');
  const [checkedAt, setCheckedAt] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    setProbes(initial);
    setRunError('');
    setBusy(true);
    const root = new URL('./', document.baseURI);
    const checks = [
      check('Public website', root.href, async r => (await r.text()).toLowerCase().includes('<html'), controller.signal),
      check('Search sitemap', new URL('sitemap.xml', root).href, async r => (await r.text()).includes('<urlset'), controller.signal),
      check('Podcast/audio manifest', new URL('audio/manifest.json', root).href, async r => {
        const data = await r.json();
        return typeof data === 'object' && data !== null;
      }, controller.signal),
      check('Cloudflare Worker', WORKER + '/api/health', async r => {
        const data = await r.json();
        return data.provider === 'Cloudflare Workers AI' && typeof data.aiConfigured === 'boolean';
      }, controller.signal),
    ];
    const workflow = fetch(GITHUB, { signal: controller.signal, headers: { Accept: 'application/vnd.github+json' } })
      .then(async r => {
        if (!r.ok) throw new Error('GitHub returned HTTP ' + r.status);
        const data = await r.json();
        return (Array.isArray(data.workflow_runs) ? data.workflow_runs : []) as Workflow[];
      });
    void Promise.allSettled([...checks, workflow]).then(results => {
      if (controller.signal.aborted) return;
      const checked: Probe[] = results.slice(0, 4).map((r, i): Probe => r.status === 'fulfilled' ? r.value as Probe : {
        ...initial[i], state: 'unavailable', detail: 'Unable to complete browser probe'
      });
      setProbes(checked);
      const history = results[4];
      if (history.status === 'fulfilled') setRuns(history.value as Workflow[]);
      else { setRuns([]); setRunError('GitHub Actions history unavailable (API rate limit or network restriction).'); }
      setCheckedAt(new Date().toLocaleString());
      setBusy(false);
    }).finally(() => window.clearTimeout(timeout));
    return () => { controller.abort(); window.clearTimeout(timeout); };
  }, [refresh]);

  const passed = probes.filter(p => p.state === 'online').length;
  return <section className="space-y-5" aria-label="Platform Health Monitoring">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 className="text-2xl font-editorial text-[#D8C7A3] flex items-center gap-2"><Activity className="w-5 h-5" />Platform Health Monitoring</h3>
        <p className="text-xs text-[#E5E5E5]/60 mt-1">Read-only checks of live public services and existing scheduled GitHub monitoring.</p>
      </div>
      <button type="button" disabled={busy} onClick={() => setRefresh(n => n + 1)}
        className="min-h-[40px] px-4 border border-[#9B8050]/40 text-[#D8C7A3] text-xs flex gap-2 items-center disabled:opacity-50">
        <RefreshCw className="w-3.5 h-3.5" />{busy ? 'Checking…' : 'Run checks'}
      </button>
    </div>
    <div className="p-4 bg-[#15171B] border border-[#9B8050]/25 rounded-sm">
      <p className="text-xs text-[#9B8050] uppercase tracking-wider">Current browser checks</p>
      <p className="text-xl font-editorial text-[#D8C7A3] mt-1">{busy ? 'Checking services…' : passed + ' of 4 endpoints verified'}</p>
      <p className="text-xs text-[#E5E5E5]/55">{checkedAt ? 'Last checked: ' + checkedAt : 'No completed check yet'}</p>
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {probes.map(p => <div key={p.name} className="p-4 bg-[#15171B] border border-[#9B8050]/25 rounded-sm">
        <div className="flex justify-between gap-2">
          <p className="text-sm text-[#E5E5E5]">{p.name}</p>
          <span className={'text-xs font-mono uppercase ' + tone(p.state)}>{p.state}</span>
        </div>
        <p className="text-xs text-[#E5E5E5]/60 mt-2">{p.detail}</p>
        {typeof p.ms === 'number' && <p className="text-xs text-[#9B8050] mt-1">{p.ms} ms observed browser response</p>}
      </div>)}
    </div>
    <div className="p-5 bg-[#15171B] border border-[#9B8050]/25 rounded-sm space-y-3">
      <h4 className="text-lg font-editorial text-[#D8C7A3]">Automated monitoring history</h4>
      <p className="text-xs text-[#E5E5E5]/60">GitHub checks the website, sitemap, audio manifest and Worker every six hours. A passing run reflects those checks at that time, not continuous availability.</p>
      {runError && <p role="alert" className="text-xs text-amber-300 flex items-center gap-2"><AlertTriangle className="w-3.5 h-3.5" />{runError}</p>}
      {runs.length ? <div className="divide-y divide-white/10">{runs.map(run => <a key={run.html_url} href={run.html_url}
        target="_blank" rel="noopener noreferrer" className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs hover:text-[#E5E5E5] text-[#D8C7A3]">
        <span>Run #{run.run_number} · {new Date(run.created_at).toLocaleString()}</span>
        <span className="flex gap-2 items-center font-mono">{run.conclusion || run.status}<ExternalLink className="w-3 h-3" /></span>
      </a>)}</div> : !runError && <p className="text-xs text-[#E5E5E5]/55">No monitoring runs returned.</p>}
    </div>
    <p className="text-xs text-[#E5E5E5]/55">A browser-blocked request is not proof of downtime. These probes do not test Firebase authentication, AI response quality, or every page. Consult the scheduled workflow for independent monitoring.</p>
  </section>;
};
