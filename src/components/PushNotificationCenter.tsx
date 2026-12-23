import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  BellOff,
  BellRing,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  Lock,
  Mail,
  MessageSquare,
  MousePointerClick,
  Phone,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Users,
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
  type PushContactRecord,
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
  optedOut?: boolean;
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
  { value: '', label: 'Notification Center (Default)' },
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
  const [pushContacts, setPushContacts] = useState<PushContactRecord[]>([]);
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
  const savingRef = useRef(false);

  // Admin Review & Approval Gate state
  const [reviewChecked, setReviewChecked] = useState(false);
  const [approvedHash, setApprovedHash] = useState('');
  const [showFinalConfirm, setShowFinalConfirm] = useState(false);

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

  // Deterministic fingerprint of the current message — any edit automatically revokes approval
  const currentDraftHash = useMemo(
    () =>
      JSON.stringify({
        t: title.trim(),
        b: body.trim(),
        s: smsText.trim(),
        es: emailSubject.trim(),
        eb: emailBody.trim(),
        c: caseId.trim(),
        u: targetUrl.trim(),
        p: priority,
        ch: [...channels].sort(),
      }),
    [title, body, smsText, emailSubject, emailBody, caseId, targetUrl, priority, channels],
  );

  const hasValidContent = Boolean(title.trim() && body.trim());
  const isApprovedForCurrentCopy = Boolean(hasValidContent && approvedHash && approvedHash === currentDraftHash);

  // If the admin edits anything after approving, automatically close final confirmation & uncheck review
  useEffect(() => {
    if (!isApprovedForCurrentCopy) {
      setShowFinalConfirm(false);
    }
  }, [isApprovedForCurrentCopy]);

  const loadTelemetry = useCallback(async () => {
    setLoading(true);
    setTelemetryError('');
    try {
      const [subSnap, campSnap, intSnap, emailSnap, contactSnap] = await Promise.all([
        getDocsFromServer(query(collection(db, 'pushSubscribers'), limit(500))),
        getDocsFromServer(query(collection(db, 'pushCampaigns'), limit(200))),
        getDocsFromServer(query(collection(db, 'pushInteractions'), limit(500))),
        getDocsFromServer(query(collection(db, 'newsletterSubscribers'), limit(500))),
        getDocsFromServer(query(collection(db, 'pushContacts'), limit(500))),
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
              (toMs(b.sentAt) || toMs(b.updatedAt) || toMs(b.createdAt)) -
              (toMs(a.sentAt) || toMs(a.updatedAt) || toMs(a.createdAt)),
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
      setPushContacts(
        contactSnap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<PushContactRecord, 'id'>),
          }))
          .filter((c) => c.enrolled === true && Boolean(c.contactEmail || c.phoneNumber))
          .sort((a, b) => (toMs(b.updatedAt) || toMs(b.createdAt)) - (toMs(a.updatedAt) || toMs(a.createdAt))),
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
    const optedOutDevices = subscribers.filter((s) => s.optedOut === true).length;
    const optedInDevices = totalDevices - optedOutDevices;
    const allowedDevices = subscribers.filter(
      (s) => s.optedOut !== true && (s.pushAllowed || s.permission === 'granted'),
    ).length;
    const defaultDevices = subscribers.filter(
      (s) => s.optedOut !== true && s.permission === 'default',
    ).length;
    const deniedDevices = subscribers.filter(
      (s) => s.optedOut !== true && s.permission === 'denied',
    ).length;
    const unsupportedDevices = subscribers.filter(
      (s) => s.optedOut !== true && s.permission === 'unsupported',
    ).length;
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
      optedInDevices,
      optedOutDevices,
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
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== ch);
      }
      return [...prev, ch];
    });
  };

  const resetComposer = (keepStatus = false) => {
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
    setReviewChecked(false);
    setApprovedHash('');
    setShowFinalConfirm(false);
    if (!keepStatus) setStatusMessage('');
  };

  const loadCampaignIntoEditor = (camp: PushCampaignRecord, asNewDispatch: boolean) => {
    setEditingId(asNewDispatch ? null : camp.id);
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
    // Always require fresh admin review & approval before sending
    setReviewChecked(false);
    setApprovedHash('');
    setShowFinalConfirm(false);
    setStatusMessage(
      asNewDispatch
        ? `Loaded "${camp.title}" as a brand-new dispatch. Review and approve below before pushing live.`
        : `Loaded draft "${camp.title}" into the composer. Review and approve below before pushing live.`,
    );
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

  const enrolledSmsContacts = useMemo(
    () => pushContacts.filter((c) => c.enrolled && Boolean(c.phoneNumber?.trim())),
    [pushContacts],
  );

  const enrolledEmailContacts = useMemo(
    () => pushContacts.filter((c) => c.enrolled && Boolean(c.contactEmail?.trim())),
    [pushContacts],
  );

  const allOptInEmails = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const c of enrolledEmailContacts) {
      const normalized = c.contactEmail.trim();
      const key = normalized.toLowerCase();
      if (normalized && !seen.has(key)) {
        seen.add(key);
        out.push(normalized);
      }
    }
    for (const s of emailSubs) {
      const normalized = s.email.trim();
      const key = normalized.toLowerCase();
      if (normalized && !seen.has(key)) {
        seen.add(key);
        out.push(normalized);
      }
    }
    return out;
  }, [enrolledEmailContacts, emailSubs]);

  const exportEmailCsv = () => {
    const header = 'Email';
    const rows = allOptInEmails.map((email) => `"${email.replace(/"/g, '""')}"`);
    const csv = [header, ...rows].join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `chestco-optin-emails-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const exportEnrolledContactsCsv = () => {
    const esc = (v: string) => `"${String(v || '').replace(/"/g, '""')}"`;
    const header = 'DisplayName,Username,ContactEmail,PhoneNumber,SMSOptIn,EmailOptIn,Updated';
    const rows = pushContacts.map((c) =>
      [
        esc(c.displayName),
        esc(c.username || ''),
        esc(c.contactEmail || ''),
        esc(c.phoneNumber || ''),
        c.smsOptIn ? 'Yes' : 'No',
        c.emailOptIn ? 'Yes' : 'No',
        esc(fmtDate(c.updatedAt || c.createdAt)),
      ].join(','),
    );
    const csv = [header, ...rows].join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `chestco-enrolled-push-contacts-${new Date().toISOString().slice(0, 10)}.csv`;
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
              ? `Promote featured Chester County case file ${selectedCase.title} in ${selectedCase.municipality}`
              : 'Late-night paranormal archive alert for Chester County investigators'),
          tone: aiTone,
          caseTitle: selectedCase?.title || '',
          caseNumber: selectedCase?.caseNumber || '',
          caseMunicipality: selectedCase?.municipality || '',
          caseSummary: selectedCase?.summary || '',
        }),
      });
      const rawText = await response.text();
      let payload: Record<string, unknown> = {};
      try {
        payload = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
      } catch {
        throw new Error(
          response.ok
            ? 'AI endpoint returned an unexpected non-JSON response.'
            : `AI service error (HTTP ${response.status}). Please retry in a moment.`,
        );
      }
      if (!response.ok) {
        throw new Error(
          typeof payload.error === 'string'
            ? payload.error
            : `AI generation failed (HTTP ${response.status}).`,
        );
      }
      // Start as a fresh unapproved draft so it never overwrites a prior push or auto-sends
      setEditingId(null);
      setTitle(String(payload.pushTitle || '').slice(0, 140));
      setBody(String(payload.pushBody || '').slice(0, 600));
      setSmsText(String(payload.smsText || '').slice(0, 320));
      setEmailSubject(String(payload.emailSubject || '').slice(0, 160));
      setEmailBody(String(payload.emailBody || '').slice(0, 4000));
      setChannels(['push', 'sms', 'email']);
      setAiGenerated(true);
      setReviewChecked(false);
      setApprovedHash('');
      setShowFinalConfirm(false);
      if (selectedCase) {
        setCaseId(selectedCase.id);
        setTargetUrl('');
      }
      setStatusMessage(
        'AI generated a draft for Push, Text/SMS, and Email. Nothing has been sent — review, edit if needed, and complete Admin Approval below before pushing live.',
      );
    } catch (error) {
      setAiError(error instanceof Error ? error.message : 'Failed to generate AI messages.');
    } finally {
      setAiBusy(false);
    }
  };

  const handleApproveCurrentDraft = () => {
    if (!hasValidContent || !reviewChecked) return;
    setApprovedHash(currentDraftHash);
    setStatusMessage(
      `Approved by ${user.email || 'Admin'}. You can now push this dispatch live to opted-in devices.`,
    );
  };

  const saveCampaign = async (targetStatus: 'draft' | 'live') => {
    if (savingRef.current) return;
    const cleanTitle = title.trim().slice(0, 140);
    const cleanBody = body.trim().slice(0, 600);
    if (!cleanTitle || !cleanBody) {
      setStatusMessage('Enter both a Push Headline and Push Body Message before saving or pushing.');
      return;
    }

    if (targetStatus === 'live' && !isApprovedForCurrentCopy) {
      setStatusMessage('Admin review and explicit approval are required before pushing a message live.');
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

    savingRef.current = true;
    setSaving(true);
    setStatusMessage('');
    try {
      // When pushing live: if we are editing a draft, promote that draft; otherwise always create a fresh campaignId
      const existingDraft = editingId
        ? campaigns.find((c) => c.id === editingId && c.status === 'draft')
        : null;
      const id = targetStatus === 'live' && !existingDraft ? generatePushCampaignId() : editingId || generatePushCampaignId();
      const isUpdatingExistingDoc = Boolean(editingId && (targetStatus === 'draft' || existingDraft));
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
        baseFields.approvedBy = user.uid;
        baseFields.approvedAt = serverTimestamp();
        baseFields.sentAt = serverTimestamp();
      }

      if (isUpdatingExistingDoc) {
        await updateDoc(ref, baseFields);
      } else {
        await setDoc(ref, {
          ...baseFields,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });
      }

      // Keep the active live window clean (max 5 live campaigns) so every device's limit(10) query ALWAYS sees new pushes!
      if (targetStatus === 'live') {
        const olderLive = campaigns
          .filter((c) => c.status === 'live' && c.id !== id)
          .sort(
            (a, b) =>
              (toMs(b.sentAt) || toMs(b.updatedAt) || toMs(b.createdAt)) -
              (toMs(a.sentAt) || toMs(a.updatedAt) || toMs(a.createdAt)),
          )
          .slice(4);
        await Promise.all(
          olderLive.map((old) =>
            updateDoc(doc(db, 'pushCampaigns', old.id), {
              status: 'archived',
              updatedAt: serverTimestamp(),
            }).catch(() => undefined),
          ),
        );

        // Reset composer so the next push ALWAYS gets a fresh new campaignId and fresh approval
        resetComposer(true);
        setStatusMessage(
          `Approved & pushed "${cleanTitle}" live to all opted-in devices! Composer cleared and ready for your next dispatch.`,
        );
      } else {
        setEditingId(id);
        setStatusMessage(`Saved "${cleanTitle}" as an unapproved draft.`);
      }

      await loadTelemetry();
    } catch (error) {
      setStatusMessage(
        error instanceof Error ? `Save failed: ${error.message}` : 'Could not save push campaign.',
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const archiveCampaign = async (camp: PushCampaignRecord) => {
    setSaving(true);
    try {
      await updateDoc(doc(db, 'pushCampaigns', camp.id), {
        status: 'archived',
        updatedAt: serverTimestamp(),
      });
      setStatusMessage(`Archived "${camp.title}" — stopped live delivery to devices.`);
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
      body.trim() || 'Tap this notification to open ChestCo. After Dark and jump into your Notification Center.',
      { tag: `chestco-admin-test-${Date.now()}`, ignoreOptOut: true },
    );
    setStatusMessage(
      ok
        ? 'Native push test notification triggered on this device. Tap it to verify it opens Notification Center.'
        : 'Could not display a native browser notification on this device.',
    );
    await loadTelemetry();
  };

  const emailBccList = useMemo(
    () => allOptInEmails.slice(0, 100).join(','),
    [allOptInEmails],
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
            Draft custom or AI-assisted Push, SMS/Text, and Email campaigns, review and approve every dispatch before broadcast, and track opt-in/opt-out reach, deliveries, clicks, and dismissals.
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
              {pct(stats.allowedDevices, stats.totalDevices)} native OS opt-in
            </p>
          </div>

          <div className="rounded-sm border border-[#1E3B4D] bg-[#07111A] p-4 space-y-1">
            <p className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#6E92A8] flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5 text-[#34D8F8]" aria-hidden="true" />
              Opted-In Devices
            </p>
            <p className="text-3xl font-mono font-semibold text-[#E5F4FA] tabular-nums">
              {loading ? '—' : stats.optedInDevices}
            </p>
            <p className="text-[11px] font-mono text-[#8FB1C6] tabular-nums">
              {stats.optedOutDevices} opted out · {stats.installedPwaCount} PWA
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

        {/* Permission & Opt-Out Breakdown Strip */}
        <div className="rounded-sm border border-[#1E3B4D] bg-[#050C12] p-3.5 flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono text-[#8FB1C6]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="text-[#34D8F8] uppercase tracking-wider">Device Status:</span>
            <span className="text-[#6BFFCA]">OS Push Allowed: {stats.allowedDevices}</span>
            <span>Promptable: {stats.defaultDevices}</span>
            <span className="text-amber-300 inline-flex items-center gap-1">
              <BellOff className="w-3 h-3" aria-hidden="true" />
              User Opted Out: {stats.optedOutDevices}
            </span>
            <span className="text-red-300">Browser Blocked: {stats.deniedDevices}</span>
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

      {/* AI Message Generator (Gemini) — Always outputs an unapproved draft */}
      <form
        onSubmit={handleGenerateAi}
        className="rounded-sm border border-[#25546D] bg-gradient-to-br from-[#0A1924] via-[#071119] to-[#04090E] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[10px] font-mono text-[#34D8F8] uppercase tracking-[0.22em] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              AI Dispatch Copywriter (Draft Only — Admin Approval Required)
            </p>
            <h4 className="font-editorial text-2xl text-[#E5F4FA] mt-0.5">
              Generate Coordinated Push, Text &amp; Email Drafts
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
            <span>{aiBusy ? 'Generating Draft...' : 'Generate Push, Text & Email Draft'}</span>
          </button>
          <p className="text-[11px] font-mono text-[#6E92A8]">
            AI never sends automatically — fills the composer below for your edits and explicit Admin Approval.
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
              {editingId ? `Editing Draft · ${editingId}` : 'New Multi-Channel Dispatch'}
            </p>
            <h4 className="font-editorial text-2xl text-[#E5F4FA] mt-0.5">
              Customize Push, Text/SMS &amp; Email Copy
            </h4>
          </div>
          {(editingId || title || body) && (
            <button
              type="button"
              onClick={() => resetComposer()}
              className="min-h-[36px] px-3 py-1.5 font-mono text-xs bg-[#04080D] border border-[#1E3B4D] hover:border-[#34D8F8]/60 text-[#8FB1C6] hover:text-white rounded-[2px] cursor-pointer"
            >
              Start Fresh Message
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
              Linked Destination (Inside Notification Center)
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
                  <span>Tap to open Notification Center</span>
                </div>
                <p className="font-medium text-sm text-white break-words">
                  {title.trim() || 'Your Push Notification Headline'}
                </p>
                <p className="text-xs text-[#E5E5E5]/80 break-words leading-relaxed">
                  {body.trim() || 'Your notification body appears here on mobile, desktop, and in-app live banners.'}
                </p>
              </div>
              <p className="text-[11px] font-mono text-[#6E92A8]">
                Reaches {stats.optedInDevices} opted-in device{stats.optedInDevices === 1 ? '' : 's'} ({stats.allowedDevices} OS push · {stats.optedOutDevices} opted-out excluded). Tapping opens the app straight to Notification Center.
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
                2. Text / SMS ({enrolledSmsContacts.length} Enrolled)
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
              {enrolledSmsContacts.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    void copyText(
                      'sms-numbers',
                      enrolledSmsContacts.map((c) => c.phoneNumber).join(', '),
                    )
                  }
                  className="min-h-[36px] px-3 py-1.5 rounded-[2px] bg-[#04080D] border border-[#25546D] hover:border-[#34D8F8]/70 font-mono text-xs text-[#8FB1C6] hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedKey === 'sms-numbers' ? <Check className="w-3.5 h-3.5 text-[#6BFFCA]" /> : <Phone className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'sms-numbers' ? 'Copied Numbers' : `Copy ${enrolledSmsContacts.length} Numbers`}</span>
                </button>
              )}
            </div>
          </div>

          {/* Email Editor */}
          <div className="rounded-sm border border-[#1E3B4D] bg-[#050C12] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h5 className="text-xs font-mono uppercase tracking-[0.2em] text-[#34D8F8] flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                3. Email Dispatch ({allOptInEmails.length} Opt-In)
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
              {allOptInEmails.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => void copyText('emails', allOptInEmails.join(', '))}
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

        {/* Mandatory Admin Review & Approval Gate */}
        <div
          className={`rounded-sm border p-4 space-y-3 transition-colors ${
            isApprovedForCurrentCopy
              ? 'border-[#6BFFCA]/60 bg-[#061D17]'
              : 'border-amber-500/45 bg-[#141106]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {isApprovedForCurrentCopy ? (
                <ShieldCheck className="w-5 h-5 text-[#6BFFCA] shrink-0" aria-hidden="true" />
              ) : (
                <Lock className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
              )}
              <div>
                <p
                  className={`text-[10px] font-mono uppercase tracking-[0.22em] ${
                    isApprovedForCurrentCopy ? 'text-[#6BFFCA]' : 'text-amber-300'
                  }`}
                >
                  {isApprovedForCurrentCopy
                    ? `Admin Approved · Verified by ${user.email || 'Admin'}`
                    : 'Admin Approval Required Before Sending'}
                </p>
                <p className="text-xs text-[#E5E5E5]/85 mt-0.5">
                  {isApprovedForCurrentCopy
                    ? 'Exact copy verified and unlocked for live broadcast. Any edit will require re-approval.'
                    : 'Review your Push, Text/SMS, and Email copy above, confirm accuracy, and approve before broadcasting live.'}
                </p>
              </div>
            </div>
            {isApprovedForCurrentCopy && (
              <span className="px-2.5 py-1 rounded-[2px] border border-[#6BFFCA]/60 bg-[#092C23] font-mono text-[10px] uppercase tracking-wider text-[#6BFFCA] inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                Approved
              </span>
            )}
          </div>

          {!isApprovedForCurrentCopy && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <label className="flex items-start gap-2.5 text-xs text-[#F3E7C9] cursor-pointer">
                <input
                  type="checkbox"
                  checked={reviewChecked}
                  disabled={!hasValidContent}
                  onChange={(e) => setReviewChecked(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#34D8F8]"
                />
                <span>
                  I have reviewed the message headline, body, channels, and destination link and approve this dispatch as administrator ({user.email || 'Admin'}).
                </span>
              </label>

              <button
                type="button"
                disabled={!hasValidContent || !reviewChecked}
                onClick={handleApproveCurrentDraft}
                className="min-h-[40px] px-4 py-2 rounded-[2px] bg-[#0C3144] hover:bg-[#144761] border border-[#34D8F8]/80 font-mono text-xs uppercase tracking-wider text-[#E5F4FA] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0 transition-colors"
              >
                <ShieldCheck className="w-4 h-4 text-[#34D8F8]" aria-hidden="true" />
                <span>Approve Message</span>
              </button>
            </div>
          )}
        </div>

        {/* Publish Action Bar */}
        <div className="space-y-3 pt-2 border-t border-[#1E3B4D]">
          {showFinalConfirm && isApprovedForCurrentCopy ? (
            <div className="rounded-sm border border-[#FF5A67]/70 bg-[#1B090C] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs font-mono uppercase tracking-wider text-[#FF8A8A]">
                  Final Dispatch Confirmation
                </p>
                <p className="text-sm text-white">
                  Broadcast <strong>&ldquo;{title.trim()}&rdquo;</strong> live to{' '}
                  <strong>{stats.optedInDevices}</strong> opted-in device
                  {stats.optedInDevices === 1 ? '' : 's'} ({stats.allowedDevices} OS push ·{' '}
                  {stats.optedOutDevices} opted-out excluded)?
                </p>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveCampaign('live')}
                  className="min-h-[42px] px-5 py-2 rounded-[2px] bg-[#8B0000] hover:bg-[#B32632] font-mono text-xs uppercase tracking-wider text-white inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                  <span>{saving ? 'Transmitting...' : 'Confirm & Push Live Now'}</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setShowFinalConfirm(false)}
                  className="min-h-[42px] px-4 py-2 rounded-[2px] bg-[#04080D] border border-[#25546D] font-mono text-xs text-[#D4ECF7] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={saving || !isApprovedForCurrentCopy}
                  onClick={() => setShowFinalConfirm(true)}
                  className="min-h-[44px] px-5 py-2 rounded-[2px] bg-[#8B0000] hover:bg-[#B32632] font-mono text-xs uppercase tracking-wider text-white inline-flex items-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  {isApprovedForCurrentCopy ? (
                    <Send className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Lock className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>
                    {isApprovedForCurrentCopy
                      ? 'Push Live to All Opted-In Devices'
                      : 'Approve Above to Unlock Live Push'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={saving || !hasValidContent}
                  onClick={() => void saveCampaign('draft')}
                  className="min-h-[44px] px-4 py-2 rounded-[2px] bg-[#04080D] hover:bg-[#0D212F] border border-[#25546D] font-mono text-xs uppercase tracking-wider text-[#D4ECF7] cursor-pointer disabled:opacity-40 transition-colors"
                >
                  Save as Draft
                </button>
              </div>
              <button
                type="button"
                onClick={() => resetComposer()}
                className="text-xs font-mono text-[#6E92A8] hover:text-[#E5F4FA] px-2 py-1 cursor-pointer"
              >
                Clear Composer
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Enrolled Push Contacts List (Strict Opt-In Only) */}
      <section
        aria-label="Enrolled push contacts list"
        className="rounded-sm border border-[#1E3B4D] bg-[#07111A] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#1E3B4D] pb-4">
          <div className="space-y-1">
            <p className="text-[10px] font-mono text-[#6BFFCA] uppercase tracking-[0.22em] flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              Strict Opt-In Directory · Enrolled Members Only
            </p>
            <h4 className="font-editorial text-2xl text-[#E5F4FA] flex items-center gap-2">
              <Users className="w-5 h-5 text-[#34D8F8]" aria-hidden="true" />
              Push Contacts List ({pushContacts.length})
            </h4>
            <p className="text-xs font-mono text-[#8FB1C6]">
              Only members who added contact info in their profile AND explicitly enrolled in notifications appear here. Opting out removes them immediately.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {enrolledSmsContacts.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  void copyText(
                    'contacts-phones',
                    enrolledSmsContacts.map((c) => c.phoneNumber).join(', '),
                  )
                }
                className="min-h-[36px] px-3 py-1.5 rounded-[2px] bg-[#04080D] border border-[#25546D] hover:border-[#34D8F8]/70 font-mono text-xs text-[#D4ECF7] inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedKey === 'contacts-phones' ? <Check className="w-3.5 h-3.5 text-[#6BFFCA]" /> : <Phone className="w-3.5 h-3.5 text-[#34D8F8]" />}
                <span>{copiedKey === 'contacts-phones' ? 'Copied Phones' : `Copy SMS (${enrolledSmsContacts.length})`}</span>
              </button>
            )}
            {enrolledEmailContacts.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  void copyText(
                    'contacts-emails',
                    enrolledEmailContacts.map((c) => c.contactEmail).join(', '),
                  )
                }
                className="min-h-[36px] px-3 py-1.5 rounded-[2px] bg-[#04080D] border border-[#25546D] hover:border-[#34D8F8]/70 font-mono text-xs text-[#D4ECF7] inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedKey === 'contacts-emails' ? <Check className="w-3.5 h-3.5 text-[#6BFFCA]" /> : <Mail className="w-3.5 h-3.5 text-[#34D8F8]" />}
                <span>{copiedKey === 'contacts-emails' ? 'Copied Emails' : `Copy Emails (${enrolledEmailContacts.length})`}</span>
              </button>
            )}
            {pushContacts.length > 0 && (
              <button
                type="button"
                onClick={exportEnrolledContactsCsv}
                className="min-h-[36px] px-3 py-1.5 rounded-[2px] bg-[#04080D] border border-[#25546D] hover:border-[#34D8F8]/70 font-mono text-xs text-[#7CEBFF] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Export Contacts CSV</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono">
          <div className="rounded-[2px] border border-[#1E3B4D] bg-[#050C12] px-3.5 py-2.5">
            <p className="text-[10px] uppercase tracking-wider text-[#6E92A8]">Enrolled Members</p>
            <p className="text-2xl text-[#6BFFCA] tabular-nums mt-0.5">{loading ? '—' : pushContacts.length}</p>
          </div>
          <div className="rounded-[2px] border border-[#1E3B4D] bg-[#050C12] px-3.5 py-2.5">
            <p className="text-[10px] uppercase tracking-wider text-[#6E92A8]">SMS Phone Numbers</p>
            <p className="text-2xl text-[#E5F4FA] tabular-nums mt-0.5">{loading ? '—' : enrolledSmsContacts.length}</p>
          </div>
          <div className="rounded-[2px] border border-[#1E3B4D] bg-[#050C12] px-3.5 py-2.5">
            <p className="text-[10px] uppercase tracking-wider text-[#6E92A8]">Enrolled Contact Emails</p>
            <p className="text-2xl text-[#7CEBFF] tabular-nums mt-0.5">{loading ? '—' : enrolledEmailContacts.length}</p>
          </div>
        </div>

        {loading ? (
          <p className="py-6 text-center font-mono text-xs text-[#6E92A8]">Loading enrolled contacts...</p>
        ) : pushContacts.length === 0 ? (
          <div className="py-8 text-center border border-dashed border-[#1E3B4D] rounded-sm space-y-1">
            <p className="font-editorial text-xl text-[#D4ECF7]">No Enrolled Push Contacts Yet</p>
            <p className="text-xs font-mono text-[#6E92A8]">
              When members add their phone number or email in their Profile and enroll in notifications, they appear here automatically.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-[2px] border border-[#1E3B4D]">
            <table className="w-full text-left font-mono text-xs border-collapse">
              <thead>
                <tr className="bg-[#050C12] border-b border-[#1E3B4D] text-[10px] uppercase tracking-wider text-[#6E92A8]">
                  <th className="py-2.5 px-3">Member</th>
                  <th className="py-2.5 px-3">Contact Email</th>
                  <th className="py-2.5 px-3">Phone Number</th>
                  <th className="py-2.5 px-3">Channels</th>
                  <th className="py-2.5 px-3">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E3B4D]/60">
                {pushContacts.map((contact) => (
                  <tr key={contact.id} className="hover:bg-[#0B1924]/70">
                    <td className="py-2.5 px-3 text-[#E5F4FA]">
                      <span className="block font-medium">{contact.displayName}</span>
                      {contact.username && (
                        <span className="text-[10px] text-[#6E92A8]">@{contact.username}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-[#D4ECF7] break-all">
                      {contact.contactEmail || <span className="text-[#527387]">—</span>}
                    </td>
                    <td className="py-2.5 px-3 text-[#D4ECF7] whitespace-nowrap">
                      {contact.phoneNumber || <span className="text-[#527387]">—</span>}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex flex-wrap gap-1">
                        {contact.smsOptIn && (
                          <span className="px-1.5 py-0.5 rounded-[2px] bg-[#0C3144] border border-[#34D8F8]/50 text-[10px] text-[#7CEBFF]">
                            SMS
                          </span>
                        )}
                        {contact.emailOptIn && (
                          <span className="px-1.5 py-0.5 rounded-[2px] bg-[#092C23] border border-[#6BFFCA]/50 text-[10px] text-[#6BFFCA]">
                            EMAIL
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-[#8FB1C6] whitespace-nowrap">
                      {fmtDate(contact.updatedAt || contact.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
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
              Use the AI Copywriter or Custom Composer above to draft, approve, and push your first notification.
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
                          {isDraft ? 'Draft · Pending Approval' : camp.status}
                        </span>
                        {camp.approvedBy && !isDraft && (
                          <span className="px-2 py-0.5 rounded-[2px] bg-[#061D17] border border-[#6BFFCA]/40 text-[#6BFFCA]">
                            Admin Approved
                          </span>
                        )}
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
                    {isDraft ? (
                      <button
                        type="button"
                        onClick={() => loadCampaignIntoEditor(camp, false)}
                        className="min-h-[34px] px-3 py-1 rounded-[2px] bg-[#0C3144] border border-[#34D8F8]/70 font-mono text-xs text-[#E5F4FA] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 text-[#34D8F8]" aria-hidden="true" />
                        <span>Inspect &amp; Approve</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => loadCampaignIntoEditor(camp, true)}
                        className="min-h-[34px] px-3 py-1 rounded-[2px] bg-[#04080D] border border-[#25546D] hover:border-[#34D8F8]/70 font-mono text-xs text-[#D4ECF7] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Duplicate as New Dispatch</span>
                      </button>
                    )}

                    {isLive && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void archiveCampaign(camp)}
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
