import {caseLink,sharePublic} from '../lib/publicSharing';
import { trackVisitor } from '../lib/visitorIntelligence';
import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  CheckCircle2,
  Download,
  FolderOpen,
  BookmarkCheck,
  ExternalLink,
  Flag,
  Headphones,
  Loader2,
  Play,
  Printer,
  RotateCcw,
  Share2,
  ShieldAlert,
  Sparkles,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { CaseFile } from '../types';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { NarrateButton, useNarration } from '../lib/narration';
import {
  OFFLINE_CHANGE_EVENT,
  PROGRESS_CHANGE_EVENT,
  downloadCaseForOffline,
  formatBytes,
  formatPlaybackClock,
  getOfflineCaseRecord,
  getReadingProgressForCase,
  removeOfflineCase,
  saveReadingProgress,
  type CaseDetailTab,
  type OfflineCaseRecord,
  type OfflineDownloadProgress,
  type ReadingProgressEntry,
} from '../lib/offlineArchive';
import { CaseCoverPlate } from './CaseCoverPlate';
import { CaseFieldPulse } from './CaseFieldPulse';
import { DossierShareCardModal } from './DossierShareCardModal';
import { ThenVsNowSlider } from './ThenVsNowSlider';
import { recordPassportCaseRead } from '../lib/passportStamps';
import { User } from 'firebase/auth';

interface CaseFileDetailProps {
  caseFile: CaseFile;
  allCases: CaseFile[];
  isSaved: boolean;
  onToggleSave: (caseFile: CaseFile) => void;
  onOpenWorkspace?: (caseFile: CaseFile) => void;
  onBack: () => void;
  onOpenCase: (caseFile: CaseFile) => void;
  user: User | null;
  onRequireSignIn: () => void;
}

export const CaseFileDetail: React.FC<CaseFileDetailProps> = ({
  caseFile,
  allCases,
  isSaved,
  onToggleSave,
  onOpenWorkspace,
  onBack,
  onOpenCase,
  user,
  onRequireSignIn,
}) => {
  const { voice, playText, getCaseResumeEntry, clearResumeEntry } = useNarration();

  const [savedProgress] = useState<ReadingProgressEntry | null>(() =>
    getReadingProgressForCase(caseFile.id)
  );
  const [activeSection, setActiveSection] = useState<CaseDetailTab>(
    () => savedProgress?.tab ?? 'overview'
  );
  const [resumePrompt, setResumePrompt] = useState<ReadingProgressEntry | null>(() =>
    savedProgress && (savedProgress.scrollY >= 180 || savedProgress.tab !== 'overview')
      ? savedProgress
      : null
  );
  const [caseResumeAudio, setCaseResumeAudio] = useState(() => getCaseResumeEntry(caseFile.id));
  const [offlineRecord, setOfflineRecord] = useState<OfflineCaseRecord | null>(() =>
    getOfflineCaseRecord(caseFile.id)
  );
  const [downloadingOffline, setDownloadingOffline] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<OfflineDownloadProgress | null>(null);
  const [offlineError, setOfflineError] = useState('');
  const [shareNote, setShareNote] = useState('');
  const [showShareCard, setShowShareCard] = useState(false);
  const [showCorrection, setShowCorrection] = useState(false);
  const [correctionMsg, setCorrectionMsg] = useState('');
  const [correctionRef, setCorrectionRef] = useState('');
  const [correctionState, setCorrectionState] = useState<'idle' | 'saving' | 'done' | 'error'>('idle');
  const activeSectionRef = useRef<CaseDetailTab>(activeSection);

  useEffect(() => {
    recordPassportCaseRead(caseFile.id);
  }, [caseFile.id]);

  useEffect(() => {
    activeSectionRef.current = activeSection;
  }, [activeSection]);

  // Sync offline status & resume listening entries when changed elsewhere
  useEffect(() => {
    const syncOffline = () => setOfflineRecord(getOfflineCaseRecord(caseFile.id));
    const syncProgress = () => setCaseResumeAudio(getCaseResumeEntry(caseFile.id));
    syncOffline();
    syncProgress();
    window.addEventListener(OFFLINE_CHANGE_EVENT, syncOffline);
    window.addEventListener(PROGRESS_CHANGE_EVENT, syncProgress);
    return () => {
      window.removeEventListener(OFFLINE_CHANGE_EVENT, syncOffline);
      window.removeEventListener(PROGRESS_CHANGE_EVENT, syncProgress);
    };
  }, [caseFile.id, getCaseResumeEntry]);

  // Persist Continue Reading position (active tab + scroll depth) cleanly
  useEffect(() => {
    let timer: number | null = null;
    const persistPosition = () => {
      const scrollY = window.scrollY || 0;
      const docHeight = Math.max(
        1,
        document.documentElement.scrollHeight - window.innerHeight
      );
      const scrollPct = Math.min(100, Math.max(0, Math.round((scrollY / docHeight) * 100)));
      if (scrollY >= 80 || activeSectionRef.current !== 'overview') {
        saveReadingProgress({
          caseId: caseFile.id,
          caseNumber: caseFile.caseNumber,
          title: caseFile.title,
          municipality: caseFile.municipality,
          tab: activeSectionRef.current,
          scrollY,
          scrollPct,
        });
      }
    };

    const onScroll = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        persistPosition();
      }, 450);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      persistPosition();
      window.removeEventListener('scroll', onScroll);
    };
  }, [caseFile.id, caseFile.caseNumber, caseFile.title, caseFile.municipality]);

  useEffect(() => {
    if (activeSection !== 'overview') {
      saveReadingProgress({
        caseId: caseFile.id,
        caseNumber: caseFile.caseNumber,
        title: caseFile.title,
        municipality: caseFile.municipality,
        tab: activeSection,
        scrollY: window.scrollY || 0,
        scrollPct: 0,
      });
    }
  }, [activeSection, caseFile.id, caseFile.caseNumber, caseFile.title, caseFile.municipality]);

  const handleDownloadOffline = async () => {
    if (downloadingOffline) return;
    setOfflineError('');
    setDownloadingOffline(true);
    setDownloadProgress({ completed: 0, total: 1, pct: 5, bytes: 0, stage: 'preparing' });
    try {
      const mediaUrls = (caseFile.media || [])
        .map((m) => m.imageUrl)
        .filter((u): u is string => Boolean(u));
      const rec = await downloadCaseForOffline(
        {
          id: caseFile.id,
          caseNumber: caseFile.caseNumber,
          title: caseFile.title,
          municipality: caseFile.municipality,
          coverImage: caseFile.coverImage,
          mediaUrls,
        },
        {
          narrators: [voice],
          onProgress: (p) => setDownloadProgress(p),
        }
      );
      setOfflineRecord(rec);
      trackVisitor('eng_offline_download');
    } catch (err) {
      setOfflineError(err instanceof Error ? err.message : 'Unable to save case offline.');
    } finally {
      setDownloadingOffline(false);
      setDownloadProgress(null);
    }
  };

  const handleRemoveOffline = async () => {
    setOfflineError('');
    await removeOfflineCase(caseFile.id);
    setOfflineRecord(null);
  };

  const handleResumeCaseAudio = (restart = false) => {
    if (!caseResumeAudio) return;
    if (!restart) trackVisitor('eng_audio_resume');
    const sec = caseResumeAudio.section;
    if (sec === 'fact-vs-folklore') setActiveSection('fact');
    else if (sec === 'timeline') setActiveSection('timeline');
    else if (sec === 'sources') setActiveSection('sources');
    else setActiveSection('overview');

    void playText(caseResumeAudio.id, caseResumeAudio.title, caseFile.summary, {
      caseId: caseFile.id,
      section: sec,
      narrator: caseResumeAudio.narrator,
      startTimeSec: restart ? 0 : caseResumeAudio.currentTime,
      restart,
    });
  };

  const handleJumpToSavedReading = () => {
    if (!resumePrompt) return;
    trackVisitor('eng_continue_reading');
    setActiveSection(resumePrompt.tab);
    const targetY = resumePrompt.scrollY;
    setResumePrompt(null);
    window.setTimeout(() => {
      window.scrollTo({ top: targetY, behavior: 'smooth' });
    }, 80);
  };

  const relatedCases = (caseFile.relatedCaseIds || [])
    .map((id) => allCases.find((c) => c.id === id))
    .filter(Boolean) as CaseFile[];

  const shareUrl=caseLink(caseFile);
  const handleShare = async () => {
    if(!shareUrl)return;
    trackVisitor('share_click');
    const result=await sharePublic(caseFile.caseNumber+' — '+caseFile.title+' | ChestCo. After Dark',shareUrl);
    setShareNote(result);
    if(result!=='Copy link manually')window.setTimeout(()=>setShareNote(''),2500);
  };

  const handleCorrectionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireSignIn();
      return;
    }
    if (!user.emailVerified || user.isAnonymous) {
      setCorrectionState('error');
      return;
    }
    if (correctionMsg.trim().length < 10) {
      setCorrectionState('error');
      return;
    }

    setCorrectionState('saving');
    try {
      await addDoc(collection(db, 'corrections'), {
        caseId: caseFile.id,
        caseTitle: caseFile.title.slice(0, 200),
        message: correctionMsg.trim().slice(0, 2000),
        sourceReference: correctionRef.trim().slice(0, 500),
        status: 'Open',
        submitterUid: user.uid,
        createdAt: serverTimestamp(),
      });
      trackVisitor('eng_correction_sent');
      setCorrectionState('done');
      setCorrectionMsg('');
      setCorrectionRef('');
    } catch (error) {
      setCorrectionState('error');
      handleFirestoreError(error, OperationType.CREATE, 'corrections');
    }
  };

  return (
    <article className="space-y-8 pb-12">
      {/* Top Action Ribbon */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#9B8050]/25 pb-4">
        <button
          onClick={onBack}
          className="min-h-[42px] px-3 py-2 text-sm text-[#D8C7A3] hover:text-[#E5E5E5] flex items-center gap-2 cursor-pointer transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Archive
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {offlineRecord ? (
            <div className="inline-flex items-center rounded-sm border border-[#3D8B66]/55 bg-[#101C16] text-xs text-[#8AD9B0]">
              <span className="min-h-[42px] px-3 py-2 flex items-center gap-1.5 whitespace-nowrap">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                Offline ({formatBytes(offlineRecord.bytes)})
              </span>
              <button
                type="button"
                onClick={() => void handleRemoveOffline()}
                aria-label="Remove offline download for this case"
                title="Remove offline download"
                className="min-h-[42px] px-2.5 border-l border-[#3D8B66]/35 hover:bg-[#261114] hover:text-[#F2A6AC] cursor-pointer transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={downloadingOffline}
              onClick={() => void handleDownloadOffline()}
              className="min-h-[42px] px-3.5 py-2 text-xs font-medium bg-[#15171B] hover:bg-[#1D2026] border border-[#9B8050]/40 rounded-sm text-[#D8C7A3] flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {downloadingOffline ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Saving {downloadProgress ? `${downloadProgress.pct}%` : '…'}
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  Save Offline
                </>
              )}
            </button>
          )}
          {onOpenWorkspace&&<button type="button" onClick={()=>onOpenWorkspace(caseFile)} className="min-h-[42px] px-3.5 py-2 text-xs font-medium bg-[#15171B] hover:bg-[#1D2026] border border-[#9B8050]/30 rounded-sm text-[#D8C7A3] flex items-center gap-1.5"><FolderOpen className="w-4 h-4"/>Research in workspace</button>}
          <button
            onClick={() => onToggleSave(caseFile)}
            className="min-h-[42px] px-3.5 py-2 text-xs font-medium bg-[#15171B] hover:bg-[#1D2026] border border-[#9B8050]/30 rounded-sm text-[#D8C7A3] flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
          >
            {isSaved ? <BookmarkCheck className="w-4 h-4 text-[#B32632]" /> : <Bookmark className="w-4 h-4" />}
            {isSaved ? 'Saved' : 'Save Dossier'}
          </button>
          <button
            type="button"
            onClick={() => {
              document.body.classList.add('print-case-sheet-mode');
              const cleanup = () => {
                document.body.classList.remove('print-case-sheet-mode');
                window.removeEventListener('afterprint', cleanup);
              };
              window.addEventListener('afterprint', cleanup);
              window.print();
              window.setTimeout(cleanup, 1500);
            }}
            className="min-h-[42px] px-3.5 py-2 text-xs font-medium bg-[#15171B] hover:bg-[#1D2026] border border-[#9B8050]/35 rounded-sm text-[#D8C7A3] flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            Print Field Sheet
          </button>
          {shareUrl&&<button type="button"
            onClick={handleShare}
            className="min-h-[42px] px-3.5 py-2 text-xs font-medium bg-[#15171B] hover:bg-[#1D2026] border border-white/10 rounded-sm text-[#E5E5E5]/85 flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Share2 className="w-4 h-4" />
            {shareNote || 'Share'}
          </button>}
          <button
            type="button"
            onClick={() => setShowShareCard(true)}
            className="min-h-[42px] px-3.5 py-2 text-xs font-medium bg-[#1F1517] hover:bg-[#2E1A1E] border border-[#B32632]/50 rounded-sm text-[#F5EFE3] flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4 text-[#D8C7A3]" />
            Create Share Card
          </button>
          {shareUrl&&shareNote==='Copy link manually'&&<input className="w-full min-w-0 bg-black text-xs" aria-label="Public case link" readOnly value={shareUrl} onFocus={e=>e.currentTarget.select()}/>}
        </div>
      </div>

      <DossierShareCardModal
        caseFile={caseFile}
        open={showShareCard}
        onClose={() => setShowShareCard(false)}
      />

      {offlineError && (
        <div className="p-3 bg-[#261114] border border-[#B32632]/45 rounded-sm text-xs text-[#F2A6AC] flex items-center justify-between gap-2">
          <span>{offlineError}</span>
          <button
            type="button"
            onClick={() => setOfflineError('')}
            aria-label="Dismiss offline error"
            className="cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Continue Reading & Resume Listening Quick Prompts */}
      {(resumePrompt || caseResumeAudio) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {resumePrompt && (
            <div className="p-3.5 bg-[#15171B] border border-[#C0A36A]/40 rounded-sm flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#C0A36A] flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5" />
                  Continue Reading
                </p>
                <p className="text-xs text-[#E5E5E5]/85 truncate mt-0.5">
                  Previous spot: {resumePrompt.tab === 'fact' ? 'Fact vs. Folklore' : resumePrompt.tab.charAt(0).toUpperCase() + resumePrompt.tab.slice(1)}
                  {resumePrompt.scrollPct > 0 ? ` (${resumePrompt.scrollPct}%)` : ''}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleJumpToSavedReading}
                  className="px-3 py-1.5 text-xs bg-[#8B0000] hover:bg-[#B32632] text-[#E5E5E5] rounded-sm cursor-pointer whitespace-nowrap"
                >
                  Jump Back
                </button>
                <button
                  type="button"
                  onClick={() => setResumePrompt(null)}
                  aria-label="Dismiss continue reading prompt"
                  className="p-1 text-[#E5E5E5]/50 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {caseResumeAudio && (
            <div className="p-3.5 bg-[#15171B] border border-[#C0A36A]/40 rounded-sm flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#C0A36A] flex items-center gap-1.5">
                  <Headphones className="w-3.5 h-3.5" />
                  Resume Listening · {formatPlaybackClock(caseResumeAudio.currentTime)}
                </p>
                <p className="text-xs text-[#E5E5E5]/85 truncate mt-0.5">
                  {caseResumeAudio.title} ({caseResumeAudio.narrator === 'am_michael' ? 'Michael' : 'Heart'})
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleResumeCaseAudio(false)}
                  className="px-3 py-1.5 text-xs bg-[#1F1A12] hover:bg-[#2C2418] border border-[#C0A36A]/55 text-[#EFE3C8] rounded-sm flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-3 h-3 fill-current" />
                  Resume
                </button>
                <button
                  type="button"
                  onClick={() => handleResumeCaseAudio(true)}
                  aria-label="Start narration over from beginning"
                  title="Start over"
                  className="p-1.5 border border-white/15 hover:border-[#9B8050] text-[#D8C7A3] rounded-sm cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearResumeEntry(caseResumeAudio.id);
                    setCaseResumeAudio(null);
                  }}
                  aria-label="Dismiss resume listening prompt"
                  className="p-1 text-[#E5E5E5]/50 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Case Header / Accession Banner */}
      <header className="space-y-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-[#9B8050]">
          <span>{caseFile.caseNumber}</span>
          <span aria-hidden="true">·</span>
          <span>{caseFile.municipality}</span>
          {caseFile.historicVillage && (
            <>
              <span aria-hidden="true">·</span>
              <span>{caseFile.historicVillage}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span>{caseFile.category}</span>
        </div>

        <h1 className="text-4xl sm:text-5xl font-editorial font-semibold text-[#E5E5E5] leading-tight">
          {caseFile.title}
        </h1>

        {caseFile.alternateNames && caseFile.alternateNames.length > 0 && (
          <p className="text-sm font-editorial italic text-[#D8C7A3]/80">
            Also known as: {caseFile.alternateNames.join(' · ')}
          </p>
        )}

        <figure className="overflow-hidden border border-[#9B8050]/30 rounded-sm bg-[#15171B] max-w-4xl">
          <CaseCoverPlate
            caseFile={caseFile}
            className="h-56 sm:h-72 lg:h-80"
            showBadge={Boolean(caseFile.coverImage)}
            captionInside={Boolean(caseFile.coverImage)}
          />
          {!caseFile.coverImage && (
            <figcaption className="px-4 py-2 text-[11px] text-[#D8C7A3]/75 border-t border-[#9B8050]/15">
              Dedicated artwork for {caseFile.caseNumber} is queued for its own unique image batch — no placeholder photo from another case is reused here.
            </figcaption>
          )}
        </figure>

        <div className="flex flex-wrap items-start justify-between gap-4 max-w-4xl">
          <p className="text-base text-[#E5E5E5]/85 leading-relaxed max-w-3xl">
            {caseFile.summary}
          </p>
          <NarrateButton
            id={`${caseFile.id}-overview`}
            caseId={caseFile.id}
            section="overview"
            title={`${caseFile.caseNumber} Overview`}
            label="Listen to Overview"
            text={`${caseFile.title}, in ${caseFile.municipality}, Chester County, Pennsylvania. Case file ${caseFile.caseNumber}. ${caseFile.summary}`}
          />
        </div>

        {/* Quiet unboxed classification metadata */}
        <div className="pt-2 text-xs text-[#D8C7A3]/85 flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="text-[#9B8050] font-mono uppercase tracking-wider">Classification:</span>
          {caseFile.classifications.map((cls, idx) => (
            <React.Fragment key={cls}>
              {idx > 0 && <span aria-hidden="true">·</span>}
              <span>{cls}</span>
            </React.Fragment>
          ))}
        </div>

        {(caseFile.accessStatus === 'Private Property' || caseFile.accessStatus === 'Restricted') && (
          <div className="p-4 bg-[#8B0000]/15 border border-[#B32632]/40 rounded-sm flex gap-3 items-start max-w-3xl">
            <ShieldAlert className="w-5 h-5 text-[#B32632] shrink-0 mt-0.5" />
            <div className="text-sm text-[#E5E5E5]/90">
              <strong className="text-[#D8C7A3] font-medium">Access Notice ({caseFile.accessStatus}): </strong>
              {caseFile.accessNote}
            </div>
          </div>
        )}

        {caseFile.countyBoundaryNote && (
          <p className="text-xs text-[#D8C7A3]/75 italic max-w-3xl">
            Boundary note: {caseFile.countyBoundaryNote}
          </p>
        )}
      </header>

      {/* Dossier Metadata Definition Grid */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-x-6 gap-y-4 py-5 border-y border-[#9B8050]/20 text-xs">
        <div>
          <dt className="font-mono text-[#9B8050] uppercase tracking-wider mb-1">Period</dt>
          <dd className="text-[#E5E5E5]/90">{caseFile.historicalPeriod}</dd>
        </div>
        <div>
          <dt className="font-mono text-[#9B8050] uppercase tracking-wider mb-1">Earliest Account</dt>
          <dd className="text-[#E5E5E5]/90">{caseFile.earliestDocumentedAccount || 'Unknown'}</dd>
        </div>
        <div>
          <dt className="font-mono text-[#9B8050] uppercase tracking-wider mb-1">Access Status</dt>
          <dd className="text-[#E5E5E5]/90">{caseFile.accessStatus}</dd>
        </div>
        <div>
          <dt className="font-mono text-[#9B8050] uppercase tracking-wider mb-1">Site Condition</dt>
          <dd className="text-[#E5E5E5]/90">{caseFile.currentStatus}</dd>
        </div>
        <div>
          <dt className="font-mono text-[#9B8050] uppercase tracking-wider mb-1">Added</dt>
          <dd className="font-mono tabular-nums text-[#E5E5E5]/90">{caseFile.dateAdded}</dd>
        </div>
        <div>
          <dt className="font-mono text-[#9B8050] uppercase tracking-wider mb-1">Last Reviewed</dt>
          <dd className="font-mono tabular-nums text-[#E5E5E5]/90">{caseFile.dateLastReviewed}</dd>
        </div>
      </section>

      {/* 1-Tap Community Field Pulse Check-In */}
      <CaseFieldPulse caseId={caseFile.id} caseTitle={caseFile.title} />

      {/* Segmented Section Tabs */}
      <div className="flex flex-wrap gap-1 p-1 bg-[#15171B] border border-[#9B8050]/20 rounded-sm w-fit">
        {(
          [
            ['overview', 'Record & Legend'],
            ['fact', 'Fact vs. Folklore'],
            ['timeline', 'Timeline'],
            ['sources', `Sources (${caseFile.sources.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setActiveSection(key)}
            className={`min-h-[40px] px-4 py-2 text-xs font-medium rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
              activeSection === key
                ? 'bg-[#8B0000] text-[#E5E5E5]'
                : 'text-[#D8C7A3]/80 hover:text-[#E5E5E5]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Main Content Area */}
      {activeSection === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-8 space-y-8">
            {/* The Historical Record */}
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
                <h2 className="text-3xl font-editorial text-[#D8C7A3]">
                  The Historical Record
                </h2>
                <NarrateButton
                  compact
                  id={`${caseFile.id}-history`}
                  caseId={caseFile.id}
                  section="history"
                  title={`${caseFile.caseNumber} Historical Record`}
                  text={`The Historical Record for ${caseFile.title}. ${caseFile.historicalRecord.significance}. Original purpose: ${caseFile.historicalRecord.originalPurpose}. Documented events: ${caseFile.historicalRecord.documentedEvents.join('. ')}`}
                />
              </div>
              <p className="text-sm sm:text-base text-[#E5E5E5]/85 leading-relaxed">
                {caseFile.historicalRecord.significance}
              </p>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-3 text-sm">
                <div>
                  <dt className="text-xs font-mono text-[#9B8050] uppercase mb-1">Original Purpose</dt>
                  <dd className="text-[#E5E5E5]/85">{caseFile.historicalRecord.originalPurpose}</dd>
                </div>
                {caseFile.historicalRecord.constructionDate && (
                  <div>
                    <dt className="text-xs font-mono text-[#9B8050] uppercase mb-1">Construction / Date</dt>
                    <dd className="text-[#E5E5E5]/85">{caseFile.historicalRecord.constructionDate}</dd>
                  </div>
                )}
                {caseFile.historicalRecord.formerOwners && (
                  <div>
                    <dt className="text-xs font-mono text-[#9B8050] uppercase mb-1">Historical Ownership</dt>
                    <dd className="text-[#E5E5E5]/85">{caseFile.historicalRecord.formerOwners}</dd>
                  </div>
                )}
                {caseFile.historicalRecord.architecture && (
                  <div>
                    <dt className="text-xs font-mono text-[#9B8050] uppercase mb-1">Architecture / Site</dt>
                    <dd className="text-[#E5E5E5]/85">{caseFile.historicalRecord.architecture}</dd>
                  </div>
                )}
              </dl>
              <div>
                <h3 className="text-sm font-mono text-[#9B8050] uppercase tracking-wider mb-2">
                  Documented Events
                </h3>
                <ul className="space-y-2 text-sm text-[#E5E5E5]/85 leading-relaxed list-disc pl-5">
                  {caseFile.historicalRecord.documentedEvents.map((ev, i) => (
                    <li key={i}>{ev}</li>
                  ))}
                </ul>
              </div>
            </section>

            {/* Interactive Then vs. Now Archival Plate Reveal */}
            {caseFile.coverImage && (
              <section aria-label="Then versus Now archival photo comparison">
                <ThenVsNowSlider caseFile={caseFile} />
              </section>
            )}

            {/* The Legend */}
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
                <h2 className="text-3xl font-editorial text-[#D8C7A3]">
                  The Legend
                </h2>
                <NarrateButton
                  compact
                  id={`${caseFile.id}-legend`}
                  caseId={caseFile.id}
                  section="legend"
                  title={`${caseFile.caseNumber} The Legend`}
                  text={`The Legend of ${caseFile.title}. ${caseFile.legend.overview}. ${caseFile.legend.earliestPublished ? `Earliest documented version: ${caseFile.legend.earliestPublished}.` : ''} ${(caseFile.legend.variations || []).join('. ')}`}
                />
              </div>
              <p className="text-sm sm:text-base text-[#E5E5E5]/85 leading-relaxed">
                {caseFile.legend.overview}
              </p>
              {caseFile.legend.earliestPublished && (
                <p className="text-sm text-[#D8C7A3]/85">
                  <strong className="font-medium text-[#9B8050]">Earliest documented version: </strong>
                  {caseFile.legend.earliestPublished}
                </p>
              )}
              {caseFile.legend.variations && caseFile.legend.variations.length > 0 && (
                <ul className="space-y-1.5 text-sm text-[#E5E5E5]/80 list-disc pl-5">
                  {caseFile.legend.variations.map((v, i) => (
                    <li key={i}>{v}</li>
                  ))}
                </ul>
              )}
            </section>

            {/* Reported Paranormal Activity */}
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
                <h2 className="text-3xl font-editorial text-[#D8C7A3]">
                  Reported Paranormal Activity
                </h2>
                {caseFile.reportedActivity.length > 0 && (
                  <NarrateButton
                    compact
                    id={`${caseFile.id}-activity`}
                    caseId={caseFile.id}
                    section="activity"
                    title={`${caseFile.caseNumber} Reported Activity`}
                    text={`Reported paranormal activity for ${caseFile.title}. ${caseFile.reportedActivity.map((a) => `${a.summary} Period: ${a.period}. Attribution: ${a.attribution}.`).join(' ')}`}
                  />
                )}
              </div>
              {caseFile.reportedActivity.length === 0 ? (
                <p className="text-sm text-[#E5E5E5]/65 italic">
                  No formally attributed paranormal reports are currently cataloged for this location. Historical documentation takes precedence over speculation.
                </p>
              ) : (
                <div className="space-y-4">
                  {caseFile.reportedActivity.map((acc, i) => (
                    <div key={i} className="p-4 bg-[#15171B] border border-[#9B8050]/20 rounded-sm space-y-2">
                      <p className="text-sm text-[#E5E5E5]/90 leading-relaxed">{acc.summary}</p>
                      <p className="text-xs text-[#9B8050]">
                        Period: {acc.period} · Attribution: {acc.attribution} · Basis: {acc.evidenceType}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Alternative Explanations */}
            {caseFile.alternativeExplanations.length > 0 && (
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
                  <h2 className="text-3xl font-editorial text-[#D8C7A3]">
                    Alternative Explanations
                  </h2>
                  <NarrateButton
                    compact
                    id={`${caseFile.id}-alternatives`}
                    caseId={caseFile.id}
                    section="alternatives"
                    title={`${caseFile.caseNumber} Alternative Explanations`}
                    text={`Alternative explanations for ${caseFile.title}. ${caseFile.alternativeExplanations.join('. ')}`}
                  />
                </div>
                <ul className="space-y-2 text-sm text-[#E5E5E5]/85 leading-relaxed list-disc pl-5">
                  {caseFile.alternativeExplanations.map((exp, i) => (
                    <li key={i}>{exp}</li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          {/* Right Margin Column */}
          <aside className="lg:col-span-4 space-y-6">
            {/* Media Archive Card */}
            <div className="p-5 bg-[#15171B] border border-[#9B8050]/20 rounded-sm space-y-3">
              <h3 className="text-xl font-editorial text-[#D8C7A3]">Media Archive</h3>
              {caseFile.media.length === 0 ? (
                <div className="p-4 bg-[#08090B] border border-white/10 rounded-sm text-xs text-[#E5E5E5]/60 leading-relaxed">
                  No authentic, license-cleared archival photograph is currently bundled for this dossier. ChestCo. After Dark never substitutes AI-generated imagery as historical evidence.
                </div>
              ) : (
                caseFile.media.map((m) => (
                  <div key={m.id} className="p-3.5 bg-[#08090B] border border-[#9B8050]/20 rounded-sm space-y-1.5">
                    <p className="text-sm font-medium text-[#E5E5E5]">{m.title}</p>
                    <p className="text-xs text-[#9B8050]">
                      {m.sourceInstitution} {m.date ? `· ${m.date}` : ''}
                    </p>
                    <p className="text-xs text-[#E5E5E5]/65">{m.licensingStatus}</p>
                    <p className="text-xs text-[#E5E5E5]/70 leading-relaxed">{m.notes}</p>
                    {m.sourceUrl && (
                      <a
                        href={m.sourceUrl}
                        data-visitor-event="citation_click"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-[#D8C7A3] hover:text-[#E5E5E5] pt-1"
                      >
                        Visit Holding Archive <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* TikTok Link Card */}
            {(() => {
              const ttMatch = caseFile.tiktokUrl?.match(/\/video\/(\d{8,25})/);
              const ttId = ttMatch ? ttMatch[1] : null;
              return (
                <div className="p-5 bg-[#15171B] border border-[#9B8050]/20 rounded-sm space-y-3">
                  <h3 className="text-xl font-editorial text-[#D8C7A3]">From the Archives</h3>
                  <p className="text-xs text-[#E5E5E5]/70 leading-relaxed">
                    {ttId
                      ? `Watch the @chestcoafterdark documentary episode covering ${caseFile.title}.`
                      : 'Explore short-form documentary episodes from @chestcoafterdark covering Chester County locations and primary sources.'}
                  </p>
                  {ttId && (
                    <div className="relative w-full h-[500px] sm:h-[540px] bg-[#08090B] border border-white/10 rounded-sm overflow-hidden flex items-center justify-center p-3">
                      {caseFile.coverImage && (
                        <img
                          src={caseFile.coverImage}
                          alt=""
                          aria-hidden="true"
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 w-full h-full object-cover scale-105 blur-[3px] brightness-50"
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-b from-[#08090B]/55 via-[#08090B]/30 to-[#08090B]/80" />
                      <div className="relative z-10 w-full max-w-[320px] h-full rounded-lg overflow-hidden border border-[#9B8050]/45 shadow-2xl bg-[#08090B]/80">
                        <iframe
                          src={`https://www.tiktok.com/embed/v2/${ttId}`}
                          title={`${caseFile.title} — @chestcoafterdark`}
                          className="w-full h-full border-0 bg-transparent"
                          allow="encrypted-media;"
                          allowFullScreen
                          loading="lazy"
                        />
                      </div>
                    </div>
                  )}
                  <a
                    href={caseFile.tiktokUrl || 'https://www.tiktok.com/@chestcoafterdark'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[42px] px-4 py-2 text-xs font-medium bg-[#08090B] hover:bg-[#1D2026] border border-[#9B8050]/35 text-[#D8C7A3] rounded-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    <Video className="w-4 h-4" />
                    {ttId ? 'Watch Episode on TikTok' : 'Watch on @chestcoafterdark'}
                  </a>
                </div>
              );
            })()}

            {/* Corrections */}
            <div className="p-5 bg-[#15171B] border border-[#9B8050]/20 rounded-sm space-y-3">
              <button
                onClick={() => setShowCorrection((v) => !v)}
                className="w-full flex items-center justify-between text-left text-sm font-medium text-[#D8C7A3] cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Flag className="w-4 h-4 text-[#B32632]" />
                  Report a Correction or Broken Link
                </span>
              </button>
              {showCorrection && (
                <form onSubmit={handleCorrectionSubmit} className="space-y-3 pt-2">
                  <textarea
                    value={correctionMsg}
                    onChange={(e) => setCorrectionMsg(e.target.value)}
                    placeholder="Describe the factual correction, date conflict, or broken citation..."
                    rows={3}
                    required
                    minLength={10}
                    className="w-full bg-[#08090B] border border-white/15 rounded-sm p-2.5 text-xs text-[#E5E5E5] focus:outline-none focus:border-[#B32632]"
                  />
                  <input
                    value={correctionRef}
                    onChange={(e) => setCorrectionRef(e.target.value)}
                    placeholder="Supporting archive or source URL (optional)"
                    className="w-full bg-[#08090B] border border-white/15 rounded-sm p-2.5 text-xs text-[#E5E5E5] focus:outline-none focus:border-[#B32632]"
                  />
                  <button
                    type="submit"
                    disabled={correctionState === 'saving'}
                    className="w-full min-h-[40px] bg-[#8B0000] hover:bg-[#B32632] text-xs font-medium text-[#E5E5E5] rounded-sm cursor-pointer disabled:opacity-50"
                  >
                    {correctionState === 'saving'
                      ? 'Submitting...'
                      : user
                      ? 'Submit Editorial Note'
                      : 'Sign in to Submit'}
                  </button>
                  {correctionState === 'done' && (
                    <p className="text-xs text-[#D8C7A3]">Thank you. Your report entered the editorial queue.</p>
                  )}
                </form>
              )}
            </div>

            {relatedCases.length > 0 && (
              <div className="p-5 bg-[#15171B] border border-[#9B8050]/20 rounded-sm space-y-3">
                <h3 className="text-xl font-editorial text-[#D8C7A3]">Related Case Files</h3>
                <div className="space-y-2">
                  {relatedCases.map((rc) => (
                    <button
                      key={rc.id}
                      onClick={() => onOpenCase(rc)}
                      className="w-full text-left py-2 border-b border-white/5 last:border-0 hover:text-[#D8C7A3] transition-colors cursor-pointer"
                    >
                      <div className="text-[11px] font-mono text-[#9B8050]">{rc.caseNumber} · {rc.municipality}</div>
                      <div className="text-sm">{rc.title}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Fact vs. Folklore Section */}
      {activeSection === 'fact' && (
        <section className="space-y-5 max-w-4xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-3xl font-editorial text-[#D8C7A3]">Fact vs. Folklore Matrix</h2>
            <NarrateButton
              compact
              id={`${caseFile.id}-fvf-all`}
              caseId={caseFile.id}
              section="fact-vs-folklore"
              title={`${caseFile.caseNumber} Fact vs Folklore`}
              label="Listen to Full Matrix"
              text={`Fact versus folklore matrix for ${caseFile.title}. Historical facts: ${caseFile.factVsFolklore.historicalFact.join('. ') || 'None'}. Documented folklore: ${caseFile.factVsFolklore.documentedFolklore.join('. ') || 'None'}. Reported experiences: ${caseFile.factVsFolklore.reportedExperience.join('. ') || 'None'}. Disputed claims: ${caseFile.factVsFolklore.disputedClaim.join('. ') || 'None'}. Unknown: ${caseFile.factVsFolklore.unknown.join('. ') || 'None'}.`}
            />
          </div>
          <p className="text-sm text-[#E5E5E5]/70">
            This archive separates verifiable historical documentation from published folklore, eyewitness testimony, disputed statements, and unknown details.
          </p>
          <div className="space-y-4">
            {[
              { label: 'Historical Fact', items: caseFile.factVsFolklore.historicalFact, desc: 'Supported by institutional, municipal, or primary historical records.' },
              { label: 'Documented Folklore', items: caseFile.factVsFolklore.documentedFolklore, desc: 'Stories appearing in identifiable books, articles, interviews, or oral collections.' },
              { label: 'Reported Experience', items: caseFile.factVsFolklore.reportedExperience, desc: 'Attributed paranormal claims or eyewitness descriptions (not scientifically proven).' },
              { label: 'Disputed Claim', items: caseFile.factVsFolklore.disputedClaim, desc: 'Claims contradicted by historical evidence or lacking primary corroboration.' },
              { label: 'Unknown', items: caseFile.factVsFolklore.unknown, desc: 'Information that cannot currently be verified from accessible records.' },
            ].map((block) => (
              <div key={block.label} className="p-5 bg-[#15171B] border border-[#9B8050]/20 rounded-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
                  <h3 className="text-xl font-editorial text-[#E5E5E5]">{block.label}</h3>
                  <span className="text-xs text-[#9B8050]">{block.desc}</span>
                </div>
                {block.items.length === 0 ? (
                  <p className="text-xs text-[#E5E5E5]/50 italic">No entries currently logged in this category.</p>
                ) : (
                  <ul className="space-y-1.5 text-sm text-[#E5E5E5]/85 list-disc pl-5">
                    {block.items.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Chronological Timeline */}
      {activeSection === 'timeline' && (
        <section className="space-y-5 max-w-3xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-3xl font-editorial text-[#D8C7A3]">Historical & Folklore Timeline</h2>
            <NarrateButton
              compact
              id={`${caseFile.id}-timeline`}
              caseId={caseFile.id}
              section="timeline"
              title={`${caseFile.caseNumber} Timeline`}
              label="Listen to Timeline"
              text={`Timeline for ${caseFile.title}. ${caseFile.timeline.map((t) => `${t.year}: ${t.title}. ${t.description}`).join(' ')}`}
            />
          </div>
          <div className="space-y-4">
            {caseFile.timeline.map((t, idx) => (
              <div key={idx} className="p-4 bg-[#15171B] border border-[#9B8050]/20 rounded-sm flex flex-col sm:flex-row gap-3 sm:gap-6">
                <div className="sm:w-28 shrink-0">
                  <div className="font-mono text-base font-medium text-[#D8C7A3] tabular-nums">{t.year}</div>
                  <div className="text-[11px] text-[#9B8050]">{t.type}</div>
                </div>
                <div>
                  <h3 className="text-lg font-editorial text-[#E5E5E5] mb-1">{t.title}</h3>
                  <p className="text-sm text-[#E5E5E5]/80 leading-relaxed">{t.description}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Mandatory Sources & References */}
      {activeSection === 'sources' && (
        <section className="space-y-5 max-w-4xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-3xl font-editorial text-[#D8C7A3]">Sources & References</h2>
            <NarrateButton
              compact
              id={`${caseFile.id}-sources`}
              caseId={caseFile.id}
              section="sources"
              title={`${caseFile.caseNumber} Sources`}
              label="Listen to Sources"
              text={`Sources cited for ${caseFile.title}. ${caseFile.sources.map((s, i) => `Source ${i + 1}: ${s.title}, published by ${s.publisher}. Supports: ${s.claimsSupported}`).join(' ')}`}
            />
          </div>
          <p className="text-sm text-[#E5E5E5]/70">
            Every published case file includes traceable institutional, bibliographic, or accessible source records. Inclusion does not imply endorsement by any holding institution.
          </p>
          <div className="space-y-4">
            {caseFile.sources.map((src, i) => (
              <div key={src.id} className="p-5 bg-[#15171B] border border-[#9B8050]/25 rounded-sm space-y-2">
                <div className="text-xs font-mono text-[#9B8050]">
                  Source {i + 1} · {src.sourceClassification}
                  {src.archiveId ? ` · ${src.archiveId}` : ''}
                </div>
                <h3 className="text-xl font-editorial text-[#E5E5E5]">{src.title}</h3>
                <p className="text-xs text-[#D8C7A3]/85">
                  {src.author ? `${src.author} · ` : ''}
                  {src.publisher}
                  {src.publicationDate ? ` · ${src.publicationDate}` : ''}
                  {src.pageNumber ? ` · pp. ${src.pageNumber}` : ''}
                  {` · Accessed ${src.dateAccessed}`}
                </p>
                <p className="text-sm text-[#E5E5E5]/80">
                  <span className="text-[#9B8050]">Claims supported:</span> {src.claimsSupported}
                </p>
                {src.url && (
                  <a
                    href={src.url}
                        data-visitor-event="citation_click"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D8C7A3] hover:text-[#E5E5E5] pt-1"
                  >
                    Open Original Reference <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Print-Only Ink-Friendly Case Field Sheet (visible only when Print Field Sheet is triggered) */}
      <section
        id="chestco-case-field-sheet"
        aria-hidden="true"
        className="hidden space-y-4 text-black bg-white"
      >
        <div className="border-b-2 border-black pb-3 flex items-start justify-between gap-4">
          <div>
            <p className="text-[10px] font-mono uppercase tracking-[0.2em]">
              ChestCo. After Dark · Official Field Investigation Briefing Sheet
            </p>
            <h1 className="text-2xl font-serif font-bold mt-1">{caseFile.title}</h1>
            <p className="text-xs font-mono mt-0.5">
              {caseFile.caseNumber} · {caseFile.municipality}
              {caseFile.historicVillage ? ` (${caseFile.historicVillage})` : ''} · {caseFile.category}
            </p>
          </div>
          <div className="text-right text-[10px] font-mono shrink-0">
            {caseFile.coordinates && (
              <p>GPS: {caseFile.coordinates.lat.toFixed(5)}, {caseFile.coordinates.lng.toFixed(5)}</p>
            )}
            <p>Access: {caseFile.accessStatus}</p>
            <p>Era: {caseFile.historicalPeriod}</p>
          </div>
        </div>

        <div className="border border-black p-2.5 text-xs">
          <p className="font-bold uppercase text-[10px] tracking-wider mb-1">Lawful Access &amp; Safety Advisory</p>
          <p>{caseFile.accessNote}</p>
        </div>

        <div className="space-y-1.5">
          <h2 className="text-sm font-bold uppercase tracking-wider border-b border-black pb-0.5">
            Case Summary
          </h2>
          <p className="text-xs leading-relaxed">{caseFile.summary}</p>
        </div>

        {caseFile.timeline.length > 0 && (
          <div className="space-y-1.5">
            <h2 className="text-sm font-bold uppercase tracking-wider border-b border-black pb-0.5">
              Key Documented Dates
            </h2>
            <ul className="text-xs space-y-1">
              {caseFile.timeline.slice(0, 6).map((t, idx) => (
                <li key={idx}>
                  <span className="font-mono font-bold">{t.year}</span> — <span className="font-semibold">{t.title}:</span> {t.description}
                </li>
              ))}
            </ul>
          </div>
        )}

        {caseFile.sources.length > 0 && (
          <div className="space-y-1">
            <h2 className="text-sm font-bold uppercase tracking-wider border-b border-black pb-0.5">
              Primary References
            </h2>
            <ul className="text-[11px] space-y-0.5">
              {caseFile.sources.slice(0, 4).map((s, idx) => (
                <li key={s.id}>
                  {idx + 1}. {s.title} — {s.publisher}{s.publicationDate ? ` (${s.publicationDate})` : ''}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="space-y-2 pt-2">
          <h2 className="text-sm font-bold uppercase tracking-wider border-b border-black pb-0.5">
            Field Investigator Log &amp; Environmental Notes
          </h2>
          <div className="grid grid-cols-3 gap-3 text-[11px] font-mono">
            <div className="border-b border-black pb-1">Date / Time: ________________</div>
            <div className="border-b border-black pb-1">Weather / Temp: _____________</div>
            <div className="border-b border-black pb-1">EMF Baseline: _______________</div>
          </div>
          <div className="grid grid-cols-2 gap-3 text-[11px] font-mono pt-1">
            <div className="border-b border-black pb-1">Equipment Used: ___________________________</div>
            <div className="border-b border-black pb-1">Audio / EVP Timestamps: ___________________</div>
          </div>
          <div className="space-y-4 pt-2">
            <p className="text-[11px] font-mono font-bold">Field Observations (Public Right-of-Way / Authorized Visit Only):</p>
            <div className="border-b border-black h-4" />
            <div className="border-b border-black h-4" />
            <div className="border-b border-black h-4" />
            <div className="border-b border-black h-4" />
          </div>
          <p className="text-[10px] font-mono pt-2 text-right">
            chestcoafterdark.com · Respect private property &amp; posted hours · Reviewed {caseFile.dateLastReviewed}
          </p>
        </div>
      </section>
    </article>
  );
};
