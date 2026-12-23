import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';

const MAX_SESSION_REPORTS = 3;
let reportedCount = 0;
const seenSignatures = new Set<string>();
let installed = false;

function detectPlatformTag(): 'ios' | 'android' | 'mac' | 'windows' | 'linux' | 'other' {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent || '';
  const platform = (navigator.platform || '').toLowerCase();
  const maxTouch = typeof navigator.maxTouchPoints === 'number' ? navigator.maxTouchPoints : 0;
  if (/iPad|iPhone|iPod/i.test(ua) || (platform === 'macintel' && maxTouch > 1)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  if (/Mac/i.test(ua) || platform.includes('mac')) return 'mac';
  if (/Win/i.test(ua) || platform.includes('win')) return 'windows';
  if (/Linux/i.test(ua) || platform.includes('linux')) return 'linux';
  return 'other';
}

function shouldIgnoreError(msg: string): boolean {
  if (!msg || msg.length < 4) return true;
  return /ResizeObserver loop|Script error\.?$|WebSocket|HMR|Extension context|Non-Error promise rejection/i.test(msg);
}

function sanitizeMessage(raw: string): string {
  // Strip any email-like strings or query tokens so zero PII is ever logged
  return raw
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
    .replace(/https?:\/\/[^\s]+/gi, (u) => u.split('?')[0].slice(0, 120))
    .trim()
    .slice(0, 280);
}

export async function reportClientError(
  rawMessage: string,
  source: 'window-error' | 'unhandled-rejection' | 'boundary',
  contextHint?: string,
): Promise<void> {
  if (reportedCount >= MAX_SESSION_REPORTS) return;
  const cleaned = sanitizeMessage(rawMessage);
  if (shouldIgnoreError(cleaned)) return;

  const signature = `${source}:${cleaned.slice(0, 90)}`;
  if (seenSignatures.has(signature)) return;
  seenSignatures.add(signature);
  reportedCount += 1;

  try {
    const route = typeof window !== 'undefined' ? (window.location.pathname || '/').slice(0, 80) : '/';
    await addDoc(collection(db, 'clientErrors'), {
      message: cleaned,
      source,
      context: (contextHint || '').trim().slice(0, 140),
      route,
      platform: detectPlatformTag(),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking telemetry failure (offline or blocked)
  }
}

export function installClientErrorTelemetry(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  window.addEventListener('error', (event) => {
    const msg = String(event?.message || event?.error?.message || '');
    const src = event?.filename ? String(event.filename).split('/').pop() || '' : '';
    void reportClientError(msg, 'window-error', src ? `${src}:${event.lineno || 0}` : '');
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event?.reason;
    const msg =
      typeof reason === 'string'
        ? reason
        : reason && typeof reason === 'object' && 'message' in reason
          ? String((reason as { message?: unknown }).message || '')
          : '';
    void reportClientError(msg, 'unhandled-rejection');
  });
}
