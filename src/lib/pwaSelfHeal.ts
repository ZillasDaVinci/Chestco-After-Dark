const SELF_HEAL_SESSION_KEY = 'chestco_pwa_self_heal_v1';

export function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // ignore storage cleanup errors
    }
    return fallback;
  }
}

export function safeWriteJson(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

async function clearStaleCachesAndReload(): Promise<void> {
  try {
    if (window.sessionStorage.getItem(SELF_HEAL_SESSION_KEY) === '1') {
      return;
    }
    window.sessionStorage.setItem(SELF_HEAL_SESSION_KEY, '1');
  } catch {
    return;
  }

  try {
    if ('caches' in window) {
      const names = await window.caches.keys();
      await Promise.all(names.map((name) => window.caches.delete(name)));
    }
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg?.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
      await reg?.update().catch(() => undefined);
    }
  } catch {
    // non-fatal cleanup error
  }

  try {
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set('_u', Date.now().toString(36));
    window.location.replace(nextUrl.toString());
  } catch {
    window.location.reload();
  }
}

function isChunkLoadFailure(message: string): boolean {
  return /Failed to fetch dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk .* failed|error loading dynamically imported module/i.test(
    message,
  );
}

let installed = false;

export function installPwaSelfHealing(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  // Vite 5/6 preload error hook when a lazy chunk hash rotated after a fresh deploy
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    void clearStaleCachesAndReload();
  });

  window.addEventListener('error', (event) => {
    const msg = String(event?.message || '');
    if (msg && isChunkLoadFailure(msg)) {
      void clearStaleCachesAndReload();
    }
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event?.reason;
    const msg =
      typeof reason === 'string'
        ? reason
        : reason && typeof reason === 'object' && 'message' in reason
          ? String((reason as { message?: unknown }).message || '')
          : '';
    if (msg && isChunkLoadFailure(msg)) {
      void clearStaleCachesAndReload();
    }
  });
}
