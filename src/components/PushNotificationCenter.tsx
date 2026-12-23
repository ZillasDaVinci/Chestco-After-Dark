import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocsFromServer,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  Archive,
  Bell,
  BellRing,
  Check,
  Copy,
  Download,
  Edit3,
  Mail,
  MessageSquare,
  MousePointerClick,
  RefreshCw,
  Send,
  Smartphone,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { CaseFile } from '../types';
import { db } from '../lib/firebase';
import { apiUrl } from '../lib/assets';
import {
  generatePushCampaignId,
  getBrowserPushPermission,
  requestBrowserPushPermission,
  showNativeBrowserNotification,
  type PushCampaignRecord,
  type PushChannel,
  type PushPermissionState,
  type PushPlatform,
} from '../lib/pushNotifications';

interface PushNotificationCenterProps {
  user: User;
  cases: CaseFile[];
}

interface SubscriberRow {
  id: string;
  deviceId: string;
  permission: PushPermissionState;
  pushAllowed: boolean;
  platform: PushPlatform;
  installedPwa: boolean;
  updatedAt?: unknown;
}

interface InteractionRow {
  id: string;
  campaignId: string;
  deviceId: string;
  delivered: boolean;
  nativePushShown: boolean;
  clicked: boolean;
  dismissed: boolean;
  platform: PushPlatform;
  updatedAt?: unknown;
}

interface NewsletterRow {
  id: string;
  email: string;
  consent?: boolean;
}

const AI_TONES = [
  { id: 'Breaking Discovery', label: 'Breaking Discovery' },
  { id: 'Late-Night Alert', label: 'Late-Night Alert' },
  { id: 'New Case Drop', label: 'New Case Drop' },
  { id: 'Live Camera Spike', label: 'Live Camera Spike' },
  { id: 'Weekly Dispatch', label: 'Weekly Dispatch' },
] as const;

const DESTINATION_PRESETS = [
  { value: '', label: 'None (Alert Banner Only)' },
  { value: '/archive/', label: 'Case Archive Directory' },
  { value: '/timeline/', label: 'Interactive Timeline (1725–Now)' },
  { value: '/map/', label: 'Interactive County Map' },
  { value: '/feed-lab.html', label: 'Live Paranormal Cameras' },
  { value: '/spirit-box-evp.html', label: 'Spirit Box EVP Scanner' },
] as const;

function toMs(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof value === 'object' && value !== null) {
    const rec = value as { toMillis?: () => number; seconds?: number };
    if (typeof rec.toMillis === 'function') return rec.toMillis();
    if (typeof rec.seconds === 'number') return rec.seconds * 1000;
  }
  return 0;
}

function fmtDate(value: unknown): string {
  const ms = toMs(value);
  if (!ms) return '—';
  return new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function pct(part: number, total: number): string {
  if (!total) return '0%';
  return `${Math.round((part / total) * 100)}%`;
}

export const PushNotificationCenter: React.FC<PushNotificationCenterProps> = ({ user, cases }) => {
  const [subscribers, setSubscribers] = useState<SubscriberRow[]>([]);
  const [campaigns, setCampaigns] = useState<PushCampaignRecord[]>([]);
  const [interactions, setInteractions] = useState<InteractionRow[]>([]);
  const [emailSubs, setEmailSubs] = useState<NewsletterRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [telemetryError, setTelemetryError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  // Composer state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [channels, setChannels] = useState<PushChannel[]>(['push', 'sms', 'email']);
  const [priority, setPriority] = useState<'normal' | 'breaking'>('normal');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [smsText, setSmsText] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [caseId, setCaseId] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [aiGenerated, setAiGenerated] = useState(false);
  const [saving, setSaving] = useState(false);

  // AI Generator state
  const [aiTopic, setAiTopic] = useState('');
  const [aiTone, setAiTone] = useState<string>(AI_TONES[0].id);
  const [aiCaseId, setAiCaseId] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState('');

  // Utility UI state
  const [copiedKey, setCopiedKey] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [adminDevicePerm, setAdminDevicePerm] = useState<PushPermissionState>(() =>
    getBrowserPushPermission(),
  );

  const loadTelemetry = useCallback(async () => {
    setLoading(true);
    setTelemetryError('');
    try {
      const [subSnap, campSnap, intSnap, emailSnap] = await Promise.all([
        getDocsFromServer(query(collection(db, 'pushSubscribers'), limit(500))),
        getDocsFromServer(query(collection(db, 'pushCampaigns'), limit(200))),
        getDocsFromServer(query(collection(db, 'pushInteractions'), limit(500))),
        getDocsFromServer(query(collection(db, 'newsletterSubscribers'), limit(500))),
      ]);

      setSubscribers(
        subSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SubscriberRow, 'id'>),
        })),
      );
      setCampaigns(
        campSnap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<PushCampaignRecord, 'id'>),
          }))
          .sort(
            (a, b) =>
              (toMs(b.updatedAt) || toMs(b.createdAt)) - (toMs(a.updatedAt) || toMs(a.createdAt)),
          ),
      );
      setInteractions(
        intSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<InteractionRow, 'id'>),
        })),
      );
      setEmailSubs(
        emailSnap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<NewsletterRow, 'id'>),
          }))
          .filter((r) => typeof r.email === 'string' && r.email.includes('@')),
      );
    } catch (error) {
      setTelemetryError(
        error instanceof Error
          ? error.message
          : 'Could not load push notification telemetry from Firestore.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTelemetry();
  }, [loadTelemetry]);

  const stats = useMemo(() => {
    const totalDevices = subscribers.length;
    const allowedDevices = subscribers.filter((s) => s.pushAllowed || s.permission === 'granted').length;
    const defaultDevices = subscribers.filter((s) => s.permission === 'default').length;
    const deniedDevices = subscribers.filter((s) => s.permission === 'denied').length;
    const unsupportedDevices = subscribers.filter((s) => s.permission === 'unsupported').length;
    const installedPwaCount = subscribers.filter((s) => s.installedPwa).length;

    const totalDelivered = interactions.filter((i) => i.delivered).length;
    const totalNativeShown = interactions.filter((i) => i.nativePushShown).length;
    const totalClicked = interactions.filter((i) => i.clicked).length;
    const totalDismissed = interactions.filter((i) => i.dismissed).length;

    const byPlatform: Record<PushPlatform, number> = {
      ios: 0,
      android: 0,
      mac: 0,
      windows: 0,
      linux: 0,
      other: 0,
    };
    for (const s of subscribers) {
      if (s.platform in byPlatform) byPlatform[s.platform] += 1;
    }

    const byCampaign = new Map<
      string,
      { delivered: number; nativeShown: number; clicked: number; dismissed: number }
    >();
    for (const row of interactions) {
      const cur = byCampaign.get(row.campaignId) ?? {
        delivered: 0,
        nativeShown: 0,
        clicked: 0,
        dismissed: 0,
      };
      if (row.delivered) cur.delivered += 1;
      if (row.nativePushShown) cur.nativeShown += 1;
      if (row.clicked) cur.clicked += 1;
      if (row.dismissed) cur.dismissed += 1;
      byCampaign.set(row.campaignId, cur);
    }

    return {
      totalDevices,
      allowedDevices,
      defaultDevices,
      deniedDevices,
      unsupportedDevices,
      installedPwaCount,
      totalDelivered,
      totalNativeShown,
      totalClicked,
      totalDismissed,
      byPlatform,
      byCampaign,
      liveCount: campaigns.filter((c) => c.status === 'live').length,
    };
  }, [subscribers, interactions, campaigns]);

  const toggleChannel = (ch: PushChannel) => {
    setChannels((prev) => {
      if (prev.includes(ch)) {
        if (prev.length === 1) return prev; // Keep at least one channel selected
        return prev.filter((item) => item !== ch);
      }
      return [...prev, ch];
    });
  };

  const resetComposer = () => {
    setEditingId(null);
    setChannels(['push', 'sms', 'email']);
    setPriority('normal');
    setTitle('');
    setBody('');
    setSmsText('');
    setEmailSubject('');
    setEmailBody('');
    setCaseId('');
    setTargetUrl('');
    setAiGenerated(false);
    setStatusMessage('');
  };

  const loadCampaignIntoEditor = (camp: PushCampaignRecord) => {
    setEditingId(camp.id);
    setChannels(Array.isArray(camp.channels) && camp.channels.length ? camp.channels : ['push']);
    setPriority(camp.priority === 'breaking' ? 'breaking' : 'normal');
    setTitle(camp.title || '');
    setBody(camp.body || '');
    setSmsText(camp.smsText || '');
    setEmailSubject(camp.emailSubject || '');
    setEmailBody(camp.emailBody || '');
    setCaseId(camp.caseId || '');
    setTargetUrl(camp.targetUrl || '');
    setAiGenerated(Boolean(camp.aiGenerated));
    setStatusMessage(`Loaded "${camp.title}" into the editor.`);
  };

  const copyText = async (key: string, text: string) => {
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((k) => (k === key ? '' : k)), 2200);
    } catch {
      setStatusMessage('Clipboard access was blocked by the browser.');
    }
  };

  const exportEmailCsv = () => {
    const header = 'Email';
    const rows = emailSubs.map((r) => `"${r.email.replace(/"/g, '""')}"`);
    const csv = [header, ...rows].join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `chestco-email-subscribers-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleGenerateAi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (aiBusy) return;
    setAiError('');
    setAiBusy(true);
    try {
      const selectedCase = cases.find((c) => c.id === aiCaseId);
      const token = await user.getIdToken();
      const response = await fetch(apiUrl('/api/admin/generate-push'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          topic:
            aiTopic.trim() ||
            (selectedCase
              ? `Promote newly featured dossier ${selectedCase.title} in ${selectedCase.municipality}`
              : 'Late-night paranormal archive alert for Chester County investigators'),
          tone: aiTone,
          caseTitle: selectedCase?.title || '',
          caseNumber: selectedCase?.caseNumber || '',
          caseMunicipality: selectedCase?.municipality || '',
          caseSummary: selectedCase?.summary || '',
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(
          typeof payload?.error === 'string'
            ? payload.error
            : `AI generation failed (HTTP ${response.status}).`,
        );
      }
      setTitle(String(payload.pushTitle || '').slice(0, 140));
      setBody(String(payload.pushBody || '').slice(0, 600));
      setSmsText(String(payload.smsText || '').slice(0, 320));
      setEmailSubject(String(payload.emailSubject || '').slice(0, 160));
      setEmailBody(String(payload.emailBody || '').slice(0, 4000));
      setChannels(['push', 'sms', 'email']);
      setAiGenerated(true);
      if (selectedCase) {
        setCaseId(selectedCase.id);
        setTargetUrl('');
      }
      setStatusMessage(
        'AI generated custom Push, Text/SMS, and Email copy. Review or edit any field before pushing live.',
      );
    } catch (error) {
      setAiError(error instanceof Error ? error.message : 'Failed to generate AI messages.');
    } finally {
      setAiBusy(false);
    }
  };

  const saveCampaign = async (targetStatus: 'draft' | 'live') => {
    const cleanTitle = title.trim().slice(0, 140);
    const cleanBody = body.trim().slice(0, 600);
    if (!cleanTitle || !cleanBody) {
      setStatusMessage('Enter both a Push Title and Push Message Body before saving or pushing.');
      return;
    }

    const cleanTargetUrl = targetUrl.trim().slice(0, 300);
    if (
      cleanTargetUrl &&
      !cleanTargetUrl.startsWith('/') &&
      !/^https:\/\/(www\.)?chestcoafterdark\.com\/.*/.test(cleanTargetUrl)
    ) {
      setStatusMessage(
        'Target URL must be a relative path (e.g. /timeline/) or a chestcoafterdark.com link.',
      );
      return;
    }

    setSaving(true);
    setStatusMessage('');
    try {
      const id = editingId || generatePushCampaignId();
      const ref = doc(db, 'pushCampaigns', id);
      const baseFields: Record<string, unknown> = {
        title: cleanTitle,
        body: cleanBody,
        smsText: smsText.trim().slice(0, 320),
        emailSubject: emailSubject.trim().slice(0, 160),
        emailBody: emailBody.trim().slice(0, 4000),
        targetUrl: cleanTargetUrl,
        caseId: caseId.trim().slice(0, 64),
        channels,
        status: targetStatus,
        priority,
        aiGenerated,
        updatedAt: serverTimestamp(),
      };
      if (targetStatus === 'live') {
        baseFields.sentAt = serverTimestamp();
      }

      if (editingId) {
        await updateDoc(ref, baseFields);
      } else {
        await setDoc(ref, {
          ...baseFields,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });
      }

      setStatusMessage(
        targetStatus === 'live'
          ? `Pushed "${cleanTitle}" live to all connected devices and push-enabled browsers.`
          : `Saved "${cleanTitle}" as a draft.`,
      );
      setEditingId(id);
      await loadTelemetry();
    } catch (error) {
      setStatusMessage(
        error instanceof Error ? `Save failed: ${error.message}` : 'Could not save push campaign.',
      );
    } finally {
      setSaving(false);
    }
  };

  const setCampaignStatus = async (camp: PushCampaignRecord, nextStatus: 'live' | 'archived') => {
    setSaving(true);
    try {
      const updateFields: Record<string, unknown> = {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      };
      if (nextStatus === 'live') updateFields.sentAt = serverTimestamp();
      await updateDoc(doc(db, 'pushCampaigns', camp.id), updateFields);
      setStatusMessage(
        nextStatus === 'live'
          ? `Broadcasted "${camp.title}" live to all devices.`
          : `Archived "${camp.title}" — stopped live delivery to devices.`,
      );
      await loadTelemetry();
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'Status update failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCampaign = async (id: string) => {
    setSaving(true);
    try {
      await deleteDoc(doc(db, 'pushCampaigns', id));
      if (editingId === id) resetComposer();
      setConfirmDeleteId(null);
      setStatusMessage('Campaign deleted from Firestore.');
      await loadTelemetry();
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'Could not delete campaign.');
    } finally {
      setSaving(false);
    }
  };

  const handleTestThisDevice = async () => {
    let perm = getBrowserPushPermission();
    if (perm === 'default') {
      perm = await requestBrowserPushPermission();
      setAdminDevicePerm(perm);
    }
    if (perm !== 'granted') {
      setStatusMessage(
        perm === 'denied'
          ? 'Browser notifications are blocked on this device. Enable them in your browser site settings to test native push.'
          : 'This browser does not support native notifications here (on iPhone, install to Home Screen first). In-app live alert banners still deliver automatically.',
      );
      return;
    }
    const ok = await showNativeBrowserNotification(
      title.trim() || 'ChestCo. After Dark — Test Dispatch',
      body.trim() || 'Your Push Notification Center is live and transmitting to enabled devices.',
      { tag: 'chestco-admin-test' },
    );
    setStatusMessage(
      ok
        ? 'Native push test notification triggered on this device.'
        : 'Could not display a native browser notification on this device.',
    );
    await loadTelemetry();
  };

  const emailBccList = useMemo(
    () => emailSubs.map((s) => s.email).slice(0, 100).join(','),
    [emailSubs],
  );

  const mailtoHref = useMemo(() => {
    const params = new URLSearchParams();
    if (emailBccList) params.set('bcc', emailBccList);
    if (emailSubject.trim()) params.set('subject', emailSubject.trim());
    if (emailBody.trim()) params.set('body', emailBody.trim());
    return `mailto:?${params.toString()}`;
  }, [emailBccList, emailSubject, emailBody]);

  const smsHref = useMemo(() => {
    const bodyText = smsText.trim() || `${title.trim()} — ${body.trim()}`.trim();
    return `sms:?&body=${encodeURIComponent(bodyText)}`;
  }, [smsText, title, body]);

  const smsSegments = Math.max(1, Math.ceil(smsText.length / 160));

  return (
    <div className="space-y-6">
      {/* Cockpit Header Banner */}
      <div className="rounded-sm border border-[#1E3B4D] bg-gradient-to-br from-[#0D1A24] via-[#091118] to-[#05090E] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4 shadow-[0_12px_36px_rgba(0,0,0,0.45)]">
        <div className="space-y-1.5">
          <p className="text-[10px] font-mono text-[#34D8F8] uppercase tracking-[0.22em]">
            Push Dispatch &amp; Multi-Channel Telemetry
          </p>
          <h3 className="text-3xl sm:text-4xl font-editorial text-[#E5F4FA]">
            Push Notification Center
          </h3>
          <p className="text-xs sm:text-sm text-[#8FB1C6] max-w-2xl">
            Broadcast live notifications to all connected devices and push-allowed browsers, customize Push, SMS/Text, and Email campaigns, generate drafts with AI, and track live delivery, clicks, and dismissals.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleTestThisDevice()}
            className="min-h-[40px] px-3.5 py-2 font-mono text-xs bg-[#04080D] hover:bg-[#0D212F] border border-[#25546D] hover:border-[#34D8F8]/75 text-[#D4ECF7] rounded-[2px] inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <BellRing className="w-3.5 h-3.5 text-[#34D8F8]" aria-hidden="true" />
            <span>
              {adminDevicePerm === 'granted' ? 'Test Push on This Device' : 'Enable & Test Push'}
            </span>
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadTelemetry()}
            className="min-h-[40px] px-3.5 py-2 font-mono text-xs bg-[#04080D] hover:bg-[#0D212F] border border-[#25546D] hover:border-[#34D8F8]/75 text-[#7CEBFF] rounded-[2px] inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh Telemetry</span>
          </button>
        </div>
      </div>

      {telemetryError && (
        <div role="alert" className="rounded-sm border border-red-700/50 bg-[#1B090C] p-3.5 font-mono text-xs text-red-200">
          {telemetryError}
        </div>
      )}

      {statusMessage && (
        <div role="status" className="rounded-sm border border-[#34D8F8]/45 bg-[#071822] p-3.5 font-mono text-xs text-[#D4ECF7]">
          {statusMessage}
        </div>
      )}

      {/* Live Reach & Engagement Telemetry Deck */}
      <section aria-label="Push notification analytics" className="space-y-3">
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="rounded-sm border border-[#1E3B4D] bg-[#07111A] p-4 space-y-1">
            <p className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#6E92A8] flex items-center gap-1.5">
              <Bell className="w-3.5 h-3.5 text-[#34D8F8]" aria-hidden="true" />
              Push Allowed
            </p>
            <p className="text-3xl font-mono font-semibold text-[#6BFFCA] tabular-nums">
              {loading ? '—' : stats.allowedDevices}
            </p>
            <p className="text-[11px] font-mono text-[#8FB1C6] tabular-nums">
              {pct(stats.allowedDevices, stats.totalDevices)} opt-in rate
            </p>
          </div>

          <div className="rounded-sm border border-[#1E3B4D] bg-[#07111A] p-4 space-y-1">
            <p className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#6E92A8] flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5 text-[#34D8F8]" aria-hidden="true" />
              Tracked Devices
            </p>
            <p className="text-3xl font-mono font-semibold text-[#E5F4FA] tabular-nums">
              {loading ? '—' : stats.totalDevices}
            </p>
            <p className="text-[11px] font-mono text-[#8FB1C6] tabular-nums">
              {stats.installedPwaCount} installed PWA
            </p>
          </div>

          <div className="rounded-sm border border-[#1E3B4D] bg-[#07111A] p-4 space-y-1">
            <p className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#6E92A8] flex items-center gap-1.5">
              <Send className="w-3.5 h-3.5 text-[#34D8F8]" aria-hidden="true" />
              Delivered
            </p>
            <p className="text-3xl font-mono font-semibold text-[#E5F4FA] tabular-nums">
              {loading ? '—' : stats.totalDelivered}
            </p>
            <p className="text-[11px] font-mono text-[#8FB1C6] tabular-nums">
              {stats.totalNativeShown} native OS push
            </p>
          </div>

          <div className="rounded-sm border border-[#1E3B4D] bg-[#07111A] p-4 space-y-1">
            <p className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#6E92A8] flex items-center gap-1.5">
              <MousePointerClick className="w-3.5 h-3.5 text-[#6BFFCA]" aria-hidden="true" />
              Clicked In
            </p>
            <p className="text-3xl font-mono font-semibold text-[#6BFFCA] tabular-nums">
              {loading ? '—' : stats.totalClicked}
            </p>
            <p className="text-[11px] font-mono text-[#8FB1C6] tabular-nums">
              {pct(stats.totalClicked, stats.totalDelivered)} click-through
            </p>
          </div>

          <div className="rounded-sm border border-[#1E3B4D] bg-[#07111A] p-4 space-y-1">
            <p className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#6E92A8] flex items-center gap-1.5">
              <XCircle className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
              Dismissed
            </p>
            <p className="text-3xl font-mono font-semibold text-amber-300 tabular-nums">
              {loading ? '—' : stats.totalDismissed}
            </p>
            <p className="text-[11px] font-mono text-[#8FB1C6] tabular-nums">
              {pct(stats.totalDismissed, stats.totalDelivered)} dismiss rate
            </p>
          </div>

          <div className="rounded-sm border border-[#1E3B4D] bg-[#07111A] p-4 space-y-1">
            <p className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#6E92A8] flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-[#34D8F8]" aria-hidden="true" />
              Email List
            </p>
            <p className="text-3xl font-mono font-semibold text-[#E5F4FA] tabular-nums">
              {loading ? '—' : emailSubs.length}
            </p>
            <p className="text-[11px] font-mono text-[#8FB1C6] tabular-nums">
              {stats.liveCount} active live push
            </p>
          </div>
        </div>

        {/* Permission & Platform Breakdown Strip */}
        <div className="rounded-sm border border-[#1E3B4D] bg-[#050C12] p-3.5 flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono text-[#8FB1C6]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="text-[#34D8F8] uppercase tracking-wider">Device Status:</span>
            <span className="text-[#6BFFCA]">Allowed: {stats.allowedDevices}</span>
            <span>Promptable: {stats.defaultDevices}</span>
            <span className="text-red-300">Blocked: {stats.deniedDevices}</span>
            <span>In-App Only: {stats.unsupportedDevices}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-[#34D8F8] uppercase tracking-wider">Platforms:</span>
            <span>iOS {stats.byPlatform.ios}</span>
            <span>Android {stats.byPlatform.android}</span>
            <span>Mac {stats.byPlatform.mac}</span>
            <span>Win {stats.byPlatform.windows}</span>
          </div>
        </div>
      </section>

      {/* AI Message Generator (Gemini) */}
      <form
        onSubmit={handleGenerateAi}
        className="rounded-sm border border-[#25546D] bg-gradient-to-br from-[#0A1924] via-[#071119] to-[#04090E] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[10px] font-mono text-[#34D8F8] uppercase tracking-[0.22em] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              AI Dispatch Copywriter
            </p>
            <h4 className="font-editorial text-2xl text-[#E5F4FA] mt-0.5">
              Generate Coordinated Push, Text &amp; Email Messages
            </h4>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <label className="block space-y-1 lg:col-span-1">
            <span className="text-[11px] font-mono text-[#8FB1C6] uppercase tracking-wider">
              Link to Case File (Optional)
            </span>
            <select
              value={aiCaseId}
              onChange={(e) => setAiCaseId(e.target.value)}
              className="w-full min-h-[42px] bg-[#04080D] border border-[#1E3B4D] rounded-[2px] px-3 text-sm text-[#E5F4FA]"
            >
              <option value="">General Archive / Custom Topic</option>
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.caseNumber} — {c.title} ({c.municipality})
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-mono text-[#8FB1C6] uppercase tracking-wider">
              Dispatch Style
            </span>
            <select
              value={aiTone}
              onChange={(e) => setAiTone(e.target.value)}
              className="w-full min-h-[42px] bg-[#04080D] border border-[#1E3B4D] rounded-[2px] px-3 text-sm text-[#E5F4FA]"
            >
              {AI_TONES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-mono text-[#8FB1C6] uppercase tracking-wider">
              What do you want to announce?
            </span>
            <input
              value={aiTopic}
              onChange={(e) => setAiTopic(e.target.value)}
              maxLength={400}
              placeholder="e.g., New EVP clue discovered at Paoli Battlefield tonight..."
              className="w-full min-h-[42px] bg-[#04080D] border border-[#1E3B4D] rounded-[2px] px-3 text-sm text-[#E5F4FA] focus:outline-none focus:border-[#34D8F8]"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="submit"
            disabled={aiBusy}
            className="min-h-[42px] px-5 py-2 rounded-[2px] bg-[#0C3144] hover:bg-[#144761] border border-[#34D8F8]/75 font-mono text-xs uppercase tracking-wider text-[#E5F4FA] inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 transition-colors"
          >
            <Sparkles className="w-4 h-4 text-[#34D8F8]" aria-hidden="true" />
            <span>{aiBusy ? 'Generating Messages...' : 'Generate Push, Text & Email with AI'}</span>
          </button>
          <p className="text-[11px] font-mono text-[#6E92A8]">
            Auto-fills all three channels below — fully editable before sending.
          </p>
        </div>

        {aiError && (
          <p role="alert" className="text-xs font-mono text-red-300">
            {aiError}
          </p>
        )}
      </form>

      {/* Multi-Channel Composer */}
      <section
        aria-label="Custom notification composer"
        className="rounded-sm border border-[#1E3B4D] bg-[#07111A] p-5 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E3B4D] pb-4">
          <div>
            <p className="text-[10px] font-mono text-[#34D8F8] uppercase tracking-[0.22em]">
              {editingId ? `Editing Campaign · ${editingId}` : 'New Multi-Channel Dispatch'}
            </p>
            <h4 className="font-editorial text-2xl text-[#E5F4FA] mt-0.5">
              Customize Push, Text/SMS &amp; Email Copy
            </h4>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetComposer}
              className="min-h-[36px] px-3 py-1.5 font-mono text-xs bg-[#04080D] border border-[#1E3B4D] hover:border-[#34D8F8]/60 text-[#8FB1C6] hover:text-white rounded-[2px] cursor-pointer"
            >
              Start New Campaign
            </button>
          )}
        </div>

        {/* Channel & Routing Controls */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-2">
            <span className="block text-[11px] font-mono uppercase tracking-wider text-[#8FB1C6]">
              Active Channels
            </span>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ['push', 'Push Alert', Bell],
                  ['sms', 'Text / SMS', MessageSquare],
                  ['email', 'Email', Mail],
                ] as const
              ).map(([id, label, Icon]) => {
                const active = channels.includes(id);
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleChannel(id)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-[2px] font-mono text-xs inline-flex items-center gap-1.5 cursor-pointer border transition-colors ${
                      active
                        ? 'bg-[#0C3144] border-[#34D8F8]/80 text-[#E5F4FA]'
                        : 'bg-[#04080D] border-[#1E3B4D] text-[#6E92A8] hover:text-[#E5F4FA]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <label className="block space-y-1.5">
            <span className="text-[11px] font-mono uppercase tracking-wider text-[#8FB1C6]">
              Alert Priority
            </span>
            <div className="flex gap-2">
              {(['normal', 'breaking'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={priority === p}
                  onClick={() => setPriority(p)}
                  className={`flex-1 min-h-[38px] px-3 py-1.5 rounded-[2px] font-mono text-xs uppercase tracking-wider cursor-pointer border transition-colors ${
                    priority === p
                      ? p === 'breaking'
                        ? 'bg-[#5B0F17] border-[#FF5A67] text-white'
                        : 'bg-[#0C3144] border-[#34D8F8]/80 text-[#E5F4FA]'
                      : 'bg-[#04080D] border-[#1E3B4D] text-[#6E92A8]'
                  }`}
                >
                  {p === 'breaking' ? 'Breaking' : 'Standard'}
                </button>
              ))}
            </div>
          </label>

          <label className="block space-y-1.5">
            <span className="text-[11px] font-mono uppercase tracking-wider text-[#8FB1C6]">
              Tap Destination (Case or Page)
            </span>
            <select
              value={caseId ? `case:${caseId}` : targetUrl}
              onChange={(e) => {
                const v = e.target.value;
                if (v.startsWith('case:')) {
                  setCaseId(v.slice(5));
                  setTargetUrl('');
                } else {
                  setCaseId('');
                  setTargetUrl(v);
                }
              }}
              className="w-full min-h-[38px] bg-[#04080D] border border-[#1E3B4D] rounded-[2px] px-3 text-xs text-[#E5F4FA]"
            >
              <optgroup label="App Sections">
                {DESTINATION_PRESETS.map((preset) => (
                  <option key={preset.value || 'none'} value={preset.value}>
                    {preset.label}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Case Dossiers">
                {cases.map((c) => (
                  <option key={c.id} value={`case:${c.id}`}>
                    {c.caseNumber} — {c.title}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
        </div>

        {/* 1. Push Notification Channel Editor */}
        <div className="rounded-sm border border-[#1E3B4D] bg-[#050C12] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h5 className="text-xs font-mono uppercase tracking-[0.2em] text-[#34D8F8] flex items-center gap-1.5">
              <Bell className="w-3.5 h-3.5" aria-hidden="true" />
              1. Device Push Notification
            </h5>
            <span className="text-[11px] font-mono text-[#6E92A8] tabular-nums">
              Title {title.length}/140 · Body {body.length}/600
            </span>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-[11px] font-mono text-[#8FB1C6]">Push Headline</span>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={140}
                  placeholder="New Anomaly Logged Near Paoli Battlefield"
                  className="w-full min-h-[42px] bg-[#04080D] border border-[#1E3B4D] rounded-[2px] px-3 text-sm text-[#E5F4FA] focus:outline-none focus:border-[#34D8F8]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-mono text-[#8FB1C6]">Push Body Message</span>
                <textarea
                  rows={3}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  maxLength={600}
                  placeholder="Write the notification alert message delivered to devices..."
                  className="w-full bg-[#04080D] border border-[#1E3B4D] rounded-[2px] p-3 text-sm text-[#E5F4FA] focus:outline-none focus:border-[#34D8F8]"
                />
              </label>
            </div>

            {/* Live Device Preview */}
            <div className="rounded-sm border border-[#1E3B4D]/80 bg-[#08090B] p-4 flex flex-col justify-between space-y-3">
              <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#6E92A8]">
                Live Device Lock-Screen / Banner Preview
              </p>
              <div
                className={`rounded-sm border p-3.5 space-y-1.5 ${
                  priority === 'breaking'
                    ? 'bg-[#17090B] border-[#B32632]'
                    : 'bg-[#0B141C] border-[#34D8F8]/50'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-mono text-[#8FB1C6]">
                  <span className="uppercase tracking-wider text-[#D8C7A3]">ChestCo. After Dark</span>
                  <span>now</span>
                </div>
                <p className="font-medium text-sm text-white break-words">
                  {title.trim() || 'Your Push Notification Headline'}
                </p>
                <p className="text-xs text-[#E5E5E5]/80 break-words leading-relaxed">
                  {body.trim() || 'Your notification body appears here on mobile, desktop, and in-app live banners.'}
                </p>
              </div>
              <p className="text-[11px] font-mono text-[#6E92A8]">
                Delivers instantaneously to all active visitors + native OS alerts for {stats.allowedDevices} push-allowed device{stats.allowedDevices === 1 ? '' : 's'}.
              </p>
            </div>
          </div>
        </div>

        {/* 2. Text / SMS & 3. Email Editors */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* SMS / Text Editor */}
          <div className="rounded-sm border border-[#1E3B4D] bg-[#050C12] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h5 className="text-xs font-mono uppercase tracking-[0.2em] text-[#34D8F8] flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                2. Text / SMS Message
              </h5>
              <span className="text-[11px] font-mono text-[#6E92A8] tabular-nums">
                {smsText.length}/320 · {smsSegments} SMS seg
              </span>
            </div>
            <textarea
              rows={4}
              value={smsText}
              onChange={(e) => setSmsText(e.target.value)}
              maxLength={320}
              placeholder="Concise SMS dispatch copy with link to chestcoafterdark.com..."
              className="w-full bg-[#04080D] border border-[#1E3B4D] rounded-[2px] p-3 text-sm text-[#E5F4FA] focus:outline-none focus:border-[#34D8F8]"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void copyText('sms', smsText)}
                className="min-h-[36px] px-3 py-1.5 rounded-[2px] bg-[#04080D] border border-[#25546D] hover:border-[#34D8F8]/70 font-mono text-xs text-[#D4ECF7] inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedKey === 'sms' ? <Check className="w-3.5 h-3.5 text-[#6BFFCA]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedKey === 'sms' ? 'Copied SMS' : 'Copy SMS Copy'}</span>
              </button>
              <a
                href={smsHref}
                className="min-h-[36px] px-3 py-1.5 rounded-[2px] bg-[#04080D] border border-[#25546D] hover:border-[#34D8F8]/70 font-mono text-xs text-[#7CEBFF] inline-flex items-center gap-1.5"
              >
                <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Open in Messages App</span>
              </a>
            </div>
          </div>

          {/* Email Editor */}
          <div className="rounded-sm border border-[#1E3B4D] bg-[#050C12] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h5 className="text-xs font-mono uppercase tracking-[0.2em] text-[#34D8F8] flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                3. Email Dispatch ({emailSubs.length} Opt-In)
              </h5>
              <span className="text-[11px] font-mono text-[#6E92A8] tabular-nums">
                {emailBody.length}/4000
              </span>
            </div>
            <input
              value={emailSubject}
              onChange={(e) => setEmailSubject(e.target.value)}
              maxLength={160}
              placeholder="Email Subject Line"
              className="w-full min-h-[40px] bg-[#04080D] border border-[#1E3B4D] rounded-[2px] px-3 text-sm text-[#E5F4FA] focus:outline-none focus:border-[#34D8F8]"
            />
            <textarea
              rows={4}
              value={emailBody}
              onChange={(e) => setEmailBody(e.target.value)}
              maxLength={4000}
              placeholder="Write your custom newsletter / email dispatch body..."
              className="w-full bg-[#04080D] border border-[#1E3B4D] rounded-[2px] p-3 text-sm text-[#E5F4FA] focus:outline-none focus:border-[#34D8F8]"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  void copyText(
                    'email',
                    `Subject: ${emailSubject.trim()}\n\n${emailBody.trim()}`,
                  )
                }
                className="min-h-[36px] px-3 py-1.5 rounded-[2px] bg-[#04080D] border border-[#25546D] hover:border-[#34D8F8]/70 font-mono text-xs text-[#D4ECF7] inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedKey === 'email' ? <Check className="w-3.5 h-3.5 text-[#6BFFCA]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedKey === 'email' ? 'Copied Email' : 'Copy Email'}</span>
              </button>
              <a
                href={mailtoHref}
                className="min-h-[36px] px-3 py-1.5 rounded-[2px] bg-[#04080D] border border-[#25546D] hover:border-[#34D8F8]/70 font-mono text-xs text-[#7CEBFF] inline-flex items-center gap-1.5"
              >
                <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Open Email Draft</span>
              </a>
              {emailSubs.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => void copyText('emails', emailSubs.map((s) => s.email).join(', '))}
                    className="min-h-[36px] px-3 py-1.5 rounded-[2px] bg-[#04080D] border border-[#25546D] hover:border-[#34D8F8]/70 font-mono text-xs text-[#8FB1C6] hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedKey === 'emails' ? <Check className="w-3.5 h-3.5 text-[#6BFFCA]" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === 'emails' ? 'Copied List' : 'Copy Recipients'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={exportEmailCsv}
                    className="min-h-[36px] px-3 py-1.5 rounded-[2px] bg-[#04080D] border border-[#25546D] hover:border-[#34D8F8]/70 font-mono text-xs text-[#8FB1C6] hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>CSV</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Publish Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#1E3B4D]">
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={saving}
              onClick={() => void saveCampaign('live')}
              className="min-h-[44px] px-5 py-2 rounded-[2px] bg-[#8B0000] hover:bg-[#B32632] font-mono text-xs uppercase tracking-wider text-white inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 transition-colors"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>{saving ? 'Transmitting...' : 'Push Live to All Devices Now'}</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void saveCampaign('draft')}
              className="min-h-[44px] px-4 py-2 rounded-[2px] bg-[#04080D] hover:bg-[#0D212F] border border-[#25546D] font-mono text-xs uppercase tracking-wider text-[#D4ECF7] cursor-pointer disabled:opacity-50 transition-colors"
            >
              Save as Draft
            </button>
          </div>
          <button
            type="button"
            onClick={resetComposer}
            className="text-xs font-mono text-[#6E92A8] hover:text-[#E5F4FA] px-2 py-1 cursor-pointer"
          >
            Clear Composer
          </button>
        </div>
      </section>

      {/* Campaign History & Per-Campaign Analytics */}
      <section
        aria-label="Push campaign history and analytics"
        className="rounded-sm border border-[#1E3B4D] bg-[#07111A] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E3B4D] pb-3">
          <div>
            <p className="text-[10px] font-mono text-[#34D8F8] uppercase tracking-[0.22em]">
              Dispatch Ledger &amp; Response Telemetry
            </p>
            <h4 className="font-editorial text-2xl text-[#E5F4FA]">
              Campaign History ({campaigns.length})
            </h4>
          </div>
        </div>

        {loading ? (
          <p className="py-8 text-center font-mono text-xs text-[#6E92A8]">
            Loading campaign telemetry...
          </p>
        ) : campaigns.length === 0 ? (
          <div className="py-10 text-center border border-dashed border-[#1E3B4D] rounded-sm space-y-1.5">
            <p className="font-editorial text-xl text-[#D4ECF7]">No Campaigns Dispatched Yet</p>
            <p className="text-xs font-mono text-[#6E92A8]">
              Use the AI Copywriter or Custom Composer above to draft and push your first notification.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {campaigns.map((camp) => {
              const metrics = stats.byCampaign.get(camp.id) ?? {
                delivered: 0,
                nativeShown: 0,
                clicked: 0,
                dismissed: 0,
              };
              const isLive = camp.status === 'live';
              const isDraft = camp.status === 'draft';
              return (
                <article
                  key={camp.id}
                  className="rounded-sm border border-[#1E3B4D] bg-[#050C12] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono uppercase tracking-wider">
                        <span
                          className={`px-2 py-0.5 rounded-[2px] border ${
                            isLive
                              ? 'bg-[#092C23] border-[#6BFFCA]/60 text-[#6BFFCA]'
                              : isDraft
                                ? 'bg-[#1D1A0B] border-amber-500/50 text-amber-300'
                                : 'bg-[#0D161E] border-[#1E3B4D] text-[#6E92A8]'
                          }`}
                        >
                          {camp.status}
                        </span>
                        {camp.priority === 'breaking' && (
                          <span className="px-2 py-0.5 rounded-[2px] bg-[#5B0F17] border border-[#FF5A67]/60 text-white">
                            Breaking
                          </span>
                        )}
                        {camp.aiGenerated && (
                          <span className="px-2 py-0.5 rounded-[2px] bg-[#0C3144] border border-[#34D8F8]/50 text-[#7CEBFF]">
                            AI Drafted
                          </span>
                        )}
                        <span className="text-[#6E92A8]">
                          {(camp.channels || ['push']).join(' · ')}
                        </span>
                        <span className="text-[#6E92A8]">
                          · {camp.sentAt ? `Sent ${fmtDate(camp.sentAt)}` : `Updated ${fmtDate(camp.updatedAt)}`}
                        </span>
                      </div>
                      <h5 className="font-editorial text-xl text-[#E5F4FA] break-words">
                        {camp.title}
                      </h5>
                      <p className="text-xs text-[#9BB7C8] leading-relaxed break-words">
                        {camp.body}
                      </p>
                    </div>

                    {/* Per-campaign analytics */}
                    <div className="grid grid-cols-4 gap-2 shrink-0 text-center font-mono">
                      <div className="rounded-[2px] border border-[#1E3B4D] bg-[#04080D] px-2.5 py-1.5">
                        <p className="text-[10px] text-[#6E92A8]">DLV</p>
                        <p className="text-sm text-[#E5F4FA] tabular-nums">{metrics.delivered}</p>
                      </div>
                      <div className="rounded-[2px] border border-[#1E3B4D] bg-[#04080D] px-2.5 py-1.5">
                        <p className="text-[10px] text-[#6E92A8]">OS</p>
                        <p className="text-sm text-[#7CEBFF] tabular-nums">{metrics.nativeShown}</p>
                      </div>
                      <div className="rounded-[2px] border border-[#1E3B4D] bg-[#04080D] px-2.5 py-1.5">
                        <p className="text-[10px] text-[#6E92A8]">CLK</p>
                        <p className="text-sm text-[#6BFFCA] tabular-nums">
                          {metrics.clicked}
                          <span className="block text-[9px] text-[#8FB1C6]">
                            {pct(metrics.clicked, metrics.delivered)}
                          </span>
                        </p>
                      </div>
                      <div className="rounded-[2px] border border-[#1E3B4D] bg-[#04080D] px-2.5 py-1.5">
                        <p className="text-[10px] text-[#6E92A8]">DSM</p>
                        <p className="text-sm text-amber-300 tabular-nums">
                          {metrics.dismissed}
                          <span className="block text-[9px] text-[#8FB1C6]">
                            {pct(metrics.dismissed, metrics.delivered)}
                          </span>
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Campaign Row Actions */}
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#1E3B4D]/60">
                    <button
                      type="button"
                      onClick={() => loadCampaignIntoEditor(camp)}
                      className="min-h-[34px] px-3 py-1 rounded-[2px] bg-[#04080D] border border-[#25546D] hover:border-[#34D8F8]/70 font-mono text-xs text-[#D4ECF7] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </button>

                    {!isLive ? (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void setCampaignStatus(camp, 'live')}
                        className="min-h-[34px] px-3 py-1 rounded-[2px] bg-[#8B0000] hover:bg-[#B32632] font-mono text-xs text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Push Live</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void setCampaignStatus(camp, 'archived')}
                        className="min-h-[34px] px-3 py-1 rounded-[2px] bg-[#04080D] border border-amber-600/50 hover:border-amber-400 font-mono text-xs text-amber-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Retract / Archive</span>
                      </button>
                    )}

                    {confirmDeleteId === camp.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleDeleteCampaign(camp.id)}
                          className="min-h-[34px] px-3 py-1 rounded-[2px] bg-red-800 hover:bg-red-700 font-mono text-xs text-white cursor-pointer"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[34px] px-2.5 py-1 rounded-[2px] border border-[#1E3B4D] font-mono text-xs text-[#8FB1C6] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(camp.id)}
                        className="min-h-[34px] px-3 py-1 rounded-[2px] bg-[#04080D] border border-red-900/50 hover:border-red-500/70 font-mono text-xs text-red-300 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
