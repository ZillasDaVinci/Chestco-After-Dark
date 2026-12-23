import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from './firebase';
import type { UserProfileData } from '../types';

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
  approvedBy?: string;
  approvedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
  sentAt?: unknown;
}

const DEVICE_ID_KEY = 'chestco_push_device_id_v1';
const SUB_CREATED_KEY = 'chestco_push_sub_created_v1';
const OPT_OUT_KEY = 'chestco_push_opt_out_v1';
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

export function isPushOptedOut(): boolean {
  try {
    return window.localStorage.getItem(OPT_OUT_KEY) === 'true';
  } catch {
    return false;
  }
}

function setLocalPushOptOut(optedOut: boolean): void {
  try {
    if (optedOut) {
      window.localStorage.setItem(OPT_OUT_KEY, 'true');
    } else {
      window.localStorage.removeItem(OPT_OUT_KEY);
    }
  } catch {
    // ignore storage failure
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
  optedOut: boolean;
} {
  const permission = getBrowserPushPermission();
  const platform = detectPushPlatform();
  const installed = isInstalledPwaMode();
  const optedOut = isPushOptedOut();
  const needsIosHomeScreen = platform === 'ios' && !installed && permission === 'unsupported';
  return {
    supported: permission !== 'unsupported',
    needsIosHomeScreen,
    permission,
    optedOut,
  };
}

function emitPushPreferenceChanged(permission: PushPermissionState, optedOut: boolean): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(PUSH_PERMISSION_EVENT, { detail: { permission, optedOut } }),
  );
}

export async function syncPushSubscriber(): Promise<{
  permission: PushPermissionState;
  optedOut: boolean;
}> {
  const permission = getBrowserPushPermission();
  const optedOut = isPushOptedOut();
  const pushAllowed = permission === 'granted' && !optedOut;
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
    optedOut,
    platform,
    installedPwa,
    updatedAt: serverTimestamp(),
  };

  const createPayload = {
    deviceId,
    permission,
    pushAllowed,
    optedOut,
    platform,
    installedPwa,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    if (createdLocally) {
      try {
        await updateDoc(ref, updatePayload);
        return { permission, optedOut };
      } catch {
        await setDoc(ref, createPayload);
        try {
          window.localStorage.setItem(SUB_CREATED_KEY, deviceId);
        } catch {
          // ignore storage failure
        }
        return { permission, optedOut };
      }
    } else {
      try {
        await setDoc(ref, createPayload);
        try {
          window.localStorage.setItem(SUB_CREATED_KEY, deviceId);
        } catch {
          // ignore storage failure
        }
        return { permission, optedOut };
      } catch {
        await updateDoc(ref, updatePayload);
        try {
          window.localStorage.setItem(SUB_CREATED_KEY, deviceId);
        } catch {
          // ignore storage failure
        }
        return { permission, optedOut };
      }
    }
  } catch {
    // Non-blocking telemetry sync failure (offline or restricted network)
    return { permission, optedOut };
  }
}

function restoreViewportAfterPushOptIn(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  try {
    const active = document.activeElement as HTMLElement | null;
    if (active && typeof active.blur === 'function') {
      active.blur();
    }
    const vv = window.visualViewport;
    if (vv && vv.scale > 1.01) {
      const meta = document.querySelector('meta[name="viewport"]');
      if (meta) {
        const original = meta.getAttribute('content') || 'width=device-width, initial-scale=1.0, viewport-fit=cover';
        meta.setAttribute('content', `${original.replace(/,?\s*maximum-scale=[^,]*/gi, '')}, maximum-scale=1.0`);
        window.setTimeout(() => {
          meta.setAttribute('content', original);
          window.scrollTo(window.scrollX, window.scrollY);
        }, 180);
      }
    }
  } catch {
    // non-fatal viewport safeguard
  }
}

export async function requestBrowserPushPermission(): Promise<PushPermissionState> {
  setLocalPushOptOut(false);
  restoreViewportAfterPushOptIn();
  if (typeof window === 'undefined' || !('Notification' in window)) {
    await syncPushSubscriber();
    emitPushPreferenceChanged('unsupported', false);
    restoreViewportAfterPushOptIn();
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    const state: PushPermissionState =
      result === 'granted' || result === 'denied' || result === 'default' ? result : 'unsupported';
    await syncPushSubscriber();
    emitPushPreferenceChanged(state, false);
    restoreViewportAfterPushOptIn();
    return state;
  } catch {
    const current = getBrowserPushPermission();
    await syncPushSubscriber();
    emitPushPreferenceChanged(current, false);
    restoreViewportAfterPushOptIn();
    return current;
  }
}

export async function optInToPushAlerts(): Promise<{
  permission: PushPermissionState;
  optedOut: boolean;
}> {
  setLocalPushOptOut(false);
  restoreViewportAfterPushOptIn();
  let permission = getBrowserPushPermission();
  if (permission === 'default') {
    permission = await requestBrowserPushPermission();
    return { permission, optedOut: false };
  }
  await syncPushSubscriber();
  emitPushPreferenceChanged(permission, false);
  restoreViewportAfterPushOptIn();
  return { permission, optedOut: false };
}

export async function optOutOfPushAlerts(): Promise<{
  permission: PushPermissionState;
  optedOut: boolean;
}> {
  setLocalPushOptOut(true);
  const permission = getBrowserPushPermission();
  emitPushPreferenceChanged(permission, true);
  await syncPushSubscriber();
  restoreViewportAfterPushOptIn();
  return { permission, optedOut: true };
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
    map[campaignId] = next;
    saveLocalInteractions(map);
  }
}

const recentNativeNotificationTags = new Map<string, number>();
const NATIVE_TAG_COOLDOWN_MS = 30_000;

export async function showNativeBrowserNotification(
  title: string,
  body: string,
  options?: { tag?: string; campaignId?: string; onClick?: () => void; ignoreOptOut?: boolean; renotify?: boolean },
): Promise<boolean> {
  if (!options?.ignoreOptOut && isPushOptedOut()) return false;
  if (getBrowserPushPermission() !== 'granted') return false;
  const icon = `${import.meta.env.BASE_URL}pwa-192x192-v4.png`;
  const badge = `${import.meta.env.BASE_URL}pwa-192x192-v4.png`;
  // Deterministic tag per campaign so rapid snapshots or multiple tabs never stack duplicate alerts
  const uniqueTag =
    options?.tag ||
    (options?.campaignId ? `chestco-campaign-${options.campaignId}` : `chestco-push-alert-${Date.now()}`);

  const now = Date.now();
  const lastShown = recentNativeNotificationTags.get(uniqueTag) || 0;
  if (now - lastShown < NATIVE_TAG_COOLDOWN_MS) {
    return true;
  }
  recentNativeNotificationTags.set(uniqueTag, now);
  if (recentNativeNotificationTags.size > 80) {
    for (const [k, ts] of recentNativeNotificationTags.entries()) {
      if (now - ts > NATIVE_TAG_COOLDOWN_MS) recentNativeNotificationTags.delete(k);
    }
  }

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        // If this campaign notification is already live in the OS notification tray, don't duplicate it
        if (options?.campaignId && typeof reg.getNotifications === 'function') {
          try {
            const existing = await reg.getNotifications({ tag: uniqueTag });
            if (existing && existing.length > 0) {
              return true;
            }
          } catch {
            // Proceed if getNotifications isn't supported in this browser context
          }
        }
        await reg.showNotification(title, {
          body,
          icon,
          badge,
          tag: uniqueTag,
          renotify: Boolean(options?.renotify),
          data: {
            campaignId: options?.campaignId || '',
            url: options?.campaignId
              ? `/?openNotifications=1&campaignId=${encodeURIComponent(options.campaignId)}`
              : '/?openNotifications=1',
          },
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
      tag: uniqueTag,
      data: {
        campaignId: options?.campaignId || '',
      },
    });
    notif.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore focus restrictions
      }
      options?.onClick?.();
      notif.close();
    };
    return true;
  } catch {
    recentNativeNotificationTags.delete(uniqueTag);
    return false;
  }
}

export function generatePushCampaignId(): string {
  return `cmp_${Date.now().toString(36)}_${randomAlnum(6)}`;
}

export interface PushContactRecord {
  id: string;
  uid: string;
  displayName: string;
  username?: string;
  contactEmail: string;
  phoneNumber: string;
  enrolled: boolean;
  smsOptIn: boolean;
  emailOptIn: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const CONTACT_EMAIL_REGEX = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const CONTACT_PHONE_REGEX = /^[0-9+().\-\s]{7,24}$/;

/**
 * Strictly enforces opt-in-only contact collection for the Admin Push Contacts List.
 * - ONLY when profile.notificationsEnrolled === true AND at least one valid contact method
 *   (contactEmail or phoneNumber) is present do we store/update /pushContacts/{uid}.
 * - If not enrolled (or opted out / cleared), /pushContacts/{uid} is deleted immediately.
 */
export async function syncUserPushContactRecord(
  user: User | null,
  profile: UserProfileData,
): Promise<'enrolled' | 'removed' | 'skipped'> {
  if (!user || !user.emailVerified || user.isAnonymous) return 'skipped';

  const contactEmail = (profile.contactEmail || '').trim().slice(0, 254);
  const phoneNumber = (profile.phoneNumber || '').trim().slice(0, 24);
  const validEmail = contactEmail && CONTACT_EMAIL_REGEX.test(contactEmail) ? contactEmail : '';
  const validPhone = phoneNumber && CONTACT_PHONE_REGEX.test(phoneNumber) ? phoneNumber : '';
  const enrolled = profile.notificationsEnrolled === true;
  const ref = doc(db, 'pushContacts', user.uid);

  if (!enrolled || (!validEmail && !validPhone)) {
    try {
      await deleteDoc(ref);
    } catch {
      // Document may not exist yet; safe to ignore
    }
    return 'removed';
  }

  const displayName = (profile.displayName || user.displayName || profile.username || 'Researcher')
    .trim()
    .slice(0, 120);
  const username = (profile.username || '').trim().replace(/^@+/, '').slice(0, 32);

  const payload = {
    displayName,
    username,
    contactEmail: validEmail,
    phoneNumber: validPhone,
    enrolled: true,
    smsOptIn: Boolean(validPhone),
    emailOptIn: Boolean(validEmail),
    updatedAt: serverTimestamp(),
  };

  const snap = await getDoc(ref);
  if (snap.exists()) {
    await updateDoc(ref, payload);
  } else {
    await setDoc(ref, {
      uid: user.uid,
      ...payload,
      createdAt: serverTimestamp(),
    });
  }
  return 'enrolled';
}

