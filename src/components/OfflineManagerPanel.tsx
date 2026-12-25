import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  CloudOff,
  Download,
  HardDrive,
  Headphones,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { catalog, type CaseCard } from '../data/caseCatalog';
import {
  OFFLINE_CHANGE_EVENT,
  checkOfflineReadiness,
  clearAllOfflineDownloads,
  downloadCaseForOffline,
  formatBytes,
  getOfflineDownloadsList,
  removeOfflineCase,
  type OfflineCaseRecord,
  type OfflineDownloadProgress,
  type OfflineReadinessStatus,
} from '../lib/offlineArchive';
import { useNarration, type NarrationVoice } from '../lib/narration';
import { trackVisitor } from '../lib/visitorIntelligence';
import { CockpitLedBar, useAdminCockpit } from './CockpitGauges';

interface OfflineManagerPanelProps {
  onOpenCase?: (cf: Pick<CaseCard, 'id' | 'title' | 'caseNumber' | 'municipality'>) => void;
  cockpitTheme?: boolean;
}

const NARRATOR_CHOICES: Array<{ id: 'current' | 'both'; label: string }> = [
  { id: 'current', label: 'Current Narrator (~3.2 MB/case)' },
  { id: 'both', label: 'Both Narrators (~6.4 MB/case)' },
];

export const OfflineManagerPanel: React.FC<OfflineManagerPanelProps> = ({ onOpenCase, cockpitTheme }) => {
  const cockpit = useAdminCockpit(cockpitTheme);
  const { voice } = useNarration();
  const totalCases = catalog.cases.length;

  const [readiness, setReadiness] = useState<OfflineReadinessStatus | null>(null);
  const [downloads, setDownloads] = useState<OfflineCaseRecord[]>(() => getOfflineDownloadsList());
  const [checking, setChecking] = useState(false);
  const [narratorMode, setNarratorMode] = useState<'current' | 'both'>('current');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<OfflineDownloadProgress | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const refreshStatus = useCallback(async () => {
    setChecking(true);
    try {
      const status = await checkOfflineReadiness(totalCases);
      setReadiness(status);
      setDownloads(getOfflineDownloadsList());
    } finally {
      setChecking(false);
    }
  }, [totalCases]);

  useEffect(() => {
    void refreshStatus();
    const onOfflineChange = () => {
      void refreshStatus();
    };
    window.addEventListener(OFFLINE_CHANGE_EVENT, onOfflineChange);
    window.addEventListener('online', onOfflineChange);
    window.addEventListener('offline', onOfflineChange);
    return () => {
      window.removeEventListener(OFFLINE_CHANGE_EVENT, onOfflineChange);
      window.removeEventListener('online', onOfflineChange);
      window.removeEventListener('offline', onOfflineChange);
    };
  }, [refreshStatus]);

  const downloadedIds = useMemo(() => new Set(downloads.map((d) => d.caseId)), [downloads]);

  const pickerCases = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    return catalog.cases.filter((c) => {
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.caseNumber.toLowerCase().includes(q) ||
        c.municipality.toLowerCase().includes(q)
      );
    });
  }, [pickerQuery]);

  const handleDownloadCase = async (caseCard: CaseCard) => {
    if (downloadingId) return;
    setErrorMsg('');
    setDownloadingId(caseCard.id);
    setDownloadProgress({ completed: 0, total: 1, pct: 5, bytes: 0, stage: 'preparing' });
    const narrators: NarrationVoice[] =
      narratorMode === 'both' ? ['am_michael', 'af_heart'] : [voice];
    try {
      await downloadCaseForOffline(
        {
          id: caseCard.id,
          caseNumber: caseCard.caseNumber,
          title: caseCard.title,
          municipality: caseCard.municipality,
          coverImage: caseCard.coverImage,
        },
        {
          narrators,
          onProgress: (p) => setDownloadProgress(p),
        }
      );
      trackVisitor('eng_offline_download');
      await refreshStatus();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Download failed. Please try again.');
    } finally {
      setDownloadingId(null);
      setDownloadProgress(null);
    }
  };

  const handleRemoveCase = async (caseId: string) => {
    setErrorMsg('');
    await removeOfflineCase(caseId);
    await refreshStatus();
  };

  const handleClearAll = async () => {
    setErrorMsg('');
    await clearAllOfflineDownloads();
    setConfirmClearAll(false);
    await refreshStatus();
  };

  const totalDownloadedBytes = downloads.reduce((sum, item) => sum + (item.bytes || 0), 0);
  const usagePct =
    readiness?.storageUsageBytes && readiness?.storageQuotaBytes && readiness.storageQuotaBytes > 0
      ? Math.min(100, Math.max(1, (readiness.storageUsageBytes / readiness.storageQuotaBytes) * 100))
      : null;

  return (
    <section
      id="profile-offline"
      aria-label="Offline Archive Readiness and Storage Manager"
      className={
        cockpit
          ? 'bg-gradient-to-br from-[#0B151F] via-[#080F17] to-[#05090E] border border-[#1E3B4D] rounded-sm p-5 sm:p-6 space-y-5'
          : 'bg-[#15171B] border border-[#9B8050]/30 rounded-sm p-5 sm:p-6 space-y-5'
      }
    >
      {/* Header & Offline Readiness Confirmation */}
      <div className={`flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b pb-4 ${cockpit ? 'border-[#163142]' : 'border-white/10'}`}>
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`text-[11px] font-mono uppercase tracking-[0.18em] ${cockpit ? 'text-[#34D8F8]' : 'text-[#9B8050]'}`}>
              {cockpit ? 'Offline Storage & Field Cache Telemetry' : 'Offline Field Archive'}
            </span>
            {readiness && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider rounded-[2px] border ${
                  readiness.online
                    ? cockpit
                      ? 'border-[#2EF2A8]/55 bg-[#061A15] text-[#2EF2A8]'
                      : 'border-[#3D8B66]/45 bg-[#12261C] text-[#8AD9B0]'
                    : 'border-[#EF4444]/60 bg-[#260D11] text-[#FF8A93]'
                }`}
              >
                {readiness.online ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                {readiness.online ? 'Online' : 'Offline Mode'}
              </span>
            )}
          </div>
          <h3 className={`text-2xl font-editorial flex items-center gap-2 ${cockpit ? 'text-[#EAF7FF]' : 'text-[#E5E5E5]'}`}>
            <HardDrive className={`w-5 h-5 shrink-0 ${cockpit ? 'text-[#34D8F8]' : 'text-[#C0A36A]'}`} />
            Offline Access & Storage Manager
          </h3>
          <p className={`text-xs leading-relaxed ${cockpit ? 'font-mono text-[#8FB1C6]' : 'text-[#E5E5E5]/70'}`}>
            Keep Chester County dossiers readable without cell service, and download individual cases with cover photography and studio narration (~3.2 MB per narrator).
          </p>
        </div>

        <button
          type="button"
          onClick={() => void refreshStatus()}
          disabled={checking}
          className={
            cockpit
              ? 'min-h-[38px] px-3.5 py-2 font-mono text-xs uppercase tracking-wider border border-[#25546D] bg-[#04080D] hover:border-[#34D8F8] hover:bg-[#0D2130] text-[#7CEBFF] rounded-[2px] flex items-center gap-1.5 cursor-pointer shrink-0 self-start transition-colors'
              : 'min-h-[38px] px-3.5 py-2 text-xs border border-[#9B8050]/45 bg-[#08090B] hover:border-[#D8C7A3] text-[#D8C7A3] rounded-sm flex items-center gap-1.5 cursor-pointer shrink-0 self-start transition-colors'
          }
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
          Recheck Readiness
        </button>
      </div>

      {/* Offline Readiness Banner (confirms all 46 case files available offline) */}
      <div
        className={`p-4 rounded-[2px] border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          readiness?.allCasesTextReady
            ? cockpit
              ? 'bg-[#051814] border-[#1F6A52]'
              : 'bg-[#101C16]/90 border-[#3D8B66]/45'
            : cockpit
            ? 'bg-[#171206] border-[#664A18]'
            : 'bg-[#1A1610]/90 border-[#C0A36A]/40'
        }`}
      >
        <div className="flex items-start gap-3 min-w-0">
          {readiness?.allCasesTextReady ? (
            <CheckCircle2 className={`w-5 h-5 shrink-0 mt-0.5 ${cockpit ? 'text-[#2EF2A8]' : 'text-[#7AC79C]'}`} />
          ) : (
            <CloudOff className={`w-5 h-5 shrink-0 mt-0.5 ${cockpit ? 'text-[#F5B942]' : 'text-[#D8C7A3]'}`} />
          )}
          <div className="min-w-0">
            <p className={`text-sm font-medium ${cockpit ? 'font-mono text-[#EAF7FF]' : 'text-[#EFE3C8]'}`}>
              {readiness?.allCasesTextReady
                ? `All ${totalCases} Case Files Ready Offline`
                : readiness?.swSupported
                ? `Archive Caching in Progress (${totalCases} Case Files)`
                : 'Offline Service Worker Unavailable in This Browser'}
            </p>
            <p className={`text-xs mt-0.5 leading-relaxed ${cockpit ? 'font-mono text-[#8FB1C6]' : 'text-[#E5E5E5]/70'}`}>
              {readiness?.allCasesTextReady
                ? `Verified: the core app shell and all ${totalCases} historical dossiers (${readiness.precacheEntries} cached archive assets) are stored on this device for zero-signal field reading.`
                : `Browse once online or install the app to finish caching the full ${totalCases}-case archive bundle for offline access.`}
            </p>
          </div>
        </div>
        <div className="text-left sm:text-right shrink-0">
          <p className={`text-[10px] font-mono uppercase tracking-wider ${cockpit ? 'text-[#6FA1BC]' : 'text-[#9B8050]'}`}>
            Downloaded Media Packs
          </p>
          <p className={`font-mono text-lg tabular-nums ${cockpit ? 'text-[#34D8F8] font-bold' : 'text-[#D8C7A3]'}`}>
            {downloads.length}/{totalCases} cases
          </p>
        </div>
      </div>

      {/* Storage Usage Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className={cockpit ? 'p-3.5 bg-[#04080D] border border-[#193446] rounded-[2px]' : 'p-3.5 bg-[#08090B] border border-white/10 rounded-sm'}>
          <p className={`text-[10px] font-mono uppercase tracking-wider ${cockpit ? 'text-[#6FA1BC]' : 'text-[#9B8050]'}`}>
            Downloaded Case Media
          </p>
          <p className={`font-mono text-xl tabular-nums mt-1 ${cockpit ? 'text-[#6EE7FF] font-bold' : 'text-[#EFE3C8]'}`}>
            {formatBytes(totalDownloadedBytes)}
          </p>
          <p className={`text-[11px] mt-0.5 ${cockpit ? 'font-mono text-[#6E92A8]' : 'text-[#E5E5E5]/55'}`}>
            {downloads.reduce((sum, d) => sum + d.audioCount, 0)} audio tracks ·{' '}
            {downloads.reduce((sum, d) => sum + d.imageCount, 0)} images
          </p>
        </div>

        <div className={cockpit ? 'p-3.5 bg-[#04080D] border border-[#193446] rounded-[2px]' : 'p-3.5 bg-[#08090B] border border-white/10 rounded-sm'}>
          <p className={`text-[10px] font-mono uppercase tracking-wider ${cockpit ? 'text-[#6FA1BC]' : 'text-[#9B8050]'}`}>
            Total App Cache Used
          </p>
          <p className={`font-mono text-xl tabular-nums mt-1 ${cockpit ? 'text-[#2EF2A8] font-bold' : 'text-[#EFE3C8]'}`}>
            {readiness?.storageUsageBytes !== null && readiness?.storageUsageBytes !== undefined
              ? formatBytes(readiness.storageUsageBytes)
              : formatBytes(totalDownloadedBytes)}
          </p>
          <p className={`text-[11px] mt-0.5 ${cockpit ? 'font-mono text-[#6E92A8]' : 'text-[#E5E5E5]/55'}`}>
            {readiness?.storageQuotaBytes
              ? `of ${formatBytes(readiness.storageQuotaBytes)} device quota`
              : 'Managed by browser storage'}
          </p>
        </div>

        <div className={cockpit ? 'p-3.5 bg-[#04080D] border border-[#193446] rounded-[2px] flex flex-col justify-between gap-2' : 'p-3.5 bg-[#08090B] border border-white/10 rounded-sm flex flex-col justify-between gap-2'}>
          <div className={`flex items-center justify-between text-[10px] font-mono uppercase tracking-wider ${cockpit ? 'text-[#6FA1BC]' : 'text-[#9B8050]'}`}>
            <span>Narrator Download Mode</span>
            <Headphones className={`w-3.5 h-3.5 ${cockpit ? 'text-[#34D8F8]' : 'text-[#C0A36A]'}`} />
          </div>
          <select
            aria-label="Choose narrator download preference"
            value={narratorMode}
            onChange={(e) => setNarratorMode(e.target.value as 'current' | 'both')}
            className={
              cockpit
                ? 'w-full bg-[#0A131C] border border-[#25546D] rounded-[2px] px-2.5 py-1.5 font-mono text-xs text-[#EAF7FF] focus:outline-none focus:border-[#34D8F8]'
                : 'w-full bg-[#15171B] border border-white/15 rounded-sm px-2.5 py-1.5 text-xs text-[#E5E5E5] focus:outline-none focus:border-[#C0A36A]'
            }
          >
            {NARRATOR_CHOICES.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {usagePct !== null && (
        cockpit ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#6FA1BC]">
              <span>Browser Storage Utilization</span>
              <span className="text-[#6EE7FF] tabular-nums">{usagePct.toFixed(1)}%</span>
            </div>
            <CockpitLedBar
              ratio={usagePct / 100}
              segments={24}
              tone={usagePct > 80 ? 'amber' : 'cyan'}
            />
          </div>
        ) : (
          <div className="space-y-1">
            <div className="h-1.5 w-full bg-[#08090B] rounded-sm overflow-hidden border border-white/10">
              <div
                className="h-full bg-gradient-to-r from-[#9B8050] to-[#C0A36A] transition-all"
                style={{ width: `${usagePct}%` }}
              />
            </div>
            <p className="text-[11px] text-[#E5E5E5]/55 font-mono tabular-nums">
              Browser storage utilization: {usagePct.toFixed(1)}%
            </p>
          </div>
        )
      )}

      {errorMsg && (
        <p className="text-xs font-mono text-[#FF8A93] bg-[#260D11] border border-[#EF4444]/50 rounded-[2px] px-3 py-2">
          {errorMsg}
        </p>
      )}

      {/* Downloaded Cases List */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className={cockpit ? 'text-xs font-mono uppercase tracking-[0.16em] text-[#6EE7FF]' : 'text-sm font-medium text-[#D8C7A3]'}>
            Downloaded Case Packs ({downloads.length})
          </h4>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPickerOpen((v) => !v)}
              className={
                cockpit
                  ? 'px-3 py-1.5 font-mono text-xs uppercase tracking-wider bg-[#0B2A38] hover:bg-[#103D52] border border-[#34D8F8] text-[#EAF7FF] rounded-[2px] flex items-center gap-1.5 cursor-pointer transition-colors'
                  : 'px-3 py-1.5 text-xs bg-[#8B0000] hover:bg-[#B32632] text-[#E5E5E5] rounded-sm flex items-center gap-1.5 cursor-pointer transition-colors'
              }
            >
              <Download className="w-3.5 h-3.5" />
              {pickerOpen ? 'Hide Case Picker' : 'Download Cases'}
            </button>
            {downloads.length > 0 && (
              confirmClearAll ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleClearAll()}
                    className="px-2.5 py-1.5 text-xs bg-[#B32632] text-white rounded-[2px] cursor-pointer"
                  >
                    Confirm Clear All
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className={`px-2.5 py-1.5 text-xs border rounded-[2px] cursor-pointer ${cockpit ? 'border-[#25546D] text-[#8FB1C6]' : 'border-white/15 text-[#E5E5E5]/75'}`}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className={
                    cockpit
                      ? 'px-3 py-1.5 font-mono text-xs border border-[#25546D] hover:border-[#EF4444]/70 text-[#8FB1C6] hover:text-[#FF8A93] rounded-[2px] flex items-center gap-1.5 cursor-pointer transition-colors'
                      : 'px-3 py-1.5 text-xs border border-white/15 hover:border-[#B32632]/60 text-[#E5E5E5]/75 hover:text-[#F2A6AC] rounded-sm flex items-center gap-1.5 cursor-pointer transition-colors'
                  }
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear All
                </button>
              )
            )}
          </div>
        </div>

        {downloads.length === 0 ? (
          <p className={cockpit ? 'text-xs font-mono text-[#7EA3B8] p-4 bg-[#04080D] border border-[#193446] rounded-[2px]' : 'text-xs text-[#E5E5E5]/60 p-4 bg-[#08090B] border border-white/10 rounded-sm'}>
            No individual audio/photo packs downloaded yet. All {totalCases} case dossiers can still be read offline; tap <strong className={cockpit ? 'text-[#6EE7FF]' : 'text-[#D8C7A3]'}>Download Cases</strong> above or open any dossier to save its photos and studio narration for offline listening.
          </p>
        ) : (
          <div className={cockpit ? 'divide-y divide-[#142D3C] border border-[#193446] rounded-[2px] bg-[#04080D]' : 'divide-y divide-white/10 border border-white/10 rounded-sm bg-[#08090B]'}>
            {downloads.map((item) => (
              <div
                key={item.caseId}
                className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenCase?.({
                        id: item.caseId,
                        caseNumber: item.caseNumber,
                        title: item.title,
                        municipality: item.municipality,
                      })
                    }
                    className="text-left group cursor-pointer"
                  >
                    <p className={`text-[11px] font-mono ${cockpit ? 'text-[#6EE7FF]' : 'text-[#9B8050]'}`}>
                      {item.caseNumber} · {item.municipality}
                    </p>
                    <p className={`text-sm font-medium truncate ${cockpit ? 'text-[#EAF7FF] group-hover:text-[#6EE7FF]' : 'text-[#E5E5E5] group-hover:text-[#D8C7A3]'}`}>
                      {item.title}
                    </p>
                  </button>
                  <p className={`text-[11px] mt-0.5 font-mono ${cockpit ? 'text-[#7EA3B8]' : 'text-[#E5E5E5]/60'}`}>
                    {formatBytes(item.bytes)} · {item.audioCount} audio · {item.imageCount} photo
                    {item.imageCount === 1 ? '' : 's'} ·{' '}
                    {item.narrators.map((n) => (n === 'am_michael' ? 'Michael' : 'Heart')).join(' & ')}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {onOpenCase && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenCase({
                          id: item.caseId,
                          caseNumber: item.caseNumber,
                          title: item.title,
                          municipality: item.municipality,
                        })
                      }
                      className={
                        cockpit
                          ? 'px-2.5 py-1.5 font-mono text-xs border border-[#25546D] text-[#7CEBFF] hover:border-[#34D8F8] rounded-[2px] cursor-pointer'
                          : 'px-2.5 py-1.5 text-xs border border-[#9B8050]/40 text-[#D8C7A3] hover:border-[#D8C7A3] rounded-sm cursor-pointer'
                      }
                    >
                      Open
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleRemoveCase(item.caseId)}
                    aria-label={`Remove offline download for ${item.title}`}
                    className={
                      cockpit
                        ? 'px-2.5 py-1.5 font-mono text-xs border border-[#25546D] hover:border-[#EF4444]/70 text-[#8FB1C6] hover:text-[#FF8A93] rounded-[2px] flex items-center gap-1 cursor-pointer'
                        : 'px-2.5 py-1.5 text-xs border border-white/15 hover:border-[#B32632]/60 text-[#E5E5E5]/70 hover:text-[#F2A6AC] rounded-sm flex items-center gap-1 cursor-pointer'
                    }
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Expandable Case Download Picker */}
      {pickerOpen && (
        <div className={`space-y-3 pt-3 border-t ${cockpit ? 'border-[#163142]' : 'border-white/10'}`}>
          <div className="relative">
            <Search className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${cockpit ? 'text-[#34D8F8]' : 'text-[#9B8050]'}`} />
            <input
              type="text"
              value={pickerQuery}
              onChange={(e) => setPickerQuery(e.target.value)}
              placeholder={`Search any of the ${totalCases} cases to download...`}
              className={
                cockpit
                  ? 'w-full min-h-[40px] bg-[#04080D] border border-[#25546D] rounded-[2px] pl-9 pr-3 font-mono text-xs text-[#EAF7FF] placeholder:text-[#5B8196] focus:outline-none focus:border-[#34D8F8]'
                  : 'w-full min-h-[40px] bg-[#08090B] border border-white/15 rounded-sm pl-9 pr-3 text-xs text-[#E5E5E5] focus:outline-none focus:border-[#C0A36A]'
              }
            />
          </div>

          <div className={cockpit ? 'max-h-72 overflow-y-auto divide-y divide-[#142D3C] border border-[#193446] rounded-[2px] bg-[#04080D]' : 'max-h-72 overflow-y-auto divide-y divide-white/10 border border-white/10 rounded-sm bg-[#08090B]'}>
            {pickerCases.map((c) => {
              const isDownloaded = downloadedIds.has(c.id);
              const isBusy = downloadingId === c.id;
              return (
                <div
                  key={c.id}
                  className="p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className={`text-[11px] font-mono ${cockpit ? 'text-[#6EE7FF]' : 'text-[#9B8050]'}`}>
                      {c.caseNumber} · {c.municipality}
                    </p>
                    <p className={`text-xs font-medium truncate ${cockpit ? 'text-[#EAF7FF]' : 'text-[#E5E5E5]'}`}>{c.title}</p>
                  </div>
                  <button
                    type="button"
                    disabled={Boolean(downloadingId)}
                    onClick={() => void handleDownloadCase(c)}
                    className={`px-3 py-1.5 text-xs rounded-[2px] border flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                      isDownloaded
                        ? cockpit
                          ? 'border-[#2EF2A8]/55 bg-[#061A15] text-[#2EF2A8] hover:border-[#2EF2A8]'
                          : 'border-[#3D8B66]/55 bg-[#101C16] text-[#8AD9B0] hover:border-[#7AC79C]'
                        : cockpit
                        ? 'border-[#25546D] bg-[#0A131C] text-[#7CEBFF] hover:border-[#34D8F8] font-mono'
                        : 'border-[#9B8050]/45 bg-[#15171B] text-[#D8C7A3] hover:border-[#C0A36A]'
                    } disabled:opacity-50`}
                  >
                    {isBusy ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        {downloadProgress ? `${downloadProgress.pct}%` : 'Saving…'}
                      </>
                    ) : isDownloaded ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Update
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" />
                        Download
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
