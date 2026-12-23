import type {DashboardCommunity,DashboardSection} from './lib/investigatorDashboard';
import type {AccountCollections} from './lib/investigatorProgression';
import { trackVisitor } from './lib/visitorIntelligence';
import { captureFirstCampaign, clearTouch } from './lib/campaignAttribution';
import { InviteContext, useInvite, registerProfile, recordActivity } from './lib/referrals';
import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Award,
  Clock,
  Compass,
  Eye,
  Flame,
  Gamepad2,
  Home as HomeIcon,
  Image as ImageIcon,
  Map as MapIcon,
  Monitor,
  Newspaper,
  Menu,
  Radar,
  Search,
  Send,
  Shield,
  Sparkles,
  User as UserIcon,
  Video,
  X,
  Zap,
} from 'lucide-react';
import type { InteractiveSection } from './components/InteractiveHub';
import type { QuickCommandAction } from './components/QuickSearchPalette';
import { fuzzyFilterCases } from './lib/fuzzySearch';
import { applyCaseDossierSeo, applyDefaultArchiveSeo } from './lib/seoMetadata';
import { useFieldSaver } from './lib/fieldSaver';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  ArchiveCategory,
  CaseFile,
  NavTab,
  SavedCaseEntry,
  SubView,
  TikTokVideoItem,
  UserProfileData,
} from './types';
import { catalog, type CaseCard } from './data/caseCatalog';
import { CHESTER_COUNTY_MUNICIPALITIES } from './data/municipalities';
import { ARCHIVE_CONSTANTS, INITIAL_TIKTOK_VIDEOS, NEWSPAPER_ARCHIVE } from './data/archiveMedia';
import {
  auth,
  db,
  formatAuthError,
  handleFirestoreError,
  isVerifiedAdminEmail,
  OperationType,
  signInWithGoogle,
  signOutUser,
  testConnection,
} from './lib/firebase';
import {
  isPushOptedOut,
  optInToPushAlerts,
  optOutOfPushAlerts,
  PUSH_PERMISSION_EVENT,
  recordPushInteraction,
  syncUserPushContactRecord,
} from './lib/pushNotifications';
import { AudioNarrationProvider } from './lib/narration';
import { DEFAULT_SITE_CONTROLS, subscribeSiteControls, type SiteControlsState } from './lib/siteControls';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CaseCoverPlate } from './components/CaseCoverPlate';
import { SplashScreen } from './components/SplashScreen';
import { MoonPhaseBadge } from './components/MoonPhaseBadge';
import { FloatingAmbienceButton, NightAmbienceProvider, useNightAmbience } from './components/NightAmbienceProvider';
import { AppUpdateProvider, AppUpdateNotice, AppUpdatePanel, AppRefreshMenuItem } from './components/AppUpdateControls';
import { AdminCockpitContext } from './components/CockpitGauges';
import {
  OfflineIndicator,
  PWAInstallBanner,
  PWAInstallGuideModal,
  PWAInstallMenuItem,
  PWAInstallNavTab,
} from './components/PWAControls';

const { cases: allCases, categories: CATEGORY_LIST } = catalog;
type CaseLink = Pick<CaseFile, 'id' | 'title' | 'caseNumber' | 'municipality'>;

// Keep search, artwork, counts and the featured case available immediately.
// Every full-record view shares one lazy module, precached for offline use.
const FullArchive = React.lazy(async () => {
  const { INITIAL_CASE_FILES } = await import('./data/caseFiles');
  return { default: ({ children }: { children: (files: CaseFile[]) => React.ReactElement }) =>
    children(INITIAL_CASE_FILES) };
});

// One shared Eastern-calendar date for all visitors, regardless of device time zone.
const easternCalendarDay = (timestamp: number): number => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(timestamp);
  const number = (type: string) => Number(parts.find(part => part.type === type)?.value);
  return Math.floor(Date.UTC(number('year'), number('month') - 1, number('day')) / 86400000);
};

// Deterministically shuffle each full archive cycle. Every case appears once per cycle,
// and the last case in a cycle cannot match the first case of the following cycle.
const dailyArchiveCase = (cases: CaseCard[], day: number): CaseCard | undefined => {
  if (!cases.length) return undefined;
  const ordered = [...cases].sort((a, b) => a.caseNumber.localeCompare(b.caseNumber));
  if (ordered.length === 1) return ordered[0];
  const size = ordered.length;
  const cycle = Math.floor(day / size);
  const offset = ((day % size) + size) % size;
  // Shuffle the archive once with a stable seed; shift the starting position
  // each cycle without risking a repeat across the cycle boundary.
  const indices = ordered.map((_, index) => index);
  let seed = (Math.imul(size ^ 0x6d2b79f5, 0x9e3779b1)) >>> 0;
  const random = () => {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
  for (let i = size - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  // Shift by size - 2 each cycle: unlike a one-position shift, this
  // guarantees the last case of one cycle differs from the next cycle's first.
  const cycleShift = size > 2 ? (((cycle * (size - 2)) % size) + size) % size : 0;
  return ordered[indices[(offset + cycleShift) % size]];
};

// Load community features only when their dedicated pages are opened.
const LiveChat = React.lazy(() => import('./components/LiveChat').then(m => ({ default: m.LiveChat })));
const ArchiveIntelligence = React.lazy(() => import('./components/ArchiveIntelligence').then(m => ({ default: m.ArchiveIntelligence })));
const CommunityHub = React.lazy(() => import('./components/CommunityHub').then(m => ({ default: m.CommunityHub })));

const ProfileCard = React.lazy(() =>
  import('./components/ProfileCard').then((m) => ({ default: m.ProfileCard }))
);
const InvestigatorFieldPass = React.lazy(() =>
  import('./components/InvestigatorFieldPass').then((m) => ({ default: m.InvestigatorFieldPass }))
);
const InvestigatorDashboard = React.lazy(() => import('./components/InvestigatorDashboard').then(m => ({default:m.InvestigatorDashboard})));
const InvestigatorProgression = React.lazy(() => import('./components/InvestigatorProgression').then(m => ({default:m.InvestigatorProgression})));
const InvestigatorWorkspace = React.lazy(() => import('./components/InvestigatorWorkspace').then(m => ({default:m.InvestigatorWorkspace})));
const NotificationCenter = React.lazy(() => import('./components/NotificationCenter').then(m => ({default:m.NotificationCenter})));
const MessagingCenter = React.lazy(() => import('./components/MessagingCenter').then(m => ({ default: m.MessagingCenter })));
const InteractiveMap = React.lazy(() =>
  import('./components/InteractiveMap').then((m) => ({ default: m.InteractiveMap }))
);
const CaseFileDetail = React.lazy(() =>
  import('./components/CaseFileDetail').then((m) => ({ default: m.CaseFileDetail }))
);
const ArchivistPanel = React.lazy(() =>
  import('./components/ArchivistPanel').then((m) => ({ default: m.ArchivistPanel }))
);
const SubmitSightingView = React.lazy(() =>
  import('./components/SubmitSightingView').then((m) => ({ default: m.SubmitSightingView }))
);
const NewspaperArchiveView = React.lazy(() =>
  import('./components/NewspaperArchiveView').then((m) => ({ default: m.NewspaperArchiveView }))
);
const PhotoGalleryView = React.lazy(() =>
  import('./components/PhotoGalleryView').then((m) => ({ default: m.PhotoGalleryView }))
);
const AdminDashboard = React.lazy(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const TikTokPage = React.lazy(() =>
  import('./components/TikTokPage').then((m) => ({ default: m.TikTokPage }))
);
const OfflineManagerPanel = React.lazy(() =>
  import('./components/OfflineManagerPanel').then((m) => ({ default: m.OfflineManagerPanel }))
);
const ContinueActivityStrip = React.lazy(() =>
  import('./components/ContinueActivityStrip').then((m) => ({ default: m.ContinueActivityStrip }))
);
const InteractiveHub = React.lazy(() =>
  import('./components/InteractiveHub').then((m) => ({ default: m.InteractiveHub }))
);
const ArchiveTimelineView = React.lazy(() =>
  import('./components/ArchiveTimelineView').then((m) => ({ default: m.ArchiveTimelineView }))
);
const PushDeliveryBridge = React.lazy(() =>
  import('./components/PushDeliveryBridge').then((m) => ({ default: m.PushDeliveryBridge }))
);
const QuickSearchPalette = React.lazy(() =>
  import('./components/QuickSearchPalette').then((m) => ({ default: m.QuickSearchPalette }))
);
const RedLightFieldTorch = React.lazy(() =>
  import('./components/RedLightFieldTorch').then((m) => ({ default: m.RedLightFieldTorch }))
);

function ViewFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading archive view"
      className="py-8 space-y-6 max-w-5xl mx-auto"
    >
      <div className="space-y-3 border-b border-[#9B8050]/20 pb-5">
        <div className="h-3 w-44 rounded-sm archive-skeleton" />
        <div className="h-9 w-72 sm:w-96 rounded-sm archive-skeleton" />
        <div className="h-4 w-full max-w-xl rounded-sm archive-skeleton" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="h-44 rounded-sm archive-skeleton border border-white/5" />
        <div className="h-44 rounded-sm archive-skeleton border border-white/5" />
        <div className="h-44 rounded-sm archive-skeleton border border-white/5 hidden md:block" />
      </div>
      <p className="text-center text-[11px] font-mono text-[#D8C7A3]/80 uppercase tracking-widest">
        Loading archive dossier...
      </p>
    </div>
  );
}

// Keep the current view across a same-tab browser/PWA refresh without creating
// permanent tracking identifiers or changing the site's public URL.
const VIEW_SESSION_KEY = 'chestco-current-view-v1';
type SavedView = { tab: NavTab; subView: SubView; caseId?: string };
const RESTORABLE_TABS: NavTab[] = ['home', 'archive', 'map', 'submit', 'profile'];
const RESTORABLE_VIEWS: SubView[] = [
  null, 'case-detail', 'newspapers', 'gallery', 'archivist', 'admin', 'tiktok', 'municipalities', 'community', 'interactive', 'timeline',
];

function restoreCurrentView(): SavedView | null {
  try {
    const raw = window.sessionStorage.getItem(VIEW_SESSION_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const view = parsed as Partial<SavedView>;
    if (!RESTORABLE_TABS.includes(view.tab as NavTab)) return null;
    if (!RESTORABLE_VIEWS.includes(view.subView ?? null)) return null;
    if (view.subView === 'case-detail' &&
        !allCases.some((c) => c.id === view.caseId)) return null;
    return {
      tab: view.tab as NavTab,
      subView: view.subView ?? null,
      caseId: view.subView === 'case-detail' ? view.caseId : undefined,
    };
  } catch {
    return null; // Private browsing/storage restrictions must never break navigation.
  }
}

function AppInner() {
  useEffect(() => { captureFirstCampaign(); }, []);
  const [restoredView] = useState(restoreCurrentView);
  const [initialPushRoute] = useState<{ open: boolean; campaignId: string | null }>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('openNotifications') === '1') {
        const cid = params.get('campaignId');
        return { open: true, campaignId: cid && /^[a-zA-Z0-9_-]{1,64}$/.test(cid) ? cid : null };
      }
    } catch {
      // ignore URL parsing errors
    }
    return { open: false, campaignId: null };
  });
  const initialScreenSaver = useMemo(() => {
    try {
      return new URLSearchParams(window.location.search).get('screensaver') === '1';
    } catch {
      return false;
    }
  }, []);
  const [screenSaverMode, setScreenSaverMode] = useState<boolean>(initialScreenSaver);
  const [showSplash, setShowSplash] = useState(
    () => initialScreenSaver || (!initialPushRoute.open && !restoredView && window.location.hash !== '#archive-home')
  );
  useEffect(() => {
    if (!initialScreenSaver) return;
    try {
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('screensaver');
      window.history.replaceState({}, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
    } catch {
      // ignore history errors
    }
  }, [initialScreenSaver]);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [nightVision, setNightVision] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('chestco_night_vision_v1') === '1';
    } catch {
      return false;
    }
  });
  const [pushOptedOut, setPushOptedOut] = useState<boolean>(() => isPushOptedOut());
  const [siteControls, setSiteControls] = useState<SiteControlsState>(DEFAULT_SITE_CONTROLS);

  useEffect(() => {
    const unsub = subscribeSiteControls(setSiteControls);
    return () => unsub();
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('night-vision-mode', nightVision);
    try {
      window.localStorage.setItem('chestco_night_vision_v1', nightVision ? '1' : '0');
    } catch {
      // Ignore storage failures
    }
  }, [nightVision]);

  useEffect(() => {
    const syncNightVision = (ev: StorageEvent) => {
      if (ev.key === 'chestco_night_vision_v1') {
        setNightVision(ev.newValue === '1');
      }
    };
    window.addEventListener('storage', syncNightVision);
    return () => window.removeEventListener('storage', syncNightVision);
  }, []);

  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  useEffect(() => {
    if (!quickMenuOpen) return;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';

    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setQuickMenuOpen(false);
    };

    const preventBgTouchMove = (event: TouchEvent) => {
      const target = event.target as HTMLElement | null;
      const menu = target?.closest('#archive-quick-menu') as HTMLElement | null;
      if (!menu) {
        event.preventDefault();
        return;
      }
      if (menu.scrollHeight <= menu.clientHeight) {
        event.preventDefault();
      }
    };

    const preventBgWheel = (event: WheelEvent) => {
      const target = event.target as HTMLElement | null;
      const menu = target?.closest('#archive-quick-menu') as HTMLElement | null;
      if (!menu) {
        event.preventDefault();
        return;
      }
      const atTop = menu.scrollTop <= 0 && event.deltaY < 0;
      const atBottom =
        menu.scrollTop + menu.clientHeight >= menu.scrollHeight - 1 && event.deltaY > 0;
      if (atTop || atBottom || menu.scrollHeight <= menu.clientHeight) {
        event.preventDefault();
      }
    };

    window.addEventListener('keydown', close);
    document.addEventListener('touchmove', preventBgTouchMove, { passive: false });
    document.addEventListener('wheel', preventBgWheel, { passive: false });

    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      window.removeEventListener('keydown', close);
      document.removeEventListener('touchmove', preventBgTouchMove);
      document.removeEventListener('wheel', preventBgWheel);
    };
  }, [quickMenuOpen]);
  const [workspaceCaseId,setWorkspaceCaseId]=useState<string|undefined>();
  const [activeTab, setActiveTab] = useState<NavTab>(restoredView?.tab ?? 'home');
  const [subView, setSubView] = useState<SubView>(restoredView?.subView ?? null);
  const [interactiveSection, setInteractiveSection] = useState<InteractiveSection>('games');
  const [selectedCase, setSelectedCase] = useState<CaseLink | null>(
    () => restoredView?.subView === 'case-detail'
      ? allCases.find((c) => c.id === restoredView.caseId) ?? null
      : null
  );

  useEffect(() => {
    // Only remember a location after the visitor has entered the archive.
    // Refreshing a restored view must not replay the introduction.
    if (showSplash) return;
    try {
      window.sessionStorage.setItem(VIEW_SESSION_KEY, JSON.stringify({
        tab: activeTab,
        subView,
        caseId: subView === 'case-detail' ? selectedCase?.id : undefined,
      } satisfies SavedView));
    } catch {
      // Navigation remains functional if session storage is unavailable.
    }
  }, [showSplash, activeTab, subView, selectedCase]);

  // Global search & archive filters
  const [searchQuery, setSearchQuery] = useState('');
  const [archiveCategory, setArchiveCategory] = useState<'All' | ArchiveCategory>('All');
  const [archiveMunicipality, setArchiveMunicipality] = useState<string>('All');
  const [searchOpen, setSearchOpen] = useState(false);
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [redTorchOpen, setRedTorchOpen] = useState(false);
  const fieldSaver = useFieldSaver();

  // Global keyboard shortcut: '/' or Cmd/Ctrl+K opens instant fuzzy Quick Search Palette
  useEffect(() => {
    if (showSplash) return;
    const onGlobalKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setQuickMenuOpen(false);
        setQuickSearchOpen((v) => !v);
        return;
      }
      if (event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        const target = event.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase();
        if (
          tag === 'input' ||
          tag === 'textarea' ||
          tag === 'select' ||
          target?.isContentEditable
        ) {
          return;
        }
        event.preventDefault();
        setQuickMenuOpen(false);
        setQuickSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [showSplash]);

  // Dynamic per-case SEO meta tags & Schema.org JSON-LD (Article + LandmarksOrHistoricalBuildings)
  useEffect(() => {
    if (subView === 'case-detail' && selectedCase) {
      const fullCard = allCases.find((c) => c.id === selectedCase.id);
      if (fullCard) {
        applyCaseDossierSeo(fullCard);
        return;
      }
    }
    applyDefaultArchiveSeo();
  }, [subView, selectedCase]);

  // Keep the search overlay dismissible from a hardware keyboard and restore
  // normal page interaction when the visitor closes it.
  useEffect(() => {
    if (!searchOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSearchOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [searchOpen]);

  const { reportCurrentView } = useNightAmbience();
  useEffect(() => {
    reportCurrentView(showSplash ? 'splash' : subView || activeTab);
  }, [showSplash, subView, activeTab, reportCurrentView]);

  useEffect(() => {
    if (subView === 'admin') { trackVisitor('pause'); return; }
    trackVisitor('resume');
    trackVisitor('page_view', subView || activeTab);
    if (subView === 'case-detail' && selectedCase) trackVisitor('dossier_view', selectedCase.caseNumber);
  }, [subView, activeTab, selectedCase]);

  // Auth & Firestore state
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [user, setUser] = useState<User | null>(null);
  const [syncedProfile,setSyncedProfile]=useState('');
  const invite=useInvite(user?.uid===syncedProfile?syncedProfile:'');
  const [notificationOpen,setNotificationOpen]=useState(() => initialPushRoute.open);
  const [highlightedPushId,setHighlightedPushId]=useState<string | null>(() => initialPushRoute.campaignId);
  useEffect(() => {
    if (!initialPushRoute.open) return;
    if (initialPushRoute.campaignId) {
      void recordPushInteraction(initialPushRoute.campaignId, {
        delivered: true,
        nativePushShown: true,
        clicked: true,
      });
    }
    try {
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('openNotifications');
      cleanUrl.searchParams.delete('campaignId');
      window.history.replaceState({}, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
    } catch {
      // ignore history errors
    }
  }, [initialPushRoute]);
  const openNotificationCenterFromPush = React.useCallback((campaignId?: string) => {
    setQuickMenuOpen(false);
    setShowSplash(false);
    setHighlightedPushId(campaignId || null);
    setNotificationOpen(true);
  }, []);
  const [dashboardCommunity,setDashboardCommunity]=useState<DashboardCommunity|null>(null);
  const dashboardScope=dashboardCommunity?.uid===user?.uid?dashboardCommunity:null;
  const [dashboardRequest,setDashboardRequest]=useState(0);
  const [sectionRequests,setSectionRequests]=useState({messaging:0,progression:0,workspace:0,saved:0});
  const [profileRecord, setProfileRecord] = useState<{uid:string|null;data:UserProfileData}>(() => {
    try {
      const raw = window.localStorage.getItem('chestco_user_profile');
      return {uid:null,data:raw ? (JSON.parse(raw) as UserProfileData) : {}};
    } catch {
      return {uid:null,data:{}};
    }
  });
  const userProfile=profileRecord.uid===(user?.uid??null)?profileRecord.data:{};
  useEffect(() => {
    if(!user?.emailVerified||user.isAnonymous||subView==='admin')return;
    const resume=()=>{if(document.visibilityState==='visible')recordActivity(user.uid,Boolean(userProfile.username));};
    document.addEventListener('visibilitychange',resume);
    window.addEventListener('focus',resume);
    return ()=>{document.removeEventListener('visibilitychange',resume);window.removeEventListener('focus',resume);};
  },[user,userProfile.username,subView]);

  useEffect(() => {
    const syncOpt = (ev?: Event) => {
      const optedOutNow = isPushOptedOut();
      setPushOptedOut(optedOutNow);
      const detail = (ev as CustomEvent<{ optedOut?: boolean }> | undefined)?.detail;
      if (
        optedOutNow &&
        detail?.optedOut === true &&
        user &&
        user.emailVerified &&
        userProfile.notificationsEnrolled
      ) {
        const nextProfile: UserProfileData = { ...userProfile, notificationsEnrolled: false };
        persistLocalProfile(nextProfile, user.uid);
        setProfileRecord({ uid: user.uid, data: nextProfile });
        void updateDoc(doc(db, 'users', user.uid), {
          notificationsEnrolled: false,
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
        void syncUserPushContactRecord(user, nextProfile).catch(() => undefined);
      }
    };
    window.addEventListener(PUSH_PERMISSION_EVENT, syncOpt);
    window.addEventListener('storage', syncOpt);
    return () => {
      window.removeEventListener(PUSH_PERMISSION_EVENT, syncOpt);
      window.removeEventListener('storage', syncOpt);
    };
  }, [user, userProfile]);
  const [collections, setCollections] = useState<AccountCollections|null>(null);
  const collectionScope = collections?.uid === user?.uid ? collections : null;
  const savedCases = collectionScope?.saved ?? [];
  
  const [tiktokVideos, setTiktokVideos] = useState<TikTokVideoItem[]>(INITIAL_TIKTOK_VIDEOS);
  const [toast, setToast] = useState<string>('');
  const toastTimerRef = useRef<number | null>(null);

  const isAdmin = isVerifiedAdminEmail(user?.email, user?.emailVerified);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast('');
      toastTimerRef.current = null;
    }, 2600);
  };

  const persistLocalProfile = (data: UserProfileData, uid?: string) => {
    try {
      const key = uid ? `chestco_user_profile_${uid}` : 'chestco_user_profile';
      window.localStorage.setItem(key, JSON.stringify(data));
    } catch {
      // Ignore storage quota/denial errors
    }
  };

  const handleSaveProfile = async (next: UserProfileData) => {
    const sanitized: UserProfileData = {
      displayName: (next.displayName || '').trim().slice(0, 120),
      username: (next.username || '').trim().replace(/^@+/, '').slice(0, 32),
      avatarUrl: (next.avatarUrl || '').slice(0, 40000),
      contactEmail: (next.contactEmail || '').trim().slice(0, 254),
      phoneNumber: (next.phoneNumber || '').trim().slice(0, 24),
      notificationsEnrolled: Boolean(next.notificationsEnrolled),
    };
    const wasEnrolled = Boolean(userProfile.notificationsEnrolled);

    if (user && user.emailVerified) {
      try {
        const ref = doc(db, 'users', user.uid);
        const snap = await getDoc(ref);
        if (snap.exists()) {
          await updateDoc(ref, {
            displayName: sanitized.displayName || user.displayName || 'Researcher',
            username: sanitized.username || '',
            avatarUrl: sanitized.avatarUrl || '',
            contactEmail: sanitized.contactEmail || '',
            phoneNumber: sanitized.phoneNumber || '',
            notificationsEnrolled: sanitized.notificationsEnrolled,
            updatedAt: serverTimestamp(),
          });
        } else {
          await registerProfile(user, {
            uid: user.uid,
            email: (user.email || '').slice(0, 254),
            displayName: sanitized.displayName || user.displayName || 'Researcher',
            username: sanitized.username || '',
            avatarUrl: sanitized.avatarUrl || '',
            contactEmail: sanitized.contactEmail || '',
            phoneNumber: sanitized.phoneNumber || '',
            notificationsEnrolled: sanitized.notificationsEnrolled,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        // Strictly sync /pushContacts/{uid} ONLY when enrolled; delete immediately when not enrolled
        await syncUserPushContactRecord(user, sanitized);
        if (sanitized.notificationsEnrolled && isPushOptedOut()) {
          void optInToPushAlerts();
        } else if (!sanitized.notificationsEnrolled && wasEnrolled) {
          void optOutOfPushAlerts();
        }
        if(auth.currentUser?.uid===user.uid)setSyncedProfile(user.uid);
        recordActivity(user.uid,Boolean(sanitized.username));
        persistLocalProfile(sanitized, user.uid);
        if(auth.currentUser?.uid===user.uid){
          setProfileRecord({uid:user.uid,data:sanitized});
          showToast(
            sanitized.notificationsEnrolled
              ? 'Profile saved & enrolled in notification contacts.'
              : wasEnrolled
                ? 'Profile saved & removed from push contacts list.'
                : 'Profile saved to your account.',
          );
        }
      } catch (err) {
        console.error('Profile save failed:', err);
        persistLocalProfile(sanitized, user.uid);
        if(auth.currentUser?.uid===user.uid)setProfileRecord({uid:user.uid,data:sanitized});
        throw new Error('Could not sync profile to the cloud right now. Changes were saved on this device.');
      }
    } else {
      persistLocalProfile(sanitized);
      if(!auth.currentUser)setProfileRecord({uid:null,data:sanitized});
      showToast(
        sanitized.notificationsEnrolled
          ? 'Saved locally. Sign in with Google to enroll your contact info in notifications.'
          : 'Profile saved on this device.',
      );
    }
  };

  // Defer non-critical Firestore connectivity & TikTok load slightly so initial paint is instant
  useEffect(() => {
    const t = window.setTimeout(() => {
      testConnection();
      void loadTikToks();
    }, 180);
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setSyncedProfile('');
      setAuthReady(true);
      setDashboardCommunity(null);setDashboardRequest(0);setSectionRequests({messaging:0,progression:0,workspace:0,saved:0});
      setProfileRecord({uid:nextUser?.uid??null,data:{}});
      if (nextUser && nextUser.emailVerified) {
        try {
          const cached = window.localStorage.getItem(`chestco_user_profile_${nextUser.uid}`);
          if (cached) {
            if(auth.currentUser?.uid===nextUser.uid)setProfileRecord({uid:nextUser.uid,data:JSON.parse(cached) as UserProfileData});
          }
        } catch {
          // Ignore cache read error
        }

        try {
          const userRef = doc(db, 'users', nextUser.uid);
          const snap = await getDoc(userRef);
          if (snap.exists()) {
            const data = snap.data() as UserProfileData;
            const loaded: UserProfileData = {
              displayName: data.displayName || nextUser.displayName || 'Researcher',
              username: data.username || '',
              avatarUrl: data.avatarUrl || '',
              contactEmail: data.contactEmail || '',
              phoneNumber: data.phoneNumber || '',
              notificationsEnrolled: Boolean(data.notificationsEnrolled),
            };
            if(auth.currentUser?.uid===nextUser.uid){setProfileRecord({uid:nextUser.uid,data:loaded});persistLocalProfile(loaded, nextUser.uid);}
            if(auth.currentUser?.uid===nextUser.uid){setSyncedProfile(nextUser.uid);clearTouch();recordActivity(nextUser.uid,Boolean(loaded.username));}
          } else {
            // Seed initial profile doc once (carrying over any guest username/avatar if created first)
            let guest: UserProfileData = {};
            try {
              const rawGuest = window.localStorage.getItem('chestco_user_profile');
              guest = rawGuest ? (JSON.parse(rawGuest) as UserProfileData) : {};
            } catch {
              guest = {};
            }
            const seeded: UserProfileData = {
              displayName: (guest.displayName || nextUser.displayName || 'Researcher').slice(0, 120),
              username: (guest.username || '').slice(0, 32),
              avatarUrl: (guest.avatarUrl || '').slice(0, 40000),
              contactEmail: (guest.contactEmail || '').slice(0, 254),
              phoneNumber: (guest.phoneNumber || '').slice(0, 24),
              notificationsEnrolled: Boolean(guest.notificationsEnrolled),
            };
            await registerProfile(nextUser, {
              uid: nextUser.uid,
              email: (nextUser.email || '').slice(0, 254),
              displayName: seeded.displayName,
              username: seeded.username,
              avatarUrl: seeded.avatarUrl,
              contactEmail: seeded.contactEmail,
              phoneNumber: seeded.phoneNumber,
              notificationsEnrolled: seeded.notificationsEnrolled,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            if (seeded.notificationsEnrolled) {
              void syncUserPushContactRecord(nextUser, seeded);
            }
            if(auth.currentUser?.uid===nextUser.uid){setProfileRecord({uid:nextUser.uid,data:seeded});persistLocalProfile(seeded, nextUser.uid);}
            if(auth.currentUser?.uid===nextUser.uid)setSyncedProfile(nextUser.uid);
            recordActivity(nextUser.uid,Boolean(seeded.username));
          }
        } catch {
          // Non-blocking profile load failure
        }
      } else if (!nextUser) {
        try {
          const raw = window.localStorage.getItem('chestco_user_profile');
          if(!auth.currentUser)setProfileRecord({uid:null,data:raw ? (JSON.parse(raw) as UserProfileData) : {}});
        } catch {
          if(!auth.currentUser)setProfileRecord({uid:null,data:{}});
        }
      }
    });
    return () => {
      window.clearTimeout(t);
      unsub();
    };
  }, []);

  // Load user-saved cases & history + public TikTok links
  const loadUserCollections = async (uid: string) => {
    try {
      const [savedSnap, histSnap] = await Promise.all([
        getDocs(collection(db, 'users', uid, 'savedCases')),
        getDocs(collection(db, 'users', uid, 'history')),
      ]);
      if (auth.currentUser?.uid === uid) setCollections({uid,saved:savedSnap.docs.map((d) => d.data() as SavedCaseEntry),history:histSnap.docs.map((d) => d.data() as SavedCaseEntry),cached:savedSnap.metadata.fromCache||histSnap.metadata.fromCache});
    } catch {
      if (auth.currentUser?.uid === uid) setCollections(null);
    }
  };

  const loadTikToks = async () => {
    try {
      const snap = await getDocs(collection(db, 'tiktokVideos'));
      if (!snap.empty) {
        const remote = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<TikTokVideoItem, 'id'>),
        }));
        setTiktokVideos([...remote, ...INITIAL_TIKTOK_VIDEOS]);
      }
    } catch {
      // Keep bundled official links if rules/offline block fetch
    }
  };

  useEffect(() => {
    if (authReady && user) {
      loadUserCollections(user.uid);
    } else {
      setCollections(null);
    }
  }, [authReady, user]);

  // Live statistics computed strictly from real published archive data
  const stats = useMemo(() => {
    const representedMunicipalities = new Set(allCases.map((c) => c.municipality));
    const totalSources = allCases.reduce((acc, c) => acc + c.sourceCount, 0);
    const totalMediaRecords = allCases.reduce((acc, c) => acc + c.mediaCount, 0);
    const totalReports = allCases.reduce((acc, c) => acc + c.activityCount, 0);
    return {
      publishedCases: allCases.length,
      municipalitiesRepresented: representedMunicipalities.size,
      totalMunicipalities: CHESTER_COUNTY_MUNICIPALITIES.length,
      totalSources,
      totalMediaRecords,
      totalReports,
      pendingQueue: catalog.pendingQueue,
    };
  }, [allCases]);

  useEffect(() => {
    if (!searchQuery.trim() || subView === 'admin') return;
    const timeout = window.setTimeout(() => {
      trackVisitor('search');
      const term = searchQuery.trim().toLowerCase();
      const matches = allCases.some(c =>
        [c.title, c.caseNumber, c.municipality, c.category, c.summary]
          .some(field => field.toLowerCase().includes(term))
      );
      trackVisitor(matches ? 'search_has_results' : 'search_no_results');
    }, 800);
    return () => window.clearTimeout(timeout);
  }, [searchQuery, subView, allCases]);

  const featuredCase = allCases.find((c) => c.featured) || allCases[0];
  const [dailyClock, setDailyClock] = useState(() => Date.now());
  useEffect(() => {
    const refreshDay = () => setDailyClock(Date.now());
    // The clock runs while the app is visible; foreground/wake events immediately
    // catch up after mobile browsers suspend background timers overnight.
    const timer = window.setInterval(refreshDay, 30000);
    document.addEventListener('visibilitychange', refreshDay);
    window.addEventListener('focus', refreshDay);
    window.addEventListener('pageshow', refreshDay);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshDay);
      window.removeEventListener('focus', refreshDay);
      window.removeEventListener('pageshow', refreshDay);
    };
  }, []);
  const dailyIndex = easternCalendarDay(dailyClock);
  const dailyCase = useMemo(() => dailyArchiveCase(allCases, dailyIndex), [allCases, dailyIndex]);

  // Idle background prefetch of the 3 most-visited lazy views + Daily Featured Case cover
  useEffect(() => {
    if (showSplash || fieldSaver.active) return;
    const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
    if (nav.connection?.saveData) return;

    const warm = () => {
      void import('./components/CaseFileDetail');
      void import('./components/InteractiveMap');
      void import('./components/InteractiveHub');
      if (dailyCase?.coverImage) {
        const img = new Image();
        img.decoding = 'async';
        img.src = dailyCase.coverImage;
      }
    };

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === 'function') {
      const idleId = win.requestIdleCallback(warm, { timeout: 3500 });
      return () => win.cancelIdleCallback?.(idleId);
    }
    const timer = window.setTimeout(warm, 2200);
    return () => window.clearTimeout(timer);
  }, [showSplash, dailyCase?.coverImage, fieldSaver.active]);

  const filteredCases = useMemo(() => {
    const scoped = allCases.filter((c) => {
      if (archiveCategory !== 'All' && c.category !== archiveCategory) return false;
      if (archiveMunicipality !== 'All' && c.municipality !== archiveMunicipality) return false;
      return true;
    });
    if (!searchQuery.trim()) return scoped;
    return fuzzyFilterCases(scoped, searchQuery).map((hit) => hit.caseItem);
  }, [allCases, archiveCategory, archiveMunicipality, searchQuery]);

  const navigateTab = (tab: NavTab) => {
    setWorkspaceCaseId(undefined);
    setActiveTab(tab);
    setSubView(null);
    setSelectedCase(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openSubView = (view: SubView) => {
    setSubView(view);
    setSelectedCase(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openInteractive = (section: InteractiveSection = 'games') => {
    setInteractiveSection(section);
    setQuickMenuOpen(false);
    openSubView('interactive');
  };

  const openCaseFile = async (cf: CaseLink) => {
    if (searchQuery.trim()) trackVisitor('search_result_open', cf.caseNumber);
    setSelectedCase(cf);
    setSubView('case-detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (user && user.emailVerified) {
      try {
        await setDoc(doc(db, 'users', user.uid, 'history', cf.id), {
          caseId: cf.id,
          caseNumber: cf.caseNumber,
          title: cf.title.slice(0, 200),
          municipality: cf.municipality.slice(0, 120),
          collectionName: 'Recently Viewed',
          userId: user.uid,
          createdAt: serverTimestamp(),
        });
        recordActivity(user.uid,Boolean(userProfile.username),true);
        await loadUserCollections(user.uid);
      } catch {
        // Non-blocking reading history update
      }
    }
  };

  const handleToggleSave = async (cf: CaseFile) => {
    if (!user) {
      handleSignIn();
      return;
    }
    const existing = savedCases.find((s) => s.caseId === cf.id);
    try {
      const ref = doc(db, 'users', user.uid, 'savedCases', cf.id);
      if (existing) {
        await deleteDoc(ref);
        showToast('Removed from saved collection.');
      } else {
        await setDoc(ref, {
          caseId: cf.id,
          caseNumber: cf.caseNumber,
          title: cf.title.slice(0, 200),
          municipality: cf.municipality.slice(0, 120),
          collectionName: 'Research Bookmarks',
          userId: user.uid,
          createdAt: serverTimestamp(),
        });
        recordActivity(user.uid,Boolean(userProfile.username),true);
        trackVisitor('eng_case_bookmark');
        showToast(`Saved ${cf.caseNumber} to your collection.`);
      }
      await loadUserCollections(user.uid);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}/savedCases/${cf.id}`);
    }
  };

  const openDashboardSection = (section:DashboardSection) => {
    setSectionRequests(previous=>({...previous,[section]:previous[section]+1}));
    const target=document.getElementById('profile-'+section);
    target?.focus({preventScroll:true});
    target?.scrollIntoView({behavior:reducedMotion?'auto':'smooth',block:'start'});
  };
  const handleSignIn = async () => {
    setAuthError('');
    setAuthLoading(true);
    try {
      await signInWithGoogle();
      setAuthError('');
      showToast('Signed in to ChestCo. After Dark.');
    } catch (error) {
      console.error('Sign-in failed:', error);
      const message = formatAuthError(error);
      setAuthError(message);
      showToast(message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    setAuthError('');
    await signOutUser();
    showToast('Signed out.');
  };

  // Search overlay quick results (typo-tolerant fuzzy matching)
  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return fuzzyFilterCases(allCases, searchQuery)
      .slice(0, 8)
      .map((hit) => hit.caseItem);
  }, [allCases, searchQuery]);

  const handleQuickCommand = (action: QuickCommandAction) => {
    setQuickMenuOpen(false);
    if (action === 'radar') openInteractive('radar');
    else if (action === 'passport') openInteractive('passport');
    else if (action === 'web') openInteractive('web');
    else if (action === 'torch') setRedTorchOpen(true);
    else if (action === 'map') navigateTab('map');
    else if (action === 'timeline') openSubView('timeline');
  };

  const { ambienceOn, audioUnlocked, setAmbienceOn } = useNightAmbience();

  const openScreenSaverMode = () => {
    setQuickMenuOpen(false);
    setSearchOpen(false);
    setQuickSearchOpen(false);
    setRedTorchOpen(false);
    setNotificationOpen(false);
    if (ambienceOn && !audioUnlocked) {
      setAmbienceOn(true);
    }
    setScreenSaverMode(true);
    setShowSplash(true);
  };

  if (showSplash) {
    return (
      <div className={reducedMotion ? 'reduced-motion' : ''}>
        <SplashScreen
          onEnter={() => {
            setScreenSaverMode(false);
            setShowSplash(false);
          }}
          reducedMotion={reducedMotion}
          onToggleReducedMotion={() => setReducedMotion((v) => !v)}
          nightVision={nightVision}
          onToggleNightVision={() => setNightVision((v) => !v)}
          screenSaverMode={screenSaverMode}
          caseCount={allCases.length}
        />
        <Suspense fallback={null}>
          <PushDeliveryBridge onOpenNotificationCenter={openNotificationCenterFromPush} />
        </Suspense>
        <FloatingAmbienceButton onSplash reducedMotion={reducedMotion} />
        {nightVision && <div className="night-vision-veil" aria-hidden="true" />}
      </div>
    );
  }

  return (
    <InviteContext.Provider value={invite}>
    <div className={`min-h-screen bg-[#08090B] text-[#E5E5E5] flex flex-col pt-[calc(56px+var(--header-top-pad))] ${reducedMotion ? 'reduced-motion' : ''}`}>
      {nightVision && <div className="night-vision-veil" aria-hidden="true" />}
      {/* Persistent Top Header (matches Featured Case File mist backdrop; extra top headroom in iOS installed PWA) */}
      <header className={`fixed top-0 left-0 right-0 pt-header-safe bg-[#15171B] border-b border-[#9B8050]/25 ${quickMenuOpen ? 'z-[65]' : 'z-30'}`}>
        <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
          <img
            src={ARCHIVE_CONSTANTS.heroMistBg}
            alt=""
            className="w-full h-full object-cover object-center opacity-55"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#08090B] via-[#08090B]/70 to-[#08090B]/35" />
        </div>
        <div className="relative z-10 h-[56px] pl-[max(0.75rem,env(safe-area-inset-left,0px))] pr-[max(0.75rem,env(safe-area-inset-right,0px))] sm:pl-[max(1.5rem,env(safe-area-inset-left,0px))] sm:pr-[max(1.5rem,env(safe-area-inset-right,0px))] lg:px-8 flex items-center justify-between gap-2 sm:gap-6">
        {/* Zone 1: Quick navigation and brand */}
        <div className="flex items-center gap-1 sm:gap-2 min-w-0">
          <button type="button" aria-label={quickMenuOpen ? 'Close archive menu' : 'Open archive menu'} aria-expanded={quickMenuOpen} aria-controls="archive-quick-menu" onClick={() => setQuickMenuOpen(v => !v)} className="shrink-0 w-11 h-11 flex items-center justify-center text-[#D8C7A3] hover:text-white cursor-pointer">
            {quickMenuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
          {quickMenuOpen && <>
            <button type="button" aria-label="Dismiss archive menu" onClick={() => setQuickMenuOpen(false)} className="fixed inset-0 top-[calc(56px+var(--header-top-pad))] bg-black/60 z-[64] touch-none overscroll-none" />
            <nav id="archive-quick-menu" aria-label="Explore archive" className="absolute top-full left-[max(0.5rem,env(safe-area-inset-left,0px))] sm:left-4 z-[66] w-[min(320px,calc(100vw-16px))] max-h-[calc(100dvh-132px-var(--header-top-pad)-env(safe-area-inset-bottom,0px))] md:max-h-[calc(100dvh-76px-var(--header-top-pad))] overflow-y-auto overscroll-contain touch-pan-y ios-scroll bg-[#08090B] border border-[#9B8050]/50 rounded-b-lg shadow-xl p-3 pb-5">
              <p className="px-3 py-2 text-xs uppercase tracking-widest text-[#D8C7A3]">Explore ChestCo. After Dark</p>
              <AppRefreshMenuItem />
              <button
                type="button"
                onClick={() => {
                  setQuickMenuOpen(false);
                  setQuickSearchOpen(true);
                }}
                className="flex w-full min-h-[44px] items-center justify-between text-left px-3 py-2.5 text-sm text-[#D8C7A3] hover:bg-[#9B8050]/15 rounded cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Search className="w-4 h-4 text-[#9B8050] shrink-0" aria-hidden="true" />
                  <span>Quick Search</span>
                </span>
                <span className="font-mono text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded-sm border border-[#9B8050]/40">
                  / · ⌘K
                </span>
              </button>
              <button type="button" onClick={()=>{setQuickMenuOpen(false);openSubView('chat');}} className="block w-full text-left px-3 py-2.5 text-sm text-[#D8C7A3] hover:bg-[#9B8050]/15 rounded">LIVE! Chat</button>
              <button type="button" onClick={() => {setQuickMenuOpen(false); openSubView('community');}} className="block w-full text-left px-3 py-2.5 text-sm text-[#D8C7A3] hover:bg-[#9B8050]/15 rounded">After Dark Community</button>
              <button type="button" onClick={() => openInteractive('games')} className="block w-full text-left px-3 py-2.5 text-sm text-[#D8C7A3] hover:bg-[#9B8050]/15 rounded">Games &amp; Interactive</button>
              <button
                type="button"
                onClick={() => openInteractive('radar')}
                className="flex w-full min-h-[44px] items-center justify-between text-left px-3 py-2.5 text-sm text-[#D8C7A3] hover:bg-[#9B8050]/15 rounded cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Radar className="w-4 h-4 text-[#D43B47] shrink-0" aria-hidden="true" />
                  <span>Near Me Now Radar</span>
                </span>
                <span className="font-mono text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded-sm border border-[#B32632]/45 text-[#F2A6AC]">
                  GPS
                </span>
              </button>
              <button
                type="button"
                onClick={() => openInteractive('passport')}
                className="flex w-full min-h-[44px] items-center justify-between text-left px-3 py-2.5 text-sm text-[#D8C7A3] hover:bg-[#9B8050]/15 rounded cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Award className="w-4 h-4 text-[#D8C7A3] shrink-0" aria-hidden="true" />
                  <span>Haunted Passport &amp; Stamps</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setQuickMenuOpen(false);
                  setRedTorchOpen(true);
                }}
                className="flex w-full min-h-[44px] items-center justify-between text-left px-3 py-2.5 text-sm text-[#D8C7A3] hover:bg-[#9B8050]/15 rounded cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Flame className="w-4 h-4 text-[#FF6B6B] shrink-0" aria-hidden="true" />
                  <span>Red-Light Field Torch &amp; Compass</span>
                </span>
              </button>
              <button type="button" onClick={() => { setQuickMenuOpen(false); openSubView('timeline'); }} className="block w-full text-left px-3 py-2.5 text-sm text-[#D8C7A3] hover:bg-[#9B8050]/15 rounded">Interactive Timeline (1725–Now)</button>
              <button
                type="button"
                aria-pressed={nightVision}
                onClick={() => {
                  setNightVision((v) => !v);
                  showToast(!nightVision ? 'Night-Vision Red-Light Mode enabled.' : 'Night-Vision Mode off.');
                }}
                className="flex w-full items-center justify-between text-left px-3 py-2.5 text-sm text-[#D8C7A3] hover:bg-[#9B8050]/15 rounded"
              >
                <span>Night-Vision Red-Light Mode</span>
                <span className="font-mono text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded-sm border border-[#9B8050]/40">
                  {nightVision ? 'ON' : 'OFF'}
                </span>
              </button>
              <button
                type="button"
                aria-pressed={fieldSaver.active}
                onClick={() => {
                  const next = !fieldSaver.active;
                  fieldSaver.toggle();
                  showToast(
                    next
                      ? 'Field Saver Mode ON — reduced data, battery & animation load.'
                      : 'Field Saver Mode OFF — full archive fidelity restored.'
                  );
                }}
                className="flex w-full min-h-[44px] items-center justify-between text-left px-3 py-2.5 text-sm text-[#D8C7A3] hover:bg-[#9B8050]/15 rounded cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Zap className="w-4 h-4 text-[#9B8050] shrink-0" aria-hidden="true" />
                  <span>Field Saver (Data &amp; Battery)</span>
                </span>
                <span
                  className={`font-mono text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded-sm border ${
                    fieldSaver.active
                      ? 'border-emerald-500/45 text-emerald-300'
                      : 'border-[#9B8050]/40'
                  }`}
                >
                  {fieldSaver.active ? (fieldSaver.preference === 'auto' ? 'AUTO' : 'ON') : 'OFF'}
                </span>
              </button>
              <button
                type="button"
                onClick={openScreenSaverMode}
                className="flex w-full items-center justify-between text-left px-3 py-2.5 text-sm text-[#D8C7A3] hover:bg-[#9B8050]/15 rounded cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Monitor className="w-4 h-4 text-[#9B8050] shrink-0" aria-hidden="true" />
                  <span>Screen Saver Mode</span>
                </span>
                <span className="font-mono text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded-sm border border-[#9B8050]/40">
                  IDLE
                </span>
              </button>
              <button
                type="button"
                aria-pressed={!pushOptedOut}
                onClick={() => {
                  if (pushOptedOut) {
                    void optInToPushAlerts().then((res) => {
                      setPushOptedOut(false);
                      showToast(
                        res.permission === 'granted'
                          ? 'Push alerts opted in (OS & in-app notifications active).'
                          : 'Push alerts opted in for this device.',
                      );
                    });
                  } else {
                    void optOutOfPushAlerts().then(() => {
                      setPushOptedOut(true);
                      if (user && user.emailVerified && userProfile.notificationsEnrolled) {
                        void handleSaveProfile({ ...userProfile, notificationsEnrolled: false }).catch(() => undefined);
                      } else {
                        showToast('Opted out of push alerts on this device.');
                      }
                    });
                  }
                }}
                className="flex w-full items-center justify-between text-left px-3 py-2.5 text-sm text-[#D8C7A3] hover:bg-[#9B8050]/15 rounded"
              >
                <span>Push Dispatch Alerts</span>
                <span
                  className={`font-mono text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded-sm border ${
                    pushOptedOut
                      ? 'border-red-500/45 text-red-300'
                      : 'border-emerald-500/45 text-emerald-300'
                  }`}
                >
                  {pushOptedOut ? 'OPTED OUT' : 'OPTED IN'}
                </span>
              </button>
              <PWAInstallMenuItem onAction={() => setQuickMenuOpen(false)} />
              {([['home','Home'],['archive','Historical archive'],['map','Location map'],['submit','Submit an experience'],['profile','Profile']] as const).map(([id,label]) => <button key={id} type="button" onClick={() => {setQuickMenuOpen(false); navigateTab(id);}} className="block w-full text-left px-3 py-2.5 text-sm text-[#E5E5E5] hover:bg-[#9B8050]/15 rounded">{label}</button>)}
              <div className="border-t border-[#9B8050]/25 my-2" />
              {[['/cases/','Historical case files'],['/podcast/','Podcast'],['/municipalities/','Explore municipalities'],['/discoveries/','Latest discoveries'],['/timeline/','Historical timelines'],['/sources/','Research sources'],['/feed-lab.html','Live cameras'],['/paranormal-watch-lab.html','Ghost Hunt (Camera game)'],['/spirit-box-evp.html','Spirit Box EVP Scanner'],['/support/','Support the archive'],['/roadmap/','Research roadmap'],['/statistics/','Archive statistics'],['/trust/','Trust & Safety']].map(([href,label]) => <a key={href} href={href} onClick={() => setQuickMenuOpen(false)} className="block px-3 py-2.5 text-sm text-[#D8C7A3] hover:bg-[#9B8050]/15 rounded">{label}</a>)}
            </nav>
          </>}
        <button
          onClick={() => navigateTab('home')}
          className="min-w-0 flex items-center gap-2 sm:gap-2.5 text-left cursor-pointer"
        >
          <img
            src={`${import.meta.env.BASE_URL}assets/aistudio/ChatGPT_Image_Dec_21__2026__05_30_47_AM_cfc23a95.jpg`}
            alt="ChestCo. After Dark logo"
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-[24%] object-cover shrink-0"
          />
          <span className="font-editorial text-[16px] sm:text-xl font-semibold tracking-tight text-[#E5E5E5] leading-[1.05] sm:leading-normal flex flex-col sm:block whitespace-nowrap">
            <span>ChestCo.</span>
            <span className="hidden sm:inline"> </span>
            <span>After Dark</span>
          </span>
        </button>

        </div>
        {/* Zone 2: Desktop Single-Line Navigation */}
        <nav className="hidden md:flex items-center gap-3 lg:gap-6 text-sm font-medium text-[#D8C7A3]/80 shrink-0">
          {(
            [
              ['home', 'Home'],
              ['archive', 'Archive'],
              ['map', 'Map'],
              ['submit', 'Submit'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => navigateTab(id)}
              className={`cursor-pointer whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
                activeTab === id && !subView
                  ? 'text-[#E5E5E5] border-b border-[#B32632]'
                  : 'hover:text-[#E5E5E5]'
              }`}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => openInteractive('games')}
            className={`cursor-pointer whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
              subView === 'interactive'
                ? 'text-[#E5E5E5] border-b border-[#B32632]'
                : 'hover:text-[#E5E5E5]'
            }`}
          >
            Games
          </button>
          <button
            type="button"
            onClick={() => navigateTab('profile')}
            className={`cursor-pointer whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
              activeTab === 'profile' && !subView
                ? 'text-[#E5E5E5] border-b border-[#B32632]'
                : 'hover:text-[#E5E5E5]'
            }`}
          >
            Profile
          </button>
          <PWAInstallNavTab />
        </nav>

        {/* Zone 3: Notifications, Games (mobile), Live feeds, TikTok videos and Archivist */}
        <div className="flex items-center gap-0.5 sm:gap-2 shrink-0">
          <Suspense fallback={null}>
            <NotificationCenter user={user}
              cases={allCases}
              accountCollections={collectionScope}
              dashboardRequest={dashboardRequest}
              onDashboardSummary={setDashboardCommunity}
              open={notificationOpen}
              highlightedCampaignId={highlightedPushId}
              onOpen={() => {
                setQuickMenuOpen(false);
                setNotificationOpen(true);
              }}
              onClose={() => {
                setNotificationOpen(false);
                setHighlightedPushId(null);
              }}
              onOpenPushUrl={(url) => {
                if (url === '/timeline/') openSubView('timeline');
                else if (url === '/archive/') navigateTab('archive');
                else if (url === '/map/') navigateTab('map');
                else if (url.startsWith('/')) window.location.assign(url);
              }}
              onNavigate={(action, caseId, category) => {
                if (category === 'messages') openDashboardSection('messaging');
                else if (action === 'community') openSubView('community');
                else if (action === 'case') {
                  const target = allCases.find((c) => c.id === caseId);
                  if (target) void openCaseFile(target);
                } else navigateTab('profile');
              }}
            />
          </Suspense>
          <button
            type="button"
            onClick={() => openInteractive('games')}
            aria-label="Games and Interactive Hub"
            title="Games & Interactive"
            className={`md:hidden min-w-[32px] sm:min-w-[36px] min-h-[40px] flex items-center justify-center text-sm font-medium cursor-pointer transition-colors ${
              subView === 'interactive'
                ? 'text-[#E5E5E5] border-b border-[#B32632]'
                : 'text-[#D8C7A3] hover:text-[#E5E5E5]'
            }`}
          >
            <Gamepad2 className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>
          <a
            href="./feed-lab.html"
            aria-label="Live Feeds"
            title="Live Feeds"
            className="min-w-[32px] sm:min-w-[36px] min-h-[40px] flex items-center justify-center gap-1.5 text-sm font-medium text-[#D8C7A3] hover:text-[#E5E5E5] lg:mr-1"
          >
            <Video className="w-[18px] h-[18px]" aria-hidden="true" />
            <span className="hidden lg:inline">Live Feeds</span>
          </a>
          <button
            type="button"
            onClick={() => {
              setQuickMenuOpen(false);
              openSubView('tiktok');
            }}
            aria-label="TikTok Videos"
            title="TikTok Videos"
            className={`min-w-[32px] sm:min-w-[36px] min-h-[40px] flex items-center justify-center gap-1.5 text-sm font-medium cursor-pointer transition-colors lg:mr-1 ${
              subView === 'tiktok'
                ? 'text-[#E5E5E5] border-b border-[#B32632]'
                : 'text-[#D8C7A3] hover:text-[#E5E5E5]'
            }`}
          >
            <svg viewBox="0 0 24 24" className="w-[17px] h-[17px] shrink-0" fill="currentColor" aria-hidden="true">
              <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1Z" />
            </svg>
            <span className="hidden lg:inline">TikTok</span>
          </button>
          <button
            onClick={() => openSubView('archivist')}
            className="min-h-[36px] px-2.5 sm:px-4 py-1.5 text-xs font-medium bg-[#8B0000] hover:bg-[#B32632] text-[#E5E5E5] rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1 sm:gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">The Archivist</span>
            <span className="sm:hidden">Ask</span>
          </button>
        </div>
        </div>
      </header>

      {/* Floating Moon Phase icon — Landing Page ONLY, anchored top-right underneath the header */}
      {activeTab === 'home' && !subView && (
        <MoonPhaseBadge variant="floating" onOpenAlmanac={() => openInteractive('almanac')} />
      )}

      {/* Floating Night-Vision Red-Light Eye toggle — matches Splash page design across every page;
          stacked directly underneath the Moon Phase icon on the landing page */}
      <button
        type="button"
        onClick={() => {
          setNightVision((v) => !v);
          showToast(!nightVision ? 'Night-Vision Red-Light Mode enabled.' : 'Night-Vision Mode off.');
        }}
        aria-pressed={nightVision}
        aria-label={nightVision ? 'Disable Night-Vision Red-Light Mode' : 'Enable Night-Vision Red-Light Mode'}
        title={nightVision ? 'Night-Vision Red-Light: ON' : 'Night-Vision Red-Light Mode'}
        className={`fixed ${
          activeTab === 'home' && !subView
            ? 'top-[calc(118px+var(--header-top-pad))]'
            : 'top-[calc(66px+var(--header-top-pad))]'
        } right-3.5 md:right-5 z-[54] w-11 h-11 rounded-full backdrop-blur-md flex items-center justify-center transition-all duration-200 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D8C7A3] ${
          nightVision
            ? 'bg-[#2A0507]/85 border border-[#FF4D4D]/80 text-[#FF5E5E] shadow-[0_6px_22px_rgba(0,0,0,0.7),0_0_18px_rgba(255,60,60,0.3)]'
            : 'bg-[#0D0F14]/70 hover:bg-[#1A150E]/90 border border-[#C0A36A]/55 hover:border-[#FF5E5E]/70 text-[#E4D5B4] hover:text-[#FF6B6B] shadow-[0_6px_20px_rgba(0,0,0,0.65)]'
        }`}
      >
        <Eye className="w-[19px] h-[19px]" aria-hidden="true" />
      </button>

      {/* Floating Screen Saver Mode icon — directly underneath the Eye icon on every non-splash page;
          returns to the atmospheric Splash screen to idle and listen to ambient sounds */}
      <button
        type="button"
        onClick={openScreenSaverMode}
        aria-label="Enter Screen Saver Mode"
        title="Screen Saver Mode (Ambient Splash Screen)"
        className={`fixed ${
          activeTab === 'home' && !subView
            ? 'top-[calc(170px+var(--header-top-pad))]'
            : 'top-[calc(118px+var(--header-top-pad))]'
        } right-3.5 md:right-5 z-[54] w-11 h-11 rounded-full backdrop-blur-md flex items-center justify-center transition-all duration-200 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D8C7A3] bg-[#0D0F14]/70 hover:bg-[#1A150E]/90 border border-[#C0A36A]/55 hover:border-[#E4D5B4] text-[#E4D5B4] hover:text-white shadow-[0_6px_20px_rgba(0,0,0,0.65)]`}
      >
        <Monitor className="w-[18px] h-[18px]" aria-hidden="true" />
      </button>

      {/* Slim Install Now bar — shown only when not yet installed */}
      {subView !== 'archivist' && <PWAInstallBanner />}
      <AppUpdateNotice />

      {/* Admin-Controlled Live Maintenance or Breaking Alert Banner */}
      {siteControls.maintenanceMode && (
        <div
          role="status"
          className="w-full bg-[#2B0C10] border-b border-[#B32632]/70 px-4 py-2.5 text-center text-xs font-mono text-[#FFD5D9]"
        >
          MAINTENANCE NOTICE: {siteControls.maintenanceMessage}
        </div>
      )}
      {siteControls.breakingBannerActive && siteControls.breakingBannerText && (
        <div
          role="status"
          className={`w-full border-b px-4 py-2 text-center text-xs font-mono ${
            siteControls.breakingBannerTone === 'breaking'
              ? 'bg-[#360D12] border-[#FF5A67]/60 text-[#FFE2E5]'
              : siteControls.breakingBannerTone === 'warning'
                ? 'bg-[#281E0C] border-amber-500/55 text-amber-100'
                : 'bg-[#17140E] border-[#9B8050]/45 text-[#EFE3C8]'
          }`}
        >
          {siteControls.breakingBannerText}
        </div>
      )}

      {/* Main Content Container */}
      <main
        className={`flex-1 w-full mx-auto ${
          subView === 'archivist'
            ? 'max-w-4xl px-2 sm:px-6 pt-0 pb-[60px] md:pb-0'
            : 'max-w-7xl px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:pb-16'
        }`}
      >
        {/* Sub-views take priority over tabs */}
        <Suspense fallback={<ViewFallback />}>
        {subView === 'case-detail' && selectedCase ? (
          <FullArchive>{files => {
            const dossier = files.find(c => c.id === selectedCase.id);
            if (!dossier) return (
              <div role="status" className="p-5 text-[#D8C7A3]">
                This case is unavailable.{' '}
                <button type="button" className="underline min-h-[44px]" onClick={() => navigateTab('archive')}>
                  Return to the archive
                </button>
              </div>
            );
            return (
              <CaseFileDetail
                caseFile={dossier}
                allCases={files}
                isSaved={savedCases.some((s) => s.caseId === selectedCase.id)}
                onToggleSave={handleToggleSave}
                onOpenWorkspace={(c)=>{navigateTab('profile');setWorkspaceCaseId(c.id);}}
                onBack={() => {
                  setSubView(null);
                  setSelectedCase(null);
                }}
                onOpenCase={openCaseFile}
                user={user}
                onRequireSignIn={handleSignIn}
              />
            );
          }}</FullArchive>
        ) : subView === 'archivist' ? (
          siteControls.pauseArchivist && !isAdmin ? (
            <div className="max-w-xl mx-auto my-12 p-6 bg-[#15171B] border border-[#9B8050]/35 rounded-sm text-center space-y-3">
              <p className="text-xs font-mono uppercase tracking-widest text-[#9B8050]">Temporarily Paused</p>
              <h2 className="text-2xl font-editorial text-[#F5EFE3]">The Archivist AI is briefly offline</h2>
              <p className="text-sm text-[#E5E5E5]/75">
                An archive administrator has temporarily paused AI inquiries for maintenance. All 46 Chester County case files remain open for browsing.
              </p>
            </div>
          ) : (
            <FullArchive>{files => (
              <ArchivistPanel
                cases={files}
                onOpenCase={openCaseFile}
                userAvatar={userProfile.avatarUrl || user?.photoURL || undefined}
              />
            )}</FullArchive>
          )
        ) : subView === 'newspapers' ? (
          <FullArchive>{files => <NewspaperArchiveView cases={files} onOpenCase={openCaseFile} />}</FullArchive>
        ) : subView === 'gallery' ? (
          <FullArchive>{files => <PhotoGalleryView cases={files} onOpenCase={openCaseFile} />}</FullArchive>
        ) : subView === 'admin' && isAdmin && user ? (
          <FullArchive>{files => (
            <AdminDashboard
              user={user}
              cases={files}
              tiktokVideos={tiktokVideos}
              onRefreshArchive={loadTikToks}
            />
          )}</FullArchive>
        ) : subView === 'municipalities' ? (
          <div className="space-y-6 pb-10">
            <div className="border-b border-[#9B8050]/25 pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <p className="text-xs font-mono text-[#9B8050] uppercase tracking-widest mb-1">
                  Complete County Index
                </p>
                <h2 className="text-3xl sm:text-4xl font-editorial text-[#E5E5E5]">
                  All 73 Municipalities of Chester County
                </h2>
                <p className="text-sm text-[#E5E5E5]/70 mt-1">
                  1 City · 15 Boroughs · 57 Townships. Select any municipality to filter published case files.
                </p>
              </div>
              <button
                onClick={() => setSubView(null)}
                className="text-xs text-[#D8C7A3] hover:text-[#E5E5E5] cursor-pointer"
              >
                Back to Home
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {CHESTER_COUNTY_MUNICIPALITIES.map((m) => {
                const count = allCases.filter((c) => c.municipality === m.name).length;
                return (
                  <button
                    key={m.name}
                    onClick={() => {
                      setArchiveMunicipality(m.name);
                      setArchiveCategory('All');
                      navigateTab('archive');
                    }}
                    className="text-left p-4 bg-[#15171B] hover:bg-[#1D2026] border border-[#9B8050]/15 hover:border-[#9B8050]/45 rounded-sm transition-colors cursor-pointer flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-[#E5E5E5]">{m.name}</p>
                      <p className="text-xs text-[#9B8050]">
                        {m.type} · {m.region}
                      </p>
                    </div>
                    <span className="font-mono text-xs tabular-nums text-[#D8C7A3]">
                      {count > 0 ? `${count} case${count === 1 ? '' : 's'}` : '0'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : subView === 'chat' ? (
          siteControls.pauseChat && !isAdmin ? (
            <div className="max-w-xl mx-auto my-12 p-6 bg-[#15171B] border border-[#9B8050]/35 rounded-sm text-center space-y-3">
              <p className="text-xs font-mono uppercase tracking-widest text-[#9B8050]">Live Chat Paused</p>
              <h2 className="text-2xl font-editorial text-[#F5EFE3]">Community Chat is temporarily paused</h2>
              <p className="text-sm text-[#E5E5E5]/75">
                Live Chat has been briefly paused by an archive moderator. Please check back shortly.
              </p>
            </div>
          ) : (
            <LiveChat />
          )
        ) : subView === 'community' ? (
          <><CommunityHub accountCollections={collectionScope} /><FullArchive>{files => <ArchiveIntelligence cases={files} onOpenCase={openCaseFile}/>}</FullArchive></>
        ) : subView === 'tiktok' ? (
          <FullArchive>{files => (
            <TikTokPage
              videos={tiktokVideos}
              cases={files}
              onOpenCase={openCaseFile}
              isAdmin={isAdmin}
              user={user}
              onRefresh={loadTikToks}
            />
          )}</FullArchive>
        ) : subView === 'interactive' ? (
          <FullArchive>{files => (
            <InteractiveHub
              cases={files}
              onOpenCase={openCaseFile}
              initialSection={interactiveSection}
              reducedMotion={reducedMotion}
            />
          )}</FullArchive>
        ) : subView === 'timeline' ? (
          <FullArchive>{files => (
            <ArchiveTimelineView
              cases={files}
              onOpenCase={openCaseFile}
              onBackToArchive={() => navigateTab('archive')}
            />
          )}</FullArchive>
        ) : activeTab === 'home' ? (
          /* ================= HOME SCREEN ================= */
          <div className="space-y-12">
            {/* Cinematic Hero Banner */}
            <section className="relative overflow-hidden border border-[#9B8050]/25 rounded-sm bg-[#15171B] min-h-[360px] sm:min-h-[410px] flex items-end">
              <img
                src={ARCHIVE_CONSTANTS.heroMistBg}
                alt="Atmospheric midnight mist over rolling hills"
                fetchPriority="high"
                decoding="async"
                className="absolute inset-0 w-full h-full object-cover opacity-55"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#08090B] via-[#08090B]/70 to-[#08090B]/30" />

              <div className="relative z-10 w-full p-6 sm:p-10 lg:p-12 flex flex-col lg:flex-row lg:items-end justify-between gap-8">
                <div className="max-w-2xl space-y-4">
                  <p className="text-xs font-mono text-[#D8C7A3] tracking-[0.2em] uppercase">
                    Featured Case File · {featuredCase.caseNumber} · {featuredCase.municipality}
                  </p>
                  <h1 className="text-4xl sm:text-5xl lg:text-6xl font-editorial font-semibold text-[#E5E5E5] leading-[1.06]">
                    Where History Meets the Unknown
                  </h1>
                  <p className="text-sm sm:text-base text-[#E5E5E5]/85 leading-relaxed max-w-xl">
                    Explore Chester County hauntings, haunted places, ghost stories and urban legends through a source-grounded archive of documented history and paranormal reports across Chester County, Pennsylvania.
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button
                      onClick={() => navigateTab('archive')}
                      className="min-h-[46px] px-7 bg-[#8B0000] hover:bg-[#B32632] text-sm font-medium tracking-wider uppercase text-[#E5E5E5] rounded-sm transition-colors cursor-pointer"
                    >
                      Enter the Archives
                    </button>
                    <button
                      onClick={() => openCaseFile(featuredCase)}
                      className="min-h-[46px] px-6 bg-[#08090B]/80 hover:bg-[#1D2026] border border-[#9B8050]/45 text-sm font-medium text-[#D8C7A3] rounded-sm transition-colors cursor-pointer"
                    >
                      Read {featuredCase.caseNumber}
                    </button>
                  </div>
                </div>

                {/* Live Search Card inside Hero */}
                <div className="w-full lg:w-80 bg-[#08090B]/85 backdrop-blur-sm border border-[#9B8050]/30 p-4 rounded-sm space-y-2">
                  <label htmlFor="home-search" className="text-[11px] font-mono text-[#9B8050] uppercase tracking-wider">
                    Global Archive Search
                  </label>
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#9B8050] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="home-search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && searchQuery.trim()) {
                          navigateTab('archive');
                        }
                      }}
                      placeholder="Paoli, Duffy's Cut, West Chester..."
                      className="w-full min-h-[42px] bg-[#15171B] border border-white/15 rounded-sm pl-9 pr-3 text-sm text-[#E5E5E5] focus:outline-none focus:border-[#B32632] focus-visible:ring-2 focus-visible:ring-[#D8C7A3]"
                    />
                  </div>
                  <p className="text-[11px] text-[#E5E5E5]/55">
                    Press Enter to filter {stats.publishedCases} published dossiers
                  </p>
                </div>
              </div>
            </section>

            <Suspense fallback={null}>
              <ContinueActivityStrip onOpenCase={openCaseFile} />
            </Suspense>

            {dailyCase && <section aria-label="Daily archive discovery" className="relative isolate overflow-hidden min-h-[180px] border border-[#9B8050]/30 bg-[#15171B] rounded-sm p-5 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="absolute inset-0 -z-20 pointer-events-none" aria-hidden="true"><CaseCoverPlate key={dailyCase.id} caseFile={dailyCase} className="h-full" showBadge={false} /></div>
              <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#08090B]/95 via-[#08090B]/75 to-[#08090B]/45 pointer-events-none" />
              <div className="min-w-0"><p className="text-xs font-mono uppercase tracking-wider text-[#D8C7A3]">Case of the Day · {dailyCase.caseNumber}</p><h2 className="font-editorial text-xl sm:text-2xl text-[#E5E5E5] mt-1">{dailyCase.title}</h2><p className="text-sm text-[#E5E5E5]/75 mt-1">{dailyCase.municipality} · {dailyCase.category}</p></div>
              <div className="flex flex-wrap gap-2"><button type="button" onClick={()=>openCaseFile(dailyCase)} className="min-h-[44px] px-4 border border-[#9B8050]/50 text-[#D8C7A3] text-sm rounded-sm focus-visible:outline focus-visible:outline-2">Explore today's case</button><button type="button" onClick={()=>{const pool=allCases.filter(c=>c.caseNumber!==dailyCase.caseNumber);openCaseFile(pool[Math.floor(Math.random()*pool.length)]||dailyCase);}} className="min-h-[44px] px-4 bg-[#8B0000] text-white text-sm rounded-sm focus-visible:outline focus-visible:outline-2">Discover a random case</button></div>
            </section>}
            {/* Ghost Hunt — immediate access directly below the featured case */}
            <section aria-label="Ghost Hunt paranormal scanner game">
              <a
                href="./paranormal-watch-lab.html"
                data-visitor-event="game_banner_click"
                aria-label="Launch Ghost Hunt device-camera paranormal scanner game"
                className="group relative block overflow-hidden rounded-md border border-[#B32632]/45 bg-[#15171B] p-5 sm:p-7 hover:border-[#D8C7A3]/70 hover:shadow-[0_12px_36px_rgba(0,0,0,0.5)] transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D8C7A3]"
                style={{ backgroundImage: 'linear-gradient(120deg, rgba(139,0,0,0.22) 0%, rgba(18,20,24,0.96) 55%, rgba(155,128,80,0.12) 100%)' }}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="relative flex h-[68px] w-[68px] shrink-0 items-center justify-center rounded-full border border-[#D8C7A3]/45 bg-[#08090B] shadow-[0_0_24px_rgba(179,38,50,0.22)]" aria-hidden="true">
                      <svg width="46" height="46" viewBox="0 0 64 64" fill="none">
                        <circle cx="32" cy="32" r="28" stroke="#9B8050" strokeOpacity=".45" strokeWidth="1.2" strokeDasharray="4 4" />
                        <circle cx="32" cy="32" r="20" stroke="#D8C7A3" strokeOpacity=".55" strokeWidth="1.1" />
                        <circle cx="32" cy="32" r="12" stroke="#B32632" strokeOpacity=".7" strokeWidth="1.1" />
                        <line x1="32" y1="32" x2="50" y2="16" stroke="#B32632" strokeWidth="1.6" strokeLinecap="round" />
                        <path d="M23 35c0-6.2 4-11 9-11s9 4.8 9 11v7.5c0 1-1.1 1.5-1.9.9l-2.1-1.6-2.2 1.8a1.2 1.2 0 0 1-1.6 0L32 42l-1.2 1.6a1.2 1.2 0 0 1-1.6 0l-2.2-1.8-2.1 1.6c-.8.6-1.9.1-1.9-.9V35Z" fill="#E5E5E5" fillOpacity=".92" />
                        <circle cx="29" cy="33" r="1.4" fill="#08090B" />
                        <circle cx="35" cy="33" r="1.4" fill="#08090B" />
                      </svg>
                    </div>
                    <div className="min-w-0">
                      <p className="mb-1 text-[10px] sm:text-xs font-mono uppercase tracking-[0.16em] text-[#F2A6AC]">Interactive Device-Camera Game</p>
                      <h2 className="text-3xl sm:text-4xl font-editorial font-semibold tracking-wide text-[#F5EFE3]">GHOST HUNT</h2>
                      <p className="mt-1 text-sm text-[#D8C7A3]">Turn your camera into a paranormal scanner.</p>
                    </div>
                  </div>
                  <span className="flex min-h-[48px] w-full sm:w-auto shrink-0 items-center justify-center gap-3 rounded-sm border border-[#B32632] bg-[#8B0000] px-6 py-3 text-sm font-semibold uppercase tracking-wider text-white transition-colors group-hover:bg-[#B32632]">
                    Launch Scanner
                    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14" /><path d="m12 5 7 7-7 7" /></svg>
                  </span>
                </div>
              </a>
            </section>

            {/* Live Database Statistics (strictly calculated from actual content) */}
            <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-x-6 gap-y-5 py-6 border-y border-[#9B8050]/20">
              {[
                { label: 'Published Case Files', val: stats.publishedCases },
                { label: 'Municipalities Mapped', val: `${stats.municipalitiesRepresented}/${stats.totalMunicipalities}` },
                { label: 'Historical Sources', val: stats.totalSources },
                { label: 'Media Citations', val: stats.totalMediaRecords },
                { label: 'Documented Reports', val: stats.totalReports },
                { label: 'In Research Queue', val: stats.pendingQueue },
              ].map((s) => (
                <div key={s.label}>
                  <div className="font-mono text-2xl sm:text-3xl font-medium text-[#D8C7A3] tabular-nums">
                    {s.val}
                  </div>
                  <div className="text-xs text-[#E5E5E5]/65 mt-1">{s.label}</div>
                </div>
              ))}
            </section>

            {/* Recently Added / Flagship Investigations */}
            <section className="space-y-5">
              <div className="flex items-end justify-between gap-4 border-b border-white/10 pb-3">
                <div>
                  <p className="text-xs font-mono text-[#9B8050] uppercase tracking-wider">Featured Dossiers</p>
                  <h2 className="text-3xl font-editorial text-[#E5E5E5]">Investigations Across Chester County</h2>
                </div>
                <button
                  onClick={() => navigateTab('archive')}
                  className="text-xs font-medium text-[#D8C7A3] hover:text-[#E5E5E5] cursor-pointer whitespace-nowrap"
                >
                  View All ({stats.publishedCases}) →
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {allCases.slice(0, 6).map((c) => (
                  <button
                    key={c.id}
                    onClick={() => openCaseFile(c)}
                    className="text-left bg-[#15171B] hover:bg-[#1D2026] border border-[#9B8050]/20 hover:border-[#9B8050]/50 rounded-sm overflow-hidden transition-colors cursor-pointer flex flex-col justify-between"
                  >
                    <CaseCoverPlate caseFile={c} className="h-40" />
                    <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                      <div className="space-y-1.5">
                        <p className="text-xs font-mono text-[#9B8050]">
                          {c.caseNumber} · {c.municipality}
                        </p>
                        <h3 className="text-2xl font-editorial text-[#E5E5E5] leading-snug">
                          {c.title}
                        </h3>
                        <p className="text-xs text-[#D8C7A3]/75">
                          {c.category} · {c.accessStatus}
                        </p>
                        <p className="text-sm text-[#E5E5E5]/75 line-clamp-3 leading-relaxed">
                          {c.summary}
                        </p>
                      </div>
                      <p className="text-xs text-[#9B8050] pt-3 border-t border-white/10 tabular-nums">
                        {c.sourceCount} source{c.sourceCount === 1 ? '' : 's'} · Reviewed {c.dateLastReviewed}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* Research Vault Quick Access Cards */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  title: 'Newspaper Archive',
                  desc: `${NEWSPAPER_ARCHIVE.length} cataloged periodicals, ledgers & OCR scan tool.`,
                  icon: Newspaper,
                  action: () => openSubView('newspapers'),
                },
                {
                  title: 'Historical Media Index',
                  desc: 'Licensing-verified archive photo citations and source links.',
                  icon: ImageIcon,
                  action: () => openSubView('gallery'),
                },
                {
                  title: '73 Municipalities',
                  desc: 'Explore every city, borough & township in Chester County.',
                  icon: Compass,
                  action: () => openSubView('municipalities'),
                },
                {
                  title: 'From the Archives',
                  desc: 'Latest @chestcoafterdark TikTok episodes linked to dossiers.',
                  icon: Video,
                  action: () => openSubView('tiktok'),
                },
              ].map((card) => (
                <button
                  key={card.title}
                  onClick={card.action}
                  className="text-left p-5 bg-[#15171B] hover:bg-[#1D2026] border border-[#9B8050]/20 rounded-sm transition-colors cursor-pointer space-y-2"
                >
                  <card.icon className="w-5 h-5 text-[#9B8050]" />
                  <h3 className="text-xl font-editorial text-[#E5E5E5]">{card.title}</h3>
                  <p className="text-xs text-[#E5E5E5]/70 leading-relaxed">{card.desc}</p>
                </button>
              ))}
            </section>

            {/* Atmospheric Banner linking to Map */}
            <section className="relative overflow-hidden border border-[#9B8050]/25 rounded-sm min-h-[200px] flex items-center p-6 sm:p-10">
              <img
                src={ARCHIVE_CONSTANTS.creekFogBg}
                alt="Midnight creek fog atmosphere"
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-40"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#08090B]/95 via-[#08090B]/75 to-transparent" />
              <div className="relative z-10 max-w-xl space-y-3">
                <p className="text-xs font-mono text-[#9B8050] uppercase tracking-wider">Interactive Field Atlas</p>
                <h2 className="text-3xl font-editorial text-[#E5E5E5]">
                  Explore Documented Locations Across the Map
                </h2>
                <p className="text-sm text-[#E5E5E5]/75">
                  Filter by public access, municipality, or folklore classification across Chester County.
                </p>
                <button
                  onClick={() => navigateTab('map')}
                  className="min-h-[42px] px-5 bg-[#8B0000] hover:bg-[#B32632] text-xs font-medium uppercase tracking-wider text-[#E5E5E5] rounded-sm cursor-pointer transition-colors"
                >
                  Open Interactive Map
                </button>
              </div>
            </section>
          </div>
        ) : activeTab === 'archive' ? (
          /* ================= ARCHIVE DIRECTORY ================= */
          <div className="space-y-6 pb-10">
            <div className="border-b border-[#9B8050]/25 pb-5">
              <p className="text-xs font-mono text-[#9B8050] uppercase tracking-widest mb-1">
                Published Dossiers
              </p>
              <h2 className="text-3xl sm:text-4xl font-editorial text-[#E5E5E5]">
                Chester County Case Archive
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-[#15171B] p-4 border border-[#9B8050]/20 rounded-sm">
              <div className="relative">
                <Search className="w-4 h-4 text-[#9B8050] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search case number, title, notes..."
                  className="w-full min-h-[42px] bg-[#08090B] border border-white/15 rounded-sm pl-9 pr-3 text-sm text-[#E5E5E5] focus:outline-none focus:border-[#B32632]"
                />
              </div>
              <select
                value={archiveCategory}
                onChange={(e) => setArchiveCategory(e.target.value as 'All' | ArchiveCategory)}
                className="min-h-[42px] bg-[#08090B] border border-white/15 rounded-sm px-3 text-sm text-[#E5E5E5]"
              >
                <option value="All">All Categories</option>
                {CATEGORY_LIST.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
              <select
                value={archiveMunicipality}
                onChange={(e) => setArchiveMunicipality(e.target.value)}
                className="min-h-[42px] bg-[#08090B] border border-white/15 rounded-sm px-3 text-sm text-[#E5E5E5]"
              >
                <option value="All">All 73 Municipalities</option>
                {CHESTER_COUNTY_MUNICIPALITIES.map((m) => (
                  <option key={m.name} value={m.name}>{m.name}</option>
                ))}
              </select>
            </div>

            <p className="text-xs text-[#D8C7A3]/80 tabular-nums">
              Showing {filteredCases.length} of {allCases.length} published case files
              {(archiveCategory !== 'All' || archiveMunicipality !== 'All' || searchQuery) && (
                <button
                  onClick={() => {
                    setArchiveCategory('All');
                    setArchiveMunicipality('All');
                    setSearchQuery('');
                  }}
                  className="ml-3 text-[#B32632] underline cursor-pointer"
                >
                  Clear filters
                </button>
              )}
            </p>

            {filteredCases.length === 0 ? (
              <div className="p-10 text-center bg-[#15171B] border border-[#9B8050]/20 rounded-sm space-y-2">
                <p className="font-editorial text-2xl text-[#D8C7A3]">No Published Case Files Found</p>
                <p className="text-xs text-[#E5E5E5]/65">
                  This municipality or filter may still be in our unpublished research queue. Never invent records — submit a verified lead instead.
                </p>
                <button
                  onClick={() => navigateTab('submit')}
                  className="mt-2 px-4 py-2 text-xs bg-[#8B0000] text-[#E5E5E5] rounded-sm cursor-pointer"
                >
                  Submit a Lead
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredCases.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => openCaseFile(c)}
                    className="archive-card-cv text-left bg-[#15171B] hover:bg-[#1D2026] border border-[#9B8050]/20 hover:border-[#9B8050]/50 rounded-sm overflow-hidden transition-colors cursor-pointer flex flex-col justify-between"
                  >
                    <CaseCoverPlate caseFile={c} className="h-36" />
                    <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                      <div className="space-y-1.5">
                        <p className="text-xs font-mono text-[#9B8050]">
                          {c.caseNumber} · {c.municipality}
                        </p>
                        <h3 className="text-2xl font-editorial text-[#E5E5E5] leading-snug">{c.title}</h3>
                        <p className="text-xs text-[#D8C7A3]/80">
                          {c.category} · {c.accessStatus}
                        </p>
                        <p className="text-sm text-[#E5E5E5]/75 line-clamp-3 leading-relaxed">{c.summary}</p>
                      </div>
                      <p className="text-xs text-[#9B8050] pt-3 border-t border-white/10">
                        {c.classifications.join(' · ')}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {/* Atmospheric Interactive Archive Timeline (1725–Now) Banner at the bottom of the stories */}
            <section
              aria-label="Interactive Archive Timeline 1725 to Present"
              className="relative overflow-hidden rounded-sm border border-[#9B8050]/40 bg-gradient-to-br from-[#191612] via-[#13151A] to-[#08090B] p-6 sm:p-8 shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
            >
              <img
                src={ARCHIVE_CONSTANTS.creekFogBg}
                alt=""
                aria-hidden="true"
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-25 pointer-events-none"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#08090B]/95 via-[#08090B]/80 to-[#08090B]/45 pointer-events-none" />
              <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-2.5 max-w-2xl">
                  <p className="text-[11px] font-mono uppercase tracking-[0.22em] text-[#D8C7A3] inline-flex items-center gap-2">
                    <Clock className="w-3.5 h-3.5 text-[#9B8050]" aria-hidden="true" />
                    <span>Chronological Archive Index · 1725 – Present</span>
                  </p>
                  <h3 className="text-3xl sm:text-4xl font-editorial text-[#E5E5E5] leading-tight">
                    Interactive Timeline (1725–Now)
                  </h3>
                  <p className="text-sm text-[#E5E5E5]/75 leading-relaxed">
                    Scrub across three centuries of Chester County history — from Revolutionary War battlefields and 19th-century rail tragedies to modern eyewitness dossiers. Filter by era, slide the year ceiling, and jump straight into any case file.
                  </p>
                </div>
                <div className="shrink-0">
                  <button
                    type="button"
                    onClick={() => openSubView('timeline')}
                    className="min-h-[46px] px-6 py-3 bg-[#8B0000] hover:bg-[#B32632] text-xs font-mono uppercase tracking-[0.18em] text-[#E5E5E5] rounded-sm transition-colors cursor-pointer inline-flex items-center gap-2 shadow-[0_6px_20px_rgba(139,0,0,0.35)]"
                  >
                    <Clock className="w-4 h-4" aria-hidden="true" />
                    <span>Explore Timeline 1725–Now</span>
                  </button>
                </div>
              </div>
            </section>

            <section aria-label="Explore cases by municipality" className="space-y-4 pt-6 border-t border-white/10">
              <h2 className="text-3xl font-editorial text-[#E5E5E5] border-b border-white/10 pb-2">
                Explore by Municipality
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {Array.from(new Set(allCases.map((c) => c.municipality)))
                  .filter(Boolean)
                  .sort((a, b) => a.localeCompare(b))
                  .map((name) => {
                    const isActive = archiveMunicipality === name;
                    return (
                      <button
                        key={name}
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setArchiveCategory('All');
                          setArchiveMunicipality(name);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className={`text-left min-h-[64px] p-3 rounded-sm transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D8C7A3] border ${
                          isActive
                            ? 'bg-[#211C15] border-[#C0A36A]'
                            : 'bg-[#15171B] hover:bg-[#1D2026] border-[#9B8050]/25'
                        }`}
                      >
                        <span className="block text-sm text-[#E5E5E5]">{name}</span>
                        <span className="block text-xs text-[#D8C7A3] mt-1 tabular-nums">
                          {allCases.filter((c) => c.municipality === name).length} case files
                        </span>
                      </button>
                    );
                  })}
              </div>
            </section>

            <section aria-label="Explore cases by research category" className="space-y-4 pt-4">
              <h2 className="text-3xl font-editorial text-[#E5E5E5] border-b border-white/10 pb-2">
                Explore by Research Category
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {CATEGORY_LIST.map((cat) => {
                  const count = allCases.filter((c) => c.category === cat).length;
                  const isActive = archiveCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setArchiveCategory(cat);
                        setArchiveMunicipality('All');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className={`text-left p-4 rounded-sm transition-colors cursor-pointer border ${
                        isActive
                          ? 'bg-[#211C15] border-[#C0A36A]'
                          : 'bg-[#15171B] hover:bg-[#1D2026] border-[#9B8050]/15'
                      }`}
                    >
                      <p className="text-sm font-medium text-[#E5E5E5]">{cat}</p>
                      <p className="text-xs font-mono text-[#9B8050] mt-1 tabular-nums">
                        {count} published
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        ) : activeTab === 'map' ? (
          <FullArchive>{files => <InteractiveMap cases={files} onOpenCase={openCaseFile} />}</FullArchive>
        ) : activeTab === 'submit' ? (
          siteControls.pauseSubmissions && !isAdmin ? (
            <div className="max-w-xl mx-auto my-12 p-6 bg-[#15171B] border border-[#9B8050]/35 rounded-sm text-center space-y-3">
              <p className="text-xs font-mono uppercase tracking-widest text-[#9B8050]">Submissions Paused</p>
              <h2 className="text-2xl font-editorial text-[#F5EFE3]">Sighting Submissions are temporarily paused</h2>
              <p className="text-sm text-[#E5E5E5]/75">
                Our archivists are currently reviewing a high volume of Chester County reports. New submissions will reopen shortly.
              </p>
            </div>
          ) : (
            <SubmitSightingView user={user} onRequireSignIn={handleSignIn} />
          )
        ) : (
          /* ================= PROFILE / COLLECTIONS / ADMIN ENTRY ================= */
          <AdminCockpitContext.Provider value={isAdmin}>
          <div className="space-y-8 max-w-4xl mx-auto pb-10">
            <ProfileCard
              key={user?.uid||'guest'}
              user={user}
              isAdmin={isAdmin}
              profile={userProfile}
              onSaveProfile={handleSaveProfile}
              onSignIn={handleSignIn}
              onSignOut={handleSignOut}
              authError={authError}
              authLoading={authLoading}
            />

            {isAdmin && (
              <div className="relative overflow-hidden p-5 sm:p-6 bg-gradient-to-br from-[#2B0A0F] via-[#190609] to-[#0C0305] border border-[#EF4444]/70 rounded-sm shadow-[0_0_28px_rgba(220,38,38,0.18)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#EF4444] via-[#FF6B78] to-[#991B1B]" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#FF4D5A] shadow-[0_0_8px_#FF4D5A] animate-pulse shrink-0" />
                    <p className="text-[10px] font-mono uppercase tracking-[0.22em] text-[#FF7A85]">
                      Verified Administrator Command Bridge · Red Clearance
                    </p>
                  </div>
                  <h3 className="text-2xl font-editorial text-[#FFF1F2] flex items-center gap-2">
                    <Shield className="w-5 h-5 text-[#FF4D5A] shrink-0" />
                    Administrator Research Portal
                  </h3>
                  <p className="text-xs font-mono text-[#E8B4BA] mt-1 leading-relaxed">
                    Moderate submissions, inspect cockpit telemetry &amp; TikTok traffic, manage live broadcasts, run research drafts, and export backups.
                  </p>
                </div>
                <button
                  onClick={() => openSubView('admin')}
                  className="min-h-[44px] px-5 bg-[#B91C1C] hover:bg-[#DC2626] border border-[#FCA5A5]/70 font-mono text-xs font-semibold uppercase tracking-wider text-white rounded-[2px] shadow-[0_0_16px_rgba(220,38,38,0.35)] cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                >
                  Open Command Center
                </button>
              </div>
            )}

            <div id="profile-messaging" tabIndex={-1} className="scroll-mt-24"><MessagingCenter key={user?.uid || 'guest'} user={user} profile={userProfile} openRequest={sectionRequests.messaging} cockpitTheme={isAdmin} /></div>

            <AppUpdatePanel />

            <OfflineManagerPanel onOpenCase={openCaseFile} cockpitTheme={isAdmin} />

            <FullArchive>{files => <InvestigatorDashboard user={user} cases={files} accountCollections={collectionScope} community={dashboardScope} cockpitTheme={isAdmin} onOpenCase={openCaseFile} onSection={openDashboardSection} onNotifications={()=>setNotificationOpen(true)} onCommunity={()=>openSubView('community')} onArchive={()=>navigateTab('archive')} onRefreshCommunity={()=>setDashboardRequest(r=>r+1)} />}</FullArchive>

            {(!user?.emailVerified||user.isAnonymous)&&<section className="rounded-lg border border-[#9B8050]/30 bg-[#15171B] p-5 flex flex-wrap gap-3 items-center justify-between"><div><h3 className="text-xl font-editorial text-[#D8C7A3]">Notifications</h3><p className="mt-1 text-sm text-[#E5E5E5]/70">Research updates, achievements and community announcements.</p></div><button type="button" className="min-h-[44px] px-4 py-2 border border-[#9B8050]/40 text-[#D8C7A3] rounded-md hover:bg-[#9B8050]/15" onClick={()=>setNotificationOpen(true)}>Open notifications</button></section>}

            <div id="profile-progression" tabIndex={-1} className="scroll-mt-24"><InvestigatorProgression user={user} accountCollections={collectionScope} openRequest={sectionRequests.progression} sharedCommunity={dashboardScope?.community??null} sharedLoading={dashboardScope?.loading} sharedError={dashboardScope?.error} onRefreshCommunity={()=>setDashboardRequest(r=>r+1)} cockpitTheme={isAdmin} /></div>

            <div id="profile-workspace" tabIndex={-1} className="scroll-mt-24"><FullArchive>{files => <InvestigatorWorkspace key={'workspace:'+ (user?.uid || 'guest')} user={user} cases={files} requestedCaseId={workspaceCaseId} onOpenCase={openCaseFile} openRequest={sectionRequests.workspace} cockpitTheme={isAdmin} />}</FullArchive></div>

            {/* Saved Collections */}
            <section id="profile-saved" tabIndex={-1} className="space-y-3 scroll-mt-24">
              <h3 className={isAdmin ? 'text-xs font-mono uppercase tracking-[0.18em] text-[#6EE7FF]' : 'text-2xl font-editorial text-[#D8C7A3]'}>
                Saved Case Files
              </h3>
              {savedCases.length === 0 ? (
                <p className={isAdmin ? 'text-xs font-mono text-[#7EA3B8] p-5 bg-[#0A1016] border border-[#1E3B4D] rounded-sm' : 'text-sm text-[#E5E5E5]/60 p-5 bg-[#15171B] border border-[#9B8050]/15 rounded-sm'}>
                  {user
                    ? (collectionScope ? 'You have not bookmarked any case files yet.' : 'Saved collections are not available yet.')
                    : 'Sign in to save personal collections across devices.'}
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {savedCases.map((sc) => {
                    const cf = allCases.find((c) => c.id === sc.caseId);
                    return (
                      <button
                        key={sc.caseId}
                        onClick={() => cf && openCaseFile(cf)}
                        className={
                          isAdmin
                            ? 'text-left p-4 bg-[#0A1016] hover:bg-[#0D1A24] border border-[#1E3B4D] hover:border-[#34D8F8]/60 rounded-sm cursor-pointer'
                            : 'text-left p-4 bg-[#15171B] hover:bg-[#1D2026] border border-[#9B8050]/20 rounded-sm cursor-pointer'
                        }
                      >
                        <p className={isAdmin ? 'text-[11px] font-mono text-[#6EE7FF]' : 'text-xs font-mono text-[#9B8050]'}>
                          {sc.caseNumber} · {sc.municipality}
                        </p>
                        <p className={isAdmin ? 'text-lg font-editorial text-[#EAF7FF]' : 'text-lg font-editorial text-[#E5E5E5]'}>
                          {sc.title}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Quick Preferences & Legal */}
            <section
              className={
                isAdmin
                  ? 'p-5 bg-[#0A1016] border border-[#1E3B4D] rounded-sm space-y-3 text-xs font-mono text-[#8FB1C6]'
                  : 'p-5 bg-[#15171B] border border-[#9B8050]/20 rounded-sm space-y-3 text-xs text-[#E5E5E5]/75'
              }
            >
              <div className="flex items-center justify-between">
                <span>Reduced Animations</span>
                <button
                  onClick={() => setReducedMotion((v) => !v)}
                  className={
                    isAdmin
                      ? 'px-3 py-1.5 bg-[#04080D] border border-[#25546D] text-[#7CEBFF] rounded-[2px] cursor-pointer'
                      : 'px-3 py-1.5 bg-[#08090B] border border-[#9B8050]/35 text-[#D8C7A3] rounded-sm cursor-pointer'
                  }
                >
                  {reducedMotion ? 'On' : 'Off'}
                </button>
              </div>
              <div className={isAdmin ? 'flex items-center justify-between pt-2 border-t border-[#142D3C]' : 'flex items-center justify-between pt-2 border-t border-white/10'}>
                <span>Intro Sequence</span>
                <button
                  onClick={() => setShowSplash(true)}
                  className={
                    isAdmin
                      ? 'px-3 py-1.5 bg-[#04080D] border border-[#25546D] text-[#7CEBFF] rounded-[2px] cursor-pointer'
                      : 'px-3 py-1.5 bg-[#08090B] border border-[#9B8050]/35 text-[#D8C7A3] rounded-sm cursor-pointer'
                  }
                >
                  Replay Intro
                </button>
              </div>
              <p className={isAdmin ? 'pt-2 border-t border-[#142D3C] leading-relaxed text-[#6E92A8]' : 'pt-2 border-t border-white/10 leading-relaxed'}>
                ChestCo. After Dark ({ARCHIVE_CONSTANTS.tiktokHandle}) is an independent research archive. Citations to museums, libraries, government databases, or historical societies never imply endorsement. Paranormal claims are presented strictly as documented folklore or attributed testimony—never as scientifically established fact.
              </p>
            </section>

            <InvestigatorFieldPass
              user={user}
              isAdmin={isAdmin}
              profile={userProfile}
              accountCollections={collectionScope}
              sharedCommunity={dashboardScope?.community ?? null}
            />
          </div>
          </AdminCockpitContext.Provider>
        )}
        </Suspense>
      </main>

      {/* Desktop Quiet Footer */}
      {subView !== 'archivist' && (
      <footer className="hidden md:block border-t border-[#9B8050]/15 py-6 px-8 text-xs text-[#E5E5E5]/50">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <span>© 2026 ChestCo. After Dark · Chester County, Pennsylvania</span>
          <div className="flex items-center gap-5">
            <button onClick={() => openInteractive('games')} className="hover:text-[#D8C7A3] cursor-pointer">Games &amp; Interactive</button>
            <button onClick={() => openSubView('newspapers')} className="hover:text-[#D8C7A3] cursor-pointer">Newspapers</button>
            <button onClick={() => openSubView('gallery')} className="hover:text-[#D8C7A3] cursor-pointer">Media Index</button>
            <button onClick={() => openSubView('municipalities')} className="hover:text-[#D8C7A3] cursor-pointer">73 Municipalities</button>
            <button onClick={() => openSubView('tiktok')} className="hover:text-[#D8C7A3] cursor-pointer">
              TikTok @chestcoafterdark
            </button>
          </div>
        </div>
      </footer>
      )}

      {/* Mobile 5-Button Bottom Navigation Bar (Home | Archive | Map | Submit | Profile) */}
      <nav
        aria-label="Primary navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 min-h-[60px] pb-[env(safe-area-inset-bottom,0px)] bg-[#08090B] border-t border-[#9B8050]/25 grid grid-cols-5 items-center"
      >
        {(
          [
            ['home', 'Home', HomeIcon],
            ['archive', 'Archive', Archive],
            ['map', 'Map', MapIcon],
            ['submit', 'Submit', Send],
            ['profile', 'Profile', UserIcon],
          ] as const
        ).map(([id, label, Icon]) => {
          const active = activeTab === id && !subView;
          return (
            <button
              key={id}
              onClick={() => navigateTab(id)}
              aria-current={active ? "page" : undefined}
              aria-label={label}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-[#D8C7A3] ${
                active ? 'text-[#B32632]' : 'text-[#D8C7A3]/65 hover:text-[#E5E5E5]'
              }`}
            >
              <Icon className="w-[20px] h-[20px]" />
              <span className="text-[10px] font-medium tracking-tight">{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Search Modal */}
      {searchOpen && (
        <div role="dialog" aria-modal="true" aria-label="Search archive" className="fixed inset-0 z-[70] bg-black/80 p-4 flex items-start justify-center pt-[calc(4rem+var(--header-top-pad))]">
          <div className="w-full max-w-md bg-[#15171B] border border-[#9B8050]/35 rounded-sm p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono text-[#9B8050] uppercase">Search Archive</span>
              <button onClick={() => setSearchOpen(false)} aria-label="Close archive search" className="min-h-11 min-w-11 flex items-center justify-center text-[#D8C7A3] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D8C7A3]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search case files, towns, legends..."
              className="w-full min-h-[44px] bg-[#08090B] border border-white/15 rounded-sm px-3 text-sm text-[#E5E5E5]"
            />
            <div className="max-h-60 overflow-y-auto divide-y divide-white/10">
              {searchResults.map((r) => (
                <button
                  key={r.id}
                  onClick={() => {
                    setSearchOpen(false);
                    openCaseFile(r);
                  }}
                  className="w-full text-left py-2.5 hover:text-[#D8C7A3] cursor-pointer"
                >
                  <p className="text-[11px] font-mono text-[#9B8050]">{r.caseNumber} · {r.municipality}</p>
                  <p className="text-sm">{r.title}</p>
                </button>
              ))}
              {searchQuery && searchResults.length === 0 && (
                <p className="text-xs text-[#E5E5E5]/55 py-4">No matching case files found.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-6 right-4 z-50 bg-[#15171B] border border-[#9B8050] px-4 py-2.5 rounded-sm text-xs text-[#D8C7A3] shadow-xl">
          {toast}
        </div>
      )}

      <Suspense fallback={null}>
        <PushDeliveryBridge onOpenNotificationCenter={openNotificationCenterFromPush} />
      </Suspense>
      {quickSearchOpen && (
        <Suspense fallback={null}>
          <QuickSearchPalette
            open={quickSearchOpen}
            onClose={() => setQuickSearchOpen(false)}
            cases={allCases}
            onSelectCase={(caseItem) => {
              setQuickSearchOpen(false);
              void openCaseFile(caseItem);
            }}
            onTriggerAction={handleQuickCommand}
          />
        </Suspense>
      )}
      {redTorchOpen && (
        <Suspense fallback={null}>
          <FullArchive>
            {(files) => (
              <RedLightFieldTorch
                open={redTorchOpen}
                onClose={() => setRedTorchOpen(false)}
                cases={files}
                onOpenCase={(caseItem) => {
                  setRedTorchOpen(false);
                  void openCaseFile(caseItem);
                }}
              />
            )}
          </FullArchive>
        </Suspense>
      )}
      <FloatingAmbienceButton
        avoidMobileBottomComposer={subView === 'archivist'}
        reducedMotion={reducedMotion}
      />
      <OfflineIndicator />
      <PWAInstallGuideModal />
    </div>
    </InviteContext.Provider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AudioNarrationProvider>
        <NightAmbienceProvider>
          <AppUpdateProvider><AppInner /></AppUpdateProvider>
        </NightAmbienceProvider>
      </AudioNarrationProvider>
    </ErrorBoundary>
  );
}
