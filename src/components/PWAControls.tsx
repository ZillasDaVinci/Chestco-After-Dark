import { trackVisitor } from '../lib/visitorIntelligence';
import React, { useEffect, useState } from 'react';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface RelatedApp {
  platform?: string;
  url?: string;
  id?: string;
}

interface NavigatorWithPWA extends Navigator {
  standalone?: boolean;
  getInstalledRelatedApps?: () => Promise<RelatedApp[]>;
}

interface PWAState {
  deferredPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
  isIOS: boolean;
  bannerDismissed: boolean;
  guideOpen: boolean;
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as NavigatorWithPWA;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    nav.standalone === true ||
    (typeof document !== 'undefined' && document.referrer.startsWith('android-app://'))
  );
}

function detectIOS(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  return /iphone|ipad|ipod/.test(ua);
}

let state: PWAState = {
  deferredPrompt: null,
  isInstalled: detectStandalone(),
  isIOS: detectIOS(),
  bannerDismissed: false,
  guideOpen: false,
};

const listeners = new Set<() => void>();
let initialized = false;

function emit() {
  listeners.forEach((fn) => fn());
}

function setState(patch: Partial<PWAState>) {
  state = { ...state, ...patch };
  emit();
}

function initPWAListeners() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  // Capture initial environment state
  setState({
    isInstalled: detectStandalone(),
    isIOS: detectIOS(),
  });

  // Listen for display-mode switches (e.g., after installing or launching standalone)
  const standaloneQuery = window.matchMedia('(display-mode: standalone)');
  const onDisplayModeChange = (e: MediaQueryListEvent) => {
    if (e.matches || detectStandalone()) {
      setState({ isInstalled: true, deferredPrompt: null, guideOpen: false });
    }
  };
  if (typeof standaloneQuery.addEventListener === 'function') {
    standaloneQuery.addEventListener('change', onDisplayModeChange);
  }

  // Capture beforeinstallprompt globally so early events (even during SplashScreen) aren't lost
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    setState({
      deferredPrompt: e as BeforeInstallPromptEvent,
      isInstalled: false,
    });
  });

  // Hide all install tabs/banners immediately when the user installs the app
  window.addEventListener('appinstalled', () => {
    setState({
      isInstalled: true,
      deferredPrompt: null,
      guideOpen: false,
    });
  });

  // Check if Chromium reports the PWA as already installed on this device
  const nav = window.navigator as NavigatorWithPWA;
  if (typeof nav.getInstalledRelatedApps === 'function') {
    nav
      .getInstalledRelatedApps()
      .then((apps) => {
        if (Array.isArray(apps) && apps.length > 0) {
          setState({ isInstalled: true, deferredPrompt: null, guideOpen: false });
        }
      })
      .catch(() => {
        // Ignore browser restrictions on getInstalledRelatedApps
      });
  }
}

// Initialize immediately on module load in the browser
if (typeof window !== 'undefined') {
  initPWAListeners();
}

export function usePWAInstall() {
  const [snapshot, setSnapshot] = useState<PWAState>(() => state);

  useEffect(() => {
    initPWAListeners();
    const sync = () => setSnapshot(state);
    listeners.add(sync);
    sync();
    return () => {
      listeners.delete(sync);
    };
  }, []);

  const install = async (): Promise<boolean> => {
    trackVisitor('install_click');
    if (state.isInstalled) return false;

    if (state.deferredPrompt) {
      const promptEvent = state.deferredPrompt;
      try {
        await promptEvent.prompt();
        trackVisitor('install_prompt');
        const { outcome } = await promptEvent.userChoice;
        trackVisitor(outcome === 'accepted' ? 'install_accepted' : 'install_dismissed');
        if (outcome === 'accepted') {
          setState({ isInstalled: true, deferredPrompt: null, guideOpen: false });
          return true;
        }
        return false;
      } catch {
        trackVisitor('install_manual_guide');
        setState({ guideOpen: true });
        return false;
      }
    }

    trackVisitor('install_manual_guide');
    // Fallback instructions for iOS Safari or browsers without an active install prompt
    setState({ guideOpen: true });
    return false;
  };

  const dismissBanner = () => setState({ bannerDismissed: true });
  const openGuide = () => setState({ guideOpen: true });
  const closeGuide = () => setState({ guideOpen: false });

  return {
    isInstallable: Boolean(snapshot.deferredPrompt),
    isInstalled: snapshot.isInstalled,
    isIOS: snapshot.isIOS,
    bannerDismissed: snapshot.bannerDismissed,
    guideOpen: snapshot.guideOpen,
    install,
    dismissBanner,
    openGuide,
    closeGuide,
  };
}

/** Desktop navigation bar tab — disappears automatically once installed. */
export const PWAInstallNavTab: React.FC = () => {
  const { isInstalled, install } = usePWAInstall();

  if (isInstalled) return null;

  return (
    <button
      type="button"
      onClick={install}
      className="cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#D8C7A3] hover:text-[#E5E5E5] bg-[#15171B] hover:bg-[#1D2026] border border-[#9B8050]/45 rounded-sm transition-colors"
    >
      <Download className="w-3.5 h-3.5 shrink-0" />
      <span className="hidden lg:inline">Install App</span>
      <span className="lg:hidden">Install</span>
    </button>
  );
};

/** Hamburger quick-menu item for mobile & desktop — disappears once installed. */
export const PWAInstallMenuItem: React.FC<{ onAction?: () => void }> = ({ onAction }) => {
  const { isInstalled, install } = usePWAInstall();

  if (isInstalled) return null;

  return (
    <button
      type="button"
      onClick={() => {
        onAction?.();
        void install();
      }}
      className="w-full text-left px-3 py-2.5 mb-2 text-sm font-medium text-[#E5E5E5] bg-[#8B0000]/25 hover:bg-[#8B0000]/40 border border-[#9B8050]/40 rounded flex items-center gap-2.5 cursor-pointer transition-colors"
    >
      <Download className="w-4 h-4 text-[#D8C7A3] shrink-0" />
      <span>Install App</span>
    </button>
  );
};

/** Slim top strip shown to website visitors until installed or dismissed for this session. */
export const PWAInstallBanner: React.FC = () => {
  const { isInstalled, bannerDismissed, install, dismissBanner } = usePWAInstall();

  if (isInstalled || bannerDismissed) return null;

  return (
    <div
      role="region"
      aria-label="Install ChestCo. After Dark app"
      className="w-full bg-[#121418] border-b border-[#9B8050]/25 px-3 sm:px-6 lg:px-8 py-2"
    >
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src={`${import.meta.env.BASE_URL}pwa-192x192.png`}
            alt=""
            aria-hidden="true"
            className="w-7 h-7 rounded-sm border border-[#9B8050]/35 bg-[#08090B] shrink-0"
          />
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#E5E5E5] truncate">
              Install ChestCo. After Dark
            </p>
            <p className="text-[11px] text-[#D8C7A3]/70 truncate hidden sm:block">
              Add to your home screen for fast app launch and offline archive access.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={install}
            className="min-h-[34px] px-3 py-1.5 text-xs font-medium bg-[#8B0000] hover:bg-[#B32632] text-[#E5E5E5] border border-[#B32632]/70 rounded-sm inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Install Now</span>
          </button>
          <button
            type="button"
            onClick={dismissBanner}
            aria-label="Dismiss install banner"
            className="min-w-[32px] min-h-[32px] flex items-center justify-center text-[#D8C7A3]/60 hover:text-[#E5E5E5] cursor-pointer rounded-sm transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

/** Profile card button — disappears once installed. */
export const PWAInstallButton: React.FC = () => {
  const { isInstalled, isIOS, install } = usePWAInstall();

  if (isInstalled) return null;

  return (
    <button
      type="button"
      onClick={install}
      className="min-h-[40px] px-4 py-2 text-xs font-medium bg-[#15171B] hover:bg-[#1D2026] text-[#D8C7A3] border border-[#9B8050]/40 rounded-sm flex items-center gap-2 cursor-pointer transition-colors"
    >
      <Download className="w-3.5 h-3.5" />
      {isIOS ? 'Install on iOS' : 'Install App'}
    </button>
  );
};

/** Shared install guide modal shown on iOS Safari or when a browser requires manual install. */
export const PWAInstallGuideModal: React.FC = () => {
  const { guideOpen, isIOS, isInstalled, closeGuide } = usePWAInstall();

  if (!guideOpen || isInstalled) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Install ChestCo. After Dark"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={closeGuide}
    >
      <div
        className="max-w-sm w-full bg-[#15171B] border border-[#9B8050]/45 rounded-md p-6 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src={`${import.meta.env.BASE_URL}pwa-192x192.png`}
              alt=""
              aria-hidden="true"
              className="w-11 h-11 rounded-md border border-[#9B8050]/35 bg-[#08090B] shrink-0"
            />
            <div>
              <h3 className="text-xl font-editorial text-[#D8C7A3] leading-tight">
                Install ChestCo. After Dark
              </h3>
              <p className="text-[11px] text-[#E5E5E5]/60">Quick access from your home screen</p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeGuide}
            aria-label="Close install instructions"
            className="text-[#D8C7A3]/65 hover:text-[#E5E5E5] cursor-pointer p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isIOS ? (
          <ol className="space-y-2.5 text-sm text-[#E5E5E5]/90 leading-relaxed list-decimal list-inside">
            <li>
              Tap the <strong className="text-[#D8C7A3] inline-flex items-center gap-1"><Share className="w-3.5 h-3.5 inline" /> Share</strong> button in Safari.
            </li>
            <li>
              Scroll down and tap <strong className="text-[#D8C7A3]">Add to Home Screen</strong>.
            </li>
            <li>
              Tap <strong className="text-[#D8C7A3]">Add</strong> in the top-right corner.
            </li>
          </ol>
        ) : (
          <div className="space-y-3 text-sm text-[#E5E5E5]/90 leading-relaxed">
            <p className="flex items-start gap-2.5">
              <Smartphone className="w-4 h-4 text-[#D8C7A3] shrink-0 mt-0.5" />
              <span>
                <strong className="text-[#D8C7A3]">On Android Chrome:</strong> open the browser menu (<strong>⋮</strong>) and tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
              </span>
            </p>
            <p className="flex items-start gap-2.5">
              <Download className="w-4 h-4 text-[#D8C7A3] shrink-0 mt-0.5" />
              <span>
                <strong className="text-[#D8C7A3]">On Desktop Chrome / Edge:</strong> click the <strong>Install</strong> icon at the right end of the address bar.
              </span>
            </p>
          </div>
        )}

        <p className="text-[11px] text-[#E5E5E5]/55 leading-relaxed">
          Once installed, this Install option disappears automatically inside the app.
        </p>

        <button
          type="button"
          onClick={closeGuide}
          className="w-full min-h-[44px] bg-[#8B0000] hover:bg-[#B32632] text-sm font-medium text-[#E5E5E5] rounded-sm cursor-pointer transition-colors"
        >
          Got It
        </button>
      </div>
    </div>
  );
};

export const OfflineIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [downloadedCount, setDownloadedCount] = useState(0);

  useEffect(() => {
    const syncCount = () => {
      try {
        const raw = window.localStorage.getItem('chestco_offline_downloads_v1');
        if (!raw) {
          setDownloadedCount(0);
          return;
        }
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        setDownloadedCount(parsed && typeof parsed === 'object' ? Object.keys(parsed).length : 0);
      } catch {
        setDownloadedCount(0);
      }
    };
    syncCount();
    const onOnline = () => setIsOnline(true);
    const onOffline = () => {
      setIsOnline(false);
      syncCount();
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('chestco-offline-changed', syncCount);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('chestco-offline-changed', syncCount);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 md:bottom-5 left-4 z-50 flex items-center gap-2 bg-[#15171B] border border-[#9B8050] px-3.5 py-2 text-xs text-[#D8C7A3] rounded-sm shadow-lg">
      <WifiOff className="w-3.5 h-3.5 text-[#B32632] shrink-0" />
      <span>
        Offline Mode — Archive dossiers available
        {downloadedCount > 0 ? ` · ${downloadedCount} media pack${downloadedCount === 1 ? '' : 's'} saved` : ''}
      </span>
    </div>
  );
};
