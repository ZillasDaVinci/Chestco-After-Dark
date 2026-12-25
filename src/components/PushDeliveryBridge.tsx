import React, { useEffect, useRef, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { Bell, BellOff, BellRing, ChevronRight, X } from 'lucide-react';
import { db } from '../lib/firebase';
import {
  getBrowserPushPermission,
  getLocalCampaignInteraction,
  isPushOptedOut,
  optOutOfPushAlerts,
  PUSH_PERMISSION_EVENT,
  recordPushInteraction,
  requestBrowserPushPermission,
  showNativeBrowserNotification,
  syncPushSubscriber,
  type PushCampaignRecord,
  type PushPermissionState,
} from '../lib/pushNotifications';

interface PushDeliveryBridgeProps {
  onOpenNotificationCenter: (campaignId?: string) => void;
}

const SEEN_SEND_VERSION_KEY = 'chestco_push_seen_send_v1';
const NOTIFIED_CAMPAIGNS_KEY = 'chestco_push_notified_v2';
const REPUSH_MIN_GAP_MS = 60_000;

function loadTimestampMap(key: string): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function saveTimestampEntry(key: string, campaignId: string, ms: number): void {
  try {
    const map = loadTimestampMap(key);
    map[campaignId] = ms;
    const keys = Object.keys(map);
    const trimmed = keys.length > 80 ? Object.fromEntries(keys.slice(-80).map((k) => [k, map[k]])) : map;
    window.localStorage.setItem(key, JSON.stringify(trimmed));
  } catch {
    // ignore storage failure
  }
}

function loadSeenSendVersions(): Record<string, number> {
  return loadTimestampMap(SEEN_SEND_VERSION_KEY);
}

function markSendVersionSeen(campaignId: string, sentMs: number): void {
  saveTimestampEntry(SEEN_SEND_VERSION_KEY, campaignId, sentMs);
}

function loadNotifiedCampaigns(): Record<string, number> {
  return loadTimestampMap(NOTIFIED_CAMPAIGNS_KEY);
}

function markCampaignNotified(campaignId: string, notifiedAtMs: number): void {
  saveTimestampEntry(NOTIFIED_CAMPAIGNS_KEY, campaignId, notifiedAtMs);
}

function toTimestampMs(value: unknown): number {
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

export const PushDeliveryBridge: React.FC<PushDeliveryBridgeProps> = ({
  onOpenNotificationCenter,
}) => {
  const [activeCampaign, setActiveCampaign] = useState<PushCampaignRecord | null>(null);
  const [permission, setPermission] = useState<PushPermissionState>(() => getBrowserPushPermission());
  const [optedOut, setOptedOut] = useState<boolean>(() => isPushOptedOut());
  const [enablingPush, setEnablingPush] = useState(false);
  const deliveredCampaignsRef = useRef<Map<string, number>>(new Map());

  // Listen for Service Worker notification click messages to route straight into Notification Center
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; campaignId?: string } | null;
      if (data?.type === 'CHESTCO_OPEN_NOTIFICATION_CENTER') {
        if (data.campaignId) {
          void recordPushInteraction(data.campaignId, {
            delivered: true,
            nativePushShown: true,
            clicked: true,
          });
        }
        setActiveCampaign(null);
        onOpenNotificationCenter(data.campaignId || undefined);
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onSwMessage);
  }, [onOpenNotificationCenter]);

  // Sync device push opt-in/out state on startup & whenever user toggles preference
  useEffect(() => {
    void syncPushSubscriber().then((res) => {
      setPermission(res.permission);
      setOptedOut(res.optedOut);
    });

    const onPermEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ permission?: PushPermissionState; optedOut?: boolean }>).detail;
      if (detail?.permission) setPermission(detail.permission);
      if (typeof detail?.optedOut === 'boolean') {
        setOptedOut(detail.optedOut);
        if (detail.optedOut) setActiveCampaign(null);
      }
    };
    const onStorage = () => {
      const out = isPushOptedOut();
      setOptedOut(out);
      if (out) setActiveCampaign(null);
    };
    window.addEventListener(PUSH_PERMISSION_EVENT, onPermEvent);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(PUSH_PERMISSION_EVENT, onPermEvent);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // Live listener for admin-approved live push campaigns (skipped completely when user opted out)
  useEffect(() => {
    if (optedOut) {
      setActiveCampaign(null);
      return;
    }

    const q = query(
      collection(db, 'pushCampaigns'),
      where('status', '==', 'live'),
      limit(10),
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        if (isPushOptedOut()) {
          setActiveCampaign(null);
          return;
        }

        const liveCampaigns: PushCampaignRecord[] = snapshot.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<PushCampaignRecord, 'id'>),
          }))
          .filter((c) => Array.isArray(c.channels) && c.channels.includes('push'))
          .sort((a, b) => {
            const ta = toTimestampMs(a.sentAt) || toTimestampMs(a.updatedAt) || toTimestampMs(a.createdAt);
            const tb = toTimestampMs(b.sentAt) || toTimestampMs(b.updatedAt) || toTimestampMs(b.createdAt);
            return tb - ta;
          });

        const seenVersions = loadSeenSendVersions();
        const notifiedMap = loadNotifiedCampaigns();

        const nextUnseen = liveCampaigns.find((campaign) => {
          const sentMs =
            toTimestampMs(campaign.sentAt) ||
            toTimestampMs(campaign.updatedAt) ||
            toTimestampMs(campaign.createdAt);
          const local = getLocalCampaignInteraction(campaign.id);
          const seenAt = seenVersions[campaign.id] || 0;
          // Only re-show a previously seen campaign if it was explicitly re-pushed well after dismissal
          if (sentMs > 0 && seenAt > 0 && sentMs > seenAt + REPUSH_MIN_GAP_MS) {
            return true;
          }
          return !local || (!local.dismissed && !local.clicked);
        });

        if (!nextUnseen) {
          setActiveCampaign(null);
          return;
        }

        setActiveCampaign(nextUnseen);

        // Deduplicate native OS notification strictly by campaignId (immune to Firestore pending-write
        // vs. serverTimestamp resolution firing two snapshots 150ms apart, splash->app remounts, and multi-tab races).
        const serverSentMs =
          toTimestampMs(nextUnseen.sentAt) ||
          toTimestampMs(nextUnseen.updatedAt) ||
          toTimestampMs(nextUnseen.createdAt);
        const now = Date.now();
        const memNotifiedAt = deliveredCampaignsRef.current.get(nextUnseen.id) || 0;
        const storedNotifiedAt = notifiedMap[nextUnseen.id] || 0;
        const lastNotifiedAt = Math.max(memNotifiedAt, storedNotifiedAt);
        const seenAt = seenVersions[nextUnseen.id] || 0;

        const alreadyNotifiedRecently =
          lastNotifiedAt > 0 &&
          (now - lastNotifiedAt < REPUSH_MIN_GAP_MS ||
            serverSentMs === 0 ||
            serverSentMs <= lastNotifiedAt + REPUSH_MIN_GAP_MS);
        const alreadyDismissedVersion =
          seenAt > 0 && (serverSentMs === 0 || serverSentMs <= seenAt + REPUSH_MIN_GAP_MS);

        if (!alreadyNotifiedRecently && !alreadyDismissedVersion) {
          // Record synchronously BEFORE awaiting showNativeBrowserNotification so the second
          // Firestore snapshot (serverTimestamp confirmation) sees it immediately and skips.
          const stamp = Math.max(now, serverSentMs);
          deliveredCampaignsRef.current.set(nextUnseen.id, stamp);
          markCampaignNotified(nextUnseen.id, stamp);

          void (async () => {
            const nativeShown = await showNativeBrowserNotification(
              nextUnseen.title,
              nextUnseen.body,
              {
                tag: `chestco-campaign-${nextUnseen.id}`,
                campaignId: nextUnseen.id,
                renotify: false,
                onClick: () => {
                  markSendVersionSeen(nextUnseen.id, Math.max(Date.now(), serverSentMs));
                  void recordPushInteraction(nextUnseen.id, {
                    delivered: true,
                    nativePushShown: true,
                    clicked: true,
                  });
                  setActiveCampaign(null);
                  onOpenNotificationCenter(nextUnseen.id);
                },
              },
            );
            await recordPushInteraction(nextUnseen.id, {
              delivered: true,
              nativePushShown: nativeShown,
            });
          })();
        }
      },
      () => {
        // Silently ignore if offline or rules temporarily unavailable
      },
    );

    return () => unsubscribe();
  }, [optedOut, onOpenNotificationCenter]);

  if (optedOut || !activeCampaign) return null;

  const isBreaking = activeCampaign.priority === 'breaking';
  const currentSentMs =
    toTimestampMs(activeCampaign.sentAt) ||
    toTimestampMs(activeCampaign.updatedAt) ||
    toTimestampMs(activeCampaign.createdAt) ||
    Date.now();

  const handleOpenNotificationCenter = () => {
    const current = activeCampaign;
    setActiveCampaign(null);
    markSendVersionSeen(current.id, currentSentMs);
    void recordPushInteraction(current.id, { delivered: true, clicked: true });
    onOpenNotificationCenter(current.id);
  };

  const handleDismiss = (e: React.MouseEvent) => {
    e.stopPropagation();
    const current = activeCampaign;
    setActiveCampaign(null);
    markSendVersionSeen(current.id, currentSentMs);
    void recordPushInteraction(current.id, { delivered: true, dismissed: true });
  };

  const handleOptOut = (e: React.MouseEvent) => {
    e.stopPropagation();
    const current = activeCampaign;
    setActiveCampaign(null);
    setOptedOut(true);
    markSendVersionSeen(current.id, currentSentMs);
    void recordPushInteraction(current.id, { delivered: true, dismissed: true });
    void optOutOfPushAlerts();
  };

  const handleEnableBrowserPush = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setEnablingPush(true);
    try {
      const result = await requestBrowserPushPermission();
      setPermission(result);
    } finally {
      setEnablingPush(false);
    }
  };

  return (
    <aside
      role="region"
      aria-label="Live archive dispatch alert"
      className="fixed top-[calc(64px+var(--header-top-pad))] left-1/2 -translate-x-1/2 z-[55] w-[calc(100%-1.5rem)] max-w-xl"
    >
      <div
        className={`rounded-sm border shadow-[0_14px_38px_rgba(0,0,0,0.78)] backdrop-blur-md p-4 space-y-3 transition-colors ${
          isBreaking
            ? 'bg-[#17090B]/95 border-[#B32632] hover:border-[#FF5A67] text-[#F5EBEB]'
            : 'bg-[#0B141C]/95 border-[#34D8F8]/55 hover:border-[#34D8F8] text-[#E5F4FA]'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <button
            type="button"
            onClick={handleOpenNotificationCenter}
            className="flex items-start gap-2.5 min-w-0 flex-1 text-left cursor-pointer group"
          >
            <span
              className={`mt-0.5 w-8 h-8 rounded-sm border flex items-center justify-center shrink-0 ${
                isBreaking
                  ? 'bg-[#8B0000]/30 border-[#B32632]/70 text-[#FF7A7A]'
                  : 'bg-[#0C3144]/70 border-[#34D8F8]/50 text-[#34D8F8]'
              }`}
            >
              <BellRing className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 space-y-1">
              <p
                className={`text-[10px] font-mono uppercase tracking-[0.22em] ${
                  isBreaking ? 'text-[#FF8A8A]' : 'text-[#34D8F8]'
                }`}
              >
                {isBreaking ? 'Breaking After Dark Dispatch' : 'ChestCo. After Dark Alert'} · Tap to Open
              </p>
              <h3 className="font-editorial text-xl leading-snug text-white group-hover:text-[#D8C7A3] transition-colors break-words">
                {activeCampaign.title}
              </h3>
              <p className="text-xs sm:text-sm text-[#E5E5E5]/85 leading-relaxed break-words">
                {activeCampaign.body}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss alert"
            className="w-8 h-8 rounded-sm border border-white/15 hover:border-white/40 flex items-center justify-center text-[#E5E5E5]/70 hover:text-white shrink-0 cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-white/10">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleOpenNotificationCenter}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-sm text-xs font-mono uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                isBreaking
                  ? 'bg-[#8B0000] hover:bg-[#B32632] text-white'
                  : 'bg-[#0C3144] hover:bg-[#144761] border border-[#34D8F8]/60 text-[#E5F4FA]'
              }`}
            >
              <span>Open Notification Center</span>
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            {permission === 'default' && (
              <button
                type="button"
                disabled={enablingPush}
                onClick={(e) => void handleEnableBrowserPush(e)}
                className="min-h-[36px] px-3 py-1.5 rounded-sm border border-[#9B8050]/50 bg-[#08090B]/80 hover:bg-[#1D2026] text-[11px] font-mono text-[#D8C7A3] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{enablingPush ? 'Enabling...' : 'Allow Device Push'}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleOptOut}
              className="text-[11px] font-mono text-[#E5E5E5]/65 hover:text-red-300 px-2 py-1 inline-flex items-center gap-1 cursor-pointer"
            >
              <BellOff className="w-3 h-3" aria-hidden="true" />
              <span>Opt Out</span>
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              className="text-[11px] font-mono text-[#E5E5E5]/60 hover:text-white px-2 py-1 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};
