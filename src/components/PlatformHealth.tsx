import React, { useEffect, useState } from 'react';
import { apiUrl, withBase } from '../lib/assets';
import { Activity, AlertTriangle, ExternalLink, RefreshCw } from 'lucide-react';

type ProbeState = 'checking' | 'online' | 'degraded' | 'unavailable';
type Probe = { name: string; state: ProbeState; detail: string; ms?: number };
type Workflow = { name: string; status: string; conclusion: string | null; created_at: string; html_url: string; run_number: number; head_sha?: string; updated_at?: string };
const DEPLOY_RUNS = 'https://api.github.com/repos/ZillasDaVinci/Chestco-After-Dark/actions/workflows/deploy.yml/runs?per_page=5';
type BuildEvidence = {release:string;builtAt:string;publishedCases:number;sitemapPages:number;archiveWarnings:number;startupGzipBytes:number;files:number;images:number;audio:number;uncompressedBytes:number;buildGates:string};
type SessionSample = {navigationMs:number|null;transferBytes:number;observedResources:number;measuredResources:number};
function sampleSession(): SessionSample {
  const resources=performance.getEntriesByType('resource') as PerformanceResourceTiming[];
  const navigation=performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming|undefined;
  const own=resources.filter(r=>{try{return new URL(r.name).origin===location.origin;}catch{return false;}});
  const measured=own.filter(r=>r.transferSize>0);
  return {navigationMs:navigation&&navigation.loadEventEnd>0?Math.round(navigation.loadEventEnd-navigation.startTime):null,transferBytes:measured.reduce((sum,r)=>sum+r.transferSize,0)+(navigation?.transferSize||0),observedResources:own.length,measuredResources:measured.length};
}
function validBuild(value:unknown):value is BuildEvidence {
  if(!value||typeof value!=='object')return false;
  const x=value as BuildEvidence;
  return /^[a-f0-9]{40}$/.test(x.release)&&x.buildGates==='automated-build-gates-passed'&&typeof x.builtAt==='string'&&['publishedCases','sitemapPages','archiveWarnings','startupGzipBytes','files','images','audio','uncompressedBytes'].every(k=>{const v=x[k as keyof BuildEvidence];return typeof v==='number'&&Number.isFinite(v)&&v>=0;});
}
const GITHUB = 'https://api.github.com/repos/ZillasDaVinci/Chestco-After-Dark/actions/workflows/uptime.yml/runs?per_page=5';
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
  const [deployRuns,setDeployRuns]=useState<Workflow[]>([]);
  const [build,setBuild]=useState<BuildEvidence|null>(null);
  const [releaseError,setReleaseError]=useState('');
  const [session,setSession]=useState<SessionSample|null>(null);
  const [deployError,setDeployError]=useState('');
  useEffect(() => {
    const controller = new AbortController();
    let active=true;
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    setProbes(initial);
    setRunError('');setBuild(null);setReleaseError('');setDeployError('');setSession(null);setDeployRuns([]);
    setBusy(true);
    const base = new URL(withBase('app-release.json'),window.location.origin);
    const checks = [
      check('Public website', new URL(withBase('index.html'),window.location.origin).href, async r => {const html=await r.text();return /<html\b/i.test(html)&&/ChestCo\. After Dark/i.test(html);}, controller.signal),
      check('Search sitemap', new URL(withBase('sitemap.xml'),window.location.origin).href, async r => (await r.text()).includes('<urlset'), controller.signal),
      check('Podcast/audio manifest', new URL(withBase('audio/manifest.json'),window.location.origin).href, async r => {
        const data = await r.json();
        return Number.isInteger(data?.stats?.readyRecordings)&&data.stats.readyRecordings>0;
      }, controller.signal),
      check('Cloudflare Worker', apiUrl('/api/health'), async r => {
        const data = await r.json();
        return data.provider === 'Cloudflare Workers AI' && typeof data.aiConfigured === 'boolean';
      }, controller.signal),
      check('Podcast RSS',withBase('podcast/feed.xml'),async r=>{const t=await r.text();return t.includes('<rss')&&t.includes('<enclosure')&&t.includes('audio/mpeg');},controller.signal),
      check('Archive index',withBase('archive-index.json'),async r=>{const d=await r.json();return Array.isArray(d.cases)&&d.cases.length>0&&d.cases.every((x:any)=>x.title&&x.sources?.length);},controller.signal),
      check('PWA manifest',withBase('manifest.webmanifest'),async r=>{const d=await r.json();return d.display==='standalone'&&d.icons?.length>0;},controller.signal),
      check('Camera directory',withBase('feed-lab.html'),async r=>{const t=await r.text();return t.includes('Field Surveillance Station')&&t.includes('const cams');},controller.signal),
    ];
    const workflow = fetch(GITHUB, { signal: controller.signal, headers: { Accept: 'application/vnd.github+json' } })
      .then(async r => {
        if (!r.ok) throw new Error('GitHub returned HTTP ' + r.status);
        const data = await r.json();
        return (Array.isArray(data.workflow_runs) ? data.workflow_runs : []) as Workflow[];
      });
    const deployments=fetch(DEPLOY_RUNS,{signal:controller.signal,headers:{Accept:'application/vnd.github+json'}}).then(async r=>{
      if(!r.ok)throw Error('GitHub returned HTTP '+r.status);
      const d=await r.json();if(!Array.isArray(d.workflow_runs))throw Error('Invalid deployment history');return d.workflow_runs as Workflow[];
    });
    const evidence=Promise.all([fetch(base.href,{signal:controller.signal,cache:'no-store'}),fetch(withBase('operations-release.json'),{signal:controller.signal,cache:'no-store'})]).then(async ([a,b])=>{
      if(!a.ok||!b.ok)throw Error('Release evidence unavailable');
      const [current,metadata]=await Promise.all([a.json(),b.json()]);
      if(!validBuild(metadata)||current.version!==metadata.release)throw Error('Release mismatch; try again after propagation');
      return metadata;
    });
    void Promise.allSettled([...checks,workflow,deployments,evidence]).then(results=>{
      if(!active)return; // timeout still resolves the UI; only unmount cancels updates
      const count=checks.length;
      setProbes(results.slice(0,count).map((r,i):Probe=>r.status==='fulfilled'?r.value as Probe:{...initial[i],state:'unavailable',detail:'Unable to complete browser probe'}));
      const history=results[count];
      if(history.status==='fulfilled')setRuns(history.value as Workflow[]);
      else{setRuns([]);setRunError('GitHub Actions history unavailable (API rate limit or network restriction).');}
      const deploy=results[count+1];
      if(deploy.status==='fulfilled')setDeployRuns(deploy.value as Workflow[]);
      else setDeployError('Latest deployment history unavailable.');
      const report=results[count+2];
      if(report.status==='fulfilled')setBuild(report.value as BuildEvidence);
      else setReleaseError('Matching build metadata unavailable. This is not evidence of failure.');
      setSession(sampleSession());setCheckedAt(new Date().toLocaleString());setBusy(false);
    }).finally(()=>window.clearTimeout(timeout));
    return ()=>{active=false;controller.abort();window.clearTimeout(timeout);};
  }, [refresh]);

  const passed = probes.filter(p => p.state === 'online').length;
  return <section className="space-y-5" aria-label="Platform Health Monitoring">
    <div className="rounded-lg border border-[#9B8050]/30 bg-gradient-to-br from-[#25241F] via-[#17191D] to-[#101214] p-5 sm:p-7 flex flex-wrap items-start justify-between gap-4">
      <div>
        <div className="flex items-center gap-2 text-xs font-mono tracking-[.2em] text-[#C0A36A]"><Activity size={15}/> SYSTEM DIAGNOSTICS STATION</div>
        <h3 className="mt-2 font-editorial text-3xl sm:text-4xl text-[#E4D5B4]">Platform Health Monitoring</h3>
        <p className="mt-2 max-w-2xl text-sm text-white/65">Read-only checks of live public services and existing scheduled GitHub monitoring.</p>
      </div>
      <button type="button" disabled={busy} onClick={() => setRefresh(n => n + 1)}
        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#9B8050]/40 px-3 py-2 text-sm text-[#E8D9B9] hover:bg-[#9B8050]/15 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D8C7A3]">
        <RefreshCw className="w-3.5 h-3.5" />{busy ? 'Checking…' : 'Run checks'}
      </button>
    </div>
    <div className="rounded-lg border border-[#9B8050]/30 bg-[#15171B] p-4 sm:p-5 min-w-0">
      <p className="text-xs uppercase tracking-wider text-[#B7A27B]">Current browser checks</p>
      <p className="mt-1 text-2xl sm:text-3xl font-mono text-[#F0E4CC] break-words tabular-nums">{busy ? 'Checking services…' : passed + ' of '+probes.length+' endpoints verified'}</p>
      <p className="text-xs text-[#E5E5E5]/55">{checkedAt ? 'Last checked: ' + checkedAt : 'No completed check yet'}</p>
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {probes.map(p => <div key={p.name} className="rounded-lg border border-[#9B8050]/30 bg-[#15171B] p-4 sm:p-5 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-lg font-medium text-[#E4D5B4]">{p.name}</p>
          <span className={'inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-mono uppercase '+(p.state==='online'?'border-emerald-500/50 bg-emerald-950/50':p.state==='checking'?'border-[#9B8050]/35':'border-amber-500/50 bg-amber-950/50')+' '+tone(p.state)}><span className="h-2 w-2 rounded-full bg-current" aria-hidden="true"/>{p.state}</span>
        </div>
        <p className="text-xs text-[#E5E5E5]/60 mt-2">{p.detail}</p>
        {typeof p.ms === 'number' && <p className="mt-3 rounded-md border border-white/10 bg-[#101214] p-3 text-xs text-white/60"><strong className="font-mono text-lg text-[#F0E4CC]">{p.ms} ms</strong> observed browser response</p>}
      </div>)}
    </div>
    <div className="rounded-lg border border-[#9B8050]/30 bg-[#15171B] p-4 sm:p-5 space-y-3">
      <h4 className="text-xl font-editorial text-[#D8C7A3]">Automated monitoring history</h4>
      <p className="text-xs text-[#E5E5E5]/60">Scheduled checks run approximately every six hours, checking public routes, archive artwork, SEO/RSS, rotating podcast audio and citation links, and camera provider HTTP reachability. A run links to a detailed summary and downloadable report; a passing run is not continuous uptime.</p>
      {runError && <p role="alert" className="text-xs text-amber-300 flex items-center gap-2"><AlertTriangle className="w-3.5 h-3.5" />{runError}</p>}
      {runs.length ? <div className="space-y-2">{runs.map(run => <a key={run.html_url} href={run.html_url}
        target="_blank" rel="noopener noreferrer" className="rounded-md border border-white/10 bg-[#101214] p-3 flex flex-wrap items-center justify-between gap-2 text-sm hover:border-[#9B8050]/50 hover:text-[#E5E5E5] text-[#D8C7A3]">
        <span>Run #{run.run_number} · {new Date(run.created_at).toLocaleString()}</span>
        <span className={"flex gap-2 items-center font-mono rounded-full border px-3 py-1 text-xs "+(run.conclusion==="success"?"border-emerald-500/50 text-emerald-300":run.conclusion==="failure"?"border-red-500/50 text-red-300":"border-[#9B8050]/35 text-[#D8C7A3]")}>{run.conclusion || run.status}<ExternalLink className="w-3 h-3" /></span>
      </a>)}</div> : !runError && <p className="text-xs text-[#E5E5E5]/55">No monitoring runs returned.</p>}
    </div>
    <div className="rounded-lg border border-[#9B8050]/30 bg-[#15171B] p-4 sm:p-5 space-y-3">
      <h4 className="text-xl font-editorial text-[#D8C7A3]">Live release intelligence</h4>
      <p className="text-xs text-[#E5E5E5]/65">Matching public build evidence and GitHub deployment workflow results. A successful build is distinct from later browser certification.</p>
      {releaseError&&<p role="status" className="text-sm text-amber-200">{releaseError}</p>}
      {build&&<><div className="flex flex-wrap gap-2 items-center"><span className="rounded border border-emerald-500/40 px-2 py-1 text-xs text-emerald-300">Build gates passed</span><a className="font-mono text-sm text-[#D8C7A3] underline" href={'https://github.com/ZillasDaVinci/Chestco-After-Dark/commit/'+build.release} target="_blank" rel="noopener noreferrer">{build.release.slice(0,12)}</a><span className="text-xs text-white/60">Built {new Date(build.builtAt).toLocaleString()}</span></div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          {[[build.publishedCases,'Published cases'],[build.sitemapPages,'Sitemap pages'],[build.archiveWarnings,'Archive warnings'],[(build.startupGzipBytes/1000).toFixed(1)+' kB','Startup gzip'],[(build.uncompressedBytes/1e6).toFixed(1)+' MB','Build payload (uncompressed)'],[build.files,'Deployed files'],[build.images,'Image assets'],[build.audio,'MP3 assets']].map(([v,label])=><div key={label} className="rounded border border-white/10 bg-[#101214] p-3"><p className="text-xs text-white/65">{label}</p><p className="font-mono text-lg text-[#F0E4CC]">{typeof v==='number'?v.toLocaleString():v}</p></div>)}
        </div></>}
      {deployError&&<p role="status" className="text-sm text-amber-200">{deployError}</p>}
      {deployRuns.map(run=><a key={run.html_url} href={run.html_url} target="_blank" rel="noopener noreferrer" className="rounded border border-white/10 bg-[#101214] flex flex-wrap justify-between gap-2 p-3 text-sm text-[#D8C7A3]"><span>Deployment workflow #{run.run_number} · {run.head_sha?.slice(0,8)} · {new Date(run.created_at).toLocaleString()}{build&&run.head_sha===build.release?' · Current release':''}</span><span className={run.conclusion==='failure'?'text-red-300':run.conclusion==='success'?'text-emerald-300':'text-[#D8C7A3]'}>{run.conclusion||run.status} <ExternalLink className="inline w-3 h-3"/></span></a>)}
    </div>
    <div className="rounded-lg border border-[#9B8050]/30 bg-[#15171B] p-4 sm:p-5 space-y-3">
      <h4 className="text-xl font-editorial text-[#D8C7A3]">Browser performance sample</h4>
      <p className="text-xs text-white/65">Measured only in this tab. Cached resources, cross-origin privacy restrictions and resource timing buffer limits may exclude transfers; these are not site-wide bandwidth or visitor totals.</p>
      {session&&<div className="grid grid-cols-2 sm:grid-cols-3 gap-2">{[[session.navigationMs===null?'—':session.navigationMs+' ms','Navigation load'],[(session.transferBytes/1e6).toFixed(2)+' MB','Observed same-origin transfer'],[session.measuredResources+' / '+session.observedResources,'Resource entries with transfer data']].map(([v,label])=><div key={label} className="rounded border border-white/10 bg-[#101214] p-3"><p className="text-xs text-white/65">{label}</p><p className="font-mono text-lg text-[#F0E4CC]">{v}</p></div>)}</div>}
    </div>
    <div className="rounded-lg border border-[#9B8050]/30 bg-[#15171B] p-4 sm:p-5 space-y-3">
      <h4 className="text-xl font-editorial text-[#D8C7A3]">Incident review queue</h4>
      <p className="text-xs text-white/65">Recent failed workflow runs, including build or public-route failures. Open a run for the exact verification results, camera and source reachability advisories, and its report. These are workflow failures, not necessarily public outages.</p>
      {[...runs,...deployRuns].filter(r=>r.status==='completed'&&r.conclusion==='failure').sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)).map(r=><a key={r.html_url} href={r.html_url} target="_blank" rel="noopener noreferrer" className="block rounded bg-[#101214] border border-red-500/30 p-3 text-sm text-red-300">{r.name} #{r.run_number} · {new Date(r.created_at).toLocaleString()} <ExternalLink className="inline w-3 h-3"/></a>)}
      {!runError&&!deployError&&!busy&&![...runs,...deployRuns].some(r=>r.conclusion==='failure')&&<p className="text-sm text-[#D8C7A3]">No failures in the returned workflow history.</p>}
      <a className="inline-flex min-h-10 items-center gap-2 text-xs text-[#D8C7A3] underline" href="https://github.com/ZillasDaVinci/Chestco-After-Dark/actions/workflows/uptime.yml" target="_blank" rel="noopener noreferrer">Open scheduled service reports <ExternalLink size={14}/></a>
    </div>
    <p className="text-xs text-[#E5E5E5]/55">A browser-blocked request is not proof of downtime. These probes do not test Firebase authentication, AI response quality, or every page. Consult the scheduled workflow for independent monitoring.</p>
  </section>;
};
