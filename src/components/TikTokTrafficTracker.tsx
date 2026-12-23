import React, { useMemo, useState } from 'react';
import { Check, Copy, Link2, Radio } from 'lucide-react';
import {
  CockpitDigitalReadout,
  CockpitLedBar,
  CockpitRadialGauge,
  type GaugeTone,
} from './CockpitGauges';

export interface TrafficMetricRow {
  event: string;
  dimension: string;
  count: number;
  total: number;
}

interface TikTokTrafficTrackerProps {
  rows: TrafficMetricRow[];
  totalSessions: number;
  range: string;
  cases: { caseNumber: string; title: string }[];
}

const CHANNEL_META: Record<string, { label: string; tone: GaugeTone; social?: boolean }> = {
  tiktok: { label: 'TikTok (@chestcoafterdark)', tone: 'cyan', social: true },
  direct: { label: 'Direct / Typed URL', tone: 'emerald' },
  google: { label: 'Google Search', tone: 'emerald' },
  investigator: { label: 'Investigator Referrals', tone: 'amber' },
  facebook: { label: 'Facebook', tone: 'cyan', social: true },
  instagram: { label: 'Instagram', tone: 'cyan', social: true },
  youtube: { label: 'YouTube', tone: 'amber', social: true },
  reddit: { label: 'Reddit', tone: 'amber', social: true },
  bing: { label: 'Bing Search', tone: 'emerald' },
  other: { label: 'Other Referrals', tone: 'cyan' },
};

const CAMPAIGN_LABELS: Record<string, string> = {
  archive: 'TikTok Bio / Archive Link',
  'haunted-history': 'Haunted History Video Pin',
  podcast: 'Podcast / Audio Promo',
  'live-cameras': 'Live Cameras Promo',
  app: 'Install App Promo',
  investigation: 'Ghost Hunt Game Promo',
  case_share: 'Shared Case Dossiers',
  archive_invite: 'Investigator Invites',
  achievement: 'Badge / Rank Shares',
  other: 'Other Tagged Links',
  none: 'Untagged / Organic Visits',
};

const PRESET_TIKTOK_LINKS = [
  {
    id: 'bio',
    label: 'Main TikTok Bio Link (Recommended)',
    campaign: 'archive',
    url: 'https://chestcoafterdark.com/?utm_source=tiktok&utm_medium=social&utm_campaign=archive',
    note: 'Paste this into your @chestcoafterdark profile Website field',
  },
  {
    id: 'video',
    label: 'Haunted History Video Link',
    campaign: 'haunted-history',
    url: 'https://chestcoafterdark.com/?utm_source=tiktok&utm_medium=social&utm_campaign=haunted-history',
    note: 'Use for pinned comments or story links',
  },
  {
    id: 'podcast',
    label: 'Audio Archive / Podcast Link',
    campaign: 'podcast',
    url: 'https://chestcoafterdark.com/podcast/?utm_source=tiktok&utm_medium=social&utm_campaign=podcast',
    note: 'Directs TikTok listeners straight to narrated cases',
  },
  {
    id: 'cameras',
    label: 'Live Surveillance Cameras Link',
    campaign: 'live-cameras',
    url: 'https://chestcoafterdark.com/feed-lab.html?utm_source=tiktok&utm_medium=social&utm_campaign=live-cameras',
    note: 'Directs TikTok viewers straight to the Live Cameras station',
  },
  {
    id: 'game',
    label: 'Ghost Hunt Radar Link',
    campaign: 'investigation',
    url: 'https://chestcoafterdark.com/paranormal-watch-lab.html?utm_source=tiktok&utm_medium=social&utm_campaign=investigation',
    note: 'Directs TikTok viewers to the Field Radar game',
  },
  {
    id: 'app',
    label: 'Install App Promo Link',
    campaign: 'app',
    url: 'https://chestcoafterdark.com/?utm_source=tiktok&utm_medium=social&utm_campaign=app',
    note: 'Track app-install push campaigns from TikTok',
  },
] as const;

export const TikTokTrafficTracker: React.FC<TikTokTrafficTrackerProps> = ({
  rows,
  totalSessions,
  range,
  cases,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyFailedId, setCopyFailedId] = useState<string | null>(null);
  const [selectedCaseNum, setSelectedCaseNum] = useState<string>(() => {
    const twin = cases.find((c) => c.caseNumber === 'CADA-0012');
    return twin ? twin.caseNumber : cases[0]?.caseNumber || 'CADA-0001';
  });

  const sourceRows = useMemo(
    () => rows.filter((r) => r.event === 'source').sort((a, b) => b.count - a.count),
    [rows]
  );

  const campaignRows = useMemo(
    () => rows.filter((r) => r.event === 'campaign').sort((a, b) => b.count - a.count),
    [rows]
  );

  const tiktokSessions = useMemo(
    () => sourceRows.find((r) => r.dimension === 'tiktok')?.count ?? 0,
    [sourceRows]
  );

  const tiktokPageViews = useMemo(
    () => rows.find((r) => r.event === 'page_view' && r.dimension === 'tiktok')?.count ?? 0,
    [rows]
  );

  const tiktokOutbound = useMemo(
    () => rows.filter((r) => r.event === 'eng_tiktok_outbound').reduce((acc, r) => acc + r.count, 0),
    [rows]
  );

  const socialTotal = useMemo(
    () =>
      sourceRows
        .filter((r) => CHANNEL_META[r.dimension]?.social)
        .reduce((acc, r) => acc + r.count, 0),
    [sourceRows]
  );

  const taggedCampaignTotal = useMemo(
    () =>
      campaignRows
        .filter((r) => r.dimension !== 'none')
        .reduce((acc, r) => acc + r.count, 0),
    [campaignRows]
  );

  const tiktokShare = totalSessions > 0 ? tiktokSessions / totalSessions : 0;
  const maxSource = Math.max(1, ...sourceRows.map((r) => r.count));
  const maxCampaign = Math.max(1, ...campaignRows.map((r) => r.count));

  const caseLinkUrl = useMemo(() => {
    const slug = selectedCaseNum.toLowerCase();
    return `https://chestcoafterdark.com/cases/${slug}/?utm_source=tiktok&utm_medium=social&utm_campaign=haunted-history`;
  }, [selectedCaseNum]);

  const copyLink = async (id: string, url: string) => {
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      setCopyFailedId(null);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2200);
    } else {
      setCopiedId(null);
      setCopyFailedId(id);
      window.setTimeout(() => setCopyFailedId((prev) => (prev === id ? null : prev)), 2600);
    }
  };

  return (
    <section
      className="bg-[#0A1016] border border-[#1E3B4D] rounded-sm p-4 sm:p-5 space-y-5 min-w-0 max-w-full overflow-hidden"
      aria-label="TikTok Traffic and Link-in-Bio Tracker"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#173040] pb-4">
        <div>
          <div className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-[0.2em] text-[#34D8F8]">
            <Radio className="w-3.5 h-3.5" />
            SOCIAL ACQUISITION RADAR · @CHESTCOAFTERDARK
          </div>
          <h3 className="mt-1 font-editorial text-xl sm:text-2xl text-[#E5F4FA]">
            TikTok Click-Through &amp; Channel Tracker
          </h3>
          <p className="text-xs text-[#8FB1C6] mt-1 max-w-2xl">
            Measures visitors arriving from your TikTok profile link, pinned video links, TikTok referrers, and the TikTok in-app mobile browser (even when TikTok strips referrers).
          </p>
        </div>
        <span className="border border-[#1E445A] bg-[#04080D] px-2.5 py-1 font-mono text-[10px] uppercase tracking-widest text-[#6EE7FF]">
          WINDOW: {range.toUpperCase()}
        </span>
      </div>

      {/* Top 5 Cockpit Instruments */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <CockpitRadialGauge
          label="TikTok Traffic Share"
          tag="TT%"
          valueText={totalSessions > 0 ? `${(tiktokShare * 100).toFixed(1)}%` : '0.0%'}
          ratio={tiktokShare}
          tone={tiktokSessions > 0 ? 'cyan' : 'amber'}
          minLabel="0%"
          maxLabel="100%"
          sub={`${tiktokSessions.toLocaleString()} of ${totalSessions.toLocaleString()} visits`}
        />
        <CockpitDigitalReadout
          label="Visits from TikTok"
          tag="TT-IN"
          value={tiktokSessions.toLocaleString()}
          tone="cyan"
          ratio={totalSessions > 0 ? tiktokShare : 0}
          sub="Bio link + TikTok app + referrer"
        />
        <CockpitDigitalReadout
          label="Outbound to TikTok"
          tag="TT-OUT"
          value={tiktokOutbound.toLocaleString()}
          tone="emerald"
          sub="Clicks out to @chestcoafterdark"
        />
        <CockpitDigitalReadout
          label="In-Site TikTok Page"
          tag="PAGE"
          value={tiktokPageViews.toLocaleString()}
          tone="amber"
          sub="Opens of /tiktok companion tab"
        />
        <CockpitDigitalReadout
          label="All Social Visits"
          tag="SOC"
          value={socialTotal.toLocaleString()}
          tone="emerald"
          ratio={totalSessions > 0 ? socialTotal / totalSessions : 0}
          sub={`${taggedCampaignTotal.toLocaleString()} campaign-tagged visits`}
        />
      </div>

      {/* Channel & Campaign Radar Bars */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="bg-[#060B10] border border-[#1B394B] rounded-sm p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-[#142D3C] pb-2">
            <h4 className="text-xs font-mono uppercase tracking-[0.14em] text-[#6EE7FF]">
              Inbound Visits by Channel
            </h4>
            <span className="text-[10px] font-mono text-[#7EA3B8] tabular-nums">
              {totalSessions.toLocaleString()} TOTAL
            </span>
          </div>
          {sourceRows.length === 0 ? (
            <p className="text-xs font-mono text-[#6E92A8]">
              No inbound sessions recorded in this window yet.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
              {sourceRows.map((row) => {
                const meta = CHANNEL_META[row.dimension] || {
                  label: row.dimension,
                  tone: 'cyan' as GaugeTone,
                };
                const pct = totalSessions > 0 ? (row.count / totalSessions) * 100 : 0;
                const isTikTok = row.dimension === 'tiktok';
                return (
                  <div
                    key={row.dimension}
                    className={
                      'space-y-1 ' +
                      (isTikTok
                        ? 'p-2 rounded-[2px] bg-[#0B1C26] border border-[#34D8F8]/40'
                        : '')
                    }
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-mono">
                      <span className={isTikTok ? 'text-[#7CEBFF] font-semibold' : 'text-[#D4ECF7]'}>
                        {meta.label}
                        {isTikTok && (
                          <span className="ml-2 text-[9px] px-1.5 py-0.5 bg-[#04080D] border border-[#34D8F8]/50 text-[#34D8F8] uppercase">
                            TRACKED
                          </span>
                        )}
                      </span>
                      <span className="tabular-nums text-[#6BFFCA] shrink-0">
                        {row.count.toLocaleString()} ({pct.toFixed(1)}%)
                      </span>
                    </div>
                    <CockpitLedBar
                      ratio={row.count / maxSource}
                      segments={18}
                      tone={meta.tone}
                      heightClass="h-1.5"
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-[#060B10] border border-[#1B394B] rounded-sm p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-[#142D3C] pb-2">
            <h4 className="text-xs font-mono uppercase tracking-[0.14em] text-[#FFD479]">
              Tracked Link &amp; Campaign Hits
            </h4>
            <span className="text-[10px] font-mono text-[#7EA3B8] tabular-nums">
              {taggedCampaignTotal.toLocaleString()} TAGGED
            </span>
          </div>
          {campaignRows.length === 0 ? (
            <p className="text-xs font-mono text-[#6E92A8]">
              No campaign link visits recorded in this window yet.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
              {campaignRows.map((row) => (
                <div key={row.dimension} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs font-mono">
                    <span className="text-[#D4ECF7] truncate">
                      {CAMPAIGN_LABELS[row.dimension] || row.dimension}
                    </span>
                    <span className="tabular-nums text-[#FFD479] shrink-0">
                      {row.count.toLocaleString()}
                    </span>
                  </div>
                  <CockpitLedBar
                    ratio={row.count / maxCampaign}
                    segments={18}
                    tone={row.dimension === 'none' ? 'cyan' : 'amber'}
                    heightClass="h-1.5"
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Ready-to-Paste Tracked TikTok Links */}
      <div className="bg-[#060B10] border border-[#1B394B] rounded-sm p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#142D3C] pb-2.5">
          <h4 className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.14em] text-[#6EE7FF]">
            <Link2 className="w-3.5 h-3.5" />
            Tracked TikTok Bio &amp; Video Links (Copy &amp; Paste)
          </h4>
          <span className="text-[10px] font-mono text-[#6BFFCA]">
            WORKS EVEN IF SAFARI / CHROME OPENS EXTERNALLY
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {PRESET_TIKTOK_LINKS.map((item) => {
            const isCopied = copiedId === item.id;
            const isFailed = copyFailedId === item.id;
            return (
              <div
                key={item.id}
                className="rounded-[2px] border border-[#173040] bg-[#04080D] p-3 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono font-semibold text-[#DDF6FF]">
                    {item.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyLink(item.id, item.url)}
                    className="inline-flex items-center gap-1 rounded-[2px] border border-[#25546D] bg-[#09131C] hover:bg-[#34D8F8]/15 px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-[#7CEBFF] cursor-pointer shrink-0"
                  >
                    {isCopied ? <Check className="w-3 h-3 text-[#6BFFCA]" /> : <Copy className="w-3 h-3" />}
                    {isCopied ? 'COPIED' : isFailed ? 'SELECT LINK' : 'COPY'}
                  </button>
                </div>
                <input
                  readOnly
                  value={item.url}
                  onFocus={(e) => e.currentTarget.select()}
                  aria-label={item.label}
                  className="w-full bg-[#020508] border border-[#142D3C] px-2 py-1 font-mono text-[11px] text-[#8FB1C6] rounded-[2px] focus:outline-none focus:border-[#34D8F8]"
                />
                <p className="text-[10px] font-mono text-[#618296]">{item.note}</p>
              </div>
            );
          })}
        </div>

        {/* Specific Case File TikTok Link Builder */}
        {cases.length > 0 && (
          <div className="rounded-[2px] border border-[#1E445A] bg-[#04080D] p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="tiktok-case-link-select"
                className="text-xs font-mono font-semibold text-[#FFD479]"
              >
                Direct Case Dossier Link for a Specific TikTok Video
              </label>
              <button
                type="button"
                onClick={() => void copyLink('case-custom', caseLinkUrl)}
                className="inline-flex items-center gap-1 rounded-[2px] border border-[#F5B942]/50 bg-[#141007] hover:bg-[#F5B942]/20 px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-[#FFD479] cursor-pointer"
              >
                {copiedId === 'case-custom' ? (
                  <Check className="w-3 h-3 text-[#6BFFCA]" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                {copiedId === 'case-custom'
                  ? 'COPIED'
                  : copyFailedId === 'case-custom'
                  ? 'SELECT LINK'
                  : 'COPY CASE LINK'}
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <select
                id="tiktok-case-link-select"
                value={selectedCaseNum}
                onChange={(e) => setSelectedCaseNum(e.target.value)}
                className="min-h-[36px] bg-[#020508] border border-[#1E445A] px-2.5 py-1 font-mono text-xs text-[#DDF6FF] rounded-[2px]"
              >
                {cases.map((c) => (
                  <option key={c.caseNumber} value={c.caseNumber}>
                    {c.caseNumber} — {c.title}
                  </option>
                ))}
              </select>
              <input
                readOnly
                value={caseLinkUrl}
                onFocus={(e) => e.currentTarget.select()}
                aria-label="Generated TikTok case file link"
                className="w-full min-h-[36px] bg-[#020508] border border-[#142D3C] px-2.5 py-1 font-mono text-[11px] text-[#8FB1C6] rounded-[2px] focus:outline-none focus:border-[#34D8F8]"
              />
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
