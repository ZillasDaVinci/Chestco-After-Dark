import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Headphones,
  Pause,
  Play,
  Radio,
  RotateCcw,
  RotateCw,
  Rss,
  Search,
  SkipBack,
  SkipForward,
  Volume2,
  X,
} from 'lucide-react';
import type { CaseCard } from '../data/caseCatalog';
import { CaseCoverPlate } from './CaseCoverPlate';

interface AudioVoiceEntry {
  path: string;
  durationSec?: number;
  bytes?: number;
  status?: string;
}

interface AudioSectionEntry {
  label: string;
  wordCount?: number;
  estimatedDurationSec?: number;
  voices?: {
    am_michael?: AudioVoiceEntry;
    af_heart?: AudioVoiceEntry;
  };
}

interface AudioCaseManifest {
  caseNumber: string;
  title: string;
  sections: Record<string, AudioSectionEntry>;
}

interface AudioManifest {
  stats?: {
    totalCases?: number;
    totalSections?: number;
    totalDurationMin?: number;
  };
  cases?: Record<string, AudioCaseManifest>;
}

interface PodcastStudioViewProps {
  cases: CaseCard[];
  onOpenCase: (caseItem: Pick<CaseCard, 'id' | 'title' | 'caseNumber' | 'municipality'>) => void;
  onBack?: () => void;
}

const SECTION_ORDER = [
  'overview',
  'history',
  'legend',
  'activity',
  'alternatives',
  'fact-vs-folklore',
  'timeline',
  'sources',
];

const FALLBACK_ARTWORK = '/assets/aistudio/927085F8-C40B-473C-93A2-3A8828E09501_b20f1b65.png';
const STUDIO_BACKDROP = '/assets/podcast-studio-backdrop.jpg';

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
}

function formatMinutesLabel(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return 'Full Dossier';
  return `${Math.max(1, Math.round(sec / 60))} min`;
}

export const PodcastStudioView: React.FC<PodcastStudioViewProps> = ({
  cases,
  onOpenCase,
  onBack,
}) => {
  const [manifest, setManifest] = useState<AudioManifest | null>(null);
  const [manifestError, setManifestError] = useState(false);

  // Filters & sorting
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedMunicipality, setSelectedMunicipality] = useState('All');
  const [sortBy, setSortBy] = useState<'case' | 'newest' | 'longest'>('case');

  // Narrator voice & playback state
  const [voice, setVoice] = useState<'am_michael' | 'af_heart'>('am_michael');
  const [activeCaseId, setActiveCaseId] = useState<string | null>(null);
  const [activeChapterIdx, setActiveChapterIdx] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.25 | 1.5>(1);
  const [rssCopied, setRssCopied] = useState(false);
  const [audioLoadError, setAudioLoadError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const shouldAutoPlayRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const base = import.meta.env.BASE_URL || '/';
    fetch(`${base}audio/manifest.json`)
      .then((res) => {
        if (!res.ok) throw new Error('Audio catalog unavailable');
        return res.json() as Promise<AudioManifest>;
      })
      .then((data) => {
        if (!cancelled) setManifest(data);
      })
      .catch(() => {
        if (!cancelled) setManifestError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Honor deep-link hashes like /podcast/#cada-0001
  useEffect(() => {
    const hashId = window.location.hash.replace(/^#/, '').trim().toLowerCase();
    if (!hashId) return;
    const match = cases.find((c) => c.id.toLowerCase() === hashId);
    if (match) {
      setActiveCaseId(match.id);
      setActiveChapterIdx(0);
      window.setTimeout(() => {
        document.getElementById(`podcast-ep-${match.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 150);
    }
  }, [cases]);

  const episodes = useMemo(() => {
    const base = import.meta.env.BASE_URL || '/';
    return cases.map((c) => {
      const mEntry = manifest?.cases?.[c.id];
      const rawSections = mEntry?.sections || {};
      const keys = [
        ...SECTION_ORDER.filter((k) => rawSections[k]),
        ...Object.keys(rawSections).filter((k) => !SECTION_ORDER.includes(k)),
      ];
      const chapters = keys.length > 0
        ? keys.map((key) => {
            const sec = rawSections[key];
            const vEntry = sec.voices?.[voice] || sec.voices?.am_michael || sec.voices?.af_heart;
            const relPath = vEntry?.path || `audio/${c.caseNumber}/${voice === 'af_heart' ? 'heart' : 'michael'}/${key}.mp3`;
            return {
              key,
              label: sec.label || key,
              src: `${base}${relPath.replace(/^\//, '')}`,
              durationSec: Number(vEntry?.durationSec || sec.estimatedDurationSec || 0),
            };
          })
        : [
            {
              key: 'overview',
              label: 'Overview',
              src: `${base}audio/${c.caseNumber}/${voice === 'af_heart' ? 'heart' : 'michael'}/overview.mp3`,
              durationSec: 60,
            },
          ];

      const totalDurationSec = chapters.reduce((acc, ch) => acc + ch.durationSec, 0);
      return {
        caseCard: c,
        chapters,
        totalDurationSec,
        durationLabel: formatMinutesLabel(totalDurationSec),
      };
    });
  }, [cases, manifest, voice]);

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(cases.map((c) => c.category))).sort()],
    [cases]
  );

  const municipalities = useMemo(
    () => ['All', ...Array.from(new Set(cases.map((c) => c.municipality))).sort()],
    [cases]
  );

  const spotlight = useMemo(() => {
    const ordered = [...episodes].sort((a, b) =>
      String(b.caseCard.dateLastReviewed || '').localeCompare(String(a.caseCard.dateLastReviewed || '')) ||
      b.caseCard.caseNumber.localeCompare(a.caseCard.caseNumber)
    );
    return ordered.find((e) => e.caseCard.featured) || ordered[0] || episodes[0];
  }, [episodes]);

  const totalHoursLabel = useMemo(() => {
    const totalSec = episodes.reduce((sum, ep) => sum + ep.totalDurationSec, 0);
    if (totalSec <= 0) return '10+ hrs';
    return `${(totalSec / 3600).toFixed(1)} hrs`;
  }, [episodes]);

  const filteredEpisodes = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = episodes.filter(({ caseCard: c }) => {
      if (selectedCategory !== 'All' && c.category !== selectedCategory) return false;
      if (selectedMunicipality !== 'All' && c.municipality !== selectedMunicipality) return false;
      if (!needle) return true;
      return `${c.caseNumber} ${c.title} ${c.municipality} ${c.category} ${c.subcategory} ${c.summary}`
        .toLowerCase()
        .includes(needle);
    });
    if (sortBy === 'newest') {
      return [...list].sort(
        (a, b) =>
          String(b.caseCard.dateLastReviewed || '').localeCompare(String(a.caseCard.dateLastReviewed || '')) ||
          b.caseCard.caseNumber.localeCompare(a.caseCard.caseNumber)
      );
    }
    if (sortBy === 'longest') {
      return [...list].sort((a, b) => b.totalDurationSec - a.totalDurationSec);
    }
    return [...list].sort((a, b) => a.caseCard.caseNumber.localeCompare(b.caseCard.caseNumber));
  }, [episodes, query, selectedCategory, selectedMunicipality, sortBy]);

  const activeEpisode = useMemo(
    () => episodes.find((e) => e.caseCard.id === activeCaseId) || null,
    [episodes, activeCaseId]
  );

  const activeChapter = activeEpisode?.chapters[activeChapterIdx] || activeEpisode?.chapters[0] || null;

  // Sync audio element source when active episode / chapter / voice changes
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !activeChapter) return;
    setAudioLoadError(null);
    audio.src = activeChapter.src;
    audio.playbackRate = playbackRate;
    audio.load();
    setCurrentTime(0);
    setDuration(activeChapter.durationSec || 0);
    if (shouldAutoPlayRef.current) {
      shouldAutoPlayRef.current = false;
      void audio.play().catch(() => {
        setIsPlaying(false);
      });
    }
  }, [activeChapter?.src]);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) audio.playbackRate = playbackRate;
  }, [playbackRate]);

  // Update Media Session lock-screen metadata
  useEffect(() => {
    if (!activeEpisode || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: `${activeEpisode.caseCard.caseNumber}: ${activeEpisode.caseCard.title}`,
        artist: voice === 'af_heart' ? 'ChestCo. After Dark · Narrated by Heart' : 'ChestCo. After Dark · Narrated by Michael',
        album: activeChapter ? `Chapter: ${activeChapter.label}` : 'Chester County Audio Archive',
        artwork: [
          {
            src: activeEpisode.caseCard.coverImage || FALLBACK_ARTWORK,
            sizes: '512x512',
            type: 'image/png',
          },
        ],
      });
    } catch {
      // Ignore MediaSession errors on unsupported browsers
    }
  }, [activeEpisode, activeChapter, voice]);

  const startEpisode = (caseId: string, chapterIndex = 0) => {
    const audio = audioRef.current;
    if (activeCaseId === caseId && activeChapterIdx === chapterIndex && audio) {
      if (audio.paused) {
        void audio.play().catch(() => undefined);
      } else {
        audio.pause();
      }
      return;
    }
    shouldAutoPlayRef.current = true;
    setActiveCaseId(caseId);
    setActiveChapterIdx(chapterIndex);
  };

  const togglePlayPause = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!activeEpisode && spotlight) {
      startEpisode(spotlight.caseCard.id, 0);
      return;
    }
    if (audio.paused) {
      void audio.play().catch(() => undefined);
    } else {
      audio.pause();
    }
  };

  const seekBy = (deltaSec: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.duration)) return;
    audio.currentTime = Math.max(0, Math.min(audio.duration, audio.currentTime + deltaSec));
  };

  const cycleSpeed = () => {
    setPlaybackRate((prev) => (prev === 1 ? 1.25 : prev === 1.25 ? 1.5 : 1));
  };

  const goToNextChapter = () => {
    if (!activeEpisode) return;
    if (activeChapterIdx + 1 < activeEpisode.chapters.length) {
      shouldAutoPlayRef.current = true;
      setActiveChapterIdx(activeChapterIdx + 1);
    } else {
      // Advance to the next episode in the current filtered list
      const curIdx = filteredEpisodes.findIndex((e) => e.caseCard.id === activeEpisode.caseCard.id);
      const nextEp = curIdx >= 0 ? filteredEpisodes[curIdx + 1] : null;
      if (nextEp) {
        shouldAutoPlayRef.current = true;
        setActiveCaseId(nextEp.caseCard.id);
        setActiveChapterIdx(0);
      } else {
        setIsPlaying(false);
      }
    }
  };

  const goToPrevChapter = () => {
    if (!activeEpisode) return;
    const audio = audioRef.current;
    if (audio && audio.currentTime > 4) {
      audio.currentTime = 0;
      return;
    }
    if (activeChapterIdx > 0) {
      shouldAutoPlayRef.current = true;
      setActiveChapterIdx(activeChapterIdx - 1);
    }
  };

  const handleCopyRss = async () => {
    const feedUrl = `${window.location.origin}/podcast/feed.xml`;
    try {
      await navigator.clipboard.writeText(feedUrl);
      setRssCopied(true);
      window.setTimeout(() => setRssCopied(false), 2200);
    } catch {
      // Clipboard blocked
    }
  };

  const activeProgressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div className={`space-y-8 ${activeEpisode ? 'pb-40 sm:pb-36' : 'pb-14'}`}>
      {/* Hidden shared HTMLAudioElement driven by the Studio Player & Episode Cards */}
      <audio
        ref={audioRef}
        preload="metadata"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration)) {
            setDuration(e.currentTarget.duration);
          }
        }}
        onEnded={goToNextChapter}
        onError={() => {
          setIsPlaying(false);
          setAudioLoadError('Audio chapter could not be loaded on this connection. Try another chapter or narrator.');
        }}
      />

      {/* ================= STUDIO HERO WITH BESPOKE BACKDROP ================= */}
      <section className="relative overflow-hidden border border-[#9B8050]/35 rounded-sm bg-[#0D0F14]">
        <img
          src={STUDIO_BACKDROP}
          alt="ChestCo. After Dark late-night colonial recording study with vintage brass microphone"
          className="absolute inset-0 w-full h-full object-cover opacity-50"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#08090B]/95 via-[#08090B]/82 to-[#08090B]/55" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#08090B] via-transparent to-[#08090B]/40" />

        <div className="relative z-10 p-6 sm:p-10 lg:p-12 space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs font-mono text-[#D8C7A3] uppercase tracking-[0.2em] flex items-center gap-2">
              <Radio className="w-3.5 h-3.5 text-[#B32632] shrink-0" />
              ChestCo. After Dark Broadcast Studio · Audio Archive
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href="/podcast/feed.xml"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] px-3.5 py-1.5 bg-[#12151C]/90 hover:bg-[#1B1F29] border border-[#9B8050]/45 text-xs font-mono text-[#D8C7A3] rounded-sm inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Rss className="w-3.5 h-3.5 text-[#C0A36A]" />
                RSS Feed
              </a>
              <button
                type="button"
                onClick={() => void handleCopyRss()}
                className="min-h-[38px] px-3 py-1.5 bg-[#12151C]/90 hover:bg-[#1B1F29] border border-white/15 text-xs font-mono text-[#E5E5E5]/80 hover:text-white rounded-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
              >
                {rssCopied ? <Check className="w-3.5 h-3.5 text-[#7AC79C]" /> : <Copy className="w-3.5 h-3.5" />}
                {rssCopied ? 'Feed Copied' : 'Copy Feed URL'}
              </button>
              {onBack && (
                <button
                  type="button"
                  onClick={onBack}
                  className="min-h-[38px] px-3 py-1.5 bg-[#08090B]/80 hover:bg-[#1A1D24] border border-white/15 text-xs font-mono text-[#D8C7A3] rounded-sm cursor-pointer whitespace-nowrap transition-colors"
                >
                  Back to Archive
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
            <div className="lg:col-span-7 space-y-4">
              <h1 className="font-editorial text-4xl sm:text-5xl lg:text-6xl font-semibold text-[#F5EFE3] leading-[1.06]">
                The After Dark Podcast
              </h1>
              <p className="text-sm sm:text-base text-[#E5E5E5]/85 leading-relaxed max-w-2xl">
                Complete chaptered audio investigations covering all {cases.length} documented Chester County case files — historical record, published folklore, reported encounters, alternative explanations, and cited primary sources.
              </p>

              {/* Editorial Ledger Metadata Strip (zero-pill typography) */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs font-mono text-[#D8C7A3] tabular-nums">
                <span>{cases.length} Full Episodes</span>
                <span className="text-[#9B8050]">·</span>
                <span>{totalHoursLabel} Runtime</span>
                <span className="text-[#9B8050]">·</span>
                <span>Chaptered Case Audio</span>
                <span className="text-[#9B8050]">·</span>
                <span>Dual Studio Narrators</span>
              </div>

              {/* Narrator Voice Selector */}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <span className="text-[11px] font-mono uppercase tracking-wider text-[#9B8050]">
                  Studio Narrator
                </span>
                <div className="inline-flex border border-[#9B8050]/40 rounded-sm overflow-hidden bg-[#08090B]/85">
                  <button
                    type="button"
                    onClick={() => setVoice('am_michael')}
                    className={`min-h-[38px] px-3.5 text-xs font-mono cursor-pointer whitespace-nowrap transition-colors ${
                      voice === 'am_michael'
                        ? 'bg-[#8B0000] text-white'
                        : 'text-[#D8C7A3] hover:bg-white/5'
                    }`}
                  >
                    Michael (Host)
                  </button>
                  <button
                    type="button"
                    onClick={() => setVoice('af_heart')}
                    className={`min-h-[38px] px-3.5 text-xs font-mono cursor-pointer whitespace-nowrap transition-colors ${
                      voice === 'af_heart'
                        ? 'bg-[#8B0000] text-white'
                        : 'text-[#D8C7A3] hover:bg-white/5'
                    }`}
                  >
                    Heart (Co-Narrator)
                  </button>
                </div>
              </div>
            </div>

            {/* Featured Broadcast Spotlight Card */}
            {spotlight && (
              <div className="lg:col-span-5 bg-[#0C0E13]/92 backdrop-blur-md border border-[#9B8050]/45 rounded-sm overflow-hidden shadow-2xl">
                <div className="relative h-40">
                  <CaseCoverPlate caseFile={spotlight.caseCard} className="h-full" showBadge={false} />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0C0E13] via-[#0C0E13]/45 to-transparent" />
                  <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#D8C7A3]">
                        Featured Broadcast · {spotlight.caseCard.caseNumber}
                      </p>
                      <h2 className="font-editorial text-2xl text-[#F5EFE3] truncate leading-tight">
                        {spotlight.caseCard.title}
                      </h2>
                    </div>
                  </div>
                </div>
                <div className="p-4 space-y-3">
                  <p className="text-xs font-mono text-[#9B8050]">
                    {spotlight.caseCard.municipality} · {spotlight.durationLabel} · {spotlight.chapters.length} chapters
                  </p>
                  <p className="text-xs text-[#E5E5E5]/75 line-clamp-2 leading-relaxed">
                    {spotlight.caseCard.summary}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => startEpisode(spotlight.caseCard.id, 0)}
                      className="min-h-[42px] px-4 py-2 bg-[#8B0000] hover:bg-[#B32632] text-xs font-medium uppercase tracking-wider text-white rounded-sm inline-flex items-center gap-2 cursor-pointer whitespace-nowrap transition-colors"
                    >
                      {activeCaseId === spotlight.caseCard.id && isPlaying ? (
                        <>
                          <Pause className="w-3.5 h-3.5" />
                          Pause Broadcast
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 fill-current" />
                          Play Featured Episode
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenCase(spotlight.caseCard)}
                      className="min-h-[42px] px-3.5 py-2 bg-[#161920] hover:bg-[#222631] border border-[#9B8050]/45 text-xs text-[#D8C7A3] rounded-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      Read Case Dossier
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ================= FILTER & SEARCH TOOLBAR ================= */}
      <section aria-label="Filter podcast episodes" className="bg-[#15171B] border border-[#9B8050]/25 rounded-sm p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-[#9B8050] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search episode title, town, case number..."
              aria-label="Search podcast episodes"
              className="w-full min-h-[42px] bg-[#08090B] border border-white/15 rounded-sm pl-9 pr-3 text-sm text-[#E5E5E5] focus:outline-none focus:border-[#C0A36A]"
            />
          </div>
          <div className="md:col-span-3">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              aria-label="Filter by category"
              className="w-full min-h-[42px] bg-[#08090B] border border-white/15 rounded-sm px-3 text-sm text-[#E5E5E5]"
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'All' ? 'All Categories' : cat}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <select
              value={selectedMunicipality}
              onChange={(e) => setSelectedMunicipality(e.target.value)}
              aria-label="Filter by municipality"
              className="w-full min-h-[42px] bg-[#08090B] border border-white/15 rounded-sm px-3 text-sm text-[#E5E5E5]"
            >
              {municipalities.map((m) => (
                <option key={m} value={m}>
                  {m === 'All' ? 'All Towns' : m}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'case' | 'newest' | 'longest')}
              aria-label="Sort episodes"
              className="w-full min-h-[42px] bg-[#08090B] border border-white/15 rounded-sm px-3 text-sm text-[#E5E5E5]"
            >
              <option value="case">Case Order</option>
              <option value="newest">Newest Added</option>
              <option value="longest">Longest Runtime</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[#D8C7A3]/80 tabular-nums">
          <span>
            Showing {filteredEpisodes.length} of {episodes.length} episodes
            {manifestError ? ' · Fallback audio paths active' : ''}
          </span>
          {(query || selectedCategory !== 'All' || selectedMunicipality !== 'All') && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSelectedCategory('All');
                setSelectedMunicipality('All');
              }}
              className="text-[#F2A6AC] hover:text-white underline cursor-pointer"
            >
              Reset filters
            </button>
          )}
        </div>
      </section>

      {/* ================= EPISODE GALLERY WITH CASE ARTWORK ================= */}
      {filteredEpisodes.length === 0 ? (
        <div className="bg-[#15171B] border border-[#9B8050]/25 rounded-sm p-10 text-center space-y-2">
          <p className="font-editorial text-2xl text-[#D8C7A3]">No Matching Episodes</p>
          <p className="text-xs text-[#E5E5E5]/65">
            Try clearing your town or category filter to browse all {episodes.length} audio case files.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filteredEpisodes.map(({ caseCard: c, chapters, durationLabel }) => {
            const isCurrent = activeCaseId === c.id;
            const isCurrentPlaying = isCurrent && isPlaying;

            return (
              <article
                key={c.id}
                id={`podcast-ep-${c.id}`}
                className={`group bg-[#15171B] border rounded-sm overflow-hidden flex flex-col sm:flex-row transition-colors ${
                  isCurrent
                    ? 'border-[#C0A36A] shadow-[0_0_24px_rgba(192,163,106,0.16)]'
                    : 'border-[#9B8050]/25 hover:border-[#9B8050]/55'
                }`}
              >
                {/* Linked Case Artwork Plate */}
                <div className="relative sm:w-44 md:w-48 h-44 sm:h-auto shrink-0 bg-[#0B0D11]">
                  <CaseCoverPlate caseFile={c} className="h-full min-h-[176px]" showBadge={false} />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#08090B]/85 via-transparent to-transparent sm:bg-gradient-to-r sm:from-transparent sm:to-[#15171B]/35" />
                  <button
                    type="button"
                    onClick={() => startEpisode(c.id, 0)}
                    aria-label={isCurrentPlaying ? `Pause ${c.title}` : `Play ${c.title}`}
                    className="absolute bottom-3 left-3 w-11 h-11 rounded-full bg-[#8B0000]/95 hover:bg-[#B32632] border border-[#EFE3C8]/50 text-white flex items-center justify-center shadow-lg cursor-pointer transition-transform group-hover:scale-105"
                  >
                    {isCurrentPlaying ? (
                      <Pause className="w-4 h-4" />
                    ) : (
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    )}
                  </button>
                  <span className="absolute top-2.5 left-2.5 px-2 py-0.5 bg-[#08090B]/85 border border-[#9B8050]/45 rounded-sm font-mono text-[10px] text-[#D8C7A3] tabular-nums">
                    {c.caseNumber}
                  </span>
                </div>

                {/* Episode Body */}
                <div className="p-4 sm:p-5 flex-1 min-w-0 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-mono text-[#9B8050] truncate">
                      {c.municipality} · {durationLabel} · {chapters.length} ch.
                    </p>
                    <h3 className="font-editorial text-2xl text-[#F5EFE3] leading-snug">
                      {c.title}
                    </h3>
                    <p className="text-xs text-[#D8C7A3]/80">
                      {c.category} · {c.accessStatus}
                    </p>
                    <p className="text-xs text-[#E5E5E5]/75 line-clamp-2 leading-relaxed">
                      {c.summary}
                    </p>
                  </div>

                  {/* Quick Chapter Jump when this episode is active */}
                  {isCurrent && chapters.length > 1 && (
                    <div className="pt-2 border-t border-white/10 space-y-1.5">
                      <p className="text-[10px] font-mono uppercase tracking-wider text-[#C0A36A]">
                        Chapters · Now Playing {activeChapterIdx + 1}/{chapters.length}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {chapters.map((ch, idx) => (
                          <button
                            key={ch.key}
                            type="button"
                            onClick={() => startEpisode(c.id, idx)}
                            className={`px-2 py-1 text-[11px] font-mono rounded-sm border cursor-pointer transition-colors ${
                              idx === activeChapterIdx
                                ? 'bg-[#8B0000] border-[#D8C7A3]/60 text-white'
                                : 'bg-[#0C0E12] border-white/10 text-[#D8C7A3]/80 hover:border-[#9B8050]/50'
                            }`}
                          >
                            {ch.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => startEpisode(c.id, isCurrent ? activeChapterIdx : 0)}
                      className={`min-h-[38px] px-3.5 py-1.5 text-xs font-mono rounded-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                        isCurrent
                          ? 'bg-[#8B0000] hover:bg-[#B32632] text-white'
                          : 'bg-[#0C0E12] hover:bg-[#1E222B] border border-[#9B8050]/45 text-[#EFE3C8]'
                      }`}
                    >
                      <Headphones className="w-3.5 h-3.5" />
                      {isCurrentPlaying ? 'Pause' : isCurrent ? 'Resume' : 'Listen Now'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenCase(c)}
                      className="min-h-[38px] px-3 py-1.5 text-xs text-[#D8C7A3] hover:text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-[#9B8050]" />
                      Case Dossier →
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* ================= STICKY STUDIO NOW-PLAYING DOCK ================= */}
      {activeEpisode && activeChapter && (
        <aside
          aria-label="Podcast studio playback controls"
          className="fixed bottom-[64px] md:bottom-4 left-2 right-2 md:left-6 md:right-6 z-40 max-w-5xl mx-auto bg-[#0D1016]/96 backdrop-blur-md border border-[#C0A36A]/60 rounded-sm shadow-[0_14px_45px_rgba(0,0,0,0.85)] p-3 sm:p-4"
        >
          {/* Seek Bar */}
          <div className="mb-2.5 flex items-center gap-2.5">
            <span className="text-[11px] font-mono text-[#D8C7A3] tabular-nums w-9 text-right">
              {formatClock(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={Math.max(1, duration)}
              step={0.5}
              value={Math.min(currentTime, Math.max(1, duration))}
              onChange={(e) => {
                const next = Number(e.target.value);
                setCurrentTime(next);
                if (audioRef.current) audioRef.current.currentTime = next;
              }}
              aria-label="Seek within chapter"
              className="flex-1 h-1.5 accent-[#B32632] cursor-pointer"
              style={{
                background: `linear-gradient(to right, #B32632 ${activeProgressPct}%, rgba(255,255,255,0.16) ${activeProgressPct}%)`,
              }}
            />
            <span className="text-[11px] font-mono text-[#9B8050] tabular-nums w-9">
              {formatClock(duration)}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {/* Artwork + Track Metadata */}
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={activeEpisode.caseCard.coverImage || FALLBACK_ARTWORK}
                alt={activeEpisode.caseCard.title}
                className="w-11 h-11 rounded-sm object-cover border border-[#9B8050]/45 shrink-0"
              />
              <div className="min-w-0">
                <p className="text-[10px] font-mono text-[#C0A36A] uppercase tracking-wider truncate">
                  {activeEpisode.caseCard.caseNumber} · {activeChapter.label} ({activeChapterIdx + 1}/{activeEpisode.chapters.length})
                </p>
                <button
                  type="button"
                  onClick={() => onOpenCase(activeEpisode.caseCard)}
                  className="text-left font-editorial text-lg text-[#F5EFE3] hover:text-[#D8C7A3] truncate block max-w-full cursor-pointer"
                >
                  {activeEpisode.caseCard.title}
                </button>
              </div>
            </div>

            {/* Transport Controls */}
            <div className="flex items-center justify-between sm:justify-end gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={goToPrevChapter}
                aria-label="Previous chapter"
                className="w-9 h-9 flex items-center justify-center text-[#D8C7A3] hover:text-white rounded-sm hover:bg-white/5 cursor-pointer"
              >
                <SkipBack className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => seekBy(-15)}
                aria-label="Back 15 seconds"
                className="h-9 px-2 flex items-center gap-0.5 text-[11px] font-mono text-[#D8C7A3] hover:text-white rounded-sm hover:bg-white/5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                15
              </button>
              <button
                type="button"
                onClick={togglePlayPause}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="w-10 h-10 rounded-full bg-[#8B0000] hover:bg-[#B32632] text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={() => seekBy(30)}
                aria-label="Forward 30 seconds"
                className="h-9 px-2 flex items-center gap-0.5 text-[11px] font-mono text-[#D8C7A3] hover:text-white rounded-sm hover:bg-white/5 cursor-pointer"
              >
                30
                <RotateCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={goToNextChapter}
                aria-label="Next chapter"
                className="w-9 h-9 flex items-center justify-center text-[#D8C7A3] hover:text-white rounded-sm hover:bg-white/5 cursor-pointer"
              >
                <SkipForward className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={cycleSpeed}
                aria-label="Change playback speed"
                className="h-9 px-2.5 border border-[#9B8050]/40 rounded-sm text-xs font-mono text-[#EFE3C8] hover:border-[#C0A36A] cursor-pointer tabular-nums"
              >
                {playbackRate}x
              </button>
              <button
                type="button"
                onClick={() => {
                  audioRef.current?.pause();
                  setIsPlaying(false);
                  setActiveCaseId(null);
                }}
                aria-label="Close podcast player"
                className="w-9 h-9 flex items-center justify-center text-[#E5E5E5]/60 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {audioLoadError && (
            <p className="mt-2 text-xs text-[#F2A6AC] flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5 shrink-0" />
              {audioLoadError}
            </p>
          )}
        </aside>
      )}
    </div>
  );
};
