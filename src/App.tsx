import type {DashboardCommunity,DashboardSection} from './lib/investigatorDashboard';
import type {AccountCollections} from './lib/investigatorProgression';
import { trackVisitor } from './lib/visitorIntelligence';
import { captureFirstCampaign, clearTouch } from './lib/campaignAttribution';
import { InviteContext, useInvite, registerProfile, recordActivity } from './lib/referrals';
import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Award,
  ChevronDown,
  Clock,
  Compass,
  Gamepad2,
  GitBranch,
  Headphones,
  Home as HomeIcon,
  Image as ImageIcon,
  Map as MapIcon,
  MessageSquare,
  Monitor,
  Newspaper,
  Menu,
  Radio,
  Search,
  Send,
  Settings,
  Shield,
  Sparkles,
  User as UserIcon,
  Video,
  X,
  Zap,
} from 'lucide-react';
import type { InteractiveSection } from './components/InteractiveHub';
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
const MUNICIPALITY_CASE_COUNTS = allCases.reduce<Record<string, number>>((acc, c) => {
  if (c.municipality) acc[c.municipality] = (acc[c.municipality] || 0) + 1;
  return acc;
}, {});
const ARCHIVE_MUNICIPALITIES = Object.keys(MUNICIPALITY_CASE_COUNTS).sort((a, b) => a.localeCompare(b));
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
const PushDeliveryBridge = React.lazy(() =>
  import('./components/PushDeliveryBridge').then((m) => ({ default: m.PushDeliveryBridge }))
);
const PodcastStudioView = React.lazy(() =>
  import('./components/PodcastStudioView').then((m) => ({ default: m.PodcastStudioView }))
);
const LiveFeedsView = React.lazy(() =>
  import('./components/LiveFeedsView').then((m) => ({ default: m.LiveFeedsView }))
);
const NewsletterPreference = React.lazy(() =>
  import('./components/NewsletterPreference').then((m) => ({ default: m.NewsletterPreference }))
);
const CaseConnectionWeb = React.lazy(() =>
  import('./components/CaseConnectionWeb').then((m) => ({ default: m.CaseConnectionWeb }))
);

type SearchToolAction = 'radar' | 'passport' | 'web' | 'evidence' | 'podcast' | 'map' | 'timeline';

interface SearchFieldTool {
  id: SearchToolAction;
  label: string;
  subtitle: string;
  keywords: string;
}

const SEARCH_FIELD_TOOLS: SearchFieldTool[] = [
  {
    id: 'podcast',
    label: 'The After Dark Podcast',
    subtitle: 'Chaptered audio episodes for all documented dossiers',
    keywords: 'podcast audio listen episode narrator michael heart broadcast studio',
  },
  {
    id: 'radar',
    label: 'Near Me Now Radar & Heatmap',
    subtitle: 'Live GPS proximity radar & era heatmap on the Field Map',
    keywords: 'near me gps radar nearby distance location find heatmap',
  },
  {
    id: 'passport',
    label: 'Haunted Chester County Passport',
    subtitle: 'Check-in wax seals & explorer milestones in Community',
    keywords: 'passport stamp seal badge check in explorer community',
  },
  {
    id: 'web',
    label: 'Case Connection Web',
    subtitle: 'Visual red-thread board linking cases on the Case Archive',
    keywords: 'web corkboard connections links threads graph archive',
  },
  {
    id: 'evidence',
    label: 'Evidence & Field Sketch Board',
    subtitle: 'Moderated field plates & sketches on Submit an Experience',
    keywords: 'evidence photo sketch board gallery pictures submit',
  },
  {
    id: 'map',
    label: 'Chester County Field Map',
    subtitle: 'County-wide vector atlas, heatmap & public-access markers',
    keywords: 'map atlas pins coordinates gps road trip',
  },
  {
    id: 'timeline',
    label: 'Archive Timeline Filter (1725–Now)',
    subtitle: 'Era tabs & year slider built into the Case Archive',
    keywords: 'timeline chronology history 1725 era dates',
  },
];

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
  null, 'case-detail', 'newspapers', 'gallery', 'archivist', 'admin', 'tiktok', 'municipalities', 'community', 'interactive', 'podcast', 'live-feeds',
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
  const initialPodcastRoute = useMemo(() => {
    try {
      return /^\/podcast\/?$/i.test(window.location.pathname);
    } catch {
      return false;
    }
  }, []);
  const initialScreenSaver = useMemo(() => {
    try {
      return new URLSearchParams(window.location.search).get('screensaver') === '1';
    } catch {
      return false;
    }
  }, []);
  const [screenSaverMode, setScreenSaverMode] = useState<boolean>(initialScreenSaver);
  const [showSplash, setShowSplash] = useState(
    () =>
      initialScreenSaver ||
      (!initialPodcastRoute && !initialPushRoute.open && !restoredView && window.location.hash !== '#archive-home')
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
  const [subView, setSubView] = useState<SubView>(initialPodcastRoute ? 'podcast' : (restoredView?.subView ?? null));
  const [interactiveSection, setInteractiveSection] = useState<InteractiveSection>('games');
  const [profileTab, setProfileTab] = useState<'profile' | 'field-log' | 'messages' | 'settings'>('profile');
  const [menuSettingsOpen, setMenuSettingsOpen] = useState(false);
  const [showFieldPass, setShowFieldPass] = useState(false);
  const [showOfflineManager, setShowOfflineManager] = useState(false);
  const [showWorkspace, setShowWorkspace] = useState(false);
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

  // Unified Global Archive Search & filters
  const [searchQuery, setSearchQuery] = useState('');
  const [archiveCategory, setArchiveCategory] = useState<'All' | ArchiveCategory>('All');
  const [archiveMunicipality, setArchiveMunicipality] = useState<string>('All');
  const [archiveEra, setArchiveEra] = useState<'all' | 'colonial' | 'nineteenth' | 'twentieth' | 'modern'>('all');
  const [archiveMaxYear, setArchiveMaxYear] = useState<number>(2026);
  const [archiveSort, setArchiveSort] = useState<'newest' | 'oldest' | 'era-newest' | 'era-oldest' | 'title'>('newest');
  const [archiveWebOpen, setArchiveWebOpen] = useState<boolean>(true);
  const [communityInitialView, setCommunityInitialView] = useState<'field' | 'polls' | 'passport'>('field');
  const [searchOpen, setSearchOpen] = useState(false);
  const [homeSearchFocused, setHomeSearchFocused] = useState(false);
  const [searchHighlightIdx, setSearchHighlightIdx] = useState(0);
  const fieldSaver = useFieldSaver();

  useEffect(() => {
    setSearchHighlightIdx(0);
  }, [searchQuery, searchOpen]);

  // Global keyboard shortcut: '/' or Cmd/Ctrl+K opens unified Global Archive Search
  useEffect(() => {
    if (showSplash) return;
    const onGlobalKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setQuickMenuOpen(false);
        setSearchOpen((v) => !v);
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
        setSearchOpen(true);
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

  // Defer non-critical Firestore connectivity & TikTok load until browser is idle so first paint is instant
  useEffect(() => {
    const runDeferred = () => {
      testConnection();
      void loadTikToks();
    };
    let idleId: number | null = null;
    let fallbackTimer: number | null = null;
    const ric = (globalThis as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
    if (typeof ric === 'function') {
      idleId = ric(runDeferred, { timeout: 900 });
    } else {
      fallbackTimer = window.setTimeout(runDeferred, 320);
    }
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
      const cic = (globalThis as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;
      if (idleId !== null && typeof cic === 'function') {
        cic(idleId);
      }
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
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
    const eraRanges: Record<typeof archiveEra, [number, number]> = {
      all: [1650, 2026],
      colonial: [1650, 1799],
      nineteenth: [1800, 1899],
      twentieth: [1900, 1999],
      modern: [2000, 2026],
    };
    const [eraMin, eraMax] = eraRanges[archiveEra];
    const scoped = allCases.filter((c) => {
      if (archiveCategory !== 'All' && c.category !== archiveCategory) return false;
      if (archiveMunicipality !== 'All' && c.municipality !== archiveMunicipality) return false;
      const yr = c.earliestYear ?? 1850;
      if (yr < eraMin || yr > eraMax || yr > archiveMaxYear) return false;
      return true;
    });
    if (searchQuery.trim()) {
      return fuzzyFilterCases(scoped, searchQuery).map((hit) => hit.caseItem);
    }
    const caseNumVal = (cn: string) => Number(cn.replace(/\D/g, '')) || 0;
    const dateVal = (d?: string) => (d ? Date.parse(d) || 0 : 0);
    return [...scoped].sort((a, b) => {
      if (archiveSort === 'newest') {
        const diff = dateVal(b.dateAdded || b.dateLastReviewed) - dateVal(a.dateAdded || a.dateLastReviewed);
        return diff !== 0 ? diff : caseNumVal(b.caseNumber) - caseNumVal(a.caseNumber);
      }
      if (archiveSort === 'oldest') {
        const diff = dateVal(a.dateAdded || a.dateLastReviewed) - dateVal(b.dateAdded || b.dateLastReviewed);
        return diff !== 0 ? diff : caseNumVal(a.caseNumber) - caseNumVal(b.caseNumber);
      }
      if (archiveSort === 'era-newest') {
        const diff = (b.earliestYear ?? 1850) - (a.earliestYear ?? 1850);
        return diff !== 0 ? diff : caseNumVal(b.caseNumber) - caseNumVal(a.caseNumber);
      }
      if (archiveSort === 'era-oldest') {
        const diff = (a.earliestYear ?? 1850) - (b.earliestYear ?? 1850);
        return diff !== 0 ? diff : caseNumVal(a.caseNumber) - caseNumVal(b.caseNumber);
      }
      return a.title.localeCompare(b.title);
    });
  }, [allCases, archiveCategory, archiveMunicipality, archiveEra, archiveMaxYear, archiveSort, searchQuery]);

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
    setActiveTab('profile');
    setSubView(null);
    setSelectedCase(null);
    if (section === 'messaging') {
      setProfileTab('messages');
    } else {
      setProfileTab('field-log');
      if (section === 'workspace') setShowWorkspace(true);
    }
    setSectionRequests(previous=>({...previous,[section]:previous[section]+1}));
    window.setTimeout(() => {
      const target=document.getElementById('profile-'+section);
      target?.focus({preventScroll:true});
      target?.scrollIntoView({behavior:reducedMotion?'auto':'smooth',block:'start'});
    }, 60);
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

  const handleTogglePushAlerts = () => {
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
  };

  // Unified Global Archive Search: typo-tolerant fuzzy case hits + matching field tools
  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return fuzzyFilterCases(allCases, searchQuery)
      .slice(0, 8)
      .map((hit) => hit.caseItem);
  }, [allCases, searchQuery]);

  const matchingSearchTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return SEARCH_FIELD_TOOLS.slice(0, 4);
    return SEARCH_FIELD_TOOLS.filter((tool) =>
      `${tool.label} ${tool.subtitle} ${tool.keywords}`.toLowerCase().includes(q)
    ).slice(0, 4);
  }, [searchQuery]);

  const unifiedSearchEntries = useMemo(() => {
    const items: Array<
      | { kind: 'case'; id: string; caseItem: CaseCard }
      | { kind: 'tool'; id: string; tool: SearchFieldTool }
    > = searchResults.map((caseItem) => ({ kind: 'case', id: `case:${caseItem.id}`, caseItem }));
    for (const tool of matchingSearchTools) {
      items.push({ kind: 'tool', id: `tool:${tool.id}`, tool });
    }
    return items;
  }, [searchResults, matchingSearchTools]);

  const handleSearchToolAction = (action: SearchToolAction) => {
    setQuickMenuOpen(false);
    setSearchOpen(false);
    setHomeSearchFocused(false);
    if (action === 'radar' || action === 'map') navigateTab('map');
    else if (action === 'passport') {
      setCommunityInitialView('passport');
      openSubView('community');
    } else if (action === 'web') {
      setArchiveWebOpen(true);
      navigateTab('archive');
    } else if (action === 'evidence') navigateTab('submit');
    else if (action === 'podcast') openSubView('podcast');
    else if (action === 'timeline') {
      navigateTab('archive');
      window.setTimeout(() => {
        document.getElementById('archive-timeline-filter')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 120);
    }
  };

  const { ambienceOn, audioUnlocked, setAmbienceOn } = useNightAmbience();

  const openScreenSaverMode = () => {
    setQuickMenuOpen(false);
    setSearchOpen(false);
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
          screenSaverMode={screenSaverMode}
          caseCount={allCases.length}
        />
        <Suspense fallback={null}>
          <PushDeliveryBridge onOpenNotificationCenter={openNotificationCenterFromPush} />
        </Suspense>
        <FloatingAmbienceButton
          onSplash
          reducedMotion={reducedMotion}
          nightVision={nightVision}
          onToggleNightVision={() => setNightVision((v) => !v)}
        />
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
            <nav id="archive-quick-menu" aria-label="Explore archive" className="absolute top-full left-[max(0.5rem,env(safe-area-inset-left,0px))] sm:left-4 z-[66] w-[min(320px,calc(100vw-16px))] max-h-[calc(100dvh-132px-var(--header-top-pad)-env(safe-area-inset-bottom,0px))] md:max-h-[calc(100dvh-76px-var(--header-top-pad))] overflow-y-auto overscroll-contain touch-pan-y ios-scroll bg-[#08090B] border border-[#9B8050]/50 rounded-b-lg shadow-xl p-3 pb-5 space-y-1">
              {/* Primary Community & Broadcast */}
              <p className="px-3 pt-1 pb-1.5 text-[10px] font-mono uppercase tracking-[0.2em] text-[#9B8050]">
                Community &amp; Broadcast
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuickMenuOpen(false);
                  openSubView('chat');
                }}
                className="flex w-full min-h-[42px] items-center justify-between text-left px-3 py-2 text-sm font-medium text-[#F5EFE3] hover:bg-[#9B8050]/15 rounded cursor-pointer"
              >
                <span className="inline-flex items-center gap-2.5">
                  <MessageSquare className="w-4 h-4 text-[#D43B47] shrink-0" aria-hidden="true" />
                  <span>LIVE! Chat</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setQuickMenuOpen(false);
                  openSubView('live-feeds');
                }}
                className="flex w-full min-h-[42px] items-center gap-2.5 text-left px-3 py-2 text-sm font-medium text-[#F5EFE3] hover:bg-[#9B8050]/15 rounded cursor-pointer"
              >
                <Video className="w-4 h-4 text-[#D43B47] shrink-0" aria-hidden="true" />
                <span>Live Feeds</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setQuickMenuOpen(false);
                  setCommunityInitialView('field');
                  openSubView('community');
                }}
                className="flex w-full min-h-[42px] items-center gap-2.5 text-left px-3 py-2 text-sm font-medium text-[#F5EFE3] hover:bg-[#9B8050]/15 rounded cursor-pointer"
              >
                <Shield className="w-4 h-4 text-[#C0A36A] shrink-0" aria-hidden="true" />
                <span>After Dark Community</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setQuickMenuOpen(false);
                  openSubView('podcast');
                }}
                className="flex w-full min-h-[42px] items-center gap-2.5 text-left px-3 py-2 text-sm font-medium text-[#F5EFE3] hover:bg-[#9B8050]/15 rounded cursor-pointer"
              >
                <Headphones className="w-4 h-4 text-[#C0A36A] shrink-0" aria-hidden="true" />
                <span>The After Dark Podcast</span>
              </button>
              <button
                type="button"
                onClick={() => openInteractive('games')}
                className="flex w-full min-h-[42px] items-center gap-2.5 text-left px-3 py-2 text-sm font-medium text-[#F5EFE3] hover:bg-[#9B8050]/15 rounded cursor-pointer"
              >
                <Gamepad2 className="w-4 h-4 text-[#C0A36A] shrink-0" aria-hidden="true" />
                <span>Games &amp; Interactive</span>
              </button>

              <div className="border-t border-[#9B8050]/20 my-2" />

              {/* Core Archive Navigation */}
              <p className="px-3 pt-1 pb-1 text-[10px] font-mono uppercase tracking-[0.2em] text-[#9B8050]">
                Archive &amp; Field Tools
              </p>
              {(
                [
                  ['home', 'Home'],
                  ['profile', 'Profile'],
                  ['archive', 'Historical Archive'],
                  ['map', 'Location Map'],
                  ['submit', 'Submit an Experience'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setQuickMenuOpen(false);
                    navigateTab(id);
                  }}
                  className="block w-full min-h-[40px] text-left px-3 py-2 text-sm text-[#E5E5E5] hover:bg-[#9B8050]/15 rounded cursor-pointer"
                >
                  {label}
                </button>
              ))}

              <div className="border-t border-[#9B8050]/20 my-2" />

              {/* Live Instruments & Reference */}
              <p className="px-3 pt-1 pb-1 text-[10px] font-mono uppercase tracking-[0.2em] text-[#9B8050]">
                Live Scanners &amp; Reference
              </p>
              {(
                [
                  ['/paranormal-watch-lab.html', 'Ghost Hunt (Camera Game)'],
                  ['/spirit-box-evp.html', 'Spirit Box EVP Scanner'],
                  ['/sources/', 'Research Sources'],
                  ['/statistics/', 'Archive Statistics'],
                  ['/trust/', 'Trust & Safety'],
                ] as const
              ).map(([href, label]) => (
                <a
                  key={href}
                  href={href}
                  onClick={() => setQuickMenuOpen(false)}
                  className="block px-3 py-2 text-sm text-[#D8C7A3]/90 hover:bg-[#9B8050]/15 rounded"
                >
                  {label}
                </a>
              ))}

              <div className="border-t border-[#9B8050]/20 my-2" />

              {/* Collapsible Settings Drawer inside Hamburger Menu */}
              <div>
                <button
                  type="button"
                  aria-expanded={menuSettingsOpen}
                  onClick={() => setMenuSettingsOpen((v) => !v)}
                  className="flex w-full min-h-[44px] items-center justify-between px-3 py-2.5 text-sm font-medium text-[#EFE3C8] bg-[#12151C] hover:bg-[#1B1F29] border border-[#9B8050]/30 rounded cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Settings className="w-4 h-4 text-[#C0A36A] shrink-0" aria-hidden="true" />
                    <span>Settings</span>
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#9B8050] transition-transform ${menuSettingsOpen ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>

                <div className={menuSettingsOpen ? 'mt-2 space-y-1 pl-1 border-l border-[#9B8050]/25' : 'hidden'}>
                  <button
                    type="button"
                    aria-pressed={nightVision}
                    onClick={() => {
                      setNightVision((v) => !v);
                      showToast(!nightVision ? 'Night-Vision Red-Light Mode enabled.' : 'Night-Vision Mode off.');
                    }}
                    className="flex w-full min-h-[40px] items-center justify-between text-left px-3 py-2 text-xs text-[#D8C7A3] hover:bg-[#9B8050]/15 rounded cursor-pointer"
                  >
                    <span>Night-Vision Red-Light</span>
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
                    className="flex w-full min-h-[40px] items-center justify-between text-left px-3 py-2 text-xs text-[#D8C7A3] hover:bg-[#9B8050]/15 rounded cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5 text-[#9B8050] shrink-0" aria-hidden="true" />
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
                    className="flex w-full min-h-[40px] items-center justify-between text-left px-3 py-2 text-xs text-[#D8C7A3] hover:bg-[#9B8050]/15 rounded cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Monitor className="w-3.5 h-3.5 text-[#9B8050] shrink-0" aria-hidden="true" />
                      <span>Screen Saver Mode</span>
                    </span>
                    <span className="font-mono text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded-sm border border-[#9B8050]/40">
                      IDLE
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={!pushOptedOut}
                    onClick={handleTogglePushAlerts}
                    className="flex w-full min-h-[40px] items-center justify-between text-left px-3 py-2 text-xs text-[#D8C7A3] hover:bg-[#9B8050]/15 rounded cursor-pointer"
                  >
                    <span>Push Dispatch Alerts</span>
                    <span
                      className={`font-mono text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded-sm border ${
                        pushOptedOut
                          ? 'border-red-500/45 text-red-300'
                          : 'border-emerald-500/45 text-emerald-300'
                      }`}
                    >
                      {pushOptedOut ? 'OFF' : 'ON'}
                    </span>
                  </button>
                  <AppRefreshMenuItem />
                  <PWAInstallMenuItem onAction={() => setQuickMenuOpen(false)} />
                  <button
                    type="button"
                    onClick={() => {
                      setQuickMenuOpen(false);
                      setProfileTab('settings');
                      navigateTab('profile');
                    }}
                    className="block w-full text-left px-3 py-2 text-xs font-mono text-[#C0A36A] hover:text-white hover:bg-[#9B8050]/15 rounded cursor-pointer"
                  >
                    All Profile Settings →
                  </button>
                </div>
              </div>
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
                if (url === '/timeline/' || url === '/archive/') {
                  navigateTab('archive');
                  if (url === '/timeline/') {
                    window.setTimeout(() => {
                      document.getElementById('archive-timeline-filter')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }, 120);
                  }
                } else if (url === '/podcast/' || url === '/podcast') openSubView('podcast');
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
          <button
            type="button"
            onClick={() => {
              setQuickMenuOpen(false);
              openSubView('live-feeds');
            }}
            aria-label="Live Feeds"
            title="Live Feeds"
            className={`min-w-[32px] sm:min-w-[36px] min-h-[40px] flex items-center justify-center gap-1.5 text-sm font-medium cursor-pointer transition-colors lg:mr-1 ${
              subView === 'live-feeds'
                ? 'text-[#E5E5E5] border-b border-[#B32632]'
                : 'text-[#D8C7A3] hover:text-[#E5E5E5]'
            }`}
          >
            <Video className="w-[18px] h-[18px]" aria-hidden="true" />
            <span className="hidden lg:inline">Live Feeds</span>
          </button>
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

      {/* Floating Ghost Hunt Scanner Game emblem — anchored directly underneath the Moon Phase icon on Home */}
      <a
        href="./paranormal-watch-lab.html"
        data-visitor-event="game_banner_click"
        onClick={() => trackVisitor('investigation_game')}
        aria-label="Launch Ghost Hunt paranormal scanner game"
        title="Ghost Hunt Scanner Game"
        className={`fixed ${
          activeTab === 'home' && !subView
            ? 'top-[calc(118px+var(--header-top-pad))]'
            : 'top-[calc(66px+var(--header-top-pad))]'
        } right-3.5 md:right-5 z-[54] w-11 h-11 rounded-full backdrop-blur-md flex items-center justify-center transition-all duration-200 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D8C7A3] bg-[#0D0F14]/80 hover:bg-[#220B0E]/95 border border-[#B32632]/75 hover:border-[#F2A6AC] shadow-[0_6px_20px_rgba(0,0,0,0.7),0_0_14px_rgba(179,38,50,0.28)]`}
      >
        <svg width="26" height="26" viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="27" stroke="#9B8050" strokeOpacity=".55" strokeWidth="1.8" strokeDasharray="4 4" />
          <circle cx="32" cy="32" r="18" stroke="#D8C7A3" strokeOpacity=".6" strokeWidth="1.4" />
          <line x1="32" y1="32" x2="50" y2="16" stroke="#FF4D58" strokeWidth="2.2" strokeLinecap="round" />
          <path
            d="M23 35c0-6.2 4-11 9-11s9 4.8 9 11v7.5c0 1-1.1 1.5-1.9.9l-2.1-1.6-2.2 1.8a1.2 1.2 0 0 1-1.6 0L32 42l-1.2 1.6a1.2 1.2 0 0 1-1.6 0l-2.2-1.8-2.1 1.6c-.8.6-1.9.1-1.9-.9V35Z"
            fill="#F5EFE3"
            fillOpacity=".95"
          />
          <circle cx="29" cy="33" r="1.7" fill="#08090B" />
          <circle cx="35" cy="33" r="1.7" fill="#08090B" />
        </svg>
      </a>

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
                onOpenWorkspace={(c)=>{navigateTab('profile');setProfileTab('field-log');setShowWorkspace(true);setWorkspaceCaseId(c.id);}}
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
                An archive administrator has temporarily paused AI inquiries for maintenance. All {catalog.cases.length} Chester County case files remain open for browsing.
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
          <FullArchive>
            {(files) => (
              <>
                <CommunityHub
                  cases={files}
                  onOpenCase={openCaseFile}
                  initialView={communityInitialView}
                  onOpenProfileTab={(t) => {
                    setProfileTab(t);
                    navigateTab('profile');
                  }}
                />
                <ArchiveIntelligence cases={files} onOpenCase={openCaseFile} />
              </>
            )}
          </FullArchive>
        ) : subView === 'podcast' ? (
          <PodcastStudioView
            cases={allCases}
            onOpenCase={openCaseFile}
            onBack={() => navigateTab('archive')}
          />
        ) : subView === 'live-feeds' ? (
          <LiveFeedsView
            onBack={() => navigateTab('archive')}
            onOpenPodcast={() => openSubView('podcast')}
          />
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
        ) : activeTab === 'home' ? (
          /* ================= HOME SCREEN ================= */
          <div className="space-y-12">
            {/* Cinematic Hero Banner */}
            <section className="relative border border-[#9B8050]/25 rounded-sm bg-[#15171B] min-h-[360px] sm:min-h-[410px] flex items-end">
              <div className="absolute inset-0 overflow-hidden rounded-sm pointer-events-none">
                <img
                  src={ARCHIVE_CONSTANTS.heroMistBg}
                  alt="Atmospheric midnight mist over rolling hills"
                  fetchPriority="high"
                  decoding="async"
                  className="absolute inset-0 w-full h-full object-cover opacity-55"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#08090B] via-[#08090B]/70 to-[#08090B]/30" />
              </div>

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

                {/* Live Search Card inside Hero — exact original look, upgraded with typo-tolerant fuzzy case & field-tool dropdown */}
                <div className="relative w-full lg:w-80 bg-[#08090B]/85 backdrop-blur-sm border border-[#9B8050]/30 p-4 rounded-sm space-y-2">
                  <label htmlFor="home-search" className="text-[11px] font-mono text-[#9B8050] uppercase tracking-wider">
                    Global Archive Search
                  </label>
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#9B8050] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="home-search"
                      value={searchQuery}
                      onFocus={() => setHomeSearchFocused(true)}
                      onBlur={() => window.setTimeout(() => setHomeSearchFocused(false), 180)}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setHomeSearchFocused(true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          setHomeSearchFocused(false);
                          return;
                        }
                        if (e.key === 'ArrowDown' && unifiedSearchEntries.length > 0) {
                          e.preventDefault();
                          setSearchHighlightIdx((i) => (i + 1) % unifiedSearchEntries.length);
                          return;
                        }
                        if (e.key === 'ArrowUp' && unifiedSearchEntries.length > 0) {
                          e.preventDefault();
                          setSearchHighlightIdx((i) => (i - 1 + unifiedSearchEntries.length) % unifiedSearchEntries.length);
                          return;
                        }
                        if (e.key === 'Enter' && searchQuery.trim()) {
                          e.preventDefault();
                          const picked = unifiedSearchEntries[searchHighlightIdx];
                          if (picked?.kind === 'case') {
                            setHomeSearchFocused(false);
                            void openCaseFile(picked.caseItem);
                          } else if (picked?.kind === 'tool') {
                            handleSearchToolAction(picked.tool.id);
                          } else {
                            setHomeSearchFocused(false);
                            navigateTab('archive');
                          }
                        }
                      }}
                      placeholder="Paoli, Duffy's Cut, West Chester..."
                      className="w-full min-h-[42px] bg-[#15171B] border border-white/15 rounded-sm pl-9 pr-3 text-sm text-[#E5E5E5] focus:outline-none focus:border-[#B32632] focus-visible:ring-2 focus-visible:ring-[#D8C7A3]"
                    />
                  </div>
                  <p className="text-[11px] text-[#E5E5E5]/55">
                    Press Enter to filter {stats.publishedCases} published dossiers
                  </p>

                  {/* Instant Fuzzy Results & Field Tools Dropdown (inherits Quick Search power while keeping hero box identical) */}
                  {homeSearchFocused && searchQuery.trim().length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-[#0B0D12] border border-[#9B8050]/55 rounded-sm shadow-2xl max-h-80 overflow-y-auto divide-y divide-white/10">
                      {unifiedSearchEntries.length === 0 ? (
                        <p className="p-3 text-xs text-[#E5E5E5]/60">No matching case files or field tools.</p>
                      ) : (
                        unifiedSearchEntries.map((entry, idx) => {
                          const active = idx === searchHighlightIdx;
                          if (entry.kind === 'case') {
                            return (
                              <button
                                key={entry.id}
                                type="button"
                                onMouseDown={(ev) => ev.preventDefault()}
                                onMouseEnter={() => setSearchHighlightIdx(idx)}
                                onClick={() => {
                                  setHomeSearchFocused(false);
                                  void openCaseFile(entry.caseItem);
                                }}
                                className={`w-full text-left px-3 py-2.5 cursor-pointer transition-colors ${
                                  active ? 'bg-[#261215]' : 'hover:bg-[#151820]'
                                }`}
                              >
                                <p className="text-[10px] font-mono text-[#C0A36A] truncate">
                                  {entry.caseItem.caseNumber} · {entry.caseItem.municipality}
                                </p>
                                <p className="text-xs font-medium text-[#F5EFE3] truncate">
                                  {entry.caseItem.title}
                                </p>
                              </button>
                            );
                          }
                          return (
                            <button
                              key={entry.id}
                              type="button"
                              onMouseDown={(ev) => ev.preventDefault()}
                              onMouseEnter={() => setSearchHighlightIdx(idx)}
                              onClick={() => handleSearchToolAction(entry.tool.id)}
                              className={`w-full text-left px-3 py-2.5 cursor-pointer transition-colors ${
                                active ? 'bg-[#211B11]' : 'hover:bg-[#151820]'
                              }`}
                            >
                              <p className="text-[10px] font-mono uppercase text-[#9B8050]">
                                Field Tool
                              </p>
                              <p className="text-xs font-medium text-[#EFE3C8] truncate">
                                {entry.tool.label}
                              </p>
                              <p className="text-[11px] text-[#E5E5E5]/60 truncate">
                                {entry.tool.subtitle}
                              </p>
                            </button>
                          );
                        })
                      )}
                      <button
                        type="button"
                        onMouseDown={(ev) => ev.preventDefault()}
                        onClick={() => {
                          setHomeSearchFocused(false);
                          navigateTab('archive');
                        }}
                        className="w-full text-left px-3 py-2 text-[11px] font-mono text-[#D8C7A3] hover:bg-[#151820] cursor-pointer"
                      >
                        Filter full archive for “{searchQuery.trim()}” →
                      </button>
                    </div>
                  )}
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
            {/* The After Dark Podcast Studio Banner — immediate access directly below the featured case */}
            <section aria-label="The After Dark Podcast Broadcast Studio">
              <button
                type="button"
                onClick={() => openSubView('podcast')}
                aria-label="Open The After Dark Podcast Studio"
                className="group relative w-full text-left block overflow-hidden rounded-sm border border-[#9B8050]/45 bg-[#0D0F14] p-5 sm:p-8 hover:border-[#D8C7A3]/80 hover:shadow-[0_14px_40px_rgba(0,0,0,0.6)] transition-all cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D8C7A3]"
              >
                <img
                  src={`${import.meta.env.BASE_URL}assets/podcast-studio-backdrop.jpg`}
                  alt=""
                  aria-hidden="true"
                  loading="lazy"
                  decoding="async"
                  className="absolute inset-0 w-full h-full object-cover opacity-45 group-hover:opacity-55 transition-opacity"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#08090B]/95 via-[#08090B]/82 to-[#08090B]/50 pointer-events-none" />
                <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                  <div className="flex items-center gap-4 min-w-0">
                    <div
                      className="relative flex h-[64px] w-[64px] shrink-0 items-center justify-center rounded-sm border border-[#C0A36A]/55 bg-[#0A0C10]/90 shadow-[0_0_24px_rgba(192,163,106,0.2)]"
                      aria-hidden="true"
                    >
                      <Headphones className="w-7 h-7 text-[#E4D5B4]" />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <p className="text-[10px] sm:text-xs font-mono uppercase tracking-[0.18em] text-[#D8C7A3] flex items-center gap-1.5">
                        <Radio className="w-3.5 h-3.5 text-[#B32632] shrink-0" />
                        Audio Archive Broadcast Studio · {allCases.length} Full Episodes
                      </p>
                      <h2 className="text-3xl sm:text-4xl font-editorial font-semibold tracking-wide text-[#F5EFE3] leading-tight">
                        The After Dark Podcast
                      </h2>
                      <p className="text-sm text-[#E5E5E5]/80 max-w-xl">
                        Listen to chaptered investigations of every Chester County case file with dual narrators and linked case artwork.
                      </p>
                    </div>
                  </div>
                  <span className="flex min-h-[48px] w-full sm:w-auto shrink-0 items-center justify-center gap-2.5 rounded-sm border border-[#B32632] bg-[#8B0000] px-6 py-3 text-xs font-mono font-semibold uppercase tracking-wider text-white transition-colors group-hover:bg-[#B32632] whitespace-nowrap">
                    Open Podcast Studio
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14" /><path d="m12 5 7 7-7 7" /></svg>
                  </span>
                </div>
              </button>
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

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-[#15171B] p-4 border border-[#9B8050]/20 rounded-sm">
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
                aria-label="Filter by category"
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
                aria-label="Filter by municipality"
                className="min-h-[42px] bg-[#08090B] border border-white/15 rounded-sm px-3 text-sm text-[#E5E5E5]"
              >
                <option value="All">All 73 Municipalities</option>
                {CHESTER_COUNTY_MUNICIPALITIES.map((m) => (
                  <option key={m.name} value={m.name}>{m.name}</option>
                ))}
              </select>
              <select
                value={archiveSort}
                onChange={(e) => setArchiveSort(e.target.value as typeof archiveSort)}
                aria-label="Sort archive entries"
                className="min-h-[42px] bg-[#08090B] border border-white/15 rounded-sm px-3 text-sm text-[#E5E5E5]"
              >
                <option value="newest">Newest → Oldest Entries</option>
                <option value="oldest">Oldest → Newest Entries</option>
                <option value="era-newest">Historical Era: Newest → Oldest</option>
                <option value="era-oldest">Historical Era: Oldest → Newest</option>
                <option value="title">Title (A–Z)</option>
              </select>
            </div>

            {/* Case Connection Web — embedded right underneath the search / category / municipality bar */}
            <section
              aria-label="Chester County Case Connection Web"
              className="rounded-sm border border-[#9B8050]/30 bg-[#12141A] overflow-hidden"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[#9B8050]/20 bg-[#0D0F14]">
                <div className="flex items-center gap-2">
                  <GitBranch className="w-4 h-4 text-[#C0A36A]" aria-hidden="true" />
                  <span className="text-xs font-mono uppercase tracking-[0.18em] text-[#EFE3C8]">
                    Case Connection Web
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setArchiveWebOpen((v) => !v)}
                  aria-expanded={archiveWebOpen}
                  className="text-xs font-mono text-[#D8C7A3] hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>{archiveWebOpen ? 'Collapse Web' : 'Expand Web'}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${archiveWebOpen ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              </div>
              {archiveWebOpen && (
                <div className="p-3 sm:p-4">
                  <FullArchive>
                    {(files) => (
                      <CaseConnectionWeb
                        cases={files}
                        onOpenCase={openCaseFile}
                        reducedMotion={reducedMotion}
                      />
                    )}
                  </FullArchive>
                </div>
              )}
            </section>

            {/* Interactive Timeline Slider & Era Tabs — live-filters the Chester County Case Archive */}
            <section
              id="archive-timeline-filter"
              aria-label="Filter Archive by Historical Era and Timeline Year"
              className="bg-[#15171B] border border-[#9B8050]/25 rounded-sm p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#C0A36A] inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  Interactive Timeline Filter (1725–Now)
                </span>
                <span className="text-xs font-mono text-[#D8C7A3] tabular-nums">
                  Through <strong className="text-[#F5EFE3]">{archiveMaxYear}</strong>
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Historical era tabs">
                {(
                  [
                    { id: 'all', label: 'All Eras (1725–Now)' },
                    { id: 'colonial', label: 'Colonial & Rev. (1700–1799)' },
                    { id: 'nineteenth', label: '19th Century (1800–1899)' },
                    { id: 'twentieth', label: '20th Century (1900–1999)' },
                    { id: 'modern', label: '21st Century (2000–Now)' },
                  ] as const
                ).map((era) => {
                  const active = archiveEra === era.id;
                  return (
                    <button
                      key={era.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setArchiveEra(era.id)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-sm border text-xs font-mono cursor-pointer whitespace-nowrap transition-colors ${
                        active
                          ? 'bg-[#8B0000] border-[#B32632] text-white'
                          : 'bg-[#08090B] border-white/15 text-[#D8C7A3] hover:border-[#C0A36A]/60 hover:text-white'
                      }`}
                    >
                      {era.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
                <label htmlFor="archive-timeline-slider" className="text-xs font-mono text-[#9B8050] shrink-0">
                  Timeline Year Ceiling
                </label>
                <input
                  id="archive-timeline-slider"
                  type="range"
                  min={1725}
                  max={2026}
                  value={archiveMaxYear}
                  onChange={(e) => setArchiveMaxYear(Number(e.target.value))}
                  aria-label="Filter case archive by maximum historical year"
                  className="flex-1 accent-[#B32632] cursor-pointer"
                />
                <span className="text-xs font-mono text-[#9B8050] shrink-0 tabular-nums">1725 — 2026</span>
              </div>
            </section>

            <p className="text-xs text-[#D8C7A3]/80 tabular-nums">
              Showing {filteredCases.length} of {allCases.length} published case files
              {(archiveCategory !== 'All' ||
                archiveMunicipality !== 'All' ||
                archiveEra !== 'all' ||
                archiveMaxYear < 2026 ||
                searchQuery) && (
                <button
                  type="button"
                  onClick={() => {
                    setArchiveCategory('All');
                    setArchiveMunicipality('All');
                    setArchiveEra('all');
                    setArchiveMaxYear(2026);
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

            <section aria-label="Explore cases by municipality" className="space-y-4 pt-6 border-t border-white/10">
              <h2 className="text-3xl font-editorial text-[#E5E5E5] border-b border-white/10 pb-2">
                Explore by Municipality
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {ARCHIVE_MUNICIPALITIES.map((name) => {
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
                        {MUNICIPALITY_CASE_COUNTS[name]} case files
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
            <FullArchive>
              {(files) => (
                <SubmitSightingView
                  user={user}
                  onRequireSignIn={handleSignIn}
                  cases={files}
                  onOpenCase={openCaseFile}
                />
              )}
            </FullArchive>
          )
        ) : (
          /* ================= PROFILE / FIELD LOG / MESSAGES / SETTINGS ================= */
          <AdminCockpitContext.Provider value={isAdmin}>
          <div className="space-y-6 max-w-4xl mx-auto pb-10">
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
                  <p className="text-[10px] font-mono uppercase tracking-[0.22em] text-[#FF7A85] mb-1.5">
                    Verified Administrator Command Bridge · Red Clearance
                  </p>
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

            {/* Clean 4-Tab Profile Organizer */}
            <nav
              aria-label="Profile sections"
              className="flex flex-wrap gap-1.5 p-1.5 bg-[#12141A] border border-[#9B8050]/30 rounded-sm"
            >
              {(
                [
                  { id: 'profile', label: 'Profile', icon: UserIcon },
                  { id: 'field-log', label: 'Field Log & Badges', icon: Award },
                  { id: 'messages', label: 'Messages', icon: MessageSquare },
                  { id: 'settings', label: 'Settings', icon: Settings },
                ] as const
              ).map((tabItem) => {
                const Icon = tabItem.icon;
                const active = profileTab === tabItem.id;
                return (
                  <button
                    key={tabItem.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setProfileTab(tabItem.id)}
                    className={`min-h-[42px] px-4 py-2 text-xs font-medium rounded-sm inline-flex items-center gap-2 cursor-pointer whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#8B0000] text-white'
                        : 'text-[#D8C7A3]/80 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{tabItem.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* TAB 1: PROFILE OVERVIEW */}
            {profileTab === 'profile' && (
              <div className="space-y-6">
                <FullArchive>{files => <InvestigatorDashboard user={user} cases={files} accountCollections={collectionScope} community={dashboardScope} cockpitTheme={isAdmin} onOpenCase={openCaseFile} onSection={openDashboardSection} onNotifications={()=>setNotificationOpen(true)} onCommunity={()=>openSubView('community')} onArchive={()=>navigateTab('archive')} onRefreshCommunity={()=>setDashboardRequest(r=>r+1)} />}</FullArchive>

                {/* Collapsible Investigator Field Pass */}
                <section className="bg-[#15171B] border border-[#9B8050]/25 rounded-sm overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={showFieldPass}
                    onClick={() => setShowFieldPass((v) => !v)}
                    className="w-full min-h-[52px] px-5 py-3.5 flex items-center justify-between text-left hover:bg-white/5 cursor-pointer transition-colors"
                  >
                    <div>
                      <p className="text-[11px] font-mono uppercase tracking-wider text-[#9B8050]">Credential Card</p>
                      <h3 className="font-editorial text-xl text-[#F5EFE3]">Investigator Field Pass</h3>
                    </div>
                    <ChevronDown className={`w-4 h-4 text-[#D8C7A3] transition-transform ${showFieldPass ? 'rotate-180' : ''}`} />
                  </button>
                  {showFieldPass && (
                    <div className="p-4 pt-0 border-t border-white/10">
                      <InvestigatorFieldPass
                        user={user}
                        isAdmin={isAdmin}
                        profile={userProfile}
                        accountCollections={collectionScope}
                        sharedCommunity={dashboardScope?.community ?? null}
                      />
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* TAB 2: FIELD LOG, SAVED CASES, BADGES & WORKSPACE */}
            {profileTab === 'field-log' && (
              <div className="space-y-6">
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

                {/* Investigator Rank & Badges */}
                <div id="profile-progression" tabIndex={-1} className="scroll-mt-24"><InvestigatorProgression user={user} accountCollections={collectionScope} openRequest={sectionRequests.progression} sharedCommunity={dashboardScope?.community??null} sharedLoading={dashboardScope?.loading} sharedError={dashboardScope?.error} onRefreshCommunity={()=>setDashboardRequest(r=>r+1)} cockpitTheme={isAdmin} /></div>

                {/* Collapsible Research Workspace */}
                <section id="profile-workspace" tabIndex={-1} className="bg-[#15171B] border border-[#9B8050]/25 rounded-sm overflow-hidden scroll-mt-24">
                  <button
                    type="button"
                    aria-expanded={showWorkspace}
                    onClick={() => setShowWorkspace((v) => !v)}
                    className="w-full min-h-[52px] px-5 py-3.5 flex items-center justify-between text-left hover:bg-white/5 cursor-pointer transition-colors"
                  >
                    <div>
                      <p className="text-[11px] font-mono uppercase tracking-wider text-[#9B8050]">Personal Research Notes</p>
                      <h3 className="font-editorial text-xl text-[#F5EFE3]">Investigator Workspace</h3>
                    </div>
                    <ChevronDown className={`w-4 h-4 text-[#D8C7A3] transition-transform ${showWorkspace ? 'rotate-180' : ''}`} />
                  </button>
                  {showWorkspace && (
                    <div className="p-4 pt-2 border-t border-white/10">
                      <FullArchive>{files => <InvestigatorWorkspace key={'workspace:'+ (user?.uid || 'guest')} user={user} cases={files} requestedCaseId={workspaceCaseId} onOpenCase={openCaseFile} openRequest={sectionRequests.workspace} cockpitTheme={isAdmin} />}</FullArchive>
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* TAB 3: MESSAGES & NOTIFICATIONS */}
            {profileTab === 'messages' && (
              <div className="space-y-6">
                <div id="profile-messaging" tabIndex={-1} className="scroll-mt-24">
                  <MessagingCenter key={user?.uid || 'guest'} user={user} profile={userProfile} openRequest={sectionRequests.messaging} cockpitTheme={isAdmin} />
                </div>

                <section className="rounded-sm border border-[#9B8050]/30 bg-[#15171B] p-5 flex flex-wrap gap-3 items-center justify-between">
                  <div>
                    <h3 className="text-xl font-editorial text-[#D8C7A3]">Notification Center</h3>
                    <p className="mt-1 text-sm text-[#E5E5E5]/70">
                      Research updates, achievements, push dispatches, and community announcements.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="min-h-[44px] px-4 py-2 border border-[#9B8050]/40 text-[#D8C7A3] rounded-sm hover:bg-[#9B8050]/15 cursor-pointer"
                    onClick={() => setNotificationOpen(true)}
                  >
                    Open notifications
                  </button>
                </section>
              </div>
            )}

            {/* TAB 4: ALL SETTINGS, TOGGLES, DISPATCH & OFFLINE STORAGE */}
            {profileTab === 'settings' && (
              <div className="space-y-6">
                {/* Unified Toggles & Field Preferences */}
                <section
                  className={
                    isAdmin
                      ? 'p-5 bg-[#0A1016] border border-[#1E3B4D] rounded-sm space-y-3 text-xs font-mono text-[#8FB1C6]'
                      : 'p-5 bg-[#15171B] border border-[#9B8050]/25 rounded-sm space-y-3 text-sm text-[#E5E5E5]/85'
                  }
                >
                  <div className="pb-2 border-b border-white/10">
                    <p className="text-[11px] font-mono uppercase tracking-wider text-[#9B8050]">
                      Device &amp; Field Controls
                    </p>
                    <h3 className="font-editorial text-2xl text-[#F5EFE3]">Display, Power &amp; Alert Settings</h3>
                  </div>

                  <div className="flex items-center justify-between gap-3 py-1">
                    <div>
                      <p className="font-medium text-[#F5EFE3]">Night-Vision Red-Light Mode</p>
                      <p className="text-xs text-[#E5E5E5]/60">Preserves dark-adapted eyes during late-night reading.</p>
                    </div>
                    <button
                      type="button"
                      aria-pressed={nightVision}
                      onClick={() => {
                        setNightVision((v) => !v);
                        showToast(!nightVision ? 'Night-Vision Red-Light Mode enabled.' : 'Night-Vision Mode off.');
                      }}
                      className="min-h-[38px] px-3.5 bg-[#08090B] border border-[#9B8050]/45 text-xs font-mono text-[#D8C7A3] rounded-sm cursor-pointer shrink-0"
                    >
                      {nightVision ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/10">
                    <div>
                      <p className="font-medium text-[#F5EFE3]">Field Saver (Data &amp; Battery)</p>
                      <p className="text-xs text-[#E5E5E5]/60">Reduces background fetches, animations, and image overhead on weak rural signal.</p>
                    </div>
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
                      className={`min-h-[38px] px-3.5 bg-[#08090B] border text-xs font-mono rounded-sm cursor-pointer shrink-0 ${
                        fieldSaver.active ? 'border-emerald-500/55 text-emerald-300' : 'border-[#9B8050]/45 text-[#D8C7A3]'
                      }`}
                    >
                      {fieldSaver.active ? (fieldSaver.preference === 'auto' ? 'AUTO' : 'ON') : 'OFF'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/10">
                    <div>
                      <p className="font-medium text-[#F5EFE3]">Push Dispatch Alerts</p>
                      <p className="text-xs text-[#E5E5E5]/60">Receive breaking archive updates and new Chester County dossiers on this device.</p>
                    </div>
                    <button
                      type="button"
                      aria-pressed={!pushOptedOut}
                      onClick={handleTogglePushAlerts}
                      className={`min-h-[38px] px-3.5 bg-[#08090B] border text-xs font-mono rounded-sm cursor-pointer shrink-0 ${
                        pushOptedOut ? 'border-red-500/45 text-red-300' : 'border-emerald-500/55 text-emerald-300'
                      }`}
                    >
                      {pushOptedOut ? 'OPTED OUT' : 'OPTED IN'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/10">
                    <div>
                      <p className="font-medium text-[#F5EFE3]">Screen Saver Mode</p>
                      <p className="text-xs text-[#E5E5E5]/60">Open the ambient Chester County splash screen with night soundscapes.</p>
                    </div>
                    <button
                      type="button"
                      onClick={openScreenSaverMode}
                      className="min-h-[38px] px-3.5 bg-[#08090B] border border-[#9B8050]/45 text-xs font-mono text-[#D8C7A3] rounded-sm cursor-pointer shrink-0"
                    >
                      Launch
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/10">
                    <div>
                      <p className="font-medium text-[#F5EFE3]">Reduced Animations</p>
                      <p className="text-xs text-[#E5E5E5]/60">Minimize motion transitions across the interface.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReducedMotion((v) => !v)}
                      className="min-h-[38px] px-3.5 bg-[#08090B] border border-[#9B8050]/45 text-xs font-mono text-[#D8C7A3] rounded-sm cursor-pointer shrink-0"
                    >
                      {reducedMotion ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/10">
                    <div>
                      <p className="font-medium text-[#F5EFE3]">Intro Sequence</p>
                      <p className="text-xs text-[#E5E5E5]/60">Replay the opening ChestCo. After Dark welcome screen.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowSplash(true)}
                      className="min-h-[38px] px-3.5 bg-[#08090B] border border-[#9B8050]/45 text-xs font-mono text-[#D8C7A3] rounded-sm cursor-pointer shrink-0"
                    >
                      Replay Intro
                    </button>
                  </div>
                </section>

                {/* Newsletter Dispatch Preference (moved cleanly from Community into Profile Settings) */}
                {user?.emailVerified && !user.isAnonymous ? (
                  <NewsletterPreference key={user.uid} user={user} />
                ) : (
                  <section className="p-5 bg-[#15171B] border border-[#9B8050]/25 rounded-sm space-y-1.5">
                    <p className="text-[11px] font-mono uppercase tracking-wider text-[#9B8050]">Email Dispatch</p>
                    <h3 className="font-editorial text-xl text-[#D8C7A3]">The After Dark Dispatch</h3>
                    <p className="text-xs text-[#E5E5E5]/70">
                      Sign in with Google above to manage weekly Chester County research dispatch preferences.
                    </p>
                  </section>
                )}

                <AppUpdatePanel />

                {/* Collapsible Offline Archive Manager */}
                <section className="bg-[#15171B] border border-[#9B8050]/25 rounded-sm overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={showOfflineManager}
                    onClick={() => setShowOfflineManager((v) => !v)}
                    className="w-full min-h-[52px] px-5 py-3.5 flex items-center justify-between text-left hover:bg-white/5 cursor-pointer transition-colors"
                  >
                    <div>
                      <p className="text-[11px] font-mono uppercase tracking-wider text-[#9B8050]">Device Storage</p>
                      <h3 className="font-editorial text-xl text-[#F5EFE3]">Offline Archive Manager</h3>
                    </div>
                    <ChevronDown className={`w-4 h-4 text-[#D8C7A3] transition-transform ${showOfflineManager ? 'rotate-180' : ''}`} />
                  </button>
                  {showOfflineManager && (
                    <div className="p-4 pt-2 border-t border-white/10">
                      <OfflineManagerPanel onOpenCase={openCaseFile} cockpitTheme={isAdmin} />
                    </div>
                  )}
                </section>

                <p className="p-4 bg-[#12141A] border border-white/10 rounded-sm text-xs text-[#E5E5E5]/65 leading-relaxed">
                  ChestCo. After Dark ({ARCHIVE_CONSTANTS.tiktokHandle}) is an independent research archive. Citations to museums, libraries, government databases, or historical societies never imply endorsement. Paranormal claims are presented strictly as documented folklore or attributed testimony—never as scientifically established fact.
                </p>
              </div>
            )}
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

      {/* Unified Global Archive Search Dialog (triggered by / or Cmd/Ctrl+K) */}
      {searchOpen && (
        <div role="dialog" aria-modal="true" aria-label="Search archive" onClick={() => setSearchOpen(false)} className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm p-4 flex items-start justify-center pt-[calc(4rem+var(--header-top-pad))]">
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-lg bg-[#15171B] border border-[#9B8050]/45 rounded-sm p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono text-[#9B8050] uppercase tracking-wider">Global Archive Search</span>
              <button onClick={() => setSearchOpen(false)} aria-label="Close archive search" className="min-h-11 min-w-11 flex items-center justify-center text-[#D8C7A3] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D8C7A3]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-[#9B8050] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown' && unifiedSearchEntries.length > 0) {
                    e.preventDefault();
                    setSearchHighlightIdx((i) => (i + 1) % unifiedSearchEntries.length);
                  } else if (e.key === 'ArrowUp' && unifiedSearchEntries.length > 0) {
                    e.preventDefault();
                    setSearchHighlightIdx((i) => (i - 1 + unifiedSearchEntries.length) % unifiedSearchEntries.length);
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    const picked = unifiedSearchEntries[searchHighlightIdx];
                    if (picked?.kind === 'case') {
                      setSearchOpen(false);
                      void openCaseFile(picked.caseItem);
                    } else if (picked?.kind === 'tool') {
                      handleSearchToolAction(picked.tool.id);
                    } else if (searchQuery.trim()) {
                      setSearchOpen(false);
                      navigateTab('archive');
                    }
                  }
                }}
                placeholder="Search case files, towns, legends, or field tools..."
                className="w-full min-h-[44px] bg-[#08090B] border border-white/15 rounded-sm pl-9 pr-3 text-sm text-[#E5E5E5] focus:outline-none focus:border-[#B32632]"
              />
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-white/10">
              {unifiedSearchEntries.map((entry, idx) => {
                const active = idx === searchHighlightIdx;
                if (entry.kind === 'case') {
                  return (
                    <button
                      key={entry.id}
                      onMouseEnter={() => setSearchHighlightIdx(idx)}
                      onClick={() => {
                        setSearchOpen(false);
                        void openCaseFile(entry.caseItem);
                      }}
                      className={`w-full text-left px-2.5 py-2.5 cursor-pointer transition-colors ${
                        active ? 'bg-[#261215] text-white' : 'hover:bg-white/5'
                      }`}
                    >
                      <p className="text-[11px] font-mono text-[#9B8050]">{entry.caseItem.caseNumber} · {entry.caseItem.municipality}</p>
                      <p className="text-sm text-[#F5EFE3]">{entry.caseItem.title}</p>
                    </button>
                  );
                }
                return (
                  <button
                    key={entry.id}
                    onMouseEnter={() => setSearchHighlightIdx(idx)}
                    onClick={() => handleSearchToolAction(entry.tool.id)}
                    className={`w-full text-left px-2.5 py-2.5 cursor-pointer transition-colors ${
                      active ? 'bg-[#211B11] text-white' : 'hover:bg-white/5'
                    }`}
                  >
                    <p className="text-[10px] font-mono uppercase text-[#C0A36A]">Field Tool</p>
                    <p className="text-sm text-[#EFE3C8]">{entry.tool.label}</p>
                    <p className="text-xs text-[#E5E5E5]/60">{entry.tool.subtitle}</p>
                  </button>
                );
              })}
              {searchQuery && unifiedSearchEntries.length === 0 && (
                <p className="text-xs text-[#E5E5E5]/55 py-4">No matching case files or field tools found.</p>
              )}
            </div>
            <p className="text-[11px] font-mono text-[#9B8050]/80 flex items-center justify-between pt-1 border-t border-white/10">
              <span>↑↓ Navigate · Enter Open · Esc Close</span>
              <span>Typo-tolerant fuzzy match</span>
            </p>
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
      <FloatingAmbienceButton
        avoidMobileBottomComposer={subView === 'archivist'}
        reducedMotion={reducedMotion}
        nightVision={nightVision}
        onToggleNightVision={() => {
          setNightVision((v) => !v);
          showToast(!nightVision ? 'Night-Vision Red-Light Mode enabled.' : 'Night-Vision Mode off.');
        }}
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
