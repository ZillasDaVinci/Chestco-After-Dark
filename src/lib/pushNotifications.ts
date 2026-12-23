import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from './firebase';

export type PushPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';
export type PushPlatform = 'ios' | 'android' | 'mac' | 'windows' | 'linux' | 'other';
export type PushChannel = 'push' | 'sms' | 'email';

export interface PushCampaignRecord {
  id: string;
  title: string;
  body: string;
  smsText?: string;
  emailSubject?: string;
  emailBody?: string;
  targetUrl?: string;
  caseId?: string;
  channels: PushChannel[];
  status: 'draft' | 'live' | 'archived';
  priority: 'normal' | 'breaking';
  aiGenerated: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  sentAt?: unknown;
}

const DEVICE_ID_KEY = 'chestco_push_device_id_v1';
const SUB_CREATED_KEY = 'chestco_push_sub_created_v1';
const INTERACTIONS_KEY = 'chestco_push_interactions_v1';
export const PUSH_PERMISSION_EVENT = 'chestco:push-permission-changed';

interface LocalInteractionState {
  created: boolean;
  delivered: boolean;
  nativePushShown: boolean;
  clicked: boolean;
  dismissed: boolean;
}

const ALPHANUM = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

function randomAlnum(length: number): string {
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ALPHANUM[bytes[i] % ALPHANUM.length];
  }
  return out;
}

export function getOrCreatePushDeviceId(): string {
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_KEY);
    if (existing && /^dev_[a-zA-Z0-9]{16,32}$/.test(existing)) {
      return existing;
    }
    const fresh = `dev_${randomAlnum(18)}`;
    window.localStorage.setItem(DEVICE_ID_KEY, fresh);
    return fresh;
  } catch {
    return `dev_${randomAlnum(18)}`;
  }
}

export function detectPushPlatform(): PushPlatform {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent || '';
  const platform = (navigator.platform || '').toLowerCase();
  const maxTouch = typeof navigator.maxTouchPoints === 'number' ? navigator.maxTouchPoints : 0;

  if (/iPad|iPhone|iPod/i.test(ua) || (platform === 'macintel' && maxTouch > 1)) {
    return 'ios';
  }
  if (/Android/i.test(ua)) return 'android';
  if (/Mac/i.test(ua) || platform.includes('mac')) return 'mac';
  if (/Win/i.test(ua) || platform.includes('win')) return 'windows';
  if (/Linux/i.test(ua) || platform.includes('linux')) return 'linux';
  return 'other';
}

export function isInstalledPwaMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const standaloneNav = (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    const standaloneMedia =
      typeof window.matchMedia === 'function' &&
      (window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: fullscreen)').matches);
    return standaloneNav || standaloneMedia;
  } catch {
    return false;
  }
}

export function getBrowserPushPermission(): PushPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  const perm = Notification.permission;
  if (perm === 'granted' || perm === 'denied' || perm === 'default') {
    return perm;
  }
  return 'unsupported';
}

export function getPushOptInGuidance(): {
  supported: boolean;
  needsIosHomeScreen: boolean;
  permission: PushPermissionState;
} {
  const permission = getBrowserPushPermission();
  const platform = detectPushPlatform();
  const installed = isInstalledPwaMode();
  const needsIosHomeScreen = platform === 'ios' && !installed && permission === 'unsupported';
  return {
    supported: permission !== 'unsupported',
    needsIosHomeScreen,
    permission,
  };
}

export async function syncPushSubscriber(): Promise<PushPermissionState> {
  const permission = getBrowserPushPermission();
  const pushAllowed = permission === 'granted';
  const deviceId = getOrCreatePushDeviceId();
  const platform = detectPushPlatform();
  const installedPwa = isInstalledPwaMode();
  const ref = doc(db, 'pushSubscribers', deviceId);

  let createdLocally = false;
  try {
    createdLocally = window.localStorage.getItem(SUB_CREATED_KEY) === deviceId;
  } catch {
    createdLocally = false;
  }

  const updatePayload = {
    permission,
    pushAllowed,
    platform,
    installedPwa,
    updatedAt: serverTimestamp(),
  };

  const createPayload = {
    deviceId,
    permission,
    pushAllowed,
    platform,
    installedPwa,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    if (createdLocally) {
      try {
        await updateDoc(ref, updatePayload);
        return permission;
      } catch {
        await setDoc(ref, createPayload);
        try {
          window.localStorage.setItem(SUB_CREATED_KEY, deviceId);
        } catch {
          // ignore storage failure
        }
        return permission;
      }
    } else {
      try {
        await setDoc(ref, createPayload);
        try {
          window.localStorage.setItem(SUB_CREATED_KEY, deviceId);
        } catch {
          // ignore storage failure
        }
        return permission;
      } catch {
        await updateDoc(ref, updatePayload);
        try {
          window.localStorage.setItem(SUB_CREATED_KEY, deviceId);
        } catch {
          // ignore storage failure
        }
        return permission;
      }
    }
  } catch {
    // Non-blocking telemetry sync failure (offline or restricted network)
    return permission;
  }
}

export async function requestBrowserPushPermission(): Promise<PushPermissionState> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    await syncPushSubscriber();
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    const state: PushPermissionState =
      result === 'granted' || result === 'denied' || result === 'default' ? result : 'unsupported';
    await syncPushSubscriber();
    window.dispatchEvent(new CustomEvent(PUSH_PERMISSION_EVENT, { detail: { permission: state } }));
    return state;
  } catch {
    const current = getBrowserPushPermission();
    await syncPushSubscriber();
    return current;
  }
}

function loadLocalInteractions(): Record<string, LocalInteractionState> {
  try {
    const raw = window.localStorage.getItem(INTERACTIONS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, LocalInteractionState>) : {};
  } catch {
    return {};
  }
}

function saveLocalInteractions(map: Record<string, LocalInteractionState>): void {
  try {
    const keys = Object.keys(map);
    const trimmed = keys.length > 80 ? Object.fromEntries(keys.slice(-80).map((k) => [k, map[k]])) : map;
    window.localStorage.setItem(INTERACTIONS_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage failure
  }
}

export function getLocalCampaignInteraction(campaignId: string): LocalInteractionState | null {
  const map = loadLocalInteractions();
  return map[campaignId] ?? null;
}

export async function recordPushInteraction(
  campaignId: string,
  patch: Partial<Pick<LocalInteractionState, 'delivered' | 'nativePushShown' | 'clicked' | 'dismissed'>>,
): Promise<void> {
  if (!campaignId || !/^[a-zA-Z0-9_-]{1,64}$/.test(campaignId)) return;

  const deviceId = getOrCreatePushDeviceId();
  const interactionId = `${campaignId}_${deviceId}`;
  const platform = detectPushPlatform();

  const map = loadLocalInteractions();
  const prev: LocalInteractionState = map[campaignId] ?? {
    created: false,
    delivered: false,
    nativePushShown: false,
    clicked: false,
    dismissed: false,
  };

  const next: LocalInteractionState = {
    created: prev.created,
    delivered: Boolean(prev.delivered || patch.delivered),
    nativePushShown: Boolean(prev.nativePushShown || patch.nativePushShown),
    clicked: Boolean(prev.clicked || patch.clicked),
    dismissed: Boolean(prev.dismissed || patch.dismissed),
  };

  // Skip redundant writes if nothing changed and record is already synced
  if (
    prev.created &&
    next.delivered === prev.delivered &&
    next.nativePushShown === prev.nativePushShown &&
    next.clicked === prev.clicked &&
    next.dismissed === prev.dismissed
  ) {
    return;
  }

  const ref = doc(db, 'pushInteractions', interactionId);
  const updatePayload = {
    delivered: next.delivered,
    nativePushShown: next.nativePushShown,
    clicked: next.clicked,
    dismissed: next.dismissed,
    updatedAt: serverTimestamp(),
  };

  const createPayload = {
    campaignId,
    deviceId,
    delivered: next.delivered,
    nativePushShown: next.nativePushShown,
    clicked: next.clicked,
    dismissed: next.dismissed,
    platform,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    if (prev.created) {
      try {
        await updateDoc(ref, updatePayload);
      } catch {
        await setDoc(ref, createPayload);
      }
    } else {
      try {
        await setDoc(ref, createPayload);
      } catch {
        await updateDoc(ref, updatePayload);
      }
    }
    next.created = true;
    map[campaignId] = next;
    saveLocalInteractions(map);
  } catch {
    // Still save local clicked/dismissed state so the user never gets spammed by the same alert
    map[campaignId] = next;
    saveLocalInteractions(map);
  }
}

export async function showNativeBrowserNotification(
  title: string,
  body: string,
  options?: { tag?: string; onClick?: () => void },
): Promise<boolean> {
  if (getBrowserPushPermission() !== 'granted') return false;
  const icon = `${import.meta.env.BASE_URL}icons/icon-192.png`;
  const badge = `${import.meta.env.BASE_URL}icons/icon-192.png`;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon,
          badge,
          tag: options?.tag || 'chestco-after-dark-alert',
          renotify: true,
        } as NotificationOptions);
        return true;
      }
    }
  } catch {
    // Fall back to direct Notification constructor below
  }

  try {
    const notif = new Notification(title, {
      body,
      icon,
      badge,
      tag: options?.tag || 'chestco-after-dark-alert',
    });
    if (options?.onClick) {
      notif.onclick = () => {
        try {
          window.focus();
        } catch {
          // ignore focus restrictions
        }
        options.onClick?.();
        notif.close();
      };
    }
    return true;
  } catch {
    return false;
  }
}

export function generatePushCampaignId(): string {
  return `cmp_${Date.now().toString(36)}_${randomAlnum(6)}`;
}
