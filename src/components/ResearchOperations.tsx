import React, { useMemo, useState } from 'react';
import { AlertTriangle, ClipboardList, Download, RefreshCw } from 'lucide-react';
import { INITIAL_RESEARCH_QUEUE } from '../data/caseFiles';
import type { CaseFile, CommunitySubmission, CorrectionReport, ResearchDraft } from '../types';

type Review = { number: string; title: string; municipality: string; issues: string[]; severity: number };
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

export const ResearchOperations: React.FC<Props> = ({ cases, drafts, corrections, submissions, queueError, queueBusy, onRefresh }) => {
  const [showAll, setShowAll] = useState(false);
  const queuesAvailable = !queueBusy && !queueError;
  const inventory = useMemo(() => {
    let linkless = 0, missingAttribution = 0, stale = 0, noSources = 0, pendingMedia = 0;
    const reviews: Review[] = cases.map(c => {
      const issues: string[] = [];
      if (!c.sources.length) { noSources++; issues.push('No archival sources attached'); }
      const offline = c.sources.filter(s => !s.url?.trim() && !s.archiveId?.trim()).length;
      if (offline) { linkless += offline; issues.push(offline + ' source(s) lack a URL or archive reference'); }
      const attribution = c.sources.filter(s => !s.publisher?.trim() || !s.claimsSupported?.trim()).length;
      if (attribution) { missingAttribution += attribution; issues.push(attribution + ' source(s) need publisher/claim attribution'); }
      const age = dateDays(c.dateLastReviewed);
      if (age === null || age > 180) { stale++; issues.push(age === null ? 'Missing or invalid last-review date' : 'Last reviewed ' + age + ' days ago'); }
      const media = c.media.filter(m => m.licensingStatus === 'Pending Archival Acquisition').length;
      if (media) { pendingMedia += media; issues.push(media + ' media item(s) awaiting acquisition'); }
      if (c.classifications.includes('Research Pending') || c.workflowStage !== 'Published')
        issues.push('Publication/research classification requires editorial review');
      return { number: c.caseNumber, title: c.title, municipality: c.municipality, issues,
        severity: issues.length + (c.sources.length === 0 ? 3 : 0) + attribution * 2 };
    }).filter(c => c.issues.length).sort((a, b) => b.severity - a.severity || a.number.localeCompare(b.number));
    return { reviews, linkless, missingAttribution, stale, noSources, pendingMedia };
  }, [cases]);
  const openCorrections = corrections.filter(c => c.status === 'Open');
  const pendingSubmissions = submissions.filter(s => s.status === 'Pending' || s.status === 'Needs Info');
  const flaggedDrafts = drafts.filter(d => (d.flags?.length || d.flagsCount || 0) > 0);
  const stageCounts = ['Discovered', 'Researching', 'Source Review', 'Editorial Review'].map(stage => ({
    stage, saved: drafts.filter(d => d.stage === stage).length,
    seeded: INITIAL_RESEARCH_QUEUE.filter(q => q.status === stage).length,
  }));
  const download = () => {
    const headers = ['Case number','Title','Municipality','Review issues'];
    const rows = inventory.reviews.map(c => [c.number,c.title,c.municipality,c.issues.join('; ')]);
    const csv = [headers,...rows].map(row => row.map(safeCsv).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'chestco-research-review-' + new Date().toISOString().slice(0, 10) + '.csv';
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const card = (name: string, count: number | undefined, hint: string) => <div key={name} className="p-4 border border-[#9B8050]/30 bg-[#15171B] rounded-lg">
    <p className="text-xs uppercase tracking-wider text-[#B7A27B]">{name}</p>
    <p className="mt-1 text-2xl sm:text-3xl font-mono text-[#F0E4CC] break-words tabular-nums">{count === undefined ? '—' : count.toLocaleString()}</p>
    <p className="text-xs text-[#E5E5E5]/55">{hint}</p>
  </div>;
  return <section className="space-y-5" aria-label="Archive Research Operations Intelligence">
    <div className="rounded-lg border border-[#9B8050]/30 bg-gradient-to-br from-[#25241F] via-[#17191D] to-[#101214] p-5 sm:p-7 flex flex-wrap items-start justify-between gap-4">
      <div>
        <div className="flex items-center gap-2 text-xs font-mono tracking-[.2em] text-[#C0A36A]"><ClipboardList size={15}/> ARCHIVE RESEARCH STATION</div><h3 className="mt-2 font-editorial text-3xl sm:text-4xl text-[#E4D5B4]">Archive Research Operations</h3>
        <p className="mt-2 max-w-2xl text-sm text-white/65">Read-only operational review of published cases, research drafts, corrections and community submissions.</p>
      </div>
      <button type="button" disabled={queueBusy} onClick={onRefresh}
        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#9B8050]/40 px-3 py-2 text-sm text-[#E8D9B9] hover:bg-[#9B8050]/15 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D8C7A3]">
        <RefreshCw className="w-3.5 h-3.5" />{queueBusy ? 'Syncing…' : 'Refresh queues'}
      </button>
    </div>
    {queueBusy && <p role="status" className="text-xs text-[#D8C7A3]">Loading Firestore queues…</p>}
    {queueError && <div role="alert" className="p-3 rounded-lg bg-amber-950/30 border border-amber-400/35 text-amber-200 text-xs flex gap-2">
      <AlertTriangle className="w-4 h-4 shrink-0" />{queueError} Firestore counts are unavailable, not zero.
    </div>}
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {card('Published dossiers', cases.length, 'Current archive')}
      {card('Research backlog', queuesAvailable ? drafts.length + INITIAL_RESEARCH_QUEUE.length : undefined, 'Saved drafts + curated leads')}
      {card('Open corrections', queuesAvailable ? openCorrections.length : undefined, 'Awaiting editorial decision')}
      {card('Pending submissions', queuesAvailable ? pendingSubmissions.length : undefined, 'Pending / needs information')}
      {card('Cases needing review', inventory.reviews.length, 'Automated quality flags, not confirmed errors')}
      {card('Source references to check', inventory.linkless, 'No URL or archival reference ID')}
      {card('Missing source attribution', inventory.missingAttribution, 'Publisher or supported claim absent')}
      {card('Older case reviews', inventory.stale, 'Over 180 days / invalid date')}
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div className="p-5 bg-[#15171B] border border-[#9B8050]/30 rounded-lg space-y-3">
        <h4 className="text-xl font-editorial text-[#D8C7A3]">Research pipeline by stage</h4>
        {stageCounts.map(s => <div key={s.stage} className="flex flex-wrap justify-between gap-3 text-sm rounded-md border border-white/10 bg-[#101214] p-3">
          <span className="text-[#E5E5E5]/80">{s.stage}</span>
          <span className="text-[#D8C7A3] font-mono">{queuesAvailable ? s.saved + s.seeded : '—'} <span className="text-[#E5E5E5]/50">({queuesAvailable ? s.saved : '—'} saved · {s.seeded} leads)</span></span>
        </div>)}
        {INITIAL_RESEARCH_QUEUE.filter(q => !stageCounts.some(s => s.stage === q.status)).length > 0 &&
          <p className="text-xs text-amber-200">Some curated leads have a nonstandard stage label; review in Research Pipeline.</p>}
        <p className="text-xs text-[#E5E5E5]/55">{queuesAvailable ? `${flaggedDrafts.length} saved drafts have automated research flags.` : 'Saved draft flags unavailable.'} No draft is automatically approved or published.</p>
      </div>
      <div className="p-5 bg-[#15171B] border border-[#9B8050]/30 rounded-lg space-y-3">
        <h4 className="text-xl font-editorial text-[#D8C7A3]">Editorial action queue</h4>
        {queuesAvailable && openCorrections.slice(0, 5).map(c => <p key={c.id} className="text-sm rounded-md border border-white/10 bg-[#101214] p-3">
          <span className="font-mono text-amber-200">Correction · {c.caseId}</span><br/>
          <span className="text-[#E5E5E5]/75">{c.message.slice(0, 180)}</span>
        </p>)}
        {queuesAvailable && pendingSubmissions.slice(0, 5).map(s => <p key={s.id} className="text-sm rounded-md border border-white/10 bg-[#101214] p-3">
          <span className="font-mono text-amber-200">Submission · {s.status}</span><br/>
          <span className="text-[#E5E5E5]/75">{s.locationName} · {s.municipality}</span>
        </p>)}
        {!queuesAvailable && <p className="text-xs text-[#E5E5E5]/60">Editorial queue unavailable until Firestore responds.</p>}
        {queuesAvailable && !openCorrections.length && !pendingSubmissions.length &&
          <p className="text-xs text-[#E5E5E5]/60">No open corrections or pending submissions in the loaded queue.</p>}
        <p className="text-xs text-[#E5E5E5]/55">Use the existing Corrections and Moderation Queue tabs to take action. This view never changes editorial records.</p>
      </div>
    </div>
    <div className="p-5 bg-[#15171B] border border-[#9B8050]/30 rounded-lg space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h4 className="text-xl font-editorial text-[#D8C7A3]">Source verification &amp; publication review</h4>
        <button type="button" onClick={download} className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#9B8050]/40 px-3 py-2 text-sm text-[#E8D9B9] hover:bg-[#9B8050]/15 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D8C7A3]">
          <Download className="w-3.5 h-3.5" />Export review CSV
        </button>
      </div>
      <p className="text-xs text-[#E5E5E5]/60">Flagged sources may still be valid print or offline citations. This checklist identifies metadata gaps; it does not independently verify or debunk historical claims.</p>
      {inventory.reviews.length ? <div className="space-y-2">
        {inventory.reviews.slice(0, showAll ? inventory.reviews.length : 12).map(c => <div key={c.number} className="rounded-md border border-white/10 bg-[#101214] p-3">
          <p className="text-xs text-[#D8C7A3] font-medium">{c.number} · {c.title}</p>
          <p className="text-[11px] text-[#E5E5E5]/50">{c.municipality}</p>
          <div className="mt-1 flex flex-wrap gap-2">{c.issues.map(issue => <span key={issue} className="text-[11px] text-amber-200 rounded-full bg-amber-950/50 border border-amber-500/40 px-3 py-1">{issue}</span>)}</div>
        </div>)}
      </div> : <p className="text-xs text-[#E5E5E5]/60">No metadata-based review flags detected in the loaded cases.</p>}
      {inventory.reviews.length > 12 && <button type="button" onClick={() => setShowAll(x => !x)}
        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#9B8050]/40 px-3 py-2 text-sm text-[#E8D9B9] hover:bg-[#9B8050]/15 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D8C7A3]">{showAll ? 'Show fewer cases' : 'Show all ' + inventory.reviews.length + ' flagged cases'}</button>}
      <p className="text-xs text-[#E5E5E5]/55">Additional inventory: {inventory.noSources} dossiers without sources · {inventory.pendingMedia} media items awaiting acquisition.</p>
    </div>
    <p className="text-xs text-[#E5E5E5]/55">Firestore queues are limited to the first 50 documents per collection by the existing dashboard query. The displayed totals are loaded-queue counts, not guaranteed organization-wide totals. No new database writes or services were added.</p>
  </section>;
};
