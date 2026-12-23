import { useEffect, useState } from 'react';

const STORAGE_KEY = 'chestco_field_saver_v1';
const CHANGE_EVENT = 'chestco:field-saver-changed';

export type FieldSaverPreference = 'auto' | 'on' | 'off';

interface FieldSaverStatus {
  active: boolean;
  preference: FieldSaverPreference;
  autoReason: string | null;
}

interface BatteryManagerLike {
  level: number;
  charging: boolean;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

function readPreference(): FieldSaverPreference {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === 'on' || raw === 'off' || raw === 'auto') return raw;
  } catch {
    // ignore storage errors
  }
  return 'auto';
}

function detectConnectionReason(): string | null {
  try {
    const nav = navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    };
    if (nav.connection?.saveData) return 'Data Saver enabled';
    const eff = nav.connection?.effectiveType;
    if (eff === 'slow-2g' || eff === '2g') return 'Slow cellular network';
  } catch {
    // ignore
  }
  return null;
}

let cachedBatteryLow = false;

function computeStatus(): FieldSaverStatus {
  const preference = readPreference();
  const connReason = detectConnectionReason();
  const autoReason = connReason || (cachedBatteryLow ? 'Low battery (<= 20%)' : null);
  const active = preference === 'on' ? true : preference === 'off' ? false : Boolean(autoReason);
  return { active, preference, autoReason };
}

function applyHtmlClass(active: boolean) {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('field-saver-mode', active);
}

export function isFieldSaverActive(): boolean {
  if (typeof window === 'undefined') return false;
  return computeStatus().active;
}

export function setFieldSaverPreference(pref: FieldSaverPreference): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, pref);
  } catch {
    // ignore storage errors
  }
  const status = computeStatus();
  applyHtmlClass(status.active);
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: status }));
}

export function toggleFieldSaver(): boolean {
  const current = computeStatus();
  const nextPref: FieldSaverPreference = current.active ? 'off' : 'on';
  setFieldSaverPreference(nextPref);
  return nextPref === 'on';
}

export function initFieldSaverListeners(): () => void {
  if (typeof window === 'undefined') return () => {};

  const sync = () => {
    const status = computeStatus();
    applyHtmlClass(status.active);
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: status }));
  };

  sync();

  const nav = navigator as Navigator & {
    connection?: { addEventListener?: (t: string, cb: () => void) => void; removeEventListener?: (t: string, cb: () => void) => void };
    getBattery?: () => Promise<BatteryManagerLike>;
  };

  nav.connection?.addEventListener?.('change', sync);

  let batteryRef: BatteryManagerLike | null = null;
  const onBatteryUpdate = () => {
    if (!batteryRef) return;
    cachedBatteryLow = !batteryRef.charging && batteryRef.level <= 0.2;
    sync();
  };

  if (typeof nav.getBattery === 'function') {
    void nav
      .getBattery()
      .then((b) => {
        batteryRef = b;
        onBatteryUpdate();
        b.addEventListener?.('levelchange', onBatteryUpdate);
        b.addEventListener?.('chargingchange', onBatteryUpdate);
      })
      .catch(() => {
        // Battery API unavailable or denied
      });
  }

  return () => {
    nav.connection?.removeEventListener?.('change', sync);
    batteryRef?.removeEventListener?.('levelchange', onBatteryUpdate);
    batteryRef?.removeEventListener?.('chargingchange', onBatteryUpdate);
  };
}

export function useFieldSaver(): FieldSaverStatus & {
  toggle: () => void;
  setPreference: (pref: FieldSaverPreference) => void;
} {
  const [status, setStatus] = useState<FieldSaverStatus>(() =>
    typeof window !== 'undefined'
      ? computeStatus()
      : { active: false, preference: 'auto', autoReason: null }
  );

  useEffect(() => {
    const onChange = () => setStatus(computeStatus());
    window.addEventListener(CHANGE_EVENT, onChange);
    return () => window.removeEventListener(CHANGE_EVENT, onChange);
  }, []);

  return {
    ...status,
    toggle: () => {
      toggleFieldSaver();
    },
    setPreference: (pref: FieldSaverPreference) => {
      setFieldSaverPreference(pref);
    },
  };
}
