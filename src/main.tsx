import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { startInstallTelemetry } from './lib/installTelemetry';

startInstallTelemetry();

createRoot(document.getElementById('root')!).render(<App />);

// Check for a new deployed service worker on launch and foreground return.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  let checking = false;
  let reloading = false;
  let previousController = navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    const next = navigator.serviceWorker.controller;
    if (previousController && next && next !== previousController && !reloading) {
      reloading = true;
      window.location.reload();
    }
    previousController = next;
  });
  const checkForUpdate = async () => {
    if (checking || reloading || !navigator.onLine || document.visibilityState !== 'visible') return;
    checking = true;
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration) await registration.update();
    } catch {
      // Keep the existing offline-capable app when the network is unavailable.
    } finally {
      checking = false;
    }
  };
  void checkForUpdate();
  void navigator.serviceWorker.ready.then(checkForUpdate);
  window.addEventListener('pageshow', checkForUpdate);
  window.addEventListener('online', checkForUpdate);
  document.addEventListener('visibilitychange', checkForUpdate);
}
