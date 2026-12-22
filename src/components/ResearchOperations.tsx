import React, { useMemo, useState } from 'react';
import { AlertTriangle, ClipboardList, Download, RefreshCw } from 'lucide-react';
import { INITIAL_RESEARCH_QUEUE } from '../data/caseFiles';
import type { CaseFile, CommunitySubmission, CorrectionReport, ResearchDraft } from '../types';
import {
  CockpitDigitalReadout,
  CockpitLedBar,
  CockpitRadialGauge,
} from './CockpitGauges';

type Review = {
  number: string;
  title: string;
  municipality: string;
  issues: string[];
  severity: number;
};

type Props = {
  cases: CaseFile[];
  drafts: ResearchDraft[];
  corrections: CorrectionReport[];
  submissions: CommunitySubmission[];
  queueError: string;
  queueBusy: boolean;
  onRefresh: () => void;
};

const dateDays = (date: string) => {
  const ms = Date.parse(date);
  return Number.isFinite(ms) ? Math.floor((Date.now() - ms) / 86400000) : null;
};

const safeCsv = (value: string | number) => {
  const raw = String(value);
  const sanitized = /^[\s]*[=+@\-]/.test(raw) ? "'" + raw : raw;
  return '"' + sanitized.replace(/"/g, '""') + '"';
};

export const ResearchOperations: React.FC<Props> = ({
  cases,
  drafts,
  corrections,
  submissions,
  queueError,
  queueBusy,
  onRefresh,
}) => {
  const [showAll, setShowAll] = useState(false);
  const queuesAvailable = !queueBusy && !queueError;

  const inventory = useMemo(() => {
    let linkless = 0;
    let missingAttribution = 0;
    let stale = 0;
    let noSources = 0;
    let pendingMedia = 0;

    const reviews: Review[] = cases
      .map((c) => {
        const issues: string[] = [];
        if (!c.sources.length) {
          noSources++;
          issues.push('No archival sources attached');
        }
        const offline = c.sources.filter((s) => !s.url?.trim() && !s.archiveId?.trim()).length;
        if (offline) {
          linkless += offline;
          issues.push(offline + ' source(s) lack a URL or archive reference');
        }
        const attribution = c.sources.filter(
          (s) => !s.publisher?.trim() || !s.claimsSupported?.trim()
        ).length;
        if (attribution) {
          missingAttribution += attribution;
          issues.push(attribution + ' source(s) need publisher/claim attribution');
        }
        const age = dateDays(c.dateLastReviewed);
        if (age === null || age > 180) {
          stale++;
          issues.push(
            age === null
              ? 'Missing or invalid last-review date'
              : 'Last reviewed ' + age + ' days ago'
          );
        }
        const media = c.media.filter((m) => m.licensingStatus === 'Pending Archival Acquisition').length;
        if (media) {
          pendingMedia += media;
          issues.push(media + ' media item(s) awaiting acquisition');
        }
        if (c.classifications.includes('Research Pending') || c.workflowStage !== 'Published') {
          issues.push('Publication/research classification requires editorial review');
        }
        return {
          number: c.caseNumber,
          title: c.title,
          municipality: c.municipality,
          issues,
          severity: issues.length + (c.sources.length === 0 ? 3 : 0) + attribution * 2,
        };
      })
      .filter((c) => c.issues.length)
      .sort((a, b) => b.severity - a.severity || a.number.localeCompare(b.number));

    return { reviews, linkless, missingAttribution, stale, noSources, pendingMedia };
  }, [cases]);

  const openCorrections = corrections.filter((c) => c.status === 'Open');
  const pendingSubmissions = submissions.filter(
    (s) => s.status === 'Pending' || s.status === 'Needs Info'
  );
  const flaggedDrafts = drafts.filter((d) => (d.flags?.length || d.flagsCount || 0) > 0);
  const stageCounts = ['Discovered', 'Researching', 'Source Review', 'Editorial Review'].map(
    (stage) => ({
      stage,
      saved: drafts.filter((d) => d.stage === stage).length,
      seeded: INITIAL_RESEARCH_QUEUE.filter((q) => q.status === stage).length,
    })
  );
  const maxStageTotal = Math.max(
    1,
    ...stageCounts.map((s) => (queuesAvailable ? s.saved + s.seeded : s.seeded))
  );

  const download = () => {
    const headers = ['Case number', 'Title', 'Municipality', 'Review issues'];
    const rows = inventory.reviews.map((c) => [
      c.number,
      c.title,
      c.municipality,
      c.issues.join('; '),
    ]);
    const csv = [headers, ...rows].map((row) => row.map(safeCsv).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'chestco-research-review-' + new Date().toISOString().slice(0, 10) + '.csv';
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const totalCases = Math.max(1, cases.length);
  const cleanRatio = Math.max(0, (cases.length - inventory.reviews.length) / totalCases);
  const freshRatio = Math.max(0, (cases.length - inventory.stale) / totalCases);
  const sourcedRatio = Math.max(0, (cases.length - inventory.noSources) / totalCases);

  const cockpitBtn =
    'inline-flex min-h-[38px] items-center justify-center gap-2 rounded-[2px] bg-[#050A0F] border border-[#25546D] px-3 py-1.5 font-mono text-xs text-[#7CEBFF] hover:bg-[#34D8F8]/15 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer transition-colors';

  return (
    <section className="space-y-5 text-[#E5F4FA]" aria-label="Archive Research Operations Intelligence">
      {/* Header Console */}
      <div className="rounded-sm border border-[#1E3B4D] bg-gradient-to-br from-[#0D1A24] via-[#091118] to-[#05090E] p-5 sm:p-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[10px] font-mono tracking-[.22em] text-[#34D8F8]">
            <ClipboardList size={14} /> ARCHIVE RESEARCH OPERATIONS BRIDGE
          </div>
          <h3 className="mt-1.5 font-editorial text-2xl sm:text-4xl text-[#E5F4FA]">
            Archive Research Operations
          </h3>
          <p className="mt-1.5 max-w-2xl text-xs sm:text-sm text-[#8FB1C6]">
            Operational quality diagnostics across published dossiers, research drafts, reader corrections, and sighting queues.
          </p>
        </div>
        <button type="button" disabled={queueBusy} onClick={onRefresh} className={cockpitBtn}>
          <RefreshCw className={`w-3.5 h-3.5 ${queueBusy ? 'animate-spin' : ''}`} />
          {queueBusy ? 'SYNCING…' : 'REFRESH QUEUES'}
        </button>
      </div>

      {queueBusy && (
        <p role="status" className="text-xs font-mono text-[#6EE7FF]">
          POLLING FIRESTORE RESEARCH QUEUES…
        </p>
      )}
      {queueError && (
        <div
          role="alert"
          className="p-3 rounded-sm bg-[#161006] border border-[#F5B942]/45 text-[#FFD479] font-mono text-xs flex gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {queueError} Firestore counts are unavailable, not zero.
        </div>
      )}

      {/* Row 1: Primary Archive Readiness Radial Gauges */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <CockpitRadialGauge
          label="Clean Dossiers"
          tag="QUAL"
          valueText={`${Math.round(cleanRatio * 100)}%`}
          ratio={cleanRatio}
          tone={cleanRatio >= 0.85 ? 'emerald' : cleanRatio >= 0.6 ? 'amber' : 'crimson'}
          minLabel="0%"
          maxLabel="100%"
          sub={`${cases.length - inventory.reviews.length} of ${cases.length} zero-flag`}
        />
        <CockpitRadialGauge
          label="Review Freshness"
          tag="180D"
          valueText={`${Math.round(freshRatio * 100)}%`}
          ratio={freshRatio}
          tone={freshRatio >= 0.85 ? 'emerald' : 'amber'}
          minLabel="0%"
          maxLabel="100%"
          sub={`${inventory.stale} older than 180d`}
        />
        <CockpitRadialGauge
          label="Source Coverage"
          tag="CITE"
          valueText={`${Math.round(sourcedRatio * 100)}%`}
          ratio={sourcedRatio}
          tone={sourcedRatio === 1 ? 'emerald' : 'cyan'}
          minLabel="0%"
          maxLabel="100%"
          sub={`${inventory.linkless} unlinked · ${inventory.missingAttribution} attribution`}
        />
        <CockpitDigitalReadout
          label="Published Dossiers"
          tag="ARCH"
          value={cases.length}
          tone="cyan"
          sub={`${inventory.reviews.length} flagged for review`}
        />
      </div>

      {/* Row 2: Queue & Metadata Digital Counters */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <CockpitDigitalReadout
          label="Research Backlog"
          tag="PIPE"
          value={queuesAvailable ? drafts.length + INITIAL_RESEARCH_QUEUE.length : '—'}
          tone="cyan"
          sub="Saved drafts + curated leads"
        />
        <CockpitDigitalReadout
          label="Open Corrections"
          tag="CORR"
          value={queuesAvailable ? openCorrections.length : '—'}
          tone={openCorrections.length > 0 ? 'amber' : 'emerald'}
          sub="Awaiting editorial review"
        />
        <CockpitDigitalReadout
          label="Pending Submissions"
          tag="SUBM"
          value={queuesAvailable ? pendingSubmissions.length : '—'}
          tone={pendingSubmissions.length > 0 ? 'amber' : 'emerald'}
          sub="Pending / needs info"
        />
        <CockpitDigitalReadout
          label="Pending Media"
          tag="MEDIA"
          value={inventory.pendingMedia}
          tone={inventory.pendingMedia > 0 ? 'amber' : 'emerald'}
          sub="Awaiting archival acquisition"
        />
      </div>

      {/* Pipeline Stage LED Bars + Editorial Action Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-4 sm:p-5 bg-[#0A1016] border border-[#1E3B4D] rounded-sm space-y-3.5">
          <h4 className="text-xs font-mono uppercase tracking-[0.18em] text-[#6EE7FF] border-b border-[#173040] pb-2">
            Research Pipeline by Stage
          </h4>
          <div className="space-y-3">
            {stageCounts.map((s) => {
              const total = queuesAvailable ? s.saved + s.seeded : s.seeded;
              return (
                <div
                  key={s.stage}
                  className="rounded-[2px] border border-[#1B394B] bg-[#060B10] p-3 space-y-1.5"
                >
                  <div className="flex flex-wrap justify-between gap-2 text-xs font-mono">
                    <span className="text-[#DDF6FF]">{s.stage}</span>
                    <span className="text-[#6BFFCA] tabular-nums">
                      {queuesAvailable ? s.saved + s.seeded : '—'}{' '}
                      <span className="text-[#6E92A8]">
                        ({queuesAvailable ? s.saved : '—'} saved · {s.seeded} leads)
                      </span>
                    </span>
                  </div>
                  <CockpitLedBar
                    ratio={total / maxStageTotal}
                    segments={18}
                    tone="cyan"
                    heightClass="h-1.5"
                  />
                </div>
              );
            })}
          </div>
          {INITIAL_RESEARCH_QUEUE.filter((q) => !stageCounts.some((s) => s.stage === q.status))
            .length > 0 && (
            <p className="text-xs font-mono text-[#FFD479]">
              Some curated leads have a nonstandard stage label; review in Research Pipeline.
            </p>
          )}
          <p className="text-[11px] font-mono text-[#618296]">
            {queuesAvailable
              ? `${flaggedDrafts.length} saved drafts have automated research flags.`
              : 'Saved draft flags unavailable.'}{' '}
            No draft is automatically published.
          </p>
        </div>

        <div className="p-4 sm:p-5 bg-[#0A1016] border border-[#1E3B4D] rounded-sm space-y-3">
          <h4 className="text-xs font-mono uppercase tracking-[0.18em] text-[#6EE7FF] border-b border-[#173040] pb-2">
            Editorial Action Queue
          </h4>
          <div className="space-y-2.5">
            {queuesAvailable &&
              openCorrections.slice(0, 5).map((c) => (
                <div
                  key={c.id}
                  className="text-xs font-mono rounded-[2px] border border-[#F5B942]/35 bg-[#060B10] p-3"
                >
                  <span className="text-[#FFD479] uppercase">CORRECTION · {c.caseId}</span>
                  <p className="mt-1 text-[#C8E9F7] font-sans">{c.message.slice(0, 180)}</p>
                </div>
              ))}
            {queuesAvailable &&
              pendingSubmissions.slice(0, 5).map((s) => (
                <div
                  key={s.id}
                  className="text-xs font-mono rounded-[2px] border border-[#34D8F8]/35 bg-[#060B10] p-3"
                >
                  <span className="text-[#6EE7FF] uppercase">SUBMISSION · {s.status}</span>
                  <p className="mt-1 text-[#C8E9F7] font-sans">
                    {s.locationName} · {s.municipality}
                  </p>
                </div>
              ))}
            {!queuesAvailable && (
              <p className="text-xs font-mono text-[#6E92A8]">
                Editorial queue unavailable until Firestore responds.
              </p>
            )}
            {queuesAvailable && !openCorrections.length && !pendingSubmissions.length && (
              <p className="text-xs font-mono text-[#6BFFCA]">
                ALL CLEAR — NO OPEN CORRECTIONS OR PENDING SUBMISSIONS.
              </p>
            )}
          </div>
          <p className="text-[11px] font-mono text-[#618296]">
            Use Corrections and Moderation Queue tabs to take action. This view is strictly read-only.
          </p>
        </div>
      </div>

      {/* Source Verification & Flagged Cases Diagnostic Table */}
      <div className="p-4 sm:p-5 bg-[#0A1016] border border-[#1E3B4D] rounded-sm space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#173040] pb-3">
          <h4 className="text-xs font-mono uppercase tracking-[0.18em] text-[#6EE7FF]">
            Source Verification &amp; Metadata Diagnostics
          </h4>
          <button type="button" onClick={download} className={cockpitBtn}>
            <Download className="w-3.5 h-3.5" />
            EXPORT REVIEW CSV
          </button>
        </div>
        <p className="text-xs text-[#8FB1C6]">
          Identifies metadata gaps such as missing URLs, attribution, or review dates. Valid print citations may still appear here.
        </p>

        {inventory.reviews.length ? (
          <div className="space-y-2">
            {inventory.reviews.slice(0, showAll ? inventory.reviews.length : 12).map((c) => (
              <div
                key={c.number}
                className="rounded-[2px] border border-[#1B394B] bg-[#060B10] p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-mono text-[#6EE7FF] font-semibold">
                    {c.number} · <span className="text-[#E5F4FA]">{c.title}</span>
                  </p>
                  <span className="text-[10px] font-mono text-[#5F8BA3]">{c.municipality}</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                  {c.issues.map((issue) => (
                    <span
                      key={issue}
                      className="text-[11px] font-mono text-[#FFD479] border-l-2 border-[#F5B942]/75 pl-2"
                    >
                      {issue}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs font-mono text-[#6BFFCA]">
            ALL CLEAR — NO METADATA REVIEW FLAGS DETECTED.
          </p>
        )}

        {inventory.reviews.length > 12 && (
          <button type="button" onClick={() => setShowAll((x) => !x)} className={cockpitBtn}>
            {showAll ? 'SHOW FEWER CASES' : `SHOW ALL ${inventory.reviews.length} FLAGGED CASES`}
          </button>
        )}
        <p className="text-[11px] font-mono text-[#618296]">
          Additional inventory: {inventory.noSources} dossiers without sources · {inventory.pendingMedia} media items awaiting acquisition.
        </p>
      </div>
    </section>
  );
};
