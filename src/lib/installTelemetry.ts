import { apiUrl, HAS_EXTERNAL_API_BASE } from './assets';

type Device = 'phone' | 'tablet' | 'desktop' | 'unknown';
type State = { id: string; pending: boolean; sent: boolean; launchDay?: string };
const key = 'chestco-install-telemetry-v1';

function deviceInfo(): { device: Device; os: string } {
  const ua = navigator.userAgent;
  const ipad = /iPad/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ipad) return {device: 'tablet', os: 'iPadOS'};
  if (/iPhone|iPod/i.test(ua)) return {device:'phone', os:'iOS'};
  if (/Android/i.test(ua)) return {device: /Mobile/i.test(ua) ? 'phone' : 'tablet', os:'Android'};
  if (/Windows/i.test(ua)) return {device:'desktop', os:'Windows'};
  if (/Macintosh|Mac OS/i.test(ua)) return {device:'desktop', os:'macOS'};
  if (/CrOS/i.test(ua)) return {device:'desktop', os:'ChromeOS'};
  if (/Linux/i.test(ua)) return {device:'desktop', os:'Linux'};
  return {device:'unknown', os:'Unknown'};
}
function installedMode() {
  return window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: window-controls-overlay)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
}
export function startInstallTelemetry() {
  if (!HAS_EXTERNAL_API_BASE || !window.isSecureContext) return;
  let busy = false;
  function load(): State | null {
    try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; } catch { return null; }
  }
  function save(s: State) { try { localStorage.setItem(key, JSON.stringify(s)); return true; } catch { return false; } }
  async function report(installEvent = false) {
    const standalone = installedMode();
    let state = load();
    if (!standalone && !installEvent && !state?.pending) return;
    if (!state) {
      if (typeof crypto.randomUUID !== 'function') return;
      state = {id: crypto.randomUUID(), pending:true, sent:false};
    }
    if (installEvent && !state.sent) state.pending = true;
    if (!save(state) || busy) return;
    const day = new Date().toISOString().slice(0,10);
    if (state.sent && (!standalone || state.launchDay === day)) return;
    busy = true;
    try {
      const response = await fetch(apiUrl('/api/installations'), {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id:state.id, ...deviceInfo(), launched:standalone}),
        signal:AbortSignal.timeout(10000), cache:'no-store'
      });
      if (!response.ok || !(await response.json()).recorded) return;
      const latest = load();
      if (latest?.id !== state.id) return;
      save({...latest, sent:true, pending:false, ...(standalone ? {launchDay:day} : {})});
    } catch { /* Telemetry must never block the archive or installation. */ }
    finally { busy = false; }
  }
  window.addEventListener('appinstalled', () => { void report(true); });
  window.addEventListener('online', () => { void report(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void report();
  });
  void report();
}
