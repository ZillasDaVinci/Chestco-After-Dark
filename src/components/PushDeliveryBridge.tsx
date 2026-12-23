import React, { useEffect, useRef, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { Bell, BellRing, ExternalLink, X } from 'lucide-react';
import { db } from '../lib/firebase';
import {
  getBrowserPushPermission,
  getLocalCampaignInteraction,
  PUSH_PERMISSION_EVENT,
  recordPushInteraction,
  requestBrowserPushPermission,
  showNativeBrowserNotification,
  syncPushSubscriber,
  type PushCampaignRecord,
  type PushPermissionState,
} from '../lib/pushNotifications';

interface PushDeliveryBridgeProps {
  onOpenCaseId?: (caseId: string) => void;
  onOpenUrl?: (url: string) => void;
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
  onOpenCaseId,
  onOpenUrl,
}) => {
  const [activeCampaign, setActiveCampaign] = useState<PushCampaignRecord | null>(null);
  const [permission, setPermission] = useState<PushPermissionState>(() => getBrowserPushPermission());
  const [enablingPush, setEnablingPush] = useState(false);
  const processedIdsRef = useRef<Set<string>>(new Set());

  // Sync device push opt-in telemetry on startup & whenever permission changes
  useEffect(() => {
    void syncPushSubscriber().then((perm) => setPermission(perm));

    const onPermEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ permission?: PushPermissionState }>).detail;
      if (detail?.permission) setPermission(detail.permission);
    };
    window.addEventListener(PUSH_PERMISSION_EVENT, onPermEvent);
    return () => window.removeEventListener(PUSH_PERMISSION_EVENT, onPermEvent);
  }, []);

  // Live listener for admin-published push campaigns (up to 5 active, sorted client-side)
  useEffect(() => {
    const q = query(
      collection(db, 'pushCampaigns'),
      where('status', '==', 'live'),
      limit(5),
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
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

        // Pick the newest live campaign the visitor has not already clicked or dismissed
        const nextUnseen = liveCampaigns.find((campaign) => {
          const local = getLocalCampaignInteraction(campaign.id);
          return !local || (!local.dismissed && !local.clicked);
        });

        if (!nextUnseen) {
          setActiveCampaign(null);
          return;
        }

        setActiveCampaign(nextUnseen);

        // Fire native browser/PWA notification & record delivery once per campaign per device
        if (!processedIdsRef.current.has(nextUnseen.id)) {
          processedIdsRef.current.add(nextUnseen.id);
          const local = getLocalCampaignInteraction(nextUnseen.id);
          const alreadyDelivered = Boolean(local?.delivered);

          if (!alreadyDelivered) {
            void (async () => {
              const nativeShown = await showNativeBrowserNotification(
                nextUnseen.title,
                nextUnseen.body,
                {
                  tag: `chestco-${nextUnseen.id}`,
                  onClick: () => {
                    void recordPushInteraction(nextUnseen.id, {
                      delivered: true,
                      nativePushShown: true,
                      clicked: true,
                    });
                    if (nextUnseen.caseId && onOpenCaseId) {
                      onOpenCaseId(nextUnseen.caseId);
                    } else if (nextUnseen.targetUrl && onOpenUrl) {
                      onOpenUrl(nextUnseen.targetUrl);
                    }
                    setActiveCampaign(null);
                  },
                },
              );
              await recordPushInteraction(nextUnseen.id, {
                delivered: true,
                nativePushShown: nativeShown,
              });
            })();
          }
        }
      },
      () => {
        // Silently ignore if offline or rules temporarily unavailable
      },
    );

    return () => unsubscribe();
  }, [onOpenCaseId, onOpenUrl]);

  if (!activeCampaign) return null;

  const isBreaking = activeCampaign.priority === 'breaking';
  const hasDestination = Boolean(activeCampaign.caseId || activeCampaign.targetUrl);

  const handleOpen = () => {
    const current = activeCampaign;
    setActiveCampaign(null);
    void recordPushInteraction(current.id, { delivered: true, clicked: true });
    if (current.caseId && onOpenCaseId) {
      onOpenCaseId(current.caseId);
    } else if (current.targetUrl && onOpenUrl) {
      onOpenUrl(current.targetUrl);
    }
  };

  const handleDismiss = () => {
    const current = activeCampaign;
    setActiveCampaign(null);
    void recordPushInteraction(current.id, { delivered: true, dismissed: true });
  };

  const handleEnableBrowserPush = async () => {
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
      className="fixed top-[calc(64px+var(--header-top-pad))] left-1/2 -translate-x-1/2 z-40 w-[calc(100%-1.5rem)] max-w-xl"
    >
      <div
        className={`rounded-sm border shadow-[0_14px_38px_rgba(0,0,0,0.75)] backdrop-blur-md p-4 space-y-3 ${
          isBreaking
            ? 'bg-[#17090B]/95 border-[#B32632] text-[#F5EBEB]'
            : 'bg-[#0B141C]/95 border-[#34D8F8]/55 text-[#E5F4FA]'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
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
                {isBreaking ? 'Breaking After Dark Dispatch' : 'ChestCo. After Dark Alert'}
              </p>
              <h3 className="font-editorial text-xl leading-snug text-white break-words">
                {activeCampaign.title}
              </h3>
              <p className="text-xs sm:text-sm text-[#E5E5E5]/85 leading-relaxed break-words">
                {activeCampaign.body}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss alert"
            className="w-8 h-8 rounded-sm border border-white/15 hover:border-white/40 flex items-center justify-center text-[#E5E5E5]/70 hover:text-white shrink-0 cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10">
          <div className="flex flex-wrap items-center gap-2">
            {hasDestination ? (
              <button
                type="button"
                onClick={handleOpen}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-sm text-xs font-mono uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  isBreaking
                    ? 'bg-[#8B0000] hover:bg-[#B32632] text-white'
                    : 'bg-[#0C3144] hover:bg-[#144761] border border-[#34D8F8]/60 text-[#E5F4FA]'
                }`}
              >
                <span>Open Dispatch</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleOpen}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-sm text-xs font-mono uppercase tracking-wider cursor-pointer transition-colors ${
                  isBreaking
                    ? 'bg-[#8B0000] hover:bg-[#B32632] text-white'
                    : 'bg-[#0C3144] hover:bg-[#144761] border border-[#34D8F8]/60 text-[#E5F4FA]'
                }`}
              >
                Acknowledge
              </button>
            )}

            {permission === 'default' && (
              <button
                type="button"
                disabled={enablingPush}
                onClick={() => void handleEnableBrowserPush()}
                className="min-h-[36px] px-3 py-1.5 rounded-sm border border-[#9B8050]/50 bg-[#08090B]/80 hover:bg-[#1D2026] text-[11px] font-mono text-[#D8C7A3] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{enablingPush ? 'Enabling...' : 'Allow Device Push'}</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleDismiss}
            className="text-[11px] font-mono text-[#E5E5E5]/60 hover:text-white px-2 py-1 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      </div>
    </aside>
  );
};
