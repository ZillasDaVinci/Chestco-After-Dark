import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Compass,
  Dices,
  ExternalLink,
  Gamepad2,
  MapPin,
  Moon,
  Plus,
  RotateCcw,
  Route,
  Scale,
  Search,
  Shuffle,
  Trash2,
  Volume2,
  XCircle,
} from 'lucide-react';
import type { ArchiveCategory, CaseFile } from '../types';
import {
  getChesterCountyMoonPhase,
  getTraditionalFullMoonName,
  getUpcomingLunarMilestones,
} from '../lib/moonPhase';
import { trackVisitor } from '../lib/visitorIntelligence';
import { CaseCoverPlate } from './CaseCoverPlate';
import { MoonDiscSvg } from './MoonPhaseBadge';
import { useNightAmbience } from './NightAmbienceProvider';

export type InteractiveSection = 'games' | 'timeline' | 'quiz' | 'roulette' | 'roadtrip' | 'almanac';

type TimelineEraId = 'all' | 'colonial' | 'revolutionary' | 'nineteenth' | 'twentieth' | 'modern';

const TIMELINE_ERAS: Array<{ id: TimelineEraId; label: string; min: number; max: number }> = [
  { id: 'all', label: 'All Eras (1700–Now)', min: 1700, max: 2026 },
  { id: 'colonial', label: 'Colonial (1700–1775)', min: 1700, max: 1775 },
  { id: 'revolutionary', label: 'Revolutionary (1776–1799)', min: 1776, max: 1799 },
  { id: 'nineteenth', label: '19th Century (1800–1899)', min: 1800, max: 1899 },
  { id: 'twentieth', label: '20th Century (1900–1999)', min: 1900, max: 1999 },
  { id: 'modern', label: 'Modern (2000–Present)', min: 2000, max: 2026 },
];

function extractNumericYear(raw: string | undefined): number | null {
  if (!raw) return null;
  const match = raw.match(/\b(1[6-9]\d{2}|20[0-2]\d)\b/);
  return match ? Number(match[1]) : null;
}

interface QuizQuestion {
  id: string;
  caseNumber: string;
  locationLabel: string;
  statement: string;
  answer: 'fact' | 'legend';
  verdictLabel: string;
  explanation: string;
}

const FACT_VS_LEGEND_QUESTIONS: QuizQuestion[] = [
  {
    id: 'q-duffys-cut',
    caseNumber: 'CADA-0004',
    locationLabel: 'East Whiteland Township · 1832',
    statement: 'Archaeologists actually excavated human remains of 1832 Irish railroad workers near Mile 59 in East Whiteland Township beginning in 2009.',
    answer: 'fact',
    verdictLabel: 'Documented Historical Fact',
    explanation: 'Confirmed. After the PHMC placed a historical marker near King and Sugartown Roads in 2004, the Duffy’s Cut archaeological team recovered the first documented human remains in 2009.',
  },
  {
    id: 'q-cossart-trees',
    caseNumber: 'CADA-0011',
    locationLabel: 'Pennsbury Township · Cossart Road',
    statement: 'Botanists documented that the crooked, outward-bending trees along Cossart Road (“Devil’s Road”) were shaped by a secret 19th-century cult ritual.',
    answer: 'legend',
    verdictLabel: 'Debunked Urban Legend',
    explanation: 'Urban legend. Classified under Debunked Legends in the archive — arborists attribute the bent trunks to roadside clearing, utility pruning, and trees reaching toward open sunlight.',
  },
  {
    id: 'q-pennhurst-1968',
    caseNumber: 'CADA-0003',
    locationLabel: 'East Vincent Township · 1908–1987',
    statement: 'Bill Baldini’s five-part 1968 television report “Suffer the Little Children” exposed conditions inside Pennhurst, leading to federal litigation and its December 1987 closure.',
    answer: 'fact',
    verdictLabel: 'Documented Historical Fact',
    explanation: 'Confirmed. Opened in November 1908, Pennhurst was exposed by the landmark 1968 broadcast, challenged by the 1974 Halderman class-action lawsuit, and officially closed on December 9, 1987.',
  },
  {
    id: 'q-battle-clouds',
    caseNumber: 'CADA-0002',
    locationLabel: 'East Whiteland Township · 1777',
    statement: 'The 1777 “Battle of the Clouds” got its name because a torrential downpour drenched both armies’ gunpowder and halted a full-scale Revolutionary War battle.',
    answer: 'fact',
    verdictLabel: 'Documented Historical Fact',
    explanation: 'Confirmed. Documented by county historians Futhey and Cope in 1880 and recognized with a PHMC historical marker along Swedesford Road in 2014.',
  },
  {
    id: 'q-ticking-tombstone',
    caseNumber: 'CADA-0009',
    locationLabel: 'London Britain Township · Landenberg',
    statement: 'Chester County burial records confirm a brass pocket watch was intentionally sealed inside the London Tract headstone so visitors would hear it ticking forever.',
    answer: 'legend',
    verdictLabel: 'Unverified Folklore',
    explanation: 'Folklore. While generations of visitors report rhythmic ticking near the historic marker, no burial or church ledger confirms a sealed watch inside the stone.',
  },
  {
    id: 'q-red-rose-ww2',
    caseNumber: 'CADA-0007',
    locationLabel: 'Penn Township · 1740–1945',
    statement: 'During World War II (1941–1945), the colonial 1740 Red Rose Inn housed women employed at the nearby National Fireworks Company.',
    answer: 'fact',
    verdictLabel: 'Documented Historical Fact',
    explanation: 'Confirmed. Built by Samuel Cross in 1740 as a crossroads tavern, the Red Rose Inn served as a WWII boarding house for munitions workers before its township restoration.',
  },
  {
    id: 'q-twin-tunnels-speakeasy',
    caseNumber: 'CADA-0012',
    locationLabel: 'East Caln Township · Valley Creek',
    statement: 'Municipal engineering files verify that Downingtown’s Twin Tunnels were excavated specifically as a hidden Prohibition speakeasy passage.',
    answer: 'legend',
    verdictLabel: 'Urban Legend',
    explanation: 'Legend. The twin stone-masonry arches were built as railroad infrastructure near the East Branch Brandywine Creek; late-night acoustic echoes helped spark local ghost lore.',
  },
  {
    id: 'q-ote-sign',
    caseNumber: 'CADA-0008',
    locationLabel: 'Oxford · Southern Chester County',
    statement: 'Oxford’s historic Octoraro Hotel earned its lasting “OTE” nickname after a storm damaged its exterior sign, leaving only those three letters intact.',
    answer: 'fact',
    verdictLabel: 'Documented Local History',
    explanation: 'Confirmed. A 20th-century storm stripped away the rest of the signage, leaving “OTE” visible and cementing one of Oxford’s most recognizable nicknames.',
  },
  {
    id: 'q-general-warren',
    caseNumber: 'CADA-0005',
    locationLabel: 'Malvern · Lancaster Road',
    statement: 'Established in 1745 by George Aston, the General Warren Inne sat directly along the Revolutionary War corridor between Paoli Battlefield and Valley Forge.',
    answer: 'fact',
    verdictLabel: 'Documented Historical Fact',
    explanation: 'Confirmed. Historian Julius Friedrich Sachse documented the wayside tavern’s 1745 origins and its strategic position during the 1777 Philadelphia Campaign.',
  },
  {
    id: 'q-paoli-nrhp',
    caseNumber: 'CADA-0001',
    locationLabel: 'Malvern · September 1777',
    statement: 'The Paoli Battlefield & Memorial Grounds site is officially listed on the National Register of Historic Places and preserved as a public historical park.',
    answer: 'fact',
    verdictLabel: 'Documented Historical Fact',
    explanation: 'Confirmed. The Revolutionary War encampment and burial ground is recognized on the National Register of Historic Places and open to the public as Paoli Battlefield Historical Park.',
  },
];

const QUIZ_STORAGE_KEY = 'chestco_fact_legend_quiz_v1';

interface InteractiveHubProps {
  cases: CaseFile[];
  onOpenCase: (caseFile: CaseFile) => void;
  initialSection?: InteractiveSection;
  reducedMotion?: boolean;
}

const SECTION_TABS: Array<{ id: InteractiveSection; label: string; icon: React.ReactNode }> = [
  { id: 'games', label: 'Games Arcade', icon: <Gamepad2 className="w-4 h-4" /> },
  { id: 'timeline', label: 'Timeline 1725–Now', icon: <Clock className="w-4 h-4" /> },
  { id: 'quiz', label: 'Fact vs. Legend', icon: <Scale className="w-4 h-4" /> },
  { id: 'roulette', label: 'Case Roulette', icon: <Dices className="w-4 h-4" /> },
  { id: 'roadtrip', label: 'Road Trip Planner', icon: <Route className="w-4 h-4" /> },
  { id: 'almanac', label: 'Moon Almanac', icon: <Moon className="w-4 h-4" /> },
];

const ROULETTE_CATEGORIES: Array<'All' | ArchiveCategory> = [
  'All',
  'Haunted Buildings',
  'Haunted Locations',
  'Dark Historical Sites',
  'Urban Legends',
  'Paranormal Encounters',
  'Cryptids & Unexplained',
  'Debunked Legends',
];

function haversineMiles(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 3958.8;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function optimizeStopOrder(stops: CaseFile[]): CaseFile[] {
  if (stops.length <= 2) return stops;
  const remaining = [...stops];
  // Start from westernmost or first selected stop
  const ordered: CaseFile[] = [remaining.shift()!];
  while (remaining.length > 0) {
    const last = ordered[ordered.length - 1];
    const lastCoords = last.coordinates;
    if (!lastCoords) {
      ordered.push(remaining.shift()!);
      continue;
    }
    let bestIdx = 0;
    let bestDist = Infinity;
    remaining.forEach((cand, idx) => {
      if (!cand.coordinates) return;
      const d = haversineMiles(lastCoords.lat, lastCoords.lng, cand.coordinates.lat, cand.coordinates.lng);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });
    ordered.push(remaining.splice(bestIdx, 1)[0]);
  }
  return ordered;
}

function buildGoogleMapsRouteUrl(stops: CaseFile[]): string {
  const valid = stops.filter((s) => s.coordinates);
  if (valid.length === 0) return 'https://www.google.com/maps/search/Chester+County+PA';
  if (valid.length === 1) {
    const c = valid[0].coordinates!;
    return `https://www.google.com/maps/search/?api=1&query=${c.lat.toFixed(5)},${c.lng.toFixed(5)}`;
  }
  const parts = valid.map((s) => `${s.coordinates!.lat.toFixed(5)},${s.coordinates!.lng.toFixed(5)}`);
  const origin = encodeURIComponent(parts[0]);
  const destination = encodeURIComponent(parts[parts.length - 1]);
  const waypoints = parts.slice(1, -1).map(encodeURIComponent).join('|');
  return `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}${
    waypoints ? `&waypoints=${waypoints}` : ''
  }&travelmode=driving`;
}

export const InteractiveHub: React.FC<InteractiveHubProps> = ({
  cases,
  onOpenCase,
  initialSection = 'games',
  reducedMotion = false,
}) => {
  const [section, setSection] = useState<InteractiveSection>(initialSection);
  const { setAmbienceOn } = useNightAmbience();

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  // --- Fact vs. Legend Archive Quiz State ---
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizChoice, setQuizChoice] = useState<'fact' | 'legend' | null>(null);
  const [quizScore, setQuizScore] = useState(0);
  const [quizStreak, setQuizStreak] = useState(0);
  const [quizFinished, setQuizFinished] = useState(false);
  const [quizBest, setQuizBest] = useState<{ bestScore: number; bestStreak: number }>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(QUIZ_STORAGE_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        return {
          bestScore: Number(saved.bestScore) || 0,
          bestStreak: Number(saved.bestStreak) || 0,
        };
      }
    } catch {
      // ignore storage failure
    }
    return { bestScore: 0, bestStreak: 0 };
  });

  const activeQuestion = FACT_VS_LEGEND_QUESTIONS[quizIndex] || FACT_VS_LEGEND_QUESTIONS[0];
  const activeQuizCase = useMemo(
    () => cases.find((c) => c.caseNumber === activeQuestion.caseNumber) || null,
    [cases, activeQuestion.caseNumber]
  );

  const handleQuizAnswer = (picked: 'fact' | 'legend') => {
    if (quizChoice !== null || quizFinished) return;
    setQuizChoice(picked);
    const correct = picked === activeQuestion.answer;
    const nextScore = correct ? quizScore + 1 : quizScore;
    const nextStreak = correct ? quizStreak + 1 : 0;
    setQuizScore(nextScore);
    setQuizStreak(nextStreak);

    const updatedBest = {
      bestScore: Math.max(quizBest.bestScore, nextScore),
      bestStreak: Math.max(quizBest.bestStreak, nextStreak),
    };
    setQuizBest(updatedBest);
    try {
      localStorage.setItem(QUIZ_STORAGE_KEY, JSON.stringify(updatedBest));
    } catch {
      // ignore storage failure
    }
  };

  const handleQuizNext = () => {
    if (quizIndex + 1 >= FACT_VS_LEGEND_QUESTIONS.length) {
      setQuizFinished(true);
      setQuizChoice(null);
    } else {
      setQuizIndex((prev) => prev + 1);
      setQuizChoice(null);
    }
  };

  const handleQuizReset = () => {
    setQuizIndex(0);
    setQuizChoice(null);
    setQuizScore(0);
    setQuizStreak(0);
    setQuizFinished(false);
  };

  // --- Interactive Archive Timeline State (1725-Present) ---
  const [timelineEra, setTimelineEra] = useState<TimelineEraId>('all');
  const [timelineMaxYear, setTimelineMaxYear] = useState<number>(2026);
  const [timelineQuery, setTimelineQuery] = useState('');

  const allTimelineEntries = useMemo(() => {
    const entries: Array<{
      id: string;
      yearNum: number;
      yearLabel: string;
      eventType: string;
      title: string;
      description: string;
      caseFile: CaseFile;
    }> = [];

    for (const c of cases) {
      if (Array.isArray(c.timeline) && c.timeline.length > 0) {
        c.timeline.forEach((ev, idx) => {
          const parsed = extractNumericYear(ev.year) ?? extractNumericYear(c.historicalPeriod) ?? 1850;
          entries.push({
            id: `${c.id}-ev-${idx}`,
            yearNum: parsed,
            yearLabel: ev.year || String(parsed),
            eventType: ev.type || 'Historical Record',
            title: ev.title,
            description: ev.description,
            caseFile: c,
          });
        });
      } else {
        const parsed = extractNumericYear(c.historicalPeriod) ?? 1850;
        entries.push({
          id: `${c.id}-fallback`,
          yearNum: parsed,
          yearLabel: c.historicalPeriod || String(parsed),
          eventType: c.category,
          title: c.title,
          description: c.summary,
          caseFile: c,
        });
      }
    }

    return entries.sort((a, b) => a.yearNum - b.yearNum || a.caseFile.caseNumber.localeCompare(b.caseFile.caseNumber));
  }, [cases]);

  const filteredTimelineEntries = useMemo(() => {
    const era = TIMELINE_ERAS.find((e) => e.id === timelineEra) ?? TIMELINE_ERAS[0];
    const q = timelineQuery.trim().toLowerCase();
    return allTimelineEntries.filter((item) => {
      if (item.yearNum < era.min || item.yearNum > era.max) return false;
      if (item.yearNum > timelineMaxYear) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.caseFile.title.toLowerCase().includes(q) ||
        item.caseFile.municipality.toLowerCase().includes(q) ||
        item.caseFile.caseNumber.toLowerCase().includes(q) ||
        item.yearLabel.toLowerCase().includes(q)
      );
    });
  }, [allTimelineEntries, timelineEra, timelineMaxYear, timelineQuery]);

  // --- Case Roulette State ---
  const [rouletteCategory, setRouletteCategory] = useState<'All' | ArchiveCategory>('All');
  const [spinning, setSpinning] = useState(false);
  const [pulledCase, setPulledCase] = useState<CaseFile | null>(() => cases[0] || null);
  const [recentPulls, setRecentPulls] = useState<CaseFile[]>([]);
  const spinTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (spinTimerRef.current !== null) window.clearTimeout(spinTimerRef.current);
    };
  }, []);

  const roulettePool = useMemo(
    () => (rouletteCategory === 'All' ? cases : cases.filter((c) => c.category === rouletteCategory)),
    [cases, rouletteCategory]
  );

  const spinRoulette = () => {
    if (roulettePool.length === 0 || spinning) return;
    const candidates =
      roulettePool.length > 1 && pulledCase
        ? roulettePool.filter((c) => c.id !== pulledCase.id)
        : roulettePool;
    const finalPick = candidates[Math.floor(Math.random() * candidates.length)] || roulettePool[0];

    if (reducedMotion) {
      setPulledCase(finalPick);
      setRecentPulls((prev) => [finalPick, ...prev.filter((x) => x.id !== finalPick.id)].slice(0, 4));
      return;
    }

    setSpinning(true);
    let ticks = 0;
    const maxTicks = 9;
    const step = () => {
      ticks++;
      if (ticks < maxTicks) {
        const preview = roulettePool[Math.floor(Math.random() * roulettePool.length)];
        setPulledCase(preview);
        spinTimerRef.current = window.setTimeout(step, 55 + ticks * 14);
      } else {
        setPulledCase(finalPick);
        setRecentPulls((prev) => [finalPick, ...prev.filter((x) => x.id !== finalPick.id)].slice(0, 4));
        setSpinning(false);
      }
    };
    step();
  };

  // --- Haunted Road Trip Planner State ---
  const publicDrivableCases = useMemo(
    () =>
      cases.filter(
        (c) =>
          Boolean(c.coordinates) &&
          (c.accessStatus === 'Public' || c.accessStatus === 'By Appointment')
      ),
    [cases]
  );

  const [selectedStopIds, setSelectedStopIds] = useState<string[]>(() =>
    publicDrivableCases.slice(0, 3).map((c) => c.id)
  );
  const [tripSearch, setTripSearch] = useState('');

  const orderedStops = useMemo(() => {
    const chosen = selectedStopIds
      .map((id) => publicDrivableCases.find((c) => c.id === id))
      .filter((c): c is CaseFile => Boolean(c));
    return optimizeStopOrder(chosen);
  }, [publicDrivableCases, selectedStopIds]);

  const routeLegs = useMemo(() => {
    const legs: Array<{ from: CaseFile; to: CaseFile; miles: number }> = [];
    for (let i = 0; i < orderedStops.length - 1; i++) {
      const a = orderedStops[i];
      const b = orderedStops[i + 1];
      if (a.coordinates && b.coordinates) {
        // Road-distance multiplier ~1.24x straight-line distance in Chester County
        const miles =
          haversineMiles(a.coordinates.lat, a.coordinates.lng, b.coordinates.lat, b.coordinates.lng) * 1.24;
        legs.push({ from: a, to: b, miles });
      }
    }
    return legs;
  }, [orderedStops]);

  const totalMiles = routeLegs.reduce((sum, leg) => sum + leg.miles, 0);
  const estDriveMins = Math.round((totalMiles / 28) * 60);

  const toggleStop = (id: string) => {
    setSelectedStopIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 6) return prev;
      return [...prev, id];
    });
  };

  const applyCuratedLoop = (matcher: (c: CaseFile) => boolean) => {
    const matches = publicDrivableCases.filter(matcher).slice(0, 4);
    if (matches.length >= 2) {
      setSelectedStopIds(matches.map((c) => c.id));
    } else {
      setSelectedStopIds(publicDrivableCases.slice(0, 4).map((c) => c.id));
    }
  };

  const filteredTripCatalog = useMemo(() => {
    const q = tripSearch.trim().toLowerCase();
    return publicDrivableCases.filter((c) => {
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.municipality.toLowerCase().includes(q) ||
        c.caseNumber.toLowerCase().includes(q)
      );
    });
  }, [publicDrivableCases, tripSearch]);

  // SVG bounding coordinates for selected road-trip stops
  const svgPoints = useMemo(() => {
    const pts = orderedStops
      .map((s) => (s.coordinates ? { stop: s, lat: s.coordinates.lat, lng: s.coordinates.lng } : null))
      .filter((x): x is { stop: CaseFile; lat: number; lng: number } => Boolean(x));
    if (pts.length === 0) return [];
    const lats = pts.map((p) => p.lat);
    const lngs = pts.map((p) => p.lng);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const latSpan = Math.max(0.05, maxLat - minLat);
    const lngSpan = Math.max(0.07, maxLng - minLng);

    return pts.map((p, idx) => ({
      ...p,
      index: idx + 1,
      x: 42 + ((p.lng - minLng) / lngSpan) * 336,
      y: 168 - ((p.lat - minLat) / latSpan) * 124,
    }));
  }, [orderedStops]);

  // --- Moon Almanac Data ---
  const now = useMemo(() => new Date(), []);
  const moon = useMemo(() => getChesterCountyMoonPhase(now), [now]);
  const upcomingMilestones = useMemo(() => getUpcomingLunarMilestones(now, 6), [now]);
  const currentMonthFullName = useMemo(() => getTraditionalFullMoonName(now), [now]);

  const almanacTimelineHighlights = useMemo(() => {
    const monthName = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      month: 'long',
    }).format(now);
    const monthRegex = new RegExp(`\\b${monthName}\\b`, 'i');

    const matches: Array<{ caseFile: CaseFile; year: string; title: string; description: string; isThisMonth: boolean }> = [];
    for (const cf of cases) {
      for (const entry of cf.timeline || []) {
        const text = `${entry.year} ${entry.title} ${entry.description}`;
        if (monthRegex.test(text)) {
          matches.push({
            caseFile: cf,
            year: entry.year,
            title: entry.title,
            description: entry.description,
            isThisMonth: true,
          });
        }
      }
    }
    if (matches.length < 4) {
      for (const cf of cases) {
        const first = cf.timeline?.[0];
        if (!first) continue;
        if (matches.some((m) => m.caseFile.id === cf.id)) continue;
        matches.push({
          caseFile: cf,
          year: first.year,
          title: first.title,
          description: first.description,
          isThisMonth: false,
        });
        if (matches.length >= 6) break;
      }
    }
    return matches.slice(0, 6);
  }, [cases, now]);

  const tonightsRecommendedCase = useMemo(() => {
    if (cases.length === 0) return null;
    const daySeed = Number(now.toISOString().slice(0, 10).replace(/-/g, ''));
    const preferred =
      moon.illuminationPct <= 25
        ? cases.filter((c) => c.category === 'Dark Historical Sites' || c.category === 'Cryptids & Unexplained')
        : moon.illuminationPct >= 75
        ? cases.filter((c) => c.category === 'Haunted Locations' || c.category === 'Paranormal Encounters')
        : cases.filter((c) => c.category === 'Haunted Buildings' || c.category === 'Urban Legends');
    const list = preferred.length > 0 ? preferred : cases;
    return list[daySeed % list.length];
  }, [cases, moon.illuminationPct, now]);

  return (
    <div className="space-y-8 pb-12">
      {/* Section Header & Segmented Switcher */}
      <header className="border-b border-[#9B8050]/25 pb-6 flex flex-col lg:flex-row lg:items-end justify-between gap-5">
        <div className="space-y-1.5 max-w-2xl">
          <p className="text-xs font-mono text-[#9B8050]">
            Interactive Field Tools · Playable Games · Chester County Almanac
          </p>
          <h1 className="font-editorial text-3xl sm:text-5xl font-semibold text-[#F2EDE2] leading-tight">
            Games &amp; Interactive Lab
          </h1>
          <p className="text-sm text-[#E5E5E5]/75 leading-relaxed">
            Sweep Chester County frequencies on the Spirit Box EVP Sweeper, run the Ghost Hunt camera scanner, spin Late-Night Case File Roulette, map a public-access road trip, or check tonight’s Chester County lunar almanac.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Interactive & Games sections"
          className="flex flex-wrap items-center gap-1.5 p-1 bg-[#121419] border border-[#9B8050]/30 rounded-sm self-start lg:self-end"
        >
          {SECTION_TABS.map((tab) => {
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setSection(tab.id)}
                className={`min-h-[42px] px-3.5 py-2 text-xs font-medium rounded-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[#8B0000] text-white'
                    : 'text-[#D8C7A3]/80 hover:text-[#F2EDE2] hover:bg-white/5'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* ================= 1. GAMES ARCADE (FULL-PAGE LAUNCH BANNERS) ================= */}
      {section === 'games' && (
        <section aria-label="Playable Games Arcade" className="space-y-5">
          {/* Banner 1: Ghost Hunt Camera Scanner Game */}
          <a
            href="./paranormal-watch-lab.html"
            data-visitor-event="game_banner_click"
            onClick={() => trackVisitor('investigation_game')}
            aria-label="Launch Ghost Hunt device-camera paranormal scanner game"
            className="group relative block overflow-hidden rounded-md border border-[#B32632]/45 bg-[#15171B] p-5 sm:p-7 hover:border-[#D8C7A3]/70 hover:shadow-[0_12px_36px_rgba(0,0,0,0.55)] transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D8C7A3]"
            style={{
              backgroundImage:
                'linear-gradient(120deg, rgba(139,0,0,0.24) 0%, rgba(18,20,24,0.96) 55%, rgba(155,128,80,0.12) 100%)',
            }}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
              <div className="flex items-center gap-4 min-w-0">
                <div
                  className="relative flex h-[68px] w-[68px] shrink-0 items-center justify-center rounded-full border border-[#D8C7A3]/45 bg-[#08090B] shadow-[0_0_24px_rgba(179,38,50,0.24)]"
                  aria-hidden="true"
                >
                  <svg width="46" height="46" viewBox="0 0 64 64" fill="none">
                    <circle cx="32" cy="32" r="28" stroke="#9B8050" strokeOpacity=".45" strokeWidth="1.2" strokeDasharray="4 4" />
                    <circle cx="32" cy="32" r="20" stroke="#D8C7A3" strokeOpacity=".55" strokeWidth="1.1" />
                    <circle cx="32" cy="32" r="12" stroke="#B32632" strokeOpacity=".7" strokeWidth="1.1" />
                    <line x1="32" y1="32" x2="50" y2="16" stroke="#B32632" strokeWidth="1.6" strokeLinecap="round" />
                    <path
                      d="M23 35c0-6.2 4-11 9-11s9 4.8 9 11v7.5c0 1-1.1 1.5-1.9.9l-2.1-1.6-2.2 1.8a1.2 1.2 0 0 1-1.6 0L32 42l-1.2 1.6a1.2 1.2 0 0 1-1.6 0l-2.2-1.8-2.1 1.6c-.8.6-1.9.1-1.9-.9V35Z"
                      fill="#E5E5E5"
                      fillOpacity=".92"
                    />
                    <circle cx="29" cy="33" r="1.4" fill="#08090B" />
                    <circle cx="35" cy="33" r="1.4" fill="#08090B" />
                  </svg>
                </div>
                <div className="min-w-0">
                  <p className="mb-1 text-[10px] sm:text-xs font-mono uppercase tracking-[0.16em] text-[#F2A6AC]">
                    Interactive Device-Camera Game · Full-Screen Experience
                  </p>
                  <h2 className="text-3xl sm:text-4xl font-editorial font-semibold tracking-wide text-[#F5EFE3]">
                    GHOST HUNT
                  </h2>
                  <p className="mt-1 text-sm text-[#D8C7A3]">
                    Turn your device camera into a live paranormal vision scanner and radar.
                  </p>
                </div>
              </div>
              <span className="flex min-h-[48px] w-full sm:w-auto shrink-0 items-center justify-center gap-3 rounded-sm border border-[#B32632] bg-[#8B0000] px-6 py-3 text-sm font-semibold uppercase tracking-wider text-white transition-colors group-hover:bg-[#B32632]">
                Launch Scanner
                <svg
                  width="19"
                  height="19"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M5 12h14" />
                  <path d="m12 5 7 7-7 7" />
                </svg>
              </span>
            </div>
          </a>

          {/* Banner 2: Spirit Box EVP Sweeper & Real Mic Field Scanner */}
          <a
            href="./spirit-box-evp.html"
            data-visitor-event="game_banner_click"
            onClick={() => trackVisitor('investigation_game')}
            aria-label="Launch Spirit Box EVP Sweeper and real device microphone scanner"
            className="group relative block overflow-hidden rounded-md border border-[#9B8050]/55 bg-[#15171B] p-5 sm:p-7 hover:border-[#FFAA33]/80 hover:shadow-[0_12px_36px_rgba(0,0,0,0.55)] transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D8C7A3]"
            style={{
              backgroundImage:
                'linear-gradient(120deg, rgba(16,66,78,0.28) 0%, rgba(18,20,24,0.96) 52%, rgba(255,148,42,0.16) 100%)',
            }}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
              <div className="flex items-center gap-4 min-w-0">
                <div
                  className="relative flex h-[68px] w-[68px] shrink-0 items-center justify-center rounded-full border border-[#58D5E8]/50 bg-[#08090B] shadow-[0_0_24px_rgba(88,213,232,0.2)]"
                  aria-hidden="true"
                >
                  <svg width="46" height="46" viewBox="0 0 64 64" fill="none">
                    <circle cx="32" cy="32" r="28" stroke="#58D5E8" strokeOpacity=".42" strokeWidth="1.2" strokeDasharray="3 4" />
                    <rect x="14" y="18" width="36" height="16" rx="2.5" stroke="#FFAA33" strokeOpacity=".85" strokeWidth="1.4" fill="#0B0907" />
                    <polyline
                      points="17,26 22,26 25,21 28,31 32,20 36,30 39,24 42,26 47,26"
                      stroke="#58D5E8"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <circle cx="24" cy="43" r="5" stroke="#D8C7A3" strokeOpacity=".75" strokeWidth="1.3" />
                    <line x1="24" y1="43" x2="27" y2="40" stroke="#FFAA33" strokeWidth="1.6" strokeLinecap="round" />
                    <rect x="35" y="40" width="3" height="6" rx="1" fill="#3CE07F" />
                    <rect x="40" y="39" width="3" height="7" rx="1" fill="#FFAA33" />
                    <rect x="45" y="37" width="3" height="9" rx="1" fill="#FF3535" />
                  </svg>
                </div>
                <div className="min-w-0">
                  <p className="mb-1 text-[10px] sm:text-xs font-mono uppercase tracking-[0.16em] text-[#58D5E8]">
                    Real Device Mic EVP Scanner · 3 Rotating Archive Case Mysteries · Offline Ready
                  </p>
                  <h2 className="text-3xl sm:text-4xl font-editorial font-semibold tracking-wide text-[#F5EFE3]">
                    SPIRIT BOX EVP
                  </h2>
                  <p className="mt-1 text-sm text-[#D8C7A3]">
                    Scan your room with your real microphone for live EVPs, or crack 3 rotating Chester County case mysteries (Duffy’s Cut, Pennhurst, and Twin Tunnels).
                  </p>
                </div>
              </div>
              <span className="flex min-h-[48px] w-full sm:w-auto shrink-0 items-center justify-center gap-3 rounded-sm border border-[#C0A36A] bg-[#8B0000] px-6 py-3 text-sm font-semibold uppercase tracking-wider text-white transition-colors group-hover:bg-[#B32632]">
                Launch Spirit Box
                <svg
                  width="19"
                  height="19"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M5 12h14" />
                  <path d="m12 5 7 7-7 7" />
                </svg>
              </span>
            </div>
          </a>
        </section>
      )}

      {/* ================= 1B. FACT VS. LEGEND ARCHIVE QUIZ ================= */}
      {section === 'quiz' && (
        <section aria-label="Chester County Fact vs. Legend Folklore Quiz" className="space-y-6">
          <div className="bg-[#15171B] border border-[#9B8050]/35 rounded-sm p-5 sm:p-7 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
              <div className="space-y-1.5 max-w-2xl">
                <p className="text-xs font-mono text-[#9B8050]">
                  Archival Verification Challenge · {FACT_VS_LEGEND_QUESTIONS.length} Published Chester County Cases
                </p>
                <h2 className="font-editorial text-2xl sm:text-4xl text-[#F5EFE3]">
                  Fact vs. Legend: Chester County Edition
                </h2>
                <p className="text-sm text-[#E5E5E5]/75 leading-relaxed">
                  Separate documented Chester County history from local folklore and debunked legends. Every verdict links directly to its full research dossier.
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2.5 bg-[#0C0E12] border border-white/10 rounded-sm px-4 py-3 font-mono shrink-0">
                <div>
                  <p className="text-[10px] text-[#9B8050]">SCORE</p>
                  <p className="text-lg text-[#F5EFE3] tabular-nums">{quizScore}/{FACT_VS_LEGEND_QUESTIONS.length}</p>
                </div>
                <div>
                  <p className="text-[10px] text-[#9B8050]">STREAK</p>
                  <p className="text-lg text-[#7AC79C] tabular-nums">{quizStreak}</p>
                </div>
                <div>
                  <p className="text-[10px] text-[#9B8050]">BEST</p>
                  <p className="text-lg text-[#D8C7A3] tabular-nums">{quizBest.bestScore}/{FACT_VS_LEGEND_QUESTIONS.length}</p>
                </div>
              </div>
            </div>

            {quizFinished ? (
              <div className="bg-[#0C0E12] border border-[#9B8050]/40 rounded-sm p-6 sm:p-8 space-y-5">
                <div className="space-y-2">
                  <p className="text-xs font-mono text-[#C0A36A] uppercase tracking-[0.14em]">
                    Archive Evaluation Complete
                  </p>
                  <h3 className="font-editorial text-3xl text-[#F5EFE3]">
                    {quizScore >= 9
                      ? 'Senior County Archivist'
                      : quizScore >= 7
                      ? 'Lead Field Historian'
                      : quizScore >= 5
                      ? 'Chester County Investigator'
                      : 'Apprentice Researcher'}
                  </h3>
                  <p className="text-sm text-[#E5E5E5]/80">
                    You verified <span className="text-[#F5EFE3] font-semibold">{quizScore} out of {FACT_VS_LEGEND_QUESTIONS.length}</span> Chester County claims accurately. Best streak on record: <span className="text-[#7AC79C] font-mono">{quizBest.bestStreak}</span>.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleQuizReset}
                    className="min-h-[44px] px-5 py-2 bg-[#8B0000] hover:bg-[#B32632] text-sm font-medium text-white rounded-sm inline-flex items-center gap-2 cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Play Again
                  </button>
                  <button
                    type="button"
                    onClick={() => setSection('roulette')}
                    className="min-h-[44px] px-4 py-2 bg-[#1B1712] hover:bg-[#272017] border border-[#9B8050]/55 text-xs font-medium text-[#EFE3C8] rounded-sm cursor-pointer whitespace-nowrap transition-colors"
                  >
                    Explore More Cases in Roulette
                  </button>
                </div>
              </div>
            ) : (
              <div className="bg-[#0C0E12] border border-white/10 rounded-sm p-5 sm:p-7 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[#9B8050]">
                  <span>
                    QUESTION {quizIndex + 1} OF {FACT_VS_LEGEND_QUESTIONS.length} · {activeQuestion.caseNumber}
                  </span>
                  <span>{activeQuestion.locationLabel}</span>
                </div>

                {/* Progress bar */}
                <div className="h-1.5 w-full bg-[#191C22] rounded-sm overflow-hidden">
                  <div
                    className="h-full bg-[#C0A36A] transition-all duration-300"
                    style={{ width: `${((quizIndex + (quizChoice ? 1 : 0)) / FACT_VS_LEGEND_QUESTIONS.length) * 100}%` }}
                  />
                </div>

                <blockquote className="font-editorial text-2xl sm:text-3xl text-[#F5EFE3] leading-snug">
                  “{activeQuestion.statement}”
                </blockquote>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={quizChoice !== null}
                    onClick={() => handleQuizAnswer('fact')}
                    className={`min-h-[54px] px-5 py-3 rounded-sm border text-sm font-mono font-semibold uppercase tracking-wider cursor-pointer transition-colors ${
                      quizChoice === null
                        ? 'bg-[#141A18] border-[#7AC79C]/40 text-[#D8F3E5] hover:bg-[#1C2A24] hover:border-[#7AC79C]'
                        : activeQuestion.answer === 'fact'
                        ? 'bg-[#173626] border-[#7AC79C] text-white'
                        : quizChoice === 'fact'
                        ? 'bg-[#361517] border-[#F2A6AC] text-[#F2A6AC]'
                        : 'bg-[#111318] border-white/10 text-[#E5E5E5]/40'
                    }`}
                  >
                    Documented Fact
                  </button>
                  <button
                    type="button"
                    disabled={quizChoice !== null}
                    onClick={() => handleQuizAnswer('legend')}
                    className={`min-h-[54px] px-5 py-3 rounded-sm border text-sm font-mono font-semibold uppercase tracking-wider cursor-pointer transition-colors ${
                      quizChoice === null
                        ? 'bg-[#1B1612] border-[#C0A36A]/45 text-[#EFE3C8] hover:bg-[#292016] hover:border-[#FFAA33]'
                        : activeQuestion.answer === 'legend'
                        ? 'bg-[#173626] border-[#7AC79C] text-white'
                        : quizChoice === 'legend'
                        ? 'bg-[#361517] border-[#F2A6AC] text-[#F2A6AC]'
                        : 'bg-[#111318] border-white/10 text-[#E5E5E5]/40'
                    }`}
                  >
                    Urban Legend / Unverified
                  </button>
                </div>

                {quizChoice !== null && (
                  <div
                    className={`p-4 sm:p-5 rounded-sm border space-y-3 ${
                      quizChoice === activeQuestion.answer
                        ? 'bg-[#11241B] border-[#7AC79C]/55'
                        : 'bg-[#261214] border-[#B32632]/65'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-wider">
                      {quizChoice === activeQuestion.answer ? (
                        <CheckCircle2 className="w-4 h-4 text-[#7AC79C] shrink-0" />
                      ) : (
                        <XCircle className="w-4 h-4 text-[#F2A6AC] shrink-0" />
                      )}
                      <span className={quizChoice === activeQuestion.answer ? 'text-[#7AC79C]' : 'text-[#F2A6AC]'}>
                        {quizChoice === activeQuestion.answer ? 'Correct' : 'Not Quite'} · {activeQuestion.verdictLabel}
                      </span>
                    </div>
                    <p className="text-sm text-[#EFECE4] leading-relaxed">{activeQuestion.explanation}</p>
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={handleQuizNext}
                        className="min-h-[42px] px-5 py-2 bg-[#8B0000] hover:bg-[#B32632] text-xs font-mono font-semibold uppercase tracking-wider text-white rounded-sm cursor-pointer whitespace-nowrap transition-colors"
                      >
                        {quizIndex + 1 >= FACT_VS_LEGEND_QUESTIONS.length ? 'See Final Score' : 'Next Question →'}
                      </button>
                      {activeQuizCase && (
                        <button
                          type="button"
                          onClick={() => onOpenCase(activeQuizCase)}
                          className="min-h-[42px] px-4 py-2 bg-[#16191F] hover:bg-[#22262F] border border-[#9B8050]/50 text-xs font-mono text-[#EFE3C8] rounded-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                        >
                          <BookOpen className="w-3.5 h-3.5 text-[#C0A36A]" />
                          Open Case File {activeQuizCase.caseNumber}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* ================= 2. LATE-NIGHT CASE FILE ROULETTE ================= */}
      {section === 'roulette' && (
        <section aria-label="Late-Night Case File Roulette" className="space-y-6">
          <div className="bg-[#15171B] border border-[#9B8050]/35 rounded-sm p-5 sm:p-7 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
              <div>
                <p className="text-xs font-mono text-[#9B8050]">
                  Microfiche Mystery Selector · {roulettePool.length} Matching Cases
                </p>
                <h2 className="font-editorial text-2xl sm:text-4xl text-[#F5EFE3] mt-1">
                  Late-Night Case File Roulette
                </h2>
                <p className="text-sm text-[#E5E5E5]/70 mt-1">
                  Not sure what to investigate tonight? Filter by mood, spin the archive reel, and pull a random Chester County dossier.
                </p>
              </div>
              <button
                type="button"
                onClick={spinRoulette}
                disabled={spinning || roulettePool.length === 0}
                className="min-h-[46px] px-6 py-2.5 bg-[#8B0000] hover:bg-[#B32632] disabled:opacity-50 text-sm font-medium text-white rounded-sm inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                <Shuffle className={`w-4 h-4 ${spinning ? 'animate-spin' : ''}`} />
                {spinning ? 'Shuffling Archive...' : 'Pull a Random Case'}
              </button>
            </div>

            {/* Category Filter Buttons */}
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter roulette by category">
              {ROULETTE_CATEGORIES.map((cat) => {
                const active = rouletteCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setRouletteCategory(cat)}
                    className={`min-h-[36px] px-3 py-1.5 text-xs rounded-sm border cursor-pointer whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#261F15] border-[#D8C7A3] text-[#F5EFE3]'
                        : 'bg-[#0C0E12] border-white/10 text-[#D8C7A3]/75 hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>

            {/* Pulled Mystery Dossier Card */}
            {pulledCase && (
              <div
                className={`grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch bg-[#0C0E12] border border-[#9B8050]/35 rounded-sm overflow-hidden transition-opacity duration-150 ${
                  spinning ? 'opacity-70' : 'opacity-100'
                }`}
              >
                <div className="lg:col-span-5 min-h-[220px]">
                  <CaseCoverPlate caseFile={pulledCase} className="h-full min-h-[220px]" />
                </div>
                <div className="lg:col-span-7 p-5 sm:p-6 flex flex-col justify-between gap-5">
                  <div className="space-y-2.5">
                    <div className="text-xs font-mono text-[#D8C7A3]">
                      <span>{pulledCase.caseNumber}</span>
                      <span className="mx-2 text-[#9B8050]">·</span>
                      <span>{pulledCase.municipality}</span>
                      <span className="mx-2 text-[#9B8050]">·</span>
                      <span>{pulledCase.historicalPeriod}</span>
                    </div>
                    <h3 className="font-editorial text-2xl sm:text-3xl text-[#F5EFE3] leading-snug">
                      {pulledCase.title}
                    </h3>
                    <p className="text-sm text-[#E5E5E5]/80 leading-relaxed">
                      {pulledCase.summary}
                    </p>
                    <p className="text-xs font-mono text-[#9B8050]">
                      Category: {pulledCase.category} · Access: {pulledCase.accessStatus}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => onOpenCase(pulledCase)}
                      className="min-h-[44px] px-5 py-2 bg-[#8B0000] hover:bg-[#B32632] text-sm font-medium text-white rounded-sm inline-flex items-center gap-2 cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <BookOpen className="w-4 h-4" />
                      Open Full Dossier
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAmbienceOn(true);
                        onOpenCase(pulledCase);
                      }}
                      className="min-h-[44px] px-4 py-2 bg-[#1B1712] hover:bg-[#272017] border border-[#9B8050]/55 text-xs font-medium text-[#EFE3C8] rounded-sm inline-flex items-center gap-2 cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <Volume2 className="w-4 h-4 text-[#C0A36A]" />
                      Start Night Soundscape &amp; Read
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Recent Session Pulls */}
            {recentPulls.length > 0 && (
              <div className="space-y-2.5 pt-2 border-t border-white/10">
                <p className="text-xs font-mono text-[#9B8050]">Recently Drawn This Session</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {recentPulls.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onOpenCase(item)}
                      className="text-left p-3 bg-[#0C0E12] hover:bg-[#1A1D24] border border-white/10 hover:border-[#9B8050]/45 rounded-sm cursor-pointer transition-colors"
                    >
                      <p className="text-[11px] font-mono text-[#9B8050]">{item.caseNumber}</p>
                      <p className="text-sm text-[#F5EFE3] truncate mt-0.5">{item.title}</p>
                      <p className="text-xs text-[#E5E5E5]/60 truncate">{item.municipality}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* ================= 3. PUBLIC-ACCESS HAUNTED ROAD TRIP PLANNER ================= */}
      {section === 'roadtrip' && (
        <section aria-label="Chester County Public-Access Haunted Road Trip Planner" className="space-y-6">
          <div className="bg-[#15171B] border border-[#9B8050]/35 rounded-sm p-5 sm:p-7 space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/10 pb-5">
              <div className="max-w-2xl space-y-1.5">
                <p className="text-xs font-mono text-[#9B8050]">
                  Public &amp; By-Appointment Sites Only · {publicDrivableCases.length} Eligible Stops
                </p>
                <h2 className="font-editorial text-2xl sm:text-4xl text-[#F5EFE3]">
                  Haunted Chester County Road Trip Planner
                </h2>
                <p className="text-sm text-[#E5E5E5]/75 leading-relaxed">
                  Select up to 6 public-access historic locations. The planner orders your route for minimal back-road backtracking and builds a one-click Google Maps driving loop. Always observe posted park hours and respect private property.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    applyCuratedLoop((c) => /west chester|chadds ford|kennett|birmingham|thornbury/i.test(c.municipality))
                  }
                  className="min-h-[40px] px-3 py-1.5 text-xs font-mono bg-[#0C0E12] hover:bg-[#1C1F26] border border-[#9B8050]/45 text-[#D8C7A3] rounded-sm cursor-pointer whitespace-nowrap"
                >
                  Brandywine Loop
                </button>
                <button
                  type="button"
                  onClick={() =>
                    applyCuratedLoop((c) => /phoenixville|valley forge|malvern|paoli|schuylkill|tredyffrin/i.test(c.municipality))
                  }
                  className="min-h-[40px] px-3 py-1.5 text-xs font-mono bg-[#0C0E12] hover:bg-[#1C1F26] border border-[#9B8050]/45 text-[#D8C7A3] rounded-sm cursor-pointer whitespace-nowrap"
                >
                  Northern &amp; Valley Loop
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedStopIds([])}
                  className="min-h-[40px] px-3 py-1.5 text-xs font-mono bg-[#0C0E12] hover:bg-[#1C1F26] border border-white/15 text-[#E5E5E5]/75 rounded-sm cursor-pointer whitespace-nowrap"
                >
                  Clear Route
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left: Active Optimized Itinerary + Inline Route Plot */}
              <div className="lg:col-span-7 space-y-4">
                {/* Summary Strip */}
                <div className="grid grid-cols-3 gap-3 bg-[#0C0E12] border border-white/10 rounded-sm p-4 font-mono">
                  <div>
                    <p className="text-[11px] text-[#9B8050]">Stops Planned</p>
                    <p className="text-xl text-[#F5EFE3] tabular-nums mt-0.5">{orderedStops.length} / 6</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#9B8050]">Est. Route Miles</p>
                    <p className="text-xl text-[#D8C7A3] tabular-nums mt-0.5">
                      {orderedStops.length >= 2 ? `${totalMiles.toFixed(1)} mi` : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#9B8050]">Est. Drive Time</p>
                    <p className="text-xl text-[#7AC79C] tabular-nums mt-0.5">
                      {orderedStops.length >= 2 ? `${estDriveMins} min` : '—'}
                    </p>
                  </div>
                </div>

                {/* Inline SVG Waypoint Route Preview */}
                {svgPoints.length > 0 && (
                  <div className="bg-[#0A0D12] border border-[#9B8050]/30 rounded-sm p-3">
                    <svg
                      viewBox="0 0 420 200"
                      className="w-full h-48"
                      role="img"
                      aria-label="Schematic driving route between selected Chester County stops"
                    >
                      {/* Subtle grid */}
                      <path
                        d="M0 50 H420 M0 100 H420 M0 150 H420 M105 0 V200 M210 0 V200 M315 0 V200"
                        stroke="rgba(155,128,80,0.12)"
                        strokeWidth="1"
                      />
                      {/* Route line */}
                      {svgPoints.length >= 2 && (
                        <polyline
                          fill="none"
                          stroke="#C0A36A"
                          strokeWidth="2.5"
                          strokeDasharray="6 4"
                          points={svgPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
                        />
                      )}
                      {svgPoints.map((p) => (
                        <g key={p.stop.id}>
                          <circle cx={p.x} cy={p.y} r="10" fill="#8B0000" stroke="#EFE3C8" strokeWidth="1.8" />
                          <text
                            x={p.x}
                            y={p.y + 3.5}
                            textAnchor="middle"
                            fill="#FFFFFF"
                            fontSize="10"
                            fontFamily="JetBrains Mono, monospace"
                            fontWeight="700"
                          >
                            {p.index}
                          </text>
                          <text
                            x={p.x}
                            y={p.y - 14}
                            textAnchor="middle"
                            fill="#D8C7A3"
                            fontSize="9"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {p.stop.municipality.slice(0, 16)}
                          </text>
                        </g>
                      ))}
                    </svg>
                  </div>
                )}

                {/* Ordered Stop List */}
                {orderedStops.length === 0 ? (
                  <p className="text-sm text-[#E5E5E5]/65 bg-[#0C0E12] border border-white/10 rounded-sm p-5">
                    Pick at least 2 public-access stops from the Chester County list on the right to build your driving route.
                  </p>
                ) : (
                  <div className="divide-y divide-white/10 border border-white/10 bg-[#0C0E12] rounded-sm">
                    {orderedStops.map((stop, idx) => {
                      const nextLeg = routeLegs[idx];
                      return (
                        <div key={stop.id} className="p-4 flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <span className="w-7 h-7 rounded-sm bg-[#8B0000] text-white font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-mono text-[#9B8050]">
                                {stop.caseNumber} · {stop.municipality} · {stop.accessStatus}
                              </p>
                              <button
                                type="button"
                                onClick={() => onOpenCase(stop)}
                                className="text-left text-base font-editorial text-[#F5EFE3] hover:text-[#D8C7A3] cursor-pointer"
                              >
                                {stop.title}
                              </button>
                              <p className="text-xs text-[#E5E5E5]/60 mt-0.5">{stop.accessNote}</p>
                              {nextLeg && (
                                <p className="text-[11px] font-mono text-[#7AC79C] mt-1.5 tabular-nums">
                                  Next leg → ~{nextLeg.miles.toFixed(1)} miles to {nextLeg.to.municipality}
                                </p>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleStop(stop.id)}
                            aria-label={`Remove ${stop.title} from road trip`}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center text-[#E5E5E5]/55 hover:text-[#F2A6AC] cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {orderedStops.length > 0 && (
                  <div className="flex flex-wrap items-center gap-3">
                    <a
                      href={buildGoogleMapsRouteUrl(orderedStops)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[44px] px-5 py-2 bg-[#8B0000] hover:bg-[#B32632] text-sm font-medium text-white rounded-sm inline-flex items-center gap-2 whitespace-nowrap transition-colors"
                    >
                      <Compass className="w-4 h-4" />
                      Open Route in Google Maps
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <span className="text-xs text-[#E5E5E5]/60">
                      Coordinates use public roads &amp; historical site markers.
                    </span>
                  </div>
                )}
              </div>

              {/* Right: Addable Public-Access Sites */}
              <div className="lg:col-span-5 bg-[#0C0E12] border border-white/10 rounded-sm p-4 space-y-3">
                <div className="space-y-2">
                  <label htmlFor="roadtrip-search" className="block text-xs font-mono text-[#9B8050]">
                    Add Public-Access Stops (Max 6)
                  </label>
                  <input
                    id="roadtrip-search"
                    type="text"
                    value={tripSearch}
                    onChange={(e) => setTripSearch(e.target.value)}
                    placeholder="Filter by town or case name..."
                    className="w-full min-h-[40px] bg-[#15171B] border border-white/15 rounded-sm px-3 text-xs text-[#F5EFE3] focus:outline-none focus:border-[#C0A36A]"
                  />
                </div>

                <div className="max-h-[420px] overflow-y-auto divide-y divide-white/10 pr-1">
                  {filteredTripCatalog.map((c) => {
                    const added = selectedStopIds.includes(c.id);
                    const disabled = !added && selectedStopIds.length >= 6;
                    return (
                      <div key={c.id} className="py-2.5 flex items-center justify-between gap-2.5">
                        <div className="min-w-0">
                          <p className="text-[11px] font-mono text-[#9B8050] truncate">
                            {c.municipality} · {c.accessStatus}
                          </p>
                          <p className="text-xs text-[#F5EFE3] truncate">{c.title}</p>
                        </div>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => toggleStop(c.id)}
                          className={`min-h-[34px] px-2.5 py-1 text-xs font-mono rounded-sm border inline-flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap transition-colors ${
                            added
                              ? 'bg-[#251E14] border-[#C0A36A] text-[#EFE3C8]'
                              : 'bg-[#15171B] border-white/15 text-[#D8C7A3] hover:border-[#C0A36A] disabled:opacity-35'
                          }`}
                        >
                          {added ? (
                            <>
                              <MapPin className="w-3 h-3" />
                              Added
                            </>
                          ) : (
                            <>
                              <Plus className="w-3 h-3" />
                              Add
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ================= 4. CHESTER COUNTY MOON-PHASE & HAUNTED ALMANAC ================= */}
      {section === 'almanac' && (
        <section aria-label="Chester County Moon-Phase and Haunted Almanac" className="space-y-6">
          {/* Tonight's Lunar Observatory */}
          <div className="bg-[#15171B] border border-[#9B8050]/35 rounded-sm p-5 sm:p-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-7 flex flex-col sm:flex-row items-start sm:items-center gap-5">
              <div className="w-24 h-24 rounded-full bg-[#090B0F] border border-[#9B8050]/45 flex items-center justify-center shrink-0">
                <MoonDiscSvg phaseFraction={moon.phaseFraction} size={68} />
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-mono text-[#C0A36A]">
                  Chester County Tonight · {moon.chesterDateLabel} · {currentMonthFullName} Cycle
                </p>
                <h2 className="font-editorial text-3xl sm:text-4xl text-[#F5EFE3]">
                  {moon.phaseName}
                </h2>
                <p className="text-sm text-[#E5E5E5]/80 leading-relaxed">{moon.fieldNote}</p>
              </div>
            </div>

            <div className="lg:col-span-5 grid grid-cols-3 gap-3 bg-[#0C0E12] border border-white/10 rounded-sm p-4 font-mono">
              <div>
                <p className="text-[11px] text-[#9B8050]">Lit</p>
                <p className="text-xl text-[#F5EFE3] tabular-nums mt-0.5">{moon.illuminationPct}%</p>
              </div>
              <div>
                <p className="text-[11px] text-[#9B8050]">Lunar Age</p>
                <p className="text-xl text-[#D8C7A3] tabular-nums mt-0.5">{moon.ageDays}d</p>
              </div>
              <div>
                <p className="text-[11px] text-[#9B8050]">Full Moon</p>
                <p className="text-base text-[#EFE3C8] tabular-nums mt-1">
                  {moon.daysToFullMoon === 0 ? 'Tonight' : `${moon.nextFullMoonLabel}`}
                </p>
              </div>
            </div>
          </div>

          {/* Upcoming Lunar Milestones */}
          <div className="bg-[#15171B] border border-[#9B8050]/25 rounded-sm p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
              <h3 className="font-editorial text-2xl text-[#F5EFE3]">Upcoming Chester County Moon Dates</h3>
              <span className="text-xs font-mono text-[#9B8050]">Eastern Time (America/New_York)</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {upcomingMilestones.map((m) => (
                <div
                  key={m.dateIso + m.type}
                  className="bg-[#0C0E12] border border-white/10 rounded-sm p-3.5 flex flex-col items-center text-center gap-2"
                >
                  <MoonDiscSvg phaseFraction={m.phaseFraction} size={30} />
                  <div>
                    <p className="text-xs font-medium text-[#F5EFE3]">{m.type}</p>
                    {m.folkloreName && (
                      <p className="text-[11px] font-mono text-[#C0A36A]">{m.folkloreName}</p>
                    )}
                    <p className="text-xs font-mono text-[#D8C7A3]/80 mt-1 tabular-nums">{m.dateLabel}</p>
                    <p className="text-[11px] font-mono text-[#9B8050] tabular-nums">
                      {m.daysAway === 0 ? 'Today' : `in ${m.daysAway}d`}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Tonight's Recommended Case + Documented Historical Dates */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {tonightsRecommendedCase && (
              <div className="lg:col-span-5 bg-[#15171B] border border-[#9B8050]/35 rounded-sm overflow-hidden">
                <CaseCoverPlate caseFile={tonightsRecommendedCase} className="h-44" />
                <div className="p-5 space-y-3">
                  <p className="text-xs font-mono text-[#C0A36A]">
                    Tonight’s Lunar Reading Pick · {tonightsRecommendedCase.caseNumber}
                  </p>
                  <h3 className="font-editorial text-2xl text-[#F5EFE3]">
                    {tonightsRecommendedCase.title}
                  </h3>
                  <p className="text-xs text-[#E5E5E5]/75 leading-relaxed line-clamp-3">
                    {tonightsRecommendedCase.summary}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => onOpenCase(tonightsRecommendedCase)}
                      className="min-h-[42px] px-4 py-2 bg-[#8B0000] hover:bg-[#B32632] text-xs font-medium text-white rounded-sm cursor-pointer whitespace-nowrap"
                    >
                      Open Case File
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAmbienceOn(true);
                        onOpenCase(tonightsRecommendedCase);
                      }}
                      className="min-h-[42px] px-3.5 py-2 border border-[#9B8050]/50 text-xs text-[#D8C7A3] hover:text-white rounded-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      Read with Night Audio
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="lg:col-span-7 bg-[#15171B] border border-[#9B8050]/25 rounded-sm p-5 space-y-3">
              <div className="border-b border-white/10 pb-3">
                <h3 className="font-editorial text-2xl text-[#F5EFE3]">
                  Chronicle Highlights from the Chester County Archive
                </h3>
                <p className="text-xs text-[#E5E5E5]/65 mt-0.5">
                  Documented dates drawn directly from the published 46-case historical timelines.
                </p>
              </div>
              <div className="divide-y divide-white/10">
                {almanacTimelineHighlights.map((item) => (
                  <div key={`${item.caseFile.id}-${item.year}-${item.title}`} className="py-3 flex items-start justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-xs font-mono text-[#C0A36A] tabular-nums">
                        {item.year} · {item.caseFile.municipality}
                      </p>
                      <p className="text-sm font-medium text-[#F5EFE3]">{item.title}</p>
                      <p className="text-xs text-[#E5E5E5]/70 line-clamp-2">{item.description}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenCase(item.caseFile)}
                      className="min-h-[36px] px-3 py-1.5 text-xs font-mono border border-[#9B8050]/45 text-[#D8C7A3] hover:text-white rounded-sm cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      Read
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ==================== TAB: INTERACTIVE ARCHIVE TIMELINE (1725–PRESENT) ==================== */}
      {section === 'timeline' && (
        <section className="space-y-6">
          <div className="bg-[#15171B] border border-[#9B8050]/25 rounded-sm p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#C0A36A]">
                  Chronological County Dossier Scrubber
                </p>
                <h2 className="font-editorial text-2xl sm:text-3xl text-[#F5EFE3] mt-1">
                  Chester County Interactive Timeline (1725–Present)
                </h2>
                <p className="text-xs sm:text-sm text-[#E5E5E5]/70 mt-1 max-w-2xl">
                  Scrub through three centuries of documented Chester County history, colonial taverns, Revolutionary War skirmishes, institutional records, and folklore across all {cases.length} published dossiers.
                </p>
              </div>
              <div className="text-right font-mono">
                <p className="text-[11px] uppercase tracking-wider text-[#9B8050]">Events Matching</p>
                <p className="text-2xl text-[#EFE3C8] tabular-nums">{filteredTimelineEntries.length}</p>
              </div>
            </div>

            {/* Era filter strip */}
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter timeline by historical era">
              {TIMELINE_ERAS.map((era) => {
                const active = timelineEra === era.id;
                return (
                  <button
                    key={era.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setTimelineEra(era.id);
                      if (timelineMaxYear < era.min) {
                        setTimelineMaxYear(era.max);
                      }
                    }}
                    className={`min-h-[38px] px-3 py-1.5 rounded-sm text-xs font-medium border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#8B0000] border-[#B32632] text-[#F5EFE3]'
                        : 'bg-[#0F1115] border-[#9B8050]/25 text-[#D8C7A3]/80 hover:border-[#9B8050]/55 hover:text-[#F5EFE3]'
                    }`}
                  >
                    {era.label}
                  </button>
                );
              })}
            </div>

            {/* Year scrubber slider + search */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
              <div className="lg:col-span-7 bg-[#0C0E12] border border-white/10 rounded-sm p-4 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs font-mono">
                  <label htmlFor="archive-timeline-scrubber" className="text-[#9B8050] uppercase tracking-wider">
                    Timeline Ceiling Scrubber
                  </label>
                  <span className="text-[#EFE3C8] tabular-nums">
                    Showing through year {timelineMaxYear}
                  </span>
                </div>
                <input
                  id="archive-timeline-scrubber"
                  type="range"
                  min={1725}
                  max={2026}
                  step={1}
                  value={timelineMaxYear}
                  onChange={(e) => setTimelineMaxYear(Number(e.target.value))}
                  className="w-full accent-[#B32632] cursor-pointer"
                />
                <div className="flex justify-between text-[11px] font-mono text-[#9B8050]/80 tabular-nums">
                  <span>1725</span>
                  <span>1777</span>
                  <span>1850</span>
                  <span>1925</span>
                  <span>2026</span>
                </div>
              </div>

              <div className="lg:col-span-5 space-y-1.5">
                <label htmlFor="archive-timeline-search" className="block text-[11px] font-mono uppercase tracking-wider text-[#9B8050]">
                  Filter by Town, Site, or Keyword
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-[#9B8050] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    id="archive-timeline-search"
                    type="text"
                    value={timelineQuery}
                    onChange={(e) => setTimelineQuery(e.target.value)}
                    placeholder="e.g. Malvern, 1777, Pennhurst, Brandywine..."
                    className="w-full min-h-[42px] bg-[#0C0E12] border border-[#9B8050]/35 rounded-sm pl-9 pr-3 text-sm text-[#E5E5E5] focus:outline-none focus:border-[#B32632]"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Chronological vertical rail */}
          {filteredTimelineEntries.length === 0 ? (
            <div className="bg-[#15171B] border border-[#9B8050]/20 rounded-sm p-8 text-center space-y-3">
              <p className="text-sm text-[#D8C7A3]">No timeline records match that era and year range.</p>
              <button
                type="button"
                onClick={() => {
                  setTimelineEra('all');
                  setTimelineMaxYear(2026);
                  setTimelineQuery('');
                }}
                className="min-h-[38px] px-4 py-1.5 rounded-sm border border-[#9B8050]/45 text-xs text-[#D8C7A3] hover:text-white cursor-pointer"
              >
                Reset Timeline Filters
              </button>
            </div>
          ) : (
            <div className="relative pl-5 sm:pl-7 border-l border-[#9B8050]/35 space-y-4">
              {filteredTimelineEntries.map((item) => (
                <article
                  key={item.id}
                  className="relative bg-[#15171B] border border-[#9B8050]/20 hover:border-[#9B8050]/50 rounded-sm p-4 sm:p-5 transition-colors"
                >
                  <span
                    className="absolute -left-[25px] sm:-left-[33px] top-6 w-2.5 h-2.5 rounded-full bg-[#B32632] ring-4 ring-[#08090B]"
                    aria-hidden="true"
                  />
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono">
                        <span className="text-[#F5EFE3] font-semibold tabular-nums">{item.yearLabel}</span>
                        <span className="text-[#9B8050]">·</span>
                        <span className="text-[#C0A36A]">{item.caseFile.caseNumber}</span>
                        <span className="text-[#9B8050]">·</span>
                        <span className="text-[#D8C7A3]/80">{item.caseFile.municipality}</span>
                        <span className="text-[#9B8050]">·</span>
                        <span className="text-[#9B8050]">{item.eventType}</span>
                      </div>
                      <h3 className="font-editorial text-xl sm:text-2xl text-[#F5EFE3] leading-snug">
                        {item.title}
                      </h3>
                      <p className="text-xs font-medium text-[#D8C7A3]/90">
                        Dossier: {item.caseFile.title}
                      </p>
                      <p className="text-sm text-[#E5E5E5]/78 leading-relaxed max-w-3xl">
                        {item.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenCase(item.caseFile)}
                      className="min-h-[38px] px-3.5 py-2 bg-[#0F1115] hover:bg-[#8B0000] border border-[#9B8050]/40 hover:border-[#B32632] text-xs font-medium text-[#D8C7A3] hover:text-white rounded-sm transition-colors cursor-pointer shrink-0 whitespace-nowrap self-start"
                    >
                      Open Case File →
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
