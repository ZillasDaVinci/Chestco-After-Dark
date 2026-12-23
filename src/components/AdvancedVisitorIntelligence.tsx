import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { workerApiUrl } from '../lib/assets';
import { formatCountryName, formatRegionName } from '../lib/geoNames';
import { analyticsCsv, platformCSVRows } from '../lib/installIntelligence';
import type { PlatformReport } from '../lib/installIntelligence';
import type { ListenerMetric } from '../lib/ambienceGeo';
import { AmbienceAnalyticsPanel } from './AmbienceAnalyticsPanel';
import { TikTokTrafficTracker } from './TikTokTrafficTracker';
import {
  CockpitDigitalReadout,
  CockpitLedBar,
  CockpitRadialGauge,
  type GaugeTone,
} from './CockpitGauges';

type Metric = { event: string; dimension: string; count: number; total: number };
type Summary = {
  funnel?: { newBrowsers: number; converted: number };
  ambienceGeo?: ListenerMetric[];
  rows: Metric[];
  trend: { day: string; count: number }[];
  detected: number;
  since: number;
  updated: number;
};

const label = (v: string) =>
  v.replaceAll('_', ' ').replaceAll('-', ' ').replace(/^./, (c) => c.toUpperCase());
const format = (n: number) => n.toLocaleString();
const line = (v: number) => v.toFixed(1);

function Stat({
  title,
  value,
  tone = 'cyan',
  ratio,
  tag,
}: {
  title: string;
  value: string | number;
  tone?: GaugeTone;
  ratio?: number;
  tag?: string;
}) {
  return <CockpitDigitalReadout label={title} value={value} tone={tone} ratio={ratio} tag={tag} />;
}

function MetricList({
  title,
  rows,
  names,
  formatDim,
  tone = 'cyan',
}: {
  title: string;
  rows: Metric[];
  names?: Map<string, string>;
  formatDim?: (value: string) => string;
  tone?: GaugeTone;
}) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="bg-[#060B10] border border-[#1B394B] rounded-sm p-4">
      <h4 className="text-xs font-mono uppercase tracking-[0.14em] text-[#6EE7FF] mb-3 border-b border-[#142D3C] pb-2">
        {title}
      </h4>
      {rows.length === 0 ? (
        <p className="text-xs font-mono text-[#6E92A8]">No data recorded yet.</p>
      ) : (
        <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
          {rows.map((r) => (
            <div key={r.dimension} className="space-y-1">
              <div className="flex justify-between gap-3 text-xs font-mono">
                <span className="text-[#D4ECF7] break-words">
                  {names?.get(r.dimension) || (formatDim ? formatDim(r.dimension) : label(r.dimension))}
                </span>
                <span className="tabular-nums text-[#6BFFCA] shrink-0">{format(r.count)}</span>
              </div>
              <CockpitLedBar ratio={r.count / max} segments={18} tone={tone} heightClass="h-1.5" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

type AiRange = 'today' | '7d' | '30d' | '90d' | 'all';
type AiSummary = {
  range: AiRange;
  since: number;
  updated: number;
  retainedDays: number;
  counts: Record<string, number>;
};

const aiMetrics = [
  ['archivist_visitor', 'New AI browsers', 'cyan'],
  ['archivist_active_browser_day', 'Active browser-days', 'emerald'],
  ['archivist_conversation', 'Conversations', 'cyan'],
  ['archivist_question', 'Questions asked', 'amber'],
  ['archivist_response', 'Responses sent', 'emerald'],
] as const;

function ArchivistIntelligence({ user, refresh }: { user: User; refresh: number }) {
  const [range, setRange] = useState<AiRange>('7d');
  const [data, setData] = useState<AiSummary | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setData(null);
    setError('');
    void (async () => {
      try {
        const token = await user.getIdToken();
        const response = await fetch(
          workerApiUrl('/api/visitor-intelligence/summary?archivist=1&range=' + range),
          { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', signal: controller.signal }
        );
        if (!response.ok)
          throw Error(
            response.status === 403
              ? 'Administrator access is required.'
              : response.status === 429
              ? 'Refresh limit reached. Wait a minute and try again.'
              : 'AI reporting is temporarily unavailable (HTTP ' + response.status + ').'
          );
        const payload = (await response.json()) as AiSummary;
        if (
          payload.range !== range ||
          !payload.counts ||
          !aiMetrics.every(([key]) => Number.isInteger(payload.counts[key]) && payload.counts[key] >= 0)
        )
          throw Error('AI reporting is not yet active.');
        if (!controller.signal.aborted) setData(payload);
      } catch (e) {
        if (!controller.signal.aborted)
          setError(e instanceof Error ? e.message : 'AI reporting unavailable.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [user, range, refresh]);

  const maxAi = data ? Math.max(1, ...aiMetrics.map(([k]) => data.counts[k] || 0)) : 1;

  return (
    <div className="bg-[#060B10] border border-[#1B394B] rounded-sm p-4 space-y-3">
      <div className="flex flex-wrap justify-between items-center gap-2 border-b border-[#142D3C] pb-2.5">
        <h4 className="text-xs font-mono uppercase tracking-[0.16em] text-[#6EE7FF]">
          AI Archivist Telemetry Module
        </h4>
        <select
          aria-label="AI Archivist reporting period"
          value={range}
          onChange={(e) => setRange(e.target.value as AiRange)}
          className="min-h-[38px] rounded-[2px] bg-[#04080D] border border-[#244E66] font-mono text-xs text-[#D4ECF7] px-2.5"
        >
          <option value="today">Today (UTC)</option>
          <option value="7d">Last 7 days</option>
          <option value="30d">Last 30 days</option>
          <option value="90d">Last 90 days</option>
          <option value="all">All retained history</option>
        </select>
      </div>
      {loading && (
        <p role="status" className="text-xs font-mono text-[#6EE7FF]">
          POLLING AI ARCHIVIST COUNTERS…
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs font-mono text-[#FFD479]">
          {error}
        </p>
      )}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {aiMetrics.map(([key, title, tone]) => (
          <Stat
            key={key}
            title={title}
            value={data ? format(data.counts[key]) : '—'}
            tone={tone}
            ratio={data ? data.counts[key] / maxAi : undefined}
          />
        ))}
      </div>
      <p className="text-[11px] font-mono text-[#618296]">
        Aggregate browser detections and counts only; no questions, replies, transcripts, or personal identifiers enter analytics.
      </p>
      {data && (
        <p className="text-[11px] font-mono text-[#527387]">
          Retained window ~{data.retainedDays} days (UTC) · Updated {new Date(data.updated).toLocaleString()}.
        </p>
      )}
    </div>
  );
}

export function AdvancedVisitorIntelligence({
  user,
  range,
  refresh,
  cases,
  platformReport,
  onRegionsLoaded,
}: {
  user: User;
  range: string;
  refresh: number;
  cases: { caseNumber: string; title: string }[];
  platformReport?: PlatformReport | null;
  onRegionsLoaded?: (regions: Array<{ name: string; visits: number }>) => void;
}) {
  const [data, setData] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError('');
    setData(null);
    onRegionsLoaded?.([]);
    void (async () => {
      try {
        const token = await user.getIdToken();
        const resp = await fetch(
          workerApiUrl('/api/visitor-intelligence/summary?range=' + encodeURIComponent(range)),
          { headers: { Authorization: 'Bearer ' + token }, signal: ctrl.signal, cache: 'no-store' }
        );
        if (!resp.ok)
          throw Error(
            resp.status === 403
              ? 'Administrator access could not be verified (HTTP ' + resp.status + ').'
              : resp.status === 429
              ? 'Reporting refresh limit reached. Try again in a minute.'
              : 'Advanced visitor reporting is temporarily unavailable (HTTP ' + resp.status + ').'
          );
        const payload = (await resp.json()) as Summary;
        if (!Array.isArray(payload.rows) || !Array.isArray(payload.trend) || typeof payload.detected !== 'number')
          throw Error('Advanced visitor reporting is not active.');
        if (!ctrl.signal.aborted) {
          setData(payload);
          if (onRegionsLoaded) {
            const regionItems = payload.rows
              .filter((r) => r.event === 'region' && r.count > 0)
              .sort((a, b) => b.count - a.count)
              .map((r) => ({ name: r.dimension, visits: r.count }));
            onRegionsLoaded(regionItems);
          }
        }
      } catch (e) {
        if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : 'Reporting unavailable.');
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    })();
    return () => ctrl.abort();
  }, [user, range, refresh, onRegionsLoaded]);

  const rows = (event: string) => data?.rows.filter((r) => r.event === event) || [];
  const count = (event: string) => rows(event).reduce((s, r) => s + r.count, 0);
  const total = (event: string) => rows(event).reduce((s, r) => s + r.total, 0);
  const sessions = count('session_start');
  const avgSec = (event: string) => (count(event) > 0 ? total(event) / count(event) / 1000 : null);
  const caseNames = new Map(cases.map((c) => [c.caseNumber, c.title]));

  const exportCsv = () => {
    if (!data) return;
    const fields: (string | number)[][] = [
      ['range', 'event', 'dimension', 'count', 'total'],
      ...data.rows.map((r) => [range, r.event, r.dimension, r.count, r.total]),
      [range, 'detected_installations', 'all', data.detected, 0],
      ...data.trend.map((r) => [range, 'daily_sessions', r.day, r.count, 0]),
    ];
    if (platformReport?.range === range) fields.push(...platformCSVRows(platformReport));
    const blob = new Blob([analyticsCsv(fields)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'chestco-visitor-intelligence-' + range + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const podcastStarts = count('podcast_start');
  const podcastCompletes = count('podcast_complete');
  const podcastRatio = podcastStarts > 0 ? podcastCompletes / podcastStarts : 0;

  const searchTotal = count('search_has_results') + count('search_no_results');
  const searchMatchRatio = searchTotal > 0 ? count('search_has_results') / searchTotal : 0;

  const gameStarts = count('game_start');
  const gameCompletes = count('game_complete');
  const gameCompletionRatio = gameStarts > 0 ? gameCompletes / gameStarts : 0;

  const navLoadSec = avgSec('navigation_ms');
  const lcpSec = avgSec('lcp_ms');
  const engagedAvgSec = sessions > 0 ? total('engaged_seconds') / sessions : 0;

  const pageViews = count('page_view');
  const dossierViews = count('dossier_view');
  const citationClicks = count('citation_click');
  const shareClicks = count('share_click');
  const installClicks = count('install_click');
  const installAccepted = count('install_accepted');

  const pagesPerSession = sessions > 0 ? pageViews / sessions : 0;
  const dossiersPerSession = sessions > 0 ? dossierViews / sessions : 0;
  const citationRate = dossierViews > 0 ? citationClicks / dossierViews : 0;
  const shareRate = sessions > 0 ? shareClicks / sessions : 0;
  const installAcceptRate = installClicks > 0 ? installAccepted / installClicks : 0;
  const newBrowsers = data?.funnel?.newBrowsers ?? 0;
  const convertedBrowsers = data?.funnel?.converted ?? 0;
  const firstDayConversion = newBrowsers > 0 ? Math.min(1, convertedBrowsers / newBrowsers) : 0;

  const deviceRows = rows('eng_device');
  const deviceTotal = deviceRows.reduce((s, r) => s + r.count, 0);
  const mobileDeviceCount = deviceRows
    .filter((r) => r.dimension === 'phone' || r.dimension === 'tablet')
    .reduce((s, r) => s + r.count, 0);
  const mobileShare = deviceTotal > 0 ? mobileDeviceCount / deviceTotal : 0;
  const returningSessions = count('eng_returning_visitor');
  const returningRatio = sessions > 0 ? Math.min(1, returningSessions / sessions) : 0;

  return (
    <div className="space-y-6 w-full max-w-full min-w-0">
      {data && (
        <TikTokTrafficTracker
          rows={data.rows}
          totalSessions={sessions}
          range={range}
          cases={cases}
        />
      )}

      <AmbienceAnalyticsPanel
        key={user.uid + ':' + refresh}
        range={range}
        geoRows={data?.ambienceGeo}
        geoLoading={loading}
        geoError={error}
      />

      <section
        className="bg-[#0A1016] border border-[#1E3B4D] rounded-sm p-4 sm:p-5 space-y-5 min-w-0 max-w-full overflow-hidden"
        aria-label="Advanced Visitor Intelligence"
      >
        <div className="flex flex-wrap justify-between items-start gap-3 border-b border-[#173040] pb-4">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#34D8F8]">
              FIRST-PARTY TELEMETRY DECK · AVIONICS SUITE
            </div>
            <h3 className="mt-1 font-editorial text-xl sm:text-2xl text-[#E5F4FA]">
              Advanced Visitor Intelligence
            </h3>
            <p className="text-xs text-[#8FB1C6] mt-1">
              Privacy-respecting first-party telemetry across archive reading, installations, podcasts, Ghost Hunt, search, and speed.
            </p>
          </div>
          {data && (
            <button
              onClick={exportCsv}
              className="inline-flex min-h-[38px] items-center justify-center gap-2 rounded-[2px] bg-[#060D14] border border-[#25546D] px-3 py-1.5 font-mono text-xs text-[#7CEBFF] hover:bg-[#34D8F8]/15 cursor-pointer"
            >
              EXPORT CSV
            </button>
          )}
        </div>

        {loading ? (
          <p className="text-xs font-mono text-[#6EE7FF]">ACQUIRING VISITOR TELEMETRY…</p>
        ) : error ? (
          <p role="alert" className="text-xs font-mono text-[#FFD479]">
            {error}
          </p>
        ) : (
          data && (
            <div className="space-y-5">
              {/* Primary flight-deck telemetry gauges */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Stat title="Detected Sessions" value={format(sessions)} tone="cyan" tag="SYS" />
                <Stat title="Page / View Opens" value={format(pageViews)} tone="emerald" tag="NAV" />
                <Stat title="Dossier Views" value={format(dossierViews)} tone="amber" tag="CASE" />
                <CockpitRadialGauge
                  label="Engaged / Session"
                  tag="DWELL"
                  valueText={sessions ? line(engagedAvgSec) + 's' : '—'}
                  ratio={Math.min(1, engagedAvgSec / 300)}
                  tone="emerald"
                  minLabel="0s"
                  maxLabel="300s"
                  sub="Active foreground dwell"
                />
              </div>

              {/* Engagement Depth & Conversion Telemetry */}
              <div className="space-y-2.5">
                <h4 className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#6BFFCA]">
                  Engagement Depth &amp; Conversion Ratios
                </h4>
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                  <CockpitRadialGauge
                    label="First-Day Signup Rate"
                    tag="CONV"
                    valueText={newBrowsers > 0 ? line(firstDayConversion * 100) + '%' : '—'}
                    ratio={firstDayConversion}
                    tone="emerald"
                    minLabel="0%"
                    maxLabel="100%"
                    sub={`${convertedBrowsers} signups / ${newBrowsers} new browsers`}
                  />
                  <CockpitRadialGauge
                    label="Install Accept Rate"
                    tag="PWA"
                    valueText={installClicks > 0 ? line(installAcceptRate * 100) + '%' : '—'}
                    ratio={Math.min(1, installAcceptRate)}
                    tone="cyan"
                    minLabel="0%"
                    maxLabel="100%"
                    sub={`${installAccepted} accepted / ${installClicks} clicks`}
                  />
                  <CockpitRadialGauge
                    label="Citation Click Rate"
                    tag="SRC"
                    valueText={dossierViews > 0 ? line(citationRate * 100) + '%' : '—'}
                    ratio={Math.min(1, citationRate)}
                    tone="amber"
                    minLabel="0%"
                    maxLabel="100%"
                    sub={`${citationClicks} citations / ${dossierViews} dossiers`}
                  />
                  <Stat
                    title="Pages / Session"
                    value={sessions > 0 ? line(pagesPerSession) : '—'}
                    tone="cyan"
                    tag="DEPTH"
                  />
                  <Stat
                    title="Dossiers / Session"
                    value={sessions > 0 ? line(dossiersPerSession) : '—'}
                    tone="amber"
                    tag="READ"
                  />
                  <Stat
                    title="Share Rate / Session"
                    value={sessions > 0 ? line(shareRate * 100) + '%' : '—'}
                    tone="emerald"
                    tag="VIRAL"
                  />
                </div>
              </div>

              {/* App Installation Funnel */}
              <div className="space-y-2.5">
                <h4 className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#6EE7FF]">
                  App Installation Funnel Telemetry
                </h4>
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                  <Stat title="Install Button Clicks" value={count('install_click')} tone="cyan" />
                  <Stat title="Browser Prompts Shown" value={count('install_prompt')} tone="cyan" />
                  <Stat title="Prompts Accepted" value={count('install_accepted')} tone="emerald" />
                  <Stat title="Prompts Dismissed" value={count('install_dismissed')} tone="crimson" />
                  <Stat title="Manual Guide Opens" value={count('install_manual_guide')} tone="amber" />
                  <Stat title="Detected Installs" value={data.detected} tone="emerald" tag="LOCK" />
                </div>
                <p className="text-[11px] font-mono text-[#618296]">
                  Action counts, not unique people. Install detections include existing apps opened for the first time.
                </p>
              </div>

              {/* Ranked LED bar meters */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <MetricList title="Most Viewed Case Files" rows={rows('dossier_view')} names={caseNames} tone="amber" />
                <MetricList title="Popular Archive Sections" rows={rows('page_view')} tone="cyan" />
                <MetricList title="Traffic Sources" rows={rows('source')} tone="emerald" />
                <MetricList title="Campaign Categories" rows={rows('campaign')} tone="cyan" />
                <MetricList
                  title="U.S. States / Territories (Approx)"
                  rows={rows('region')}
                  formatDim={formatRegionName}
                  tone="emerald"
                />
                {rows('country').length > 0 && (
                  <MetricList
                    title="Countries (Approx)"
                    rows={rows('country')}
                    formatDim={formatCountryName}
                    tone="cyan"
                  />
                )}
                <MetricList
                  title="Sessions by Day (UTC)"
                  rows={data.trend.map((r) => ({
                    event: 'daily_sessions',
                    dimension: r.day,
                    count: r.count,
                    total: 0,
                  }))}
                  tone="amber"
                />
              </div>

              {/* Research Engagement */}
              <div className="space-y-2.5">
                <h4 className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#6EE7FF]">
                  Research Engagement Counters
                </h4>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <Stat title="Citation Clicks" value={count('citation_click')} tone="amber" />
                  <Stat title="Map Selection Clicks" value={count('map_interaction')} tone="cyan" />
                  <Stat title="Share Button Clicks" value={count('share_click')} tone="emerald" />
                  <Stat title="Search Actions" value={count('search')} tone="cyan" />
                </div>
              </div>

              {/* Site-Wide Device & Returning Visitor Telemetry */}
              <div className="space-y-2.5">
                <h4 className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#6BFFCA]">
                  Audience Return &amp; Site-Wide Device Radar
                </h4>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <CockpitRadialGauge
                    label="Returning Session Rate"
                    tag="RET"
                    valueText={sessions > 0 ? line(returningRatio * 100) + '%' : '—'}
                    ratio={returningRatio}
                    tone="emerald"
                    minLabel="0%"
                    maxLabel="100%"
                    sub={`${format(returningSessions)} returning / ${format(sessions)} sessions`}
                  />
                  <CockpitRadialGauge
                    label="Mobile + Tablet Share"
                    tag="DEV"
                    valueText={deviceTotal > 0 ? line(mobileShare * 100) + '%' : '—'}
                    ratio={mobileShare}
                    tone="cyan"
                    minLabel="0%"
                    maxLabel="100%"
                    sub={`${format(mobileDeviceCount)} mobile / ${format(deviceTotal)} sampled`}
                  />
                  <Stat title="Returning Sessions" value={format(returningSessions)} tone="emerald" tag="LOOP" />
                  <Stat title="Field Pass Exports" value={format(count('eng_field_pass_download'))} tone="amber" tag="PASS" />
                </div>
                <div className="mt-3">
                  <MetricList title="Site-Wide Sessions by Device (Approx)" rows={deviceRows} tone="cyan" />
                </div>
              </div>

              {/* Offline, Audio & Community Actions */}
              <div className="space-y-2.5">
                <h4 className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#FFD479]">
                  Offline Archive, Audio &amp; Investigator Actions
                </h4>
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
                  <Stat title="Offline Downloads" value={format(count('eng_offline_download'))} tone="cyan" tag="OFF" />
                  <Stat title="Audio Resumes" value={format(count('eng_audio_resume'))} tone="emerald" tag="PLAY" />
                  <Stat title="Continue Reading" value={format(count('eng_continue_reading'))} tone="amber" tag="READ" />
                  <Stat title="ASMR Presets Saved" value={format(count('eng_preset_save'))} tone="cyan" tag="MIX" />
                  <Stat title="ASMR Mix Shares" value={format(count('eng_mix_share'))} tone="emerald" tag="LINK" />
                  <Stat title="Case Bookmarks" value={format(count('eng_case_bookmark'))} tone="amber" tag="SAVE" />
                  <Stat title="Sighting Leads Sent" value={format(count('eng_submission_sent'))} tone="emerald" tag="LEAD" />
                  <Stat title="Dossier Corrections" value={format(count('eng_correction_sent'))} tone="amber" tag="FIX" />
                  <Stat title="Live Chat Messages" value={format(count('eng_chat_message'))} tone="cyan" tag="CHAT" />
                  <Stat title="Outbound TikTok" value={format(count('eng_tiktok_outbound'))} tone="cyan" tag="TT-OUT" />
                </div>
              </div>

              {/* Podcast & Feature Usage */}
              <div className="space-y-2.5">
                <h4 className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#6EE7FF]">
                  Podcast &amp; Feature Instruments
                </h4>
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                  <Stat title="Podcast Play Starts" value={podcastStarts} tone="cyan" />
                  <Stat title="Podcast Completions" value={podcastCompletes} tone="emerald" />
                  <CockpitRadialGauge
                    label="Completion Ratio"
                    tag="AUDIO"
                    valueText={podcastStarts ? line(100 * podcastRatio) + '%' : '—'}
                    ratio={podcastRatio}
                    tone="emerald"
                    minLabel="0%"
                    maxLabel="100%"
                    sub="Aggregate completions / starts"
                  />
                  <Stat title="Live Camera Opens" value={count('live_cameras')} tone="amber" />
                  <Stat title="Ghost Hunt Opens" value={count('investigation_game')} tone="amber" />
                </div>
              </div>

              <ArchivistIntelligence user={user} refresh={refresh} />

              {/* Ghost Hunt Game Intelligence */}
              <div className="space-y-2.5">
                <h4 className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#FFD479]">
                  Ghost Hunt · Field Radar Telemetry
                </h4>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <CockpitRadialGauge
                    label="Scan Completion"
                    tag="GAME"
                    valueText={gameStarts ? line(100 * gameCompletionRatio) + '%' : '—'}
                    ratio={gameCompletionRatio}
                    tone="emerald"
                    minLabel="0%"
                    maxLabel="100%"
                    sub={`${gameCompletes} completed / ${gameStarts} starts`}
                  />
                  <Stat title="Banner Clicks" value={count('game_banner_click')} tone="amber" />
                  <Stat title="Camera Granted" value={count('game_camera_granted')} tone="emerald" />
                  <Stat title="Camera Denied" value={count('game_camera_denied')} tone="crimson" />
                  <Stat title="Abandoned Scans" value={count('game_abandon')} tone="crimson" />
                  <Stat
                    title="Avg Completed Scan"
                    value={
                      count('game_seconds')
                        ? line(total('game_seconds') / count('game_seconds')) + ' s'
                        : '—'
                    }
                    tone="cyan"
                  />
                  <Stat title="Short Scans (<30s)" value={count('game_quick_scan')} tone="amber" />
                  <Stat title="Repeat Visits (Est)" value={count('game_return_visit')} tone="emerald" />
                </div>
                <div className="mt-3">
                  <MetricList title="Game Starts by Device (Approx)" rows={rows('game_start')} tone="amber" />
                </div>
              </div>

              {/* Archive Search Outcomes */}
              <div className="space-y-2.5">
                <h4 className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#6EE7FF]">
                  Archive Search Telemetry
                </h4>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <CockpitRadialGauge
                    label="Match Rate"
                    tag="SRCH"
                    valueText={searchTotal ? line(100 * searchMatchRatio) + '%' : '—'}
                    ratio={searchMatchRatio}
                    tone="cyan"
                    minLabel="0%"
                    maxLabel="100%"
                    sub={`${count('search_has_results')} matched / ${searchTotal} evaluated`}
                  />
                  <Stat title="Search Actions" value={count('search')} tone="cyan" />
                  <Stat title="No-Result Searches" value={count('search_no_results')} tone="crimson" />
                  <Stat title="Search-to-Case Opens" value={count('search_result_open')} tone="emerald" />
                </div>
                <div className="mt-3">
                  <MetricList
                    title="Cases Opened from Archive Search"
                    rows={rows('search_result_open')}
                    names={caseNames}
                    tone="emerald"
                  />
                </div>
              </div>

              {/* Performance Gauges */}
              <div className="space-y-2.5">
                <h4 className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#6BFFCA]">
                  Performance Latency Gauges
                </h4>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <CockpitRadialGauge
                    label="Avg Page Load"
                    tag="LOAD"
                    valueText={navLoadSec !== null ? line(navLoadSec) + 's' : '—'}
                    ratio={navLoadSec !== null ? Math.min(1, navLoadSec / 5) : 0}
                    tone={navLoadSec !== null && navLoadSec > 3 ? 'crimson' : navLoadSec !== null && navLoadSec > 1.8 ? 'amber' : 'emerald'}
                    minLabel="0s"
                    maxLabel="5s"
                    sub={`${count('navigation_ms')} load samples`}
                  />
                  <Stat title="Page Load Samples" value={count('navigation_ms')} tone="cyan" />
                  <CockpitRadialGauge
                    label="Largest Paint (LCP)"
                    tag="LCP"
                    valueText={lcpSec !== null ? line(lcpSec) + 's' : '—'}
                    ratio={lcpSec !== null ? Math.min(1, lcpSec / 4) : 0}
                    tone={lcpSec !== null && lcpSec > 2.5 ? 'crimson' : lcpSec !== null && lcpSec > 1.5 ? 'amber' : 'emerald'}
                    minLabel="0s"
                    maxLabel="4s"
                    sub={`${count('lcp_ms')} paint samples`}
                  />
                  <Stat title="Paint Samples" value={count('lcp_ms')} tone="cyan" />
                </div>
              </div>

              <p className="text-[11px] font-mono text-[#618296]">
                Session estimates use a 30-minute inactivity window per browser tab. Geo uses approximate Cloudflare state/country codes, never GPS.
              </p>
            </div>
          )
        )}
      </section>
    </div>
  );
}
