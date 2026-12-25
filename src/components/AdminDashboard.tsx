import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  getDocsFromServer,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { apiUrl, workerApiUrl } from '../lib/assets';
import { formatCountryName, formatRegionName } from '../lib/geoNames';
import type { PlatformReport } from '../lib/installIntelligence';
import { CockpitDigitalReadout, CockpitLedBar, CockpitRadialGauge, CockpitSignalBars } from './CockpitGauges';
import { recordAdminActivity } from '../lib/adminActivity';
import type { ActivityInput } from '../lib/adminActivity';
import {
  AlertTriangle,
  BarChart3,
  Database,
  Download,
  ExternalLink,
  FilePlus2,
  Search,
  Video,
} from 'lucide-react';
import {
  CaseFile,
  CommunitySubmission,
  CorrectionReport,
  ResearchDraft,
  TikTokVideoItem,
} from '../types';
import { ALL_MUNICIPALITY_NAMES } from '../data/municipalities';
import { INITIAL_CASE_FILES, INITIAL_RESEARCH_QUEUE } from '../data/caseFiles';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { describeQueueError } from '../lib/queueStatus';

interface AdminDashboardProps {
  user: User;
  cases: CaseFile[];
  tiktokVideos: TikTokVideoItem[];
  onRefreshArchive: () => void;
}

const InstallIntelligence = React.lazy(() => import('./InstallIntelligence').then(m => ({default:m.InstallIntelligence})));
const AdvancedVisitorIntelligence = React.lazy(() => import('./AdvancedVisitorIntelligence').then(m => ({default:m.AdvancedVisitorIntelligence})));
const PlatformHealth = React.lazy(() => import('./PlatformHealth').then(m => ({default:m.PlatformHealth})));
const ResearchOperations = React.lazy(() => import('./ResearchOperations').then(m => ({default:m.ResearchOperations})));
const IntelligenceOverview = React.lazy(() => import('./IntelligenceOverview').then(m => ({default:m.IntelligenceOverview})));
const BroadcastCommandCenter = React.lazy(() => import('./BroadcastCommandCenter').then(m => ({default:m.BroadcastCommandCenter})));
const AdminActivity = React.lazy(() => import('./AdminActivity').then(m => ({default:m.AdminActivity})));
const CommunicationsOversight = React.lazy(() => import('./CommunicationsOversight').then(m => ({default:m.CommunicationsOversight})));
const CapacityManagementCenter = React.lazy(() => import('./CapacityManagementCenter').then(m => ({default:m.CapacityManagementCenter})));
const PushNotificationCenter = React.lazy(() => import('./PushNotificationCenter').then(m => ({default:m.PushNotificationCenter})));
const AdminSiteControls = React.lazy(() => import('./AdminSiteControls').then(m => ({default:m.AdminSiteControls})));
const AdminMemberDirectory = React.lazy(() => import('./AdminMemberDirectory').then(m => ({default:m.AdminMemberDirectory})));
const AdminContentAuditor = React.lazy(() => import('./AdminContentAuditor').then(m => ({default:m.AdminContentAuditor})));
const AdminAuditLog = React.lazy(() => import('./AdminAuditLog').then(m => ({default:m.AdminAuditLog})));

type AdminSection = 'command' | 'growth' | 'activity' | 'pipeline' | 'submissions' |
  'broadcast' | 'push' | 'corrections' | 'tiktok' | 'analytics' | 'health' | 'operations' | 'backup' | 'communications' | 'capacity' |
  'controls' | 'members' | 'auditor' | 'auditlog';
const ADMIN_SECTION_KEY = 'chestco-admin-section-v1';
const ADMIN_SECTIONS: AdminSection[] = [
  'command', 'growth', 'activity', 'pipeline', 'submissions', 'corrections',
  'tiktok', 'analytics', 'health', 'operations', 'backup', 'broadcast', 'push', 'communications', 'capacity',
  'controls', 'members', 'auditor', 'auditlog',
];

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  user,
  cases,
  tiktokVideos,
  onRefreshArchive,
}) => {
  const [tab, setTab] = useState<AdminSection>(() => {
    try {
      const saved = window.sessionStorage.getItem(ADMIN_SECTION_KEY) as AdminSection | null;
      return saved && ADMIN_SECTIONS.includes(saved) ? saved : 'command';
    } catch {
      return 'command';
    }
  });
  useEffect(() => {
    try { window.sessionStorage.setItem(ADMIN_SECTION_KEY, tab); } catch { /* Storage unavailable */ }
  }, [tab]);
  const [submissions, setSubmissions] = useState<CommunitySubmission[]>([]);
  const [corrections, setCorrections] = useState<CorrectionReport[]>([]);
  const [drafts, setDrafts] = useState<ResearchDraft[]>([]);
  const [queueError, setQueueError] = useState('');
  const [queueBusy, setQueueBusy] = useState(true);
  const queueRequestId = useRef(0);
  const [statusMsg, setStatusMsg] = useState('');
  const [journalWarning,setJournalWarning] = useState('');
  const [journalRefresh,setJournalRefresh] = useState(0);
  // Sighting-to-Case-File Promoter state (Admin #3)
  const [promotingSub, setPromotingSub] = useState<CommunitySubmission | null>(null);
  const [promoteTitle, setPromoteTitle] = useState('');
  const [promoteCaseNum, setPromoteCaseNum] = useState('');
  const [promoteMuni, setPromoteMuni] = useState('West Chester');
  const [promoteCategory, setPromoteCategory] = useState('Community Sighting');
  const [promoteAccess, setPromoteAccess] = useState<CaseFile['accessStatus']>('Public');
  const [promoteSummary, setPromoteSummary] = useState('');
  const [promoteBusy, setPromoteBusy] = useState(false);
  // Community Evidence Photos moderation queue
  const [evidenceQueue, setEvidenceQueue] = useState<Array<{
    id: string;
    authorName: string;
    locationName: string;
    municipality: string;
    caption: string;
    timeOfDay: string;
    imageDataUrl: string;
    status: 'pending' | 'approved' | 'rejected';
  }>>([]);

  useEffect(() => {
    if (tab !== 'submissions') return;
    let active = true;
    void getDocsFromServer(query(collection(db, 'evidencePhotos'), limit(50)))
      .then((snap) => {
        if (!active) return;
        setEvidenceQueue(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as {
              authorName: string;
              locationName: string;
              municipality: string;
              caption: string;
              timeOfDay: string;
              imageDataUrl: string;
              status: 'pending' | 'approved' | 'rejected';
            }),
          })),
        );
      })
      .catch(() => {
        if (active) setEvidenceQueue([]);
      });
    return () => {
      active = false;
    };
  }, [tab]);

  const startPromoteSighting = (s: CommunitySubmission) => {
    const nextNumber = cases.length + 1;
    setPromotingSub(s);
    setPromoteTitle(s.locationName.slice(0, 180));
    setPromoteCaseNum(`CADA-${String(nextNumber).padStart(4, '0')}`);
    setPromoteMuni(s.municipality || 'West Chester');
    setPromoteCategory('Reported Sighting');
    setPromoteAccess('Public');
    setPromoteSummary(
      `${s.description.trim().slice(0, 1400)}${s.encounterDate ? `\n\nReported Date: ${s.encounterDate}` : ''}`,
    );
  };

  const handlePublishPromotedCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promotingSub || !promoteTitle.trim()) return;
    setPromoteBusy(true);
    try {
      const slug = promoteTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48);
      const caseId = `${slug || 'case'}-${Date.now().toString(36).slice(-4)}`;
      const safeNum = /^CADA-[0-9]{4}$/.test(promoteCaseNum.trim())
        ? promoteCaseNum.trim()
        : `CADA-${String(cases.length + 1).padStart(4, '0')}`;
      await setDoc(doc(db, 'caseFiles', caseId), {
        id: caseId,
        caseNumber: safeNum,
        title: promoteTitle.trim().slice(0, 200),
        municipality: promoteMuni.trim().slice(0, 120),
        category: promoteCategory.trim().slice(0, 80),
        workflowStage: 'Editorial Review',
        accessStatus: promoteAccess,
        summary: promoteSummary.trim().slice(0, 7500),
        historicalPeriod: promotingSub.encounterDate ? promotingSub.encounterDate.slice(0, 120) : 'Modern Era',
        earliestAccount: promotingSub.encounterDate ? promotingSub.encounterDate.slice(0, 200) : 'Community Submission',
        classifications: ['Reported Experience', 'Community Sighting'],
        featured: false,
        updatedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (promotingSub.id) {
        await updateDoc(doc(db, 'submissions', promotingSub.id), {
          status: 'Approved',
          updatedAt: serverTimestamp(),
        });
      }
      const { logAdminAction } = await import('../lib/adminAudit');
      await logAdminAction(user, {
        action: 'sighting_promoted_to_case',
        target: caseId,
        details: `Promoted sighting "${promoteTitle.trim()}" as ${safeNum} (Editorial Review).`,
        severity: 'info',
      });
      setStatusMsg(`Promoted sighting to Case File ${safeNum} (Editorial Review) in Firestore.`);
      setPromotingSub(null);
      await loadAdminQueues();
      onRefreshArchive();
    } catch (error) {
      setStatusMsg(error instanceof Error ? error.message : 'Unable to promote sighting to Case File.');
    } finally {
      setPromoteBusy(false);
    }
  };

  const updateEvidenceStatus = async (photoId: string, nextStatus: 'approved' | 'rejected') => {
    try {
      await updateDoc(doc(db, 'evidencePhotos', photoId), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      setEvidenceQueue((prev) => prev.map((p) => (p.id === photoId ? { ...p, status: nextStatus } : p)));
      const { logAdminAction } = await import('../lib/adminAudit');
      await logAdminAction(user, {
        action: `evidence_photo_${nextStatus}`,
        target: photoId,
        details: `Marked community evidence photo ${nextStatus}.`,
        severity: 'info',
      });
      setStatusMsg(`Field evidence photo marked ${nextStatus}.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to update evidence photo status.');
    }
  };

  const journal = async (entry:ActivityInput) => {
    try {
      await recordAdminActivity(user,entry);
      setJournalWarning('');
      setJournalRefresh(n=>n+1);
    } catch (error) {
      setJournalWarning('The action succeeded, but its activity journal entry could not be saved: '+
        (error instanceof Error?error.message:'service unavailable')+'. The action may not appear in Activity Journal.');
    }
  };
  // Read-only Cloudflare reporting. The Firebase ID token is sent only to the Worker.
  const [installPlatformReport,setInstallPlatformReport] = useState<PlatformReport|null>(null);
  const [firstPartyRegions, setFirstPartyRegions] = useState<Array<{ name: string; visits: number }>>([]);
  const handleRegionsLoaded = useCallback((regions: Array<{ name: string; visits: number }>) => {
    setFirstPartyRegions(regions);
  }, []);
  const [analyticsRange, setAnalyticsRange] = useState<'24h' | '7d' | '30d' | '90d'>('7d');
  const [analytics, setAnalytics] = useState<any>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState('');
  const [analyticsRefresh, setAnalyticsRefresh] = useState(0);

  useEffect(() => {
    if (tab !== 'analytics') return;
    const controller = new AbortController();
    setAnalyticsLoading(true);
    setAnalyticsError('');
    const load = async () => {
      try {
        const token = await user.getIdToken();
        if (controller.signal.aborted) return;
        const response = await fetch(
          workerApiUrl(`/api/analytics?range=${analyticsRange}`),
          { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal, cache: 'no-store' }
        );
        const payload = await response.json();
        if (!response.ok) {
          const explanation = response.status === 403
            ? 'This Firebase account is not authorized by the Worker ADMIN_EMAILS setting.'
            : response.status === 401
              ? 'Your session could not be verified. Sign out and sign in again.'
              : response.status === 429
                ? 'Too many refreshes. Wait one minute and try again.'
                : payload?.code === 'SCHEMA_VERIFICATION_FAILED'
                  ? 'Cloudflare rejected the live analytics schema. Worker query compatibility needs review.'
                  : typeof payload?.error === 'string' ? payload.error : `Reporting failed (HTTP ${response.status}).`;
          throw new Error(explanation);
        }
        if (!controller.signal.aborted) setAnalytics(payload);
      } catch (error) {
        if (!controller.signal.aborted) {
          setAnalytics(null);
          setAnalyticsError(error instanceof Error ? error.message : 'Analytics unavailable.');
        }
      } finally {
        if (!controller.signal.aborted) setAnalyticsLoading(false);
      }
    };
    void load();
    return () => controller.abort();
  }, [tab, analyticsRange, analyticsRefresh, user]);


  // Google Search Console: admin-only, read-only reporting through the existing Worker.
  const [googleData, setGoogleData] = useState<any>(null);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleError, setGoogleError] = useState('');
  const [googleRefresh, setGoogleRefresh] = useState(0);
  useEffect(() => {
    if (tab !== 'analytics') return;
    const controller = new AbortController();
    const loadGoogle = async () => {
      setGoogleLoading(true);
      setGoogleError('');
      try {
        const token = await user.getIdToken();
        const response = await fetch(workerApiUrl('/api/google/search?days=28'), {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
          cache: 'no-store'
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result?.error || `Search Console reporting is unavailable (HTTP ${response.status}).`);
        if (!controller.signal.aborted) setGoogleData(result);
      } catch (error) {
        if (!controller.signal.aborted) setGoogleError(error instanceof Error ? error.message : 'Search Console unavailable.');
      } finally {
        if (!controller.signal.aborted) setGoogleLoading(false);
      }
    };
    void loadGoogle();
    return () => controller.abort();
  }, [tab, googleRefresh, user]);

  const connectGoogleSearch = async () => {
    setGoogleError('');
    try {
      const token = await user.getIdToken();
      const response = await fetch(workerApiUrl('/api/google/start'), {
        method: 'POST', headers: { Authorization: `Bearer ${token}` }
      });
      const result = await response.json();
      if (!response.ok || !result.authorizationUrl) throw new Error(result.error || 'Google authorization unavailable.');
      window.location.assign(result.authorizationUrl);
    } catch (error) {
      setGoogleError(error instanceof Error ? error.message : 'Could not start Google authorization.');
    }
  };

  // Grounded research tool state
  const [candName, setCandName] = useState('');
  const [candMuni, setCandMuni] = useState('West Chester');
  const [candNotes, setCandNotes] = useState('');
  const [researchBusy, setResearchBusy] = useState(false);

  // TikTok script tool state
  const [scriptCaseId, setScriptCaseId] = useState(cases[0]?.id || 'cada-0001');
  const [scriptDuration, setScriptDuration] = useState<60 | 120>(60);
  const [scriptOutput, setScriptOutput] = useState('');
  const [scriptBusy, setScriptBusy] = useState(false);
  const [newTtTitle, setNewTtTitle] = useState('');
  const [newTtUrl, setNewTtUrl] = useState('https://www.tiktok.com/@chestcoafterdark');

  const queuesAvailable = !queueBusy && !queueError;
  const loadAdminQueues = async () => {
    const requestId = ++queueRequestId.current;
    setQueueBusy(true);
    setQueueError('');
    try {
      const [subSnap, corrSnap, draftSnap] = await Promise.all([
        getDocsFromServer(query(collection(db, 'submissions'), limit(50))),
        getDocsFromServer(query(collection(db, 'corrections'), limit(50))),
        getDocsFromServer(query(collection(db, 'researchDrafts'), limit(50))),
      ]);
      if (requestId !== queueRequestId.current) return;
      setSubmissions(subSnap.docs.map((d) => ({ id: d.id, ...(d.data() as CommunitySubmission) })));
      setCorrections(corrSnap.docs.map((d) => ({ id: d.id, ...(d.data() as CorrectionReport) })));
      setDrafts(draftSnap.docs.map((d) => ({ id: d.id, ...(d.data() as ResearchDraft) })));
    } catch (error) {
      if (requestId !== queueRequestId.current) return;
      // Keep private queue totals unknown instead of reporting an unverified zero.
      setSubmissions([]);
      setCorrections([]);
      setDrafts([]);
      setQueueError(describeQueueError(error));
    } finally {
      if (requestId === queueRequestId.current) setQueueBusy(false);
    }
  };

  useEffect(() => {
    void loadAdminQueues();
    // Ignore outdated results after a user change or dashboard unmount.
    return () => { queueRequestId.current += 1; };
  }, [user.uid]);

  const handleSeedArchive = async () => {
    if (!window.confirm('Sync the first 10 case headers to Firestore? This updates existing records with matching IDs.')) return;
    setStatusMsg('Syncing flagship verified case files to Cloud Firestore...');
    try {
      const slice = INITIAL_CASE_FILES.slice(0, 10);
      for (const cf of slice) {
        await setDoc(doc(db, 'caseFiles', cf.id), {
          id: cf.id,
          caseNumber: cf.caseNumber,
          title: cf.title,
          municipality: cf.municipality,
          category: cf.category,
          workflowStage: 'Published',
          accessStatus: cf.accessStatus,
          summary: cf.summary.slice(0, 4000),
          historicalPeriod: cf.historicalPeriod,
          earliestAccount: cf.earliestDocumentedAccount || '',
          classifications: cf.classifications,
          featured: Boolean(cf.featured),
          updatedBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setStatusMsg(`Synced ${slice.length} verified case file headers to Firestore.`);
      await journal({action:'archive_seed',targetType:'case',targetId:'seed-batch'});
      onRefreshArchive();
    } catch (error) {
      setStatusMsg('Failed to seed archive records.');
      handleFirestoreError(error, OperationType.WRITE, 'caseFiles');
    }
  };

  const handleRunResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!candName.trim() || researchBusy) return;
    setResearchBusy(true);
    setStatusMsg('Running Google Search-grounded historical research...');
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(apiUrl('/api/admin/research'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          candidateName: candName.trim(),
          municipality: candMuni,
          notes: candNotes.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMsg(data.error || 'Research backend not connected on this host (requires server.ts).');
      } else {
        const savedDraft = await addDoc(collection(db, 'researchDrafts'), {
          candidateName: candName.trim().slice(0, 200),
          municipality: candMuni.slice(0, 120),
          stage: 'Source Review',
          summary: String(data.draftSummary || '').slice(0, 11000),
          flags: (data.flags || []).slice(0, 20),
          flagsCount: (data.flags || []).length,
          citations: (data.citations || []).slice(0, 20),
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setCandName('');
        setCandNotes('');
        setStatusMsg('Research draft saved to Source Review queue (unpublished).');
        await journal({action:'research_draft_create',targetType:'draft',targetId:savedDraft.id,nextStatus:'Source Review'});
        await loadAdminQueues();
      }
    } catch (error) {
      setStatusMsg('Could not save draft.');
      console.error(error);
    } finally {
      setResearchBusy(false);
    }
  };

  const updateSubmissionStatus = async (subId: string, nextStatus: CommunitySubmission['status']) => {
    const previousStatus=submissions.find(s=>s.id===subId)?.status||'';
    try {
      await updateDoc(doc(db, 'submissions', subId), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      setStatusMsg(`Submission marked ${nextStatus}.`);
      await journal({action:'submission_status',targetType:'submission',targetId:subId,previousStatus,nextStatus});
      await loadAdminQueues();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `submissions/${subId}`);
    }
  };

  const updateCorrectionStatus = async (corrId: string, nextStatus: CorrectionReport['status']) => {
    const previousStatus=corrections.find(c=>c.id===corrId)?.status||'';
    try {
      await updateDoc(doc(db, 'corrections', corrId), {
        status: nextStatus,
      });
      setStatusMsg(`Correction marked ${nextStatus}.`);
      await journal({action:'correction_status',targetType:'correction',targetId:corrId,previousStatus,nextStatus});
      await loadAdminQueues();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `corrections/${corrId}`);
    }
  };

  const handleGenerateScript = async () => {
    const cf = cases.find((c) => c.id === scriptCaseId);
    if (!cf) return;
    setScriptBusy(true);
    setScriptOutput('');
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(apiUrl('/api/admin/script'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ caseFile: cf, duration: scriptDuration }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMsg(data.error || 'Script backend not connected on this host (requires server.ts).');
      } else {
        setScriptOutput(data.script || '');
      }
    } catch {
      setStatusMsg('Failed to reach script service.');
    } finally {
      setScriptBusy(false);
    }
  };

  const handleAddTikTok = async (e: React.FormEvent) => {
    e.preventDefault();
    const cf = cases.find((c) => c.id === scriptCaseId);
    if (!cf || !newTtTitle.trim() || !newTtUrl.startsWith('https://')) return;
    try {
      const linkedVideo=await addDoc(collection(db, 'tiktokVideos'), {
        title: newTtTitle.trim().slice(0, 200),
        videoUrl: newTtUrl.trim().slice(0, 500),
        caseId: cf.id,
        caseNumber: cf.caseNumber,
        caption: cf.summary.slice(0, 240),
        publishedDate: new Date().toISOString().slice(0, 10),
        createdAt: serverTimestamp(),
      });
      setNewTtTitle('');
      setStatusMsg('TikTok video linked to case file.');
      await journal({action:'tiktok_link',targetType:'tiktok',targetId:linkedVideo.id});
      onRefreshArchive();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'tiktokVideos');
    }
  };

  const exportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      archive: 'ChestCo. After Dark',
      caseFiles: cases,
      researchQueue: INITIAL_RESEARCH_QUEUE,
      tiktokVideos,
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `chestco-after-dark-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const csvCell = (val: string | number) => {
    const raw = typeof val === 'string' && /^[\s]*[=+@\-]/.test(val) ? `'${val}` : String(val);
    return `"${raw.replace(/"/g, '""')}"`;
  };

  const exportCsv = () => {
    const headers = ['CaseNumber', 'Title', 'Municipality', 'Category', 'AccessStatus', 'Period', 'SourcesCount'];
    const rows = cases.map((c) => [
      csvCell(c.caseNumber),
      csvCell(c.title),
      csvCell(c.municipality),
      csvCell(c.category),
      csvCell(c.accessStatus),
      csvCell(c.historicalPeriod),
      csvCell(c.sources.length),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `chestco-after-dark-index-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-6 pb-12 w-full max-w-full min-w-0 overflow-x-hidden">
      <div className="rounded-sm border border-[#1E3B4D] bg-gradient-to-br from-[#0D1A24] via-[#091118] to-[#05090E] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4 shadow-[0_12px_36px_rgba(0,0,0,0.45)]">
        <div>
          <p className="text-[10px] font-mono text-[#34D8F8] uppercase tracking-[0.22em] mb-1.5">
            Administrator Control Center · Operations Portal
          </p>
          <h2 className="text-3xl sm:text-4xl font-editorial text-[#E5F4FA]">
            Editorial &amp; Research Operations
          </h2>
          <p className="text-xs sm:text-sm text-[#8FB1C6] mt-1.5">
            Workflow: Discovered → Researching → Source Review → Editorial Review → Published
          </p>
        </div>

        <button
          onClick={handleSeedArchive}
          className="min-h-[40px] px-4 py-2 font-mono text-xs bg-[#04080D] hover:bg-[#0D212F] border border-[#25546D] hover:border-[#34D8F8]/70 text-[#D4ECF7] rounded-[2px] flex items-center gap-2 cursor-pointer whitespace-nowrap transition-colors"
        >
          <Database className="w-3.5 h-3.5 text-[#34D8F8]" />
          Sync Seed Cases to Firestore
        </button>
      </div>

      {statusMsg && (
        <div className="p-3 bg-[#09131C] border border-[#25546D] rounded-sm font-mono text-xs text-[#D4ECF7]">
          {statusMsg}
        </div>
      )}

      {journalWarning && <div role="alert" className="border border-amber-700/45 bg-[#120D05] p-3 font-mono text-xs text-amber-200 rounded-sm">{journalWarning}</div>}

      {/* Grouped Admin Navigation — Updated Digital Cockpit Design */}
      <nav aria-label="Administrator dashboard sections" className="rounded-sm border border-[#1E3B4D] bg-gradient-to-br from-[#0B151E] via-[#070E14] to-[#04080C] p-3.5 sm:p-4 space-y-3 shadow-[0_10px_28px_rgba(0,0,0,0.4)]">
        {(
          [
            {
              group: 'Overview',
              items: [
                ['command', 'Command Center'],
                ['analytics', 'Visitor Intelligence'],
                ['growth', 'Growth Intelligence'],
              ],
            },
            {
              group: 'Analytics & Live',
              items: [
                ['controls', 'Site Controls & Queue'],
                ['broadcast', 'Broadcast Control Center'],
                ['push', 'Push Notification Center'],
                ['members', 'Member Directory'],
                ['communications', 'Communications Oversight'],
                ['activity', 'Activity Journal'],
              ],
            },
            {
              group: 'Editorial',
              items: [
                ['operations', 'Research Operations'],
                ['pipeline', `Research Pipeline (${queuesAvailable ? drafts.length + INITIAL_RESEARCH_QUEUE.length : '—'})`],
                ['submissions', `Moderation Queue (${queuesAvailable ? submissions.length : '—'})`],
                ['corrections', `Corrections (${queuesAvailable ? corrections.length : '—'})`],
                ['auditor', 'Content Auditor'],
                ['tiktok', 'TikTok & Scripts'],
              ],
            },
            {
              group: 'System',
              items: [
                ['health', 'Platform Health'],
                ['auditlog', 'Audit & Security Log'],
                ['capacity', 'Capacity Management'],
                ['backup', 'Import / Export'],
              ],
            },
          ] as ReadonlyArray<{ group: string; items: ReadonlyArray<readonly [AdminSection, string]> }>
        ).map(({ group, items }) => (
          <div key={group} className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 border-b border-[#1E3B4D]/50 last:border-b-0 pb-2.5 last:pb-0">
            <span className="text-[10px] font-mono uppercase tracking-[0.22em] text-[#34D8F8]/85 sm:w-36 shrink-0">
              {group}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {items.map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={tab === k}
                  onClick={() => setTab(k)}
                  className={`min-h-[36px] px-3 py-1.5 font-mono text-xs rounded-[2px] cursor-pointer whitespace-nowrap transition-colors ${
                    tab === k
                      ? 'bg-[#0C3144] text-[#E5F4FA] border border-[#34D8F8]/80 shadow-[0_0_14px_rgba(52,216,248,0.18)]'
                      : 'bg-[#04080D] text-[#8FB1C6] border border-[#1E3B4D] hover:text-[#E5F4FA] hover:border-[#34D8F8]/55 hover:bg-[#091824]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </nav>

      {(tab === 'command' || tab === 'growth') && (
        <React.Suspense fallback={<p role="status" className="text-sm font-mono text-[#7CEBFF]">Loading command overview…</p>}>
          <IntelligenceOverview
            mode={tab}
            user={user}
            cases={cases}
            tiktokVideosCount={tiktokVideos.length}
            drafts={drafts}
            corrections={corrections}
            submissions={submissions}
            queueError={queueError}
            queueBusy={queueBusy}
            onRefreshQueues={() => { void loadAdminQueues(); }}
            onNavigate={setTab}
          />
        </React.Suspense>
      )}

      {tab === 'broadcast' && <React.Suspense fallback={<p role="status" className="text-sm font-mono text-[#7CEBFF]">Loading broadcast command center…</p>}><BroadcastCommandCenter user={user} /></React.Suspense>}
      {tab === 'controls' && <React.Suspense fallback={<p role="status" className="text-sm font-mono text-[#7CEBFF]">Loading live site controls…</p>}><AdminSiteControls user={user} cases={cases} /></React.Suspense>}
      {tab === 'members' && <React.Suspense fallback={<p role="status" className="text-sm font-mono text-[#7CEBFF]">Loading member directory…</p>}><AdminMemberDirectory user={user} /></React.Suspense>}
      {tab === 'auditor' && <React.Suspense fallback={<p role="status" className="text-sm font-mono text-[#7CEBFF]">Loading content integrity auditor…</p>}><AdminContentAuditor cases={cases} /></React.Suspense>}
      {tab === 'auditlog' && <React.Suspense fallback={<p role="status" className="text-sm font-mono text-[#7CEBFF]">Loading admin audit log…</p>}><AdminAuditLog /></React.Suspense>}
      {tab === 'push' && <React.Suspense fallback={<p role="status" className="text-sm font-mono text-[#7CEBFF]">Loading push notification center…</p>}><PushNotificationCenter key={user.uid} user={user} cases={cases} /></React.Suspense>}
      {tab === 'communications' && <React.Suspense fallback={<p role="status" className="text-sm text-[#D8C7A3]">Loading communications oversight…</p>}><CommunicationsOversight key={user.uid} user={user} /></React.Suspense>}
      {tab === 'activity' && <React.Suspense fallback={<p role="status" className="text-sm font-mono text-[#7CEBFF]">Loading activity journal…</p>}><AdminActivity user={user} refresh={journalRefresh} /></React.Suspense>}

      {(['pipeline', 'submissions', 'corrections'] as AdminSection[]).includes(tab) &&
        <div className="flex flex-wrap items-center justify-between gap-2 border border-[#9B8050]/25 p-3 text-xs text-[#D8C7A3]">
          <span role={queueError ? 'alert' : 'status'}>{queueBusy ? 'Loading Firestore queues…' : queueError || 'Firestore queues connected (up to 50 records per queue).'}</span>
          <button type="button" disabled={queueBusy} onClick={() => { void loadAdminQueues(); }} className="border border-[#9B8050]/35 px-3 py-2 disabled:opacity-50">Refresh queues</button>
        </div>}

      {tab === 'pipeline' && (
        <div className="space-y-6">
          <div className="rounded-lg border border-[#9B8050]/30 bg-gradient-to-br from-[#25241F] via-[#17191D] to-[#101214] p-5 sm:p-7"><div className="text-xs font-mono tracking-[.2em] text-[#C0A36A]">RESEARCH DEVELOPMENT STATION</div><h3 className="mt-2 font-editorial text-3xl sm:text-4xl text-[#E4D5B4]">Research Pipeline</h3><p className="mt-2 text-sm text-white/65">Develop unpublished research candidates and review archival leads.</p></div>
          {/* Grounded AI Researcher */}
          <form onSubmit={handleRunResearch} className="p-5 bg-[#15171B] border border-[#9B8050]/30 rounded-lg space-y-4">
            <h3 className="text-2xl font-editorial text-[#D8C7A3] flex items-center gap-2">
              <Search className="w-5 h-5 text-[#9B8050]" />
              Draft New Research Candidate (Grounded Web Search)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                value={candName}
                onChange={(e) => setCandName(e.target.value)}
                required
                placeholder="Candidate location or legend name"
                className="min-h-[44px] bg-[#101214] border border-[#9B8050]/35 rounded-md px-3 text-sm text-[#E5E5E5]"
              />
              <select
                value={candMuni}
                onChange={(e) => setCandMuni(e.target.value)}
                className="min-h-[44px] bg-[#101214] border border-[#9B8050]/35 rounded-md px-3 text-sm text-[#E5E5E5]"
              >
                {ALL_MUNICIPALITY_NAMES.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <input
              value={candNotes}
              onChange={(e) => setCandNotes(e.target.value)}
              placeholder="Optional archival lead notes..."
              className="w-full min-h-[44px] bg-[#101214] border border-[#9B8050]/35 rounded-md px-3 text-sm text-[#E5E5E5]"
            />
            <button
              type="submit"
              disabled={researchBusy}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#9B8050]/40 px-3 py-2 text-sm text-[#E8D9B9] hover:bg-[#9B8050]/15 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D8C7A3]"
            >
              <FilePlus2 className="w-4 h-4" />
              {researchBusy ? 'Researching...' : 'Generate Unpublished Research Draft'}
            </button>
          </form>

          {/* Firestore Saved Drafts */}
          {queuesAvailable && drafts.length > 0 && (
            <div className="space-y-3">
              <h4 className="text-xl font-editorial text-[#D8C7A3]">Saved Drafts in Firestore</h4>
              {drafts.map((d) => (
                <div key={d.id} className="p-5 bg-[#15171B] border border-[#9B8050]/30 rounded-lg space-y-2">
                  <div className="flex flex-wrap justify-between text-xs font-mono text-[#9B8050]">
                    <span>{d.municipality} · {d.stage}</span>
                    <span>{d.flagsCount || 0} auto-flag(s)</span>
                  </div>
                  <h5 className="text-xl font-editorial text-[#E5E5E5]">{d.candidateName}</h5>
                  {d.flags && d.flags.length > 0 && (
                    <div className="rounded-md border border-amber-500/30 bg-amber-950/30 p-3 space-y-1 text-xs text-amber-200">
                      {d.flags.map((f, i) => (
                        <p key={i} className="flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> {f}
                        </p>
                      ))}
                    </div>
                  )}
                  <p className="text-xs text-[#E5E5E5]/80 whitespace-pre-wrap max-h-48 overflow-y-auto pt-2 border-t border-white/10">
                    {d.summary}
                  </p>
                  {d.citations && d.citations.length > 0 && (
                    <div className="pt-2 flex flex-wrap gap-3">
                      {d.citations.map((cit) => (
                        <a
                          key={cit.url}
                          href={cit.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-[#D8C7A3] hover:text-[#E5E5E5] flex items-center gap-1"
                        >
                          <ExternalLink className="w-3 h-3" /> {cit.title || 'Source'}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Static Unpublished Queue */}
          <div className="space-y-3">
            <h4 className="text-xl font-editorial text-[#D8C7A3]">Pending Archival Verification Queue</h4>
            <div className="space-y-2 border border-[#9B8050]/30 bg-[#15171B] rounded-lg p-3">
              {INITIAL_RESEARCH_QUEUE.map((q) => (
                <div key={q.name} className="p-4 rounded-md border border-white/10 bg-[#101214] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium text-[#E5E5E5]">{q.name}</p>
                    <p className="text-xs text-[#E5E5E5]/65 mt-0.5">{q.note}</p>
                  </div>
                  <div className="text-xs font-mono text-[#9B8050] shrink-0">
                    {q.municipality} · {q.status}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'submissions' && (
        <div className="space-y-3">
          <div className="rounded-lg border border-[#9B8050]/30 bg-gradient-to-br from-[#25241F] via-[#17191D] to-[#101214] p-5 sm:p-7"><div className="text-xs font-mono tracking-[.2em] text-[#C0A36A]">COMMUNITY REVIEW STATION</div><h3 className="mt-2 font-editorial text-3xl sm:text-4xl text-[#E4D5B4]">Moderation Queue</h3><p className="mt-2 text-sm text-white/65">Review community submissions and publication permissions.</p></div>
          {!queuesAvailable ? null : submissions.length === 0 ? (
            <p className="text-sm text-[#E5E5E5]/60 py-8 text-center bg-[#15171B] border border-[#9B8050]/30 rounded-lg">
              No community submissions in the queue yet.
            </p>
          ) : (
            submissions.map((s) => (
              <div key={s.id} className="p-5 bg-[#15171B] border border-[#9B8050]/30 rounded-lg space-y-3">
                <div className="flex flex-wrap justify-between text-xs font-mono text-[#9B8050]">
                  <span>{s.municipality} · {s.encounterDate || 'Date unspecified'}</span>
                  <span className="text-[#E8D9B9] uppercase tracking-wider text-[11px]">Status: {s.status}</span>
                </div>
                <h4 className="text-xl font-editorial text-[#E5E5E5]">{s.locationName}</h4>
                <p className="text-sm text-[#E5E5E5]/85 whitespace-pre-wrap">{s.description}</p>
                <p className="text-xs text-[#D8C7A3]/75">
                  Witness: {s.witnessName || 'Not provided'} ({s.anonymousPublic ? 'Anonymous publicly' : 'Public credit allowed'}) · Permission: {s.permissionToPublish ? 'Yes' : 'No'}
                </p>
                <div className="flex flex-wrap gap-2 pt-2">
                  {(['Approved', 'Needs Info', 'Rejected'] as const).map((st) => (
                    <button
                      key={st}
                      onClick={() => s.id && updateSubmissionStatus(s.id, st)}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#9B8050]/40 px-3 py-2 text-sm text-[#E8D9B9] hover:bg-[#9B8050]/15 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D8C7A3]"
                    >
                      Mark {st}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => startPromoteSighting(s)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-emerald-500/45 bg-emerald-950/35 px-3 py-2 text-sm text-emerald-200 hover:bg-emerald-900/45 cursor-pointer"
                  >
                    <FilePlus2 className="w-4 h-4" />
                    Promote to Case File Draft
                  </button>
                </div>
              </div>
            ))
          )}

          {/* One-Click Sighting-to-Case-File Composer */}
          {promotingSub && (
            <form
              onSubmit={handlePublishPromotedCase}
              className="p-5 bg-[#0D1318] border border-emerald-500/45 rounded-lg space-y-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-emerald-500/20 pb-2">
                <div>
                  <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-emerald-300">
                    One-Click Sighting-to-Case-File Publisher
                  </p>
                  <h4 className="text-xl font-editorial text-[#E5E5E5]">
                    Create Case Draft from "{promotingSub.locationName}"
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => setPromotingSub(null)}
                  className="text-xs font-mono text-[#E5E5E5]/65 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  required
                  value={promoteTitle}
                  onChange={(e) => setPromoteTitle(e.target.value)}
                  placeholder="Case Title"
                  className="sm:col-span-2 px-3 py-2 bg-[#08090B] border border-[#9B8050]/35 rounded-sm text-sm text-[#E5E5E5]"
                />
                <input
                  required
                  value={promoteCaseNum}
                  onChange={(e) => setPromoteCaseNum(e.target.value)}
                  placeholder="CADA-0047"
                  className="px-3 py-2 bg-[#08090B] border border-[#9B8050]/35 rounded-sm text-sm font-mono text-[#E5E5E5]"
                />
                <input
                  required
                  value={promoteMuni}
                  onChange={(e) => setPromoteMuni(e.target.value)}
                  placeholder="Municipality"
                  className="px-3 py-2 bg-[#08090B] border border-[#9B8050]/35 rounded-sm text-sm text-[#E5E5E5]"
                />
                <input
                  required
                  value={promoteCategory}
                  onChange={(e) => setPromoteCategory(e.target.value)}
                  placeholder="Category"
                  className="px-3 py-2 bg-[#08090B] border border-[#9B8050]/35 rounded-sm text-sm text-[#E5E5E5]"
                />
                <select
                  value={promoteAccess}
                  onChange={(e) => setPromoteAccess(e.target.value as CaseFile['accessStatus'])}
                  className="px-3 py-2 bg-[#08090B] border border-[#9B8050]/35 rounded-sm text-sm text-[#E5E5E5]"
                >
                  <option value="Public">Public</option>
                  <option value="Private Property">Private Property</option>
                  <option value="Restricted">Restricted</option>
                  <option value="By Appointment">By Appointment</option>
                  <option value="Unknown">Unknown</option>
                </select>
              </div>
              <textarea
                rows={4}
                required
                value={promoteSummary}
                onChange={(e) => setPromoteSummary(e.target.value)}
                className="w-full px-3 py-2 bg-[#08090B] border border-[#9B8050]/35 rounded-sm text-sm text-[#E5E5E5]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="submit"
                  disabled={promoteBusy}
                  className="px-4 py-2 rounded-sm bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-mono uppercase tracking-wider cursor-pointer disabled:opacity-50"
                >
                  {promoteBusy ? 'Publishing Draft...' : 'Save to caseFiles (Editorial Review)'}
                </button>
              </div>
            </form>
          )}

          {/* Community Field Evidence & Sketch Board Moderation */}
          <div className="pt-4 space-y-3">
            <div className="flex items-center justify-between border-b border-[#9B8050]/25 pb-2">
              <h4 className="text-xl font-editorial text-[#D8C7A3]">
                Community Evidence &amp; Sketch Board Queue ({evidenceQueue.length})
              </h4>
            </div>
            {evidenceQueue.length === 0 ? (
              <p className="text-xs font-mono text-[#E5E5E5]/55">No community evidence photos awaiting moderation.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {evidenceQueue.map((item) => (
                  <div key={item.id} className="p-4 bg-[#15171B] border border-[#9B8050]/30 rounded-lg space-y-3">
                    <div className="flex items-center justify-between text-xs font-mono text-[#9B8050]">
                      <span>{item.municipality} · {item.timeOfDay}</span>
                      <span className="uppercase text-[#E8D9B9]">{item.status}</span>
                    </div>
                    <img
                      src={item.imageDataUrl}
                      alt={item.locationName}
                      className="w-full h-44 object-cover rounded-sm border border-[#9B8050]/25 bg-black"
                    />
                    <div className="space-y-1">
                      <p className="text-base font-editorial text-[#E5E5E5]">{item.locationName}</p>
                      <p className="text-xs text-[#E5E5E5]/75">{item.caption}</p>
                      <p className="text-[11px] font-mono text-[#9B8050]">Submitted by {item.authorName}</p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void updateEvidenceStatus(item.id, 'approved')}
                        className="px-3 py-1.5 rounded-sm bg-emerald-950/50 border border-emerald-500/45 text-xs font-mono text-emerald-200 cursor-pointer"
                      >
                        Approve Public
                      </button>
                      <button
                        type="button"
                        onClick={() => void updateEvidenceStatus(item.id, 'rejected')}
                        className="px-3 py-1.5 rounded-sm bg-red-950/40 border border-red-500/40 text-xs font-mono text-red-200 cursor-pointer"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'corrections' && (
        <div className="space-y-3">
          <div className="rounded-lg border border-[#9B8050]/30 bg-gradient-to-br from-[#25241F] via-[#17191D] to-[#101214] p-5 sm:p-7"><div className="text-xs font-mono tracking-[.2em] text-[#C0A36A]">EDITORIAL REVIEW STATION</div><h3 className="mt-2 font-editorial text-3xl sm:text-4xl text-[#E4D5B4]">Corrections</h3><p className="mt-2 text-sm text-white/65">Review reader corrections and source references.</p></div>
          {!queuesAvailable ? null : corrections.length === 0 ? (
            <p className="text-sm text-[#E5E5E5]/60 py-8 text-center bg-[#15171B] border border-[#9B8050]/30 rounded-lg">
              No reader corrections currently open.
            </p>
          ) : (
            corrections.map((c) => (
              <div key={c.id} className="p-5 bg-[#15171B] border border-[#9B8050]/30 rounded-lg space-y-2">
                <div className="text-xs font-mono text-[#B7A27B] flex flex-wrap justify-between gap-2">
                  <span>{c.caseTitle || c.caseId}</span>
                  <span className="text-[#E8D9B9] uppercase tracking-wider text-[11px]">{c.status}</span>
                </div>
                <p className="text-sm text-[#E5E5E5]/90">{c.message}</p>
                {c.sourceReference && <p className="text-xs text-[#D8C7A3]/80">Ref: {c.sourceReference}</p>}
                <div className="flex gap-2 pt-2">
                  <button
                    onClick={() => c.id && updateCorrectionStatus(c.id, 'Resolved')}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#9B8050]/40 px-3 py-2 text-sm text-[#E8D9B9] hover:bg-[#9B8050]/15 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D8C7A3]"
                  >
                    Resolve
                  </button>
                  <button
                    onClick={() => c.id && updateCorrectionStatus(c.id, 'Dismissed')}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#9B8050]/40 px-3 py-2 text-sm text-[#E8D9B9] hover:bg-[#9B8050]/15 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D8C7A3] opacity-80"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'tiktok' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="lg:col-span-2"><div className="rounded-lg border border-[#9B8050]/30 bg-gradient-to-br from-[#25241F] via-[#17191D] to-[#101214] p-5 sm:p-7"><div className="text-xs font-mono tracking-[.2em] text-[#C0A36A]">CONTENT PRODUCTION STATION</div><h3 className="mt-2 font-editorial text-3xl sm:text-4xl text-[#E4D5B4]">TikTok &amp; Scripts</h3><p className="mt-2 text-sm text-white/65">Generate source-grounded narration and associate published episodes.</p></div></div>
          <div className="p-5 bg-[#15171B] border border-[#9B8050]/30 rounded-lg space-y-4">
            <h3 className="text-2xl font-editorial text-[#D8C7A3] flex items-center gap-2">
              <Video className="w-5 h-5 text-[#9B8050]" />
              Narration Script Generator
            </h3>
            <p className="text-xs text-[#E5E5E5]/70">
              Generate a strictly source-grounded @chestcoafterdark TikTok script directly from an approved case file.
            </p>
            <select
              value={scriptCaseId}
              onChange={(e) => setScriptCaseId(e.target.value)}
              className="w-full min-h-[44px] bg-[#101214] border border-[#9B8050]/35 rounded-md px-3 text-sm text-[#E5E5E5]"
            >
              {cases.map((c) => (
                <option key={c.id} value={c.id}>{c.caseNumber} — {c.title}</option>
              ))}
            </select>
            <div className="flex gap-2">
              {([60, 120] as const).map((sec) => (
                <button
                  key={sec}
                  onClick={() => setScriptDuration(sec)}
                  className={`min-h-[44px] px-4 py-2 text-sm rounded-md border cursor-pointer ${
                    scriptDuration === sec
                      ? 'bg-[#9B8050]/20 border-[#C0A36A] text-[#F0E4CC]'
                      : 'bg-[#08090B] border-white/15 text-[#D8C7A3]'
                  }`}
                >
                  {sec}-Second Script
                </button>
              ))}
            </div>
            <button
              onClick={handleGenerateScript}
              disabled={scriptBusy}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#9B8050]/40 px-3 py-2 text-sm text-[#E8D9B9] hover:bg-[#9B8050]/15 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D8C7A3]"
            >
              {scriptBusy ? 'Writing Script...' : 'Generate Script & Captions'}
            </button>
            {scriptOutput && (
              <pre className="p-4 bg-[#08090B] border border-[#9B8050]/30 rounded-lg text-xs text-[#E5E5E5]/90 whitespace-pre-wrap font-sans leading-relaxed max-h-80 overflow-y-auto">
                {scriptOutput}
              </pre>
            )}
          </div>

          <form onSubmit={handleAddTikTok} className="p-5 bg-[#15171B] border border-[#9B8050]/30 rounded-lg space-y-4 h-fit">
            <h3 className="text-2xl font-editorial text-[#D8C7A3]">Associate TikTok Episode</h3>
            <input
              value={newTtTitle}
              onChange={(e) => setNewTtTitle(e.target.value)}
              required
              placeholder="Episode title"
              className="w-full min-h-[44px] bg-[#101214] border border-[#9B8050]/35 rounded-md px-3 text-sm text-[#E5E5E5]"
            />
            <input
              value={newTtUrl}
              onChange={(e) => setNewTtUrl(e.target.value)}
              required
              placeholder="https://www.tiktok.com/@chestcoafterdark/video/..."
              className="w-full min-h-[44px] bg-[#101214] border border-[#9B8050]/35 rounded-md px-3 text-sm text-[#E5E5E5]"
            />
            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#9B8050]/40 px-3 py-2 text-sm text-[#E8D9B9] hover:bg-[#9B8050]/15 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D8C7A3]"
            >
              Link Video to Selected Case
            </button>
          </form>
        </div>
      )}

      {tab === 'analytics' && (() => {
        const municipalities = new Set(cases.map((c) => c.municipality)).size;
        const totalSources = cases.reduce((acc, c) => acc + c.sources.length, 0);
        const section = (title: string, value: any, label: (item: any) => string, tone: 'cyan' | 'emerald' | 'amber' = 'cyan') => {
          const items = value?.available === true && Array.isArray(value.items) ? value.items.slice(0, 12) : [];
          const maxMetric = Math.max(
            1,
            ...items.map((it: any) =>
              typeof it.pageViews === 'number' ? it.pageViews : typeof it.visits === 'number' ? it.visits : 0
            )
          );
          return (
            <div className="p-4 sm:p-5 bg-[#060B10] border border-[#1B394B] rounded-sm space-y-3">
              <h4 className="text-xs font-mono uppercase tracking-[0.16em] text-[#6EE7FF] border-b border-[#142D3C] pb-2">
                {title}
              </h4>
              {value?.available === true && Array.isArray(value.items) ? (
                items.length ? (
                  <div className="space-y-2.5">
                    {items.map((item: any, index: number) => {
                      const valNum =
                        typeof item.pageViews === 'number'
                          ? item.pageViews
                          : typeof item.visits === 'number'
                          ? item.visits
                          : 0;
                      return (
                        <div key={index} className="space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                            <span className="text-[#D4ECF7] break-all">{label(item)}</span>
                            <span className="text-[#6BFFCA] text-right shrink-0 tabular-nums">
                              {typeof item.visits === 'number' ? `${item.visits.toLocaleString()} vis` : ''}
                              {typeof item.pageViews === 'number' ? ` · ${item.pageViews.toLocaleString()} vw` : ''}
                            </span>
                          </div>
                          <CockpitLedBar ratio={valNum / maxMetric} segments={18} tone={tone} heightClass="h-1.5" />
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs font-mono text-[#6E92A8]">No recorded activity in this period.</p>
                )
              ) : (
                <p className="text-xs font-mono text-[#6E92A8]">{value?.note || 'This metric is unavailable from Cloudflare.'}</p>
              )}
            </div>
          );
        };
        const total = (available: boolean, value: number | null | undefined) =>
          available && typeof value === 'number' ? value.toLocaleString() : 'Unavailable';
        const trend = analytics?.timeSeries;
        const points = trend?.available && Array.isArray(trend.items) ? trend.items : [];
        const maxViews = Math.max(1, ...points.map((p: any) => (typeof p.pageViews === 'number' ? p.pageViews : 0)));
        const formatTrendDate = (value: string) => {
          const date = new Date(value);
          if (Number.isNaN(date.getTime())) return value;
          return analyticsRange === '24h'
            ? date.toLocaleTimeString(undefined, { hour: 'numeric' })
            : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
        };
        const filteredWarnings: string[] = Array.isArray(analytics?.warnings)
          ? analytics.warnings.filter(
              (warning: unknown): warning is string =>
                typeof warning === 'string' &&
                !/state\/region breakdown is not exposed/i.test(warning)
            )
          : [];
        return (
          <div className="space-y-6 w-full max-w-full min-w-0">
            <div className="rounded-sm border border-[#1E3B4D] bg-gradient-to-br from-[#0D1A24] via-[#091118] to-[#05090E] p-4 sm:p-6 space-y-3 overflow-hidden max-w-full">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 min-w-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-[10px] font-mono tracking-[.22em] text-[#34D8F8]">
                    <BarChart3 size={14} className="shrink-0" />
                    <span>VISITOR TELEMETRY BRIDGE</span>
                  </div>
                  <h3 className="mt-1.5 font-editorial text-2xl sm:text-4xl text-[#E5F4FA]">
                    Visitor Intelligence
                  </h3>
                </div>
                <div className="flex flex-wrap gap-2 items-center shrink-0">
                  <select
                    aria-label="Analytics reporting range"
                    value={analyticsRange}
                    onChange={(event) => setAnalyticsRange(event.target.value as typeof analyticsRange)}
                    className="bg-[#04080D] text-[#D4ECF7] font-mono border border-[#25546D] rounded-[2px] px-3 min-h-[40px] text-xs max-w-full"
                  >
                    <option value="24h">Last 24 hours</option>
                    <option value="7d">Last 7 days</option>
                    <option value="30d">Last 30 days</option>
                    <option value="90d">Last 90 days</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setAnalyticsRefresh((n) => n + 1)}
                    disabled={analyticsLoading}
                    className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-[2px] bg-[#04080D] border border-[#25546D] px-3 py-1.5 font-mono text-xs text-[#7CEBFF] hover:bg-[#34D8F8]/15 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {analyticsLoading ? 'SYNCING…' : 'REFRESH'}
                  </button>
                </div>
              </div>
              <p className="text-xs font-mono text-[#8FB1C6] break-words">
                Read-only aggregate telemetry from Cloudflare Web Analytics &amp; First-Party Edge Geo.
                {analytics?.updatedAt ? ` SYNC: ${new Date(analytics.updatedAt).toLocaleString()}.` : ''}
                {analytics?.cached ? ' CACHED.' : ''}
              </p>
              {analyticsError && (
                <div role="alert" className="p-3 border border-[#FF5263]/50 bg-[#12080A] text-[#FF8591] font-mono text-xs">
                  <AlertTriangle className="w-4 h-4 inline mr-2" />
                  {analyticsError}
                </div>
              )}
              {analyticsLoading && (
                <p role="status" className="text-xs font-mono text-[#6EE7FF]">
                  ACQUIRING CLOUDFLARE TELEMETRY…
                </p>
              )}
              {filteredWarnings.length > 0 && (
                <div className="text-xs font-mono text-[#FFD479] space-y-1">
                  {filteredWarnings.map((warning: string, index: number) => (
                    <p key={index}>{warning}</p>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <CockpitDigitalReadout
                label="Visits"
                tag="CF"
                value={total(analytics?.totals?.visitsAvailable, analytics?.totals?.visits)}
                tone="cyan"
              />
              <CockpitDigitalReadout
                label="Page Views"
                tag="CF"
                value={total(analytics?.totals?.pageViewsAvailable, analytics?.totals?.pageViews)}
                tone="emerald"
              />
              <CockpitDigitalReadout
                label="Published Dossiers"
                tag="ARCH"
                value={cases.length.toLocaleString()}
                tone="amber"
              />
              <CockpitRadialGauge
                label="Municipalities"
                tag="MAP"
                valueText={municipalities.toLocaleString()}
                ratio={municipalities / 73}
                tone="emerald"
                minLabel="0"
                maxLabel="73"
                sub={`${Math.round((100 * municipalities) / 73)}% of Chester County`}
              />
            </div>

            <React.Suspense fallback={<p role="status" className="text-sm font-mono text-[#7CEBFF]">Loading installation &amp; visitor intelligence…</p>}>
              <InstallIntelligence
                onPlatformReport={setInstallPlatformReport}
                user={user}
                range={analyticsRange}
                refresh={analyticsRefresh}
                visits={analytics?.totals?.visitsAvailable ? analytics.totals.visits : undefined}
              />
              <AdvancedVisitorIntelligence
                platformReport={installPlatformReport}
                onRegionsLoaded={handleRegionsLoaded}
                user={user}
                range={analyticsRange}
                refresh={analyticsRefresh}
                cases={cases}
              />
            </React.Suspense>

            {analytics && (
              <>
                <div className="p-4 sm:p-5 bg-[#0A1016] border border-[#1E3B4D] rounded-sm space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#173040] pb-2">
                    <h4 className="text-xs font-mono uppercase tracking-[0.16em] text-[#6EE7FF]">
                      Page View Oscilloscope · Per {trend?.granularity === 'hour' ? 'Hour' : 'Day'}
                    </h4>
                    <span className="text-[10px] font-mono text-[#FFD479] tabular-nums">
                      PEAK: {maxViews === 1 && points.every((p: any) => !p.pageViews) ? 0 : maxViews} VIEWS
                    </span>
                  </div>
                  {points.length ? (
                    <div className="space-y-2">
                      <CockpitSignalBars
                        items={points.map((p: any, idx: number) => ({
                          key: `${p.timestamp}-${idx}`,
                          label: formatTrendDate(p.timestamp),
                          value: typeof p.pageViews === 'number' ? p.pageViews : 0,
                          title: `${p.timestamp}: ${typeof p.pageViews === 'number' ? p.pageViews : 'Unavailable'} page views`,
                        }))}
                        tone="cyan"
                        ariaLabel="Page views over time"
                        heightClass="h-40"
                      />
                      <div className="flex justify-between text-[10px] font-mono text-[#5F8BA3]">
                        <span>{formatTrendDate(points[0]?.timestamp)}</span>
                        <span>{formatTrendDate(points[points.length - 1]?.timestamp)}</span>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs font-mono text-[#6E92A8]">
                      {trend?.note || 'No time-series data available for this period.'}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
                  {section('Countries', analytics.geography?.countries, (x) => formatCountryName(x.code), 'cyan')}
                  {section(
                    analytics.geography?.regions?.available ? 'Regions' : 'States / Regions (Cloudflare Edge)',
                    analytics.geography?.regions?.available
                      ? analytics.geography.regions
                      : { available: true, items: firstPartyRegions },
                    (x) => formatRegionName(x.name),
                    'emerald'
                  )}
                  {section('Devices', analytics.devices, (x) => x.type || 'Unknown', 'amber')}
                  {section('Browsers', analytics.browsers, (x) => x.name || 'Unknown', 'cyan')}
                  {section('Referrers', analytics.referrers, (x) => x.host || 'Direct / None', 'emerald')}
                  {section('Popular Pages', analytics.popularPages, (x) => x.path || '/', 'amber')}
                </div>
                <p className="text-[11px] font-mono text-[#618296]">
                  Source: {analytics.source?.provider || 'Cloudflare Web Analytics'}.
                  {analytics.totals?.emptyPeriod ? ' No traffic recorded for this period.' : ''}
                </p>
              </>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="p-4 sm:p-5 bg-[#0A1016] border border-[#1E3B4D] rounded-sm space-y-3">
                <h4 className="text-xs font-mono uppercase tracking-[0.16em] text-[#6EE7FF]">
                  Archive Inventory Counters
                </h4>
                <div className="grid grid-cols-2 gap-3">
                  <CockpitDigitalReadout label="Cited Sources" value={totalSources} tone="amber" />
                  <CockpitDigitalReadout label="Linked TikTok Clips" value={tiktokVideos.length} tone="cyan" />
                </div>
              </div>

              <div className="p-4 sm:p-5 bg-[#0A1016] border border-[#1E3B4D] rounded-sm space-y-3">
                <h4 className="text-xs font-mono uppercase tracking-[0.16em] text-[#6EE7FF]">
                  Google Search Console Telemetry
                </h4>
                {googleLoading && <p className="text-xs font-mono text-[#6EE7FF]">POLLING SEARCH CONSOLE…</p>}
                {googleError && <p role="alert" className="text-xs font-mono text-[#FF8591]">{googleError}</p>}
                {googleData?.connected === false && (
                  <p className="text-xs font-mono text-[#8FB1C6]">
                    Google Search Console is ready for administrator authorization.
                  </p>
                )}
                {googleData?.connected === true && (
                  <div className="space-y-3">
                    <p className="text-[11px] font-mono text-[#6E92A8]">
                      Google Search · Last {googleData.days} days (reporting delayed)
                    </p>
                    <div className="grid grid-cols-2 gap-2.5">
                      <CockpitDigitalReadout label="Clicks" value={googleData.totals?.clicks?.toLocaleString() ?? '—'} tone="emerald" />
                      <CockpitDigitalReadout label="Impressions" value={googleData.totals?.impressions?.toLocaleString() ?? '—'} tone="cyan" />
                      <CockpitRadialGauge
                        label="CTR"
                        tag="GSC"
                        valueText={typeof googleData.totals?.ctr === 'number' ? (googleData.totals.ctr * 100).toFixed(1) + '%' : '—'}
                        ratio={typeof googleData.totals?.ctr === 'number' ? Math.min(1, googleData.totals.ctr * 4) : 0}
                        tone="amber"
                        minLabel="0%"
                        maxLabel="25%"
                      />
                      <CockpitDigitalReadout
                        label="Avg Position"
                        value={typeof googleData.totals?.position === 'number' ? googleData.totals.position.toFixed(1) : '—'}
                        tone="cyan"
                      />
                    </div>
                    {(
                      [
                        ['Top Google Search Queries', googleData.queries],
                        ['Top Pages in Google Search', googleData.pages],
                      ] as const
                    ).map(([title, rows]) => (
                      <div key={title} className="space-y-1">
                        <p className="text-[11px] font-mono uppercase tracking-wider text-[#6EE7FF]">{title}</p>
                        {(rows as any[] || []).length ? (
                          (rows as any[]).slice(0, 10).map((entry: any, index: number) => (
                            <div
                              key={index}
                              className="flex justify-between gap-3 text-[11px] font-mono text-[#C8E9F7] border-b border-[#142D3C] py-1"
                            >
                              <span className="truncate" title={entry.name}>
                                {entry.name}
                              </span>
                              <span className="shrink-0 text-[#6BFFCA] tabular-nums">
                                {entry.clicks} clk · {entry.impressions} imp
                              </span>
                            </div>
                          ))
                        ) : (
                          <p className="text-xs font-mono text-[#6E92A8]">No search data available yet.</p>
                        )}
                      </div>
                    ))}
                    <p className="text-[10px] font-mono text-[#5F8BA3]">{googleData.note}</p>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  {googleData?.connected !== true && (
                    <button
                      type="button"
                      onClick={() => void connectGoogleSearch()}
                      className="inline-flex min-h-[38px] items-center justify-center gap-2 rounded-[2px] bg-[#04080D] border border-[#25546D] px-3 py-1.5 font-mono text-xs text-[#7CEBFF] hover:bg-[#34D8F8]/15 cursor-pointer"
                    >
                      CONNECT GSC
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setGoogleRefresh((v) => v + 1)}
                    className="inline-flex min-h-[38px] items-center justify-center gap-2 rounded-[2px] bg-[#04080D] border border-[#25546D] px-3 py-1.5 font-mono text-xs text-[#7CEBFF] hover:bg-[#34D8F8]/15 cursor-pointer"
                  >
                    REFRESH GSC
                  </button>
                  <a
                    href="https://search.google.com/search-console"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[38px] items-center justify-center gap-2 rounded-[2px] bg-[#04080D] border border-[#25546D] px-3 py-1.5 font-mono text-xs text-[#7CEBFF] hover:bg-[#34D8F8]/15"
                  >
                    OPEN CONSOLE
                  </a>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {tab === 'health' && <React.Suspense fallback={<p role="status" className="text-sm font-mono text-[#7CEBFF]">Loading platform health…</p>}><PlatformHealth /></React.Suspense>}
      {tab === 'capacity' && <React.Suspense fallback={<p role="status" className="text-sm text-[#D8C7A3]">Loading capacity management…</p>}><CapacityManagementCenter key={user.uid} user={user} /></React.Suspense>}

      {tab === 'operations' && (
        <React.Suspense fallback={<p role="status" className="text-sm font-mono text-[#7CEBFF]">Loading research operations…</p>}>
          <ResearchOperations
            cases={cases}
            drafts={drafts}
            corrections={corrections}
            submissions={submissions}
            queueError={queueError}
            queueBusy={queueBusy}
            onRefresh={() => { void loadAdminQueues(); }}
          />
        </React.Suspense>
      )}

      {tab === 'backup' && (
        <div className="p-6 bg-[#15171B] border border-[#9B8050]/25 rounded-sm space-y-4 max-w-2xl">
          <h3 className="text-2xl font-editorial text-[#D8C7A3]">Archive Export & Independence</h3>
          <p className="text-sm text-[#E5E5E5]/75 leading-relaxed">
            Download the entire ChestCo. After Dark archive index in portable JSON or CSV format so your research database can always be backed up independently.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              onClick={exportJson}
              className="min-h-[44px] px-5 bg-[#8B0000] hover:bg-[#B32632] text-xs font-medium text-[#E5E5E5] rounded-sm flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" /> Export Full JSON Backup
            </button>
            <button
              onClick={exportCsv}
              className="min-h-[44px] px-5 bg-[#08090B] hover:bg-[#1D2026] border border-[#9B8050]/35 text-xs font-medium text-[#D8C7A3] rounded-sm flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" /> Export Case Index CSV
            </button>
          </div>
        </div>
      )}
    </div>
  );
};


