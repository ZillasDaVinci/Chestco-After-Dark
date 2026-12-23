import { doc, onSnapshot } from 'firebase/firestore';
import { db } from './firebase';

export interface SiteControlsState {
  maintenanceMode: boolean;
  maintenanceMessage: string;
  pauseArchivist: boolean;
  pauseChat: boolean;
  pauseSubmissions: boolean;
  breakingBannerActive: boolean;
  breakingBannerText: string;
  breakingBannerTone: 'info' | 'warning' | 'breaking';
  updatedBy?: string;
  updatedAt?: unknown;
}

export const DEFAULT_SITE_CONTROLS: SiteControlsState = {
  maintenanceMode: false,
  maintenanceMessage: 'ChestCo. After Dark is undergoing brief archival maintenance. Please check back shortly.',
  pauseArchivist: false,
  pauseChat: false,
  pauseSubmissions: false,
  breakingBannerActive: false,
  breakingBannerText: '',
  breakingBannerTone: 'info',
};

export function subscribeSiteControls(onChange: (state: SiteControlsState) => void): () => void {
  const ref = doc(db, 'siteControls', 'public');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onChange(DEFAULT_SITE_CONTROLS);
        return;
      }
      const d = snap.data() as Partial<SiteControlsState>;
      onChange({
        maintenanceMode: Boolean(d.maintenanceMode),
        maintenanceMessage:
          typeof d.maintenanceMessage === 'string' && d.maintenanceMessage.trim()
            ? d.maintenanceMessage.trim().slice(0, 280)
            : DEFAULT_SITE_CONTROLS.maintenanceMessage,
        pauseArchivist: Boolean(d.pauseArchivist),
        pauseChat: Boolean(d.pauseChat),
        pauseSubmissions: Boolean(d.pauseSubmissions),
        breakingBannerActive: Boolean(d.breakingBannerActive),
        breakingBannerText: typeof d.breakingBannerText === 'string' ? d.breakingBannerText.trim().slice(0, 220) : '',
        breakingBannerTone:
          d.breakingBannerTone === 'warning' || d.breakingBannerTone === 'breaking' ? d.breakingBannerTone : 'info',
        updatedBy: typeof d.updatedBy === 'string' ? d.updatedBy : undefined,
        updatedAt: d.updatedAt,
      });
    },
    () => {
      onChange(DEFAULT_SITE_CONTROLS);
    },
  );
}

// Lightweight client-side write cooldown to guard Firestore write quotas against accidental spam
const cooldownRegistry = new Map<string, number>();

export function checkClientCooldown(actionKey: string, cooldownMs: number): { allowed: boolean; waitSec: number } {
  const now = Date.now();
  const prev = cooldownRegistry.get(actionKey) || 0;
  const elapsed = now - prev;
  if (elapsed < cooldownMs) {
    return { allowed: false, waitSec: Math.max(1, Math.ceil((cooldownMs - elapsed) / 1000)) };
  }
  cooldownRegistry.set(actionKey, now);
  return { allowed: true, waitSec: 0 };
}
