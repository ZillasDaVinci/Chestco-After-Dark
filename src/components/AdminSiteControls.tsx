import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Megaphone,
  Power,
  Send,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { DEFAULT_SITE_CONTROLS, subscribeSiteControls, type SiteControlsState } from '../lib/siteControls';
import { logAdminAction } from '../lib/adminAudit';
import { generatePushCampaignId } from '../lib/pushNotifications';
import type { CaseFile } from '../types';

interface ScheduledDispatchItem {
  id: string;
  title: string;
  body: string;
  priority: 'normal' | 'breaking';
  scheduledForIso: string;
  status: 'scheduled' | 'published' | 'cancelled';
  caseId?: string;
}

interface AdminSiteControlsProps {
  user: User;
  cases: CaseFile[];
}

function defaultScheduleLocalValue(): string {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const AdminSiteControls: React.FC<AdminSiteControlsProps> = ({ user, cases }) => {
  const [controls, setControls] = useState<SiteControlsState>(DEFAULT_SITE_CONTROLS);
  const [savingControls, setSavingControls] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  // Scheduled Push Queue state
  const [queue, setQueue] = useState<ScheduledDispatchItem[]>([]);
  const [loadingQueue, setLoadingQueue] = useState(true);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [priority, setPriority] = useState<'normal' | 'breaking'>('normal');
  const [caseId, setCaseId] = useState('');
  const [scheduledFor, setScheduledFor] = useState(defaultScheduleLocalValue);
  const [scheduling, setScheduling] = useState(false);
  const [releasingId, setReleasingId] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeSiteControls((next) => setControls(next));
    return () => unsub();
  }, []);

  const loadQueue = async () => {
    setLoadingQueue(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'scheduledDispatches'), orderBy('scheduledForIso', 'asc'), limit(60)),
      );
      setQueue(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ScheduledDispatchItem, 'id'>),
        })),
      );
    } catch {
      setQueue([]);
    } finally {
      setLoadingQueue(false);
    }
  };

  useEffect(() => {
    void loadQueue();
  }, []);

  const saveControls = async (next: SiteControlsState, auditDetail: string, severity: 'info' | 'warning' | 'critical' = 'warning') => {
    setSavingControls(true);
    setStatusMsg('');
    try {
      await setDoc(doc(db, 'siteControls', 'public'), {
        maintenanceMode: Boolean(next.maintenanceMode),
        maintenanceMessage: (next.maintenanceMessage || DEFAULT_SITE_CONTROLS.maintenanceMessage).trim().slice(0, 280),
        pauseArchivist: Boolean(next.pauseArchivist),
        pauseChat: Boolean(next.pauseChat),
        pauseSubmissions: Boolean(next.pauseSubmissions),
        breakingBannerActive: Boolean(next.breakingBannerActive),
        breakingBannerText: (next.breakingBannerText || '').trim().slice(0, 220),
        breakingBannerTone: next.breakingBannerTone,
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
      await logAdminAction(user, {
        action: 'site_controls_update',
        target: 'siteControls/public',
        details: auditDetail,
        severity,
      });
      setStatusMsg('Live site controls updated immediately for all visitors.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to save site controls.');
    } finally {
      setSavingControls(false);
    }
  };

  const handleToggle = (key: 'maintenanceMode' | 'pauseArchivist' | 'pauseChat' | 'pauseSubmissions' | 'breakingBannerActive') => {
    const next = { ...controls, [key]: !controls[key] };
    setControls(next);
    void saveControls(
      next,
      `${key} -> ${next[key] ? 'ON' : 'OFF'}`,
      key === 'maintenanceMode' ? 'critical' : 'warning',
    );
  };

  const handleScheduleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim() || !scheduledFor) return;
    setScheduling(true);
    setStatusMsg('');
    try {
      const iso = new Date(scheduledFor).toISOString();
      const docRef = await addDoc(collection(db, 'scheduledDispatches'), {
        title: title.trim().slice(0, 140),
        body: body.trim().slice(0, 600),
        priority,
        scheduledForIso: iso,
        status: 'scheduled',
        caseId: caseId || '',
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAdminAction(user, {
        action: 'scheduled_dispatch_create',
        target: docRef.id,
        details: `Scheduled "${title.trim().slice(0, 60)}" for ${iso}`,
        severity: 'info',
      });
      setTitle('');
      setBody('');
      setCaseId('');
      setScheduledFor(defaultScheduleLocalValue());
      setStatusMsg('Dispatch queued in the scheduled release pipeline.');
      await loadQueue();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Could not schedule dispatch.');
    } finally {
      setScheduling(false);
    }
  };

  const handleReleaseNow = async (item: ScheduledDispatchItem) => {
    setReleasingId(item.id);
    setStatusMsg('');
    try {
      const campaignId = generatePushCampaignId();
      await setDoc(doc(db, 'pushCampaigns', campaignId), {
        title: item.title.slice(0, 140),
        body: item.body.slice(0, 600),
        smsText: `${item.title}: ${item.body}`.slice(0, 320),
        emailSubject: item.title.slice(0, 160),
        emailBody: item.body.slice(0, 4000),
        targetUrl: item.caseId ? `/?case=${encodeURIComponent(item.caseId)}` : '/',
        caseId: item.caseId || '',
        channels: ['push'],
        status: 'live',
        priority: item.priority,
        aiGenerated: false,
        createdBy: user.uid,
        approvedBy: user.uid,
        approvedAt: serverTimestamp(),
        sentAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'scheduledDispatches', item.id), {
        status: 'published',
        updatedAt: serverTimestamp(),
      });
      await logAdminAction(user, {
        action: 'scheduled_dispatch_release',
        target: campaignId,
        details: `Released scheduled push "${item.title.slice(0, 60)}" live to all opted-in devices.`,
        severity: item.priority === 'breaking' ? 'critical' : 'warning',
      });
      setStatusMsg(`Released "${item.title}" live to subscribers!`);
      await loadQueue();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to release scheduled dispatch.');
    } finally {
      setReleasingId(null);
    }
  };

  const handleDeleteScheduled = async (item: ScheduledDispatchItem) => {
    try {
      await deleteDoc(doc(db, 'scheduledDispatches', item.id));
      await logAdminAction(user, {
        action: 'scheduled_dispatch_delete',
        target: item.id,
        details: `Removed queued dispatch "${item.title.slice(0, 60)}"`,
        severity: 'info',
      });
      await loadQueue();
    } catch {
      setStatusMsg('Could not delete scheduled item.');
    }
  };

  const nowMs = Date.now();
  const dueCount = queue.filter((q) => q.status === 'scheduled' && new Date(q.scheduledForIso).getTime() <= nowMs).length;

  return (
    <div className="space-y-6">
      {statusMsg && (
        <div className="bg-[#122018] border border-emerald-500/40 rounded-sm px-4 py-2.5 text-xs font-mono text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Kill Switches & Maintenance Mode */}
      <div className="bg-[#101214] border border-[#9B8050]/30 rounded-sm p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#9B8050]/20 pb-3">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.22em] text-[#9B8050]">
              Emergency & Live Site Governance
            </p>
            <h3 className="text-xl font-editorial text-[#E5E5E5] flex items-center gap-2">
              <Power className="w-5 h-5 text-[#B32632]" />
              Live Site Kill-Switches & Maintenance Banner
            </h3>
          </div>
          <span className="text-[11px] font-mono text-[#E5E5E5]/55">
            Synced live via siteControls/public
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {[
            {
              key: 'maintenanceMode' as const,
              label: 'Site-Wide Maintenance Banner',
              desc: 'Shows a prominent maintenance notice across the archive while keeping Admin tools accessible.',
              danger: true,
            },
            {
              key: 'pauseArchivist' as const,
              label: 'Pause The Archivist AI',
              desc: 'Temporarily disables public AI Q&A to protect Gemini API quota during traffic spikes.',
              danger: false,
            },
            {
              key: 'pauseChat' as const,
              label: 'Pause Live Community Chat',
              desc: 'Freezes new Live Chat messages site-wide during moderation incidents.',
              danger: false,
            },
            {
              key: 'pauseSubmissions' as const,
              label: 'Pause Sighting Submissions',
              desc: 'Temporarily pauses new public sighting form submissions while clearing the queue.',
              danger: false,
            },
          ].map((sw) => {
            const active = controls[sw.key];
            return (
              <div
                key={sw.key}
                className={`p-4 rounded-sm border transition-colors ${
                  active
                    ? sw.danger
                      ? 'bg-[#2A0E12] border-[#B32632]/70'
                      : 'bg-[#221A0E] border-amber-500/50'
                    : 'bg-[#0B0D10] border-[#9B8050]/20'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-[#E5E5E5]">{sw.label}</p>
                    <p className="text-xs text-[#E5E5E5]/65 leading-relaxed">{sw.desc}</p>
                  </div>
                  <button
                    type="button"
                    disabled={savingControls}
                    onClick={() => handleToggle(sw.key)}
                    className={`shrink-0 px-3 py-1.5 rounded-sm font-mono text-xs uppercase tracking-wider border cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#B32632] border-[#FF7A7A]/50 text-white'
                        : 'bg-[#15171B] border-[#9B8050]/35 text-[#D8C7A3] hover:border-[#9B8050]'
                    }`}
                  >
                    {active ? 'ACTIVE' : 'OFF'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Custom Maintenance Message + Breaking Alert Banner */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-[#9B8050]/15">
          <div className="space-y-2">
            <label className="text-xs font-mono uppercase tracking-wider text-[#9B8050] block">
              Maintenance Notice Copy
            </label>
            <input
              type="text"
              maxLength={280}
              value={controls.maintenanceMessage}
              onChange={(e) => setControls((prev) => ({ ...prev, maintenanceMessage: e.target.value }))}
              className="w-full px-3 py-2 bg-[#08090B] border border-[#9B8050]/30 rounded-sm text-sm text-[#E5E5E5]"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-mono uppercase tracking-wider text-[#9B8050]">
                Live Top Breaking / Announcement Banner
              </label>
              <button
                type="button"
                disabled={savingControls}
                onClick={() => handleToggle('breakingBannerActive')}
                className={`px-2.5 py-1 rounded-sm text-[11px] font-mono uppercase tracking-wider border cursor-pointer ${
                  controls.breakingBannerActive
                    ? 'bg-emerald-900/50 border-emerald-500/60 text-emerald-200'
                    : 'bg-[#15171B] border-[#9B8050]/30 text-[#E5E5E5]/65'
                }`}
              >
                {controls.breakingBannerActive ? 'Banner Live' : 'Banner Hidden'}
              </button>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                maxLength={220}
                placeholder="e.g., New CADA-0047 investigation drops tonight at 9 PM ET!"
                value={controls.breakingBannerText}
                onChange={(e) => setControls((prev) => ({ ...prev, breakingBannerText: e.target.value }))}
                className="flex-1 px-3 py-2 bg-[#08090B] border border-[#9B8050]/30 rounded-sm text-sm text-[#E5E5E5]"
              />
              <select
                value={controls.breakingBannerTone}
                onChange={(e) =>
                  setControls((prev) => ({
                    ...prev,
                    breakingBannerTone: e.target.value as SiteControlsState['breakingBannerTone'],
                  }))
                }
                className="px-3 py-2 bg-[#08090B] border border-[#9B8050]/30 rounded-sm text-xs font-mono text-[#D8C7A3]"
              >
                <option value="info">Archival Brass</option>
                <option value="warning">Amber Alert</option>
                <option value="breaking">Breaking Crimson</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={savingControls}
            onClick={() => void saveControls(controls, 'Updated maintenance copy / breaking banner settings', 'info')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-sm bg-[#9B8050]/20 hover:bg-[#9B8050]/30 border border-[#9B8050]/50 text-xs font-mono uppercase tracking-wider text-[#D8C7A3] cursor-pointer"
          >
            <Megaphone className="w-3.5 h-3.5" />
            {savingControls ? 'Saving...' : 'Save Banner & Copy Settings'}
          </button>
        </div>
      </div>

      {/* Scheduled Push & Announcement Queue */}
      <div className="bg-[#101214] border border-[#9B8050]/30 rounded-sm p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#9B8050]/20 pb-3">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.22em] text-[#9B8050]">
              Timed Release Pipeline
            </p>
            <h3 className="text-xl font-editorial text-[#E5E5E5] flex items-center gap-2">
              <CalendarClock className="w-5 h-5 text-[#9B8050]" />
              Scheduled Push & Announcement Queue
            </h3>
          </div>
          {dueCount > 0 && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm bg-[#B32632]/25 border border-[#B32632]/60 text-xs font-mono text-[#FF8A8A]">
              <AlertTriangle className="w-3.5 h-3.5" />
              {dueCount} Due for Release Now
            </span>
          )}
        </div>

        <form onSubmit={handleScheduleDispatch} className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-[#0B0D10] p-4 rounded-sm border border-[#9B8050]/20">
          <div className="space-y-1.5">
            <label className="text-[11px] font-mono uppercase text-[#9B8050]">Push Title</label>
            <input
              type="text"
              required
              maxLength={140}
              placeholder="Midnight File Unsealed: Pennhurst Tunnel"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 bg-[#08090B] border border-[#9B8050]/30 rounded-sm text-sm text-[#E5E5E5]"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] font-mono uppercase text-[#9B8050]">Target Release Date & Time</label>
            <input
              type="datetime-local"
              required
              value={scheduledFor}
              onChange={(e) => setScheduledFor(e.target.value)}
              className="w-full px-3 py-2 bg-[#08090B] border border-[#9B8050]/30 rounded-sm text-sm text-[#E5E5E5]"
            />
          </div>
          <div className="md:col-span-2 space-y-1.5">
            <label className="text-[11px] font-mono uppercase text-[#9B8050]">Notification Body</label>
            <textarea
              required
              rows={2}
              maxLength={600}
              placeholder="New primary documentation and audio narration are now live in the Chester County Archive."
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full px-3 py-2 bg-[#08090B] border border-[#9B8050]/30 rounded-sm text-sm text-[#E5E5E5]"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] font-mono uppercase text-[#9B8050]">Linked Case File (Optional)</label>
            <select
              value={caseId}
              onChange={(e) => setCaseId(e.target.value)}
              className="w-full px-3 py-2 bg-[#08090B] border border-[#9B8050]/30 rounded-sm text-xs font-mono text-[#D8C7A3]"
            >
              <option value="">None — General Site Dispatch</option>
              {cases.slice(0, 60).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.caseNumber} — {c.title}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end justify-between gap-2">
            <div className="flex-1 space-y-1.5">
              <label className="text-[11px] font-mono uppercase text-[#9B8050]">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as 'normal' | 'breaking')}
                className="w-full px-3 py-2 bg-[#08090B] border border-[#9B8050]/30 rounded-sm text-xs font-mono text-[#D8C7A3]"
              >
                <option value="normal">Standard Archive Alert</option>
                <option value="breaking">Breaking Crimson Alert</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={scheduling}
              className="px-4 py-2 rounded-sm bg-[#8B0000] hover:bg-[#A61717] text-white text-xs font-mono uppercase tracking-wider cursor-pointer shrink-0"
            >
              {scheduling ? 'Queuing...' : 'Queue Dispatch'}
            </button>
          </div>
        </form>

        {loadingQueue ? (
          <p className="text-xs font-mono text-[#E5E5E5]/55">Loading scheduled queue...</p>
        ) : queue.length === 0 ? (
          <p className="text-xs font-mono text-[#E5E5E5]/55">No scheduled dispatches queued yet.</p>
        ) : (
          <div className="space-y-2.5">
            {queue.map((item) => {
              const targetDate = new Date(item.scheduledForIso);
              const isDue = item.status === 'scheduled' && targetDate.getTime() <= nowMs;
              return (
                <div
                  key={item.id}
                  className={`p-3.5 rounded-sm border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isDue
                      ? 'bg-[#251014] border-[#B32632]/70'
                      : 'bg-[#0B0D10] border-[#9B8050]/20'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded-sm border ${
                          item.status === 'published'
                            ? 'border-emerald-500/45 text-emerald-300'
                            : isDue
                              ? 'border-[#B32632] text-[#FF8A8A]'
                              : 'border-[#9B8050]/40 text-[#D8C7A3]'
                        }`}
                      >
                        {item.status === 'published' ? 'Published' : isDue ? 'Due Now' : 'Scheduled'}
                      </span>
                      <span className="text-[11px] font-mono text-[#E5E5E5]/65">
                        {Number.isNaN(targetDate.getTime()) ? item.scheduledForIso : targetDate.toLocaleString()}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-[#E5E5E5] truncate">{item.title}</p>
                    <p className="text-xs text-[#E5E5E5]/65 line-clamp-2">{item.body}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {item.status === 'scheduled' && (
                      <button
                        type="button"
                        disabled={releasingId === item.id}
                        onClick={() => void handleReleaseNow(item)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-[#8B0000] hover:bg-[#A61717] text-white text-xs font-mono uppercase tracking-wider cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {releasingId === item.id ? 'Sending...' : 'Release Live'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDeleteScheduled(item)}
                      className="p-2 rounded-sm border border-[#9B8050]/30 text-[#E5E5E5]/60 hover:text-red-300 hover:border-red-500/40 cursor-pointer"
                      title="Delete queued item"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="bg-[#0B0D10] border border-[#9B8050]/20 rounded-sm p-3.5 text-xs text-[#E5E5E5]/65 flex items-start gap-2.5">
        <ShieldAlert className="w-4 h-4 text-[#9B8050] shrink-0 mt-0.5" />
        <p>
          Every kill-switch toggle, banner update, and live push release is permanently recorded in the immutable Admin Audit Log.
        </p>
      </div>
    </div>
  );
};
