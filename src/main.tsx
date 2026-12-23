import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { startInstallTelemetry } from './lib/installTelemetry';
import { initFieldSaverListeners } from './lib/fieldSaver';
import { installPwaSelfHealing } from './lib/pwaSelfHeal';
import { installClientErrorTelemetry } from './lib/clientErrorTelemetry';

// Clean any one-time iOS cache-busting query param (_u) without altering SPA state
try {
  const curUrl = new URL(window.location.href);
  if (curUrl.searchParams.has('_u')) {
    curUrl.searchParams.delete('_u');
    window.history.replaceState({}, '', curUrl.pathname + curUrl.search + curUrl.hash);
  }
} catch {
  // ignore URL cleanup errors
}

installPwaSelfHealing();
installClientErrorTelemetry();
startInstallTelemetry();
initFieldSaverListeners();

// Pause ambient GPU animations automatically when backgrounded to preserve iPhone battery
const syncTabVisibilityClass = () => {
  document.documentElement.classList.toggle('tab-hidden', document.visibilityState === 'hidden');
};
syncTabVisibilityClass();
document.addEventListener('visibilitychange', syncTabVisibilityClass);

createRoot(document.getElementById('root')!).render(<App />);

// Register and aggressively keep the service worker updated on iOS Safari, iOS Home-Screen PWAs, and desktop.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  let checking = false;
  let reloading = false;
  let previousController = navigator.serviceWorker.controller;

  const triggerReloadOnce = () => {
    if (reloading) return;
    reloading = true;
    try {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set('_u', Date.now().toString(36));
      window.location.replace(nextUrl.toString());
    } catch {
      window.location.reload();
    }
  };

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    const next = navigator.serviceWorker.controller;
    if (previousController && next && next !== previousController) {
      triggerReloadOnce();
    }
    previousController = next;
  });

  const activateWaitingWorker = (registration: ServiceWorkerRegistration) => {
    if (registration.waiting) {
      try {
        registration.waiting.postMessage({ type: 'SKIP_WAITING' });
      } catch {
        // ignore postMessage failure
      }
    }
  };

  const watchRegistration = (registration: ServiceWorkerRegistration) => {
    activateWaitingWorker(registration);
    registration.addEventListener('updatefound', () => {
      const installing = registration.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          try {
            installing.postMessage({ type: 'SKIP_WAITING' });
          } catch {
            // ignore postMessage failure
          }
        }
      });
    });
  };

  const swUrl = `${import.meta.env.BASE_URL}sw.js`;
  const registrationPromise = navigator.serviceWorker
    .register(swUrl, {
      scope: import.meta.env.BASE_URL,
      // Critical for iOS Safari / standalone PWAs: never serve a stale HTTP-cached sw.js
      updateViaCache: 'none',
    })
    .then((reg) => {
      watchRegistration(reg);
      return reg;
    })
    .catch(() => navigator.serviceWorker.getRegistration());

  const checkForUpdate = async () => {
    if (checking || reloading || !navigator.onLine || document.visibilityState !== 'visible') return;
    checking = true;
    try {
      const registration = (await registrationPromise) || (await navigator.serviceWorker.getRegistration());
      if (registration) {
        activateWaitingWorker(registration);
        await registration.update();
        activateWaitingWorker(registration);
      }
    } catch {
      // Keep the existing offline-capable app when the network is unavailable.
    } finally {
      checking = false;
    }
  };

  void checkForUpdate();
  window.addEventListener('pageshow', () => void checkForUpdate());
  window.addEventListener('focus', () => void checkForUpdate());
  window.addEventListener('online', () => void checkForUpdate());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void checkForUpdate();
  });
  window.setInterval(() => {
    if (document.visibilityState === 'visible') void checkForUpdate();
  }, 60_000);
}
