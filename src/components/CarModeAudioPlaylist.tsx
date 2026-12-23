import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Car,
  Headphones,
  ListMusic,
  Pause,
  Play,
  Plus,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { CaseFile } from '../types';
import { withBase } from '../lib/assets';
import { useNightAmbience } from './NightAmbienceProvider';

interface ManifestChapter {
  file: string;
  label?: string;
}

interface ManifestEntry {
  chapters?: ManifestChapter[];
  file?: string;
}

interface CarModeAudioPlaylistProps {
  cases: CaseFile[];
  initialQueueIds?: string[];
  onOpenCase: (cf: CaseFile) => void;
}

export const CarModeAudioPlaylist: React.FC<CarModeAudioPlaylistProps> = ({
  cases,
  initialQueueIds,
  onOpenCase,
}) => {
  const { ambienceOn, setAmbienceOn } = useNightAmbience();
  const [manifest, setManifest] = useState<Record<string, ManifestEntry>>({});
  const [queueIds, setQueueIds] = useState<string[]>(() =>
    initialQueueIds && initialQueueIds.length > 0
      ? initialQueueIds
      : cases.slice(0, 5).map((c) => c.id),
  );
  const [currentIdx, setCurrentIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [statusNote, setStatusNote] = useState('');
  const [search, setSearch] = useState('');

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const speechActiveRef = useRef(false);

  useEffect(() => {
    if (initialQueueIds && initialQueueIds.length > 0) {
      setQueueIds(initialQueueIds);
      setCurrentIdx(0);
    }
  }, [initialQueueIds]);

  useEffect(() => {
    let active = true;
    void fetch(withBase('audio/manifest.json'))
      .then((r) => (r.ok ? r.json() : {}))
      .then((data) => {
        if (active && data && typeof data === 'object') {
          setManifest(data as Record<string, ManifestEntry>);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const queueCases = useMemo(
    () => queueIds.map((id) => cases.find((c) => c.id === id)).filter((c): c is CaseFile => Boolean(c)),
    [cases, queueIds],
  );

  const currentCase = queueCases[currentIdx] || queueCases[0] || null;

  const stopAllPlayback = () => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    speechActiveRef.current = false;
    setPlaying(false);
  };

  useEffect(() => {
    return () => stopAllPlayback();
  }, []);

  const getTrackUrl = (cf: CaseFile): string | null => {
    const entry = manifest[cf.id];
    if (!entry) return null;
    if (entry.chapters && entry.chapters.length > 0 && entry.chapters[0].file) {
      return withBase(`audio/${entry.chapters[0].file.replace(/^\/+/, '')}`);
    }
    if (entry.file) {
      return withBase(`audio/${entry.file.replace(/^\/+/, '')}`);
    }
    return null;
  };

  const playIndex = (idx: number) => {
    if (queueCases.length === 0) return;
    const bounded = ((idx % queueCases.length) + queueCases.length) % queueCases.length;
    const target = queueCases[bounded];
    if (!target) return;

    stopAllPlayback();
    setCurrentIdx(bounded);
    setProgressPct(0);
    setStatusNote('');

    // Register Lock Screen / CarPlay MediaSession metadata
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: `${target.caseNumber} · ${target.title}`,
          artist: 'ChestCo. After Dark — Voice of the Archive',
          album: `${target.municipality}, Chester County PA`,
          artwork: [
            { src: withBase('pwa-192x192-v4.png'), sizes: '192x192', type: 'image/png' },
            { src: withBase('pwa-512x512-v4.png'), sizes: '512x512', type: 'image/png' },
          ],
        });
        navigator.mediaSession.playbackState = 'playing';
      } catch {
        // ignore unsupported mediaSession fields
      }
    }

    const mp3Url = getTrackUrl(target);
    if (mp3Url && audioRef.current) {
      audioRef.current.src = mp3Url;
      audioRef.current
        .play()
        .then(() => {
          setPlaying(true);
          setStatusNote('Playing studio archive narration track');
        })
        .catch(() => {
          speakFallback(target, bounded);
        });
    } else {
      speakFallback(target, bounded);
    }
  };

  const speakFallback = (target: CaseFile, idx: number) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setStatusNote('Audio playback unavailable in this browser.');
      return;
    }
    try {
      const text = `${target.title}, in ${target.municipality}, Chester County. ${target.summary}`;
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = 0.94;
      utter.pitch = 0.92;
      utter.onend = () => {
        if (!speechActiveRef.current) return;
        speechActiveRef.current = false;
        if (idx + 1 < queueCases.length) {
          playIndex(idx + 1);
        } else {
          setPlaying(false);
        }
      };
      speechActiveRef.current = true;
      setPlaying(true);
      setStatusNote('Narrating live via device voice synthesis');
      window.speechSynthesis.speak(utter);
    } catch {
      setPlaying(false);
      setStatusNote('Unable to start narration.');
    }
  };

  const togglePlayPause = () => {
    if (playing) {
      if (audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
      }
      if (speechActiveRef.current && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        speechActiveRef.current = false;
      }
      setPlaying(false);
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'paused';
      }
    } else {
      if (audioRef.current && audioRef.current.src && audioRef.current.currentTime > 0 && !audioRef.current.ended) {
        void audioRef.current.play().then(() => setPlaying(true));
      } else {
        playIndex(currentIdx);
      }
    }
  };

  // Wire CarPlay / Lock Screen hardware buttons
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.setActionHandler('play', () => playIndex(currentIdx));
      navigator.mediaSession.setActionHandler('pause', () => togglePlayPause());
      navigator.mediaSession.setActionHandler('previoustrack', () => playIndex(currentIdx - 1));
      navigator.mediaSession.setActionHandler('nexttrack', () => playIndex(currentIdx + 1));
    } catch {
      // ignore unsupported handlers
    }
  });

  const addToQueue = (id: string) => {
    setQueueIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const removeFromQueue = (id: string) => {
    setQueueIds((prev) => prev.filter((x) => x !== id));
  };

  const catalogMatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cases
      .filter((c) => !queueIds.includes(c.id))
      .filter(
        (c) =>
          !q ||
          c.title.toLowerCase().includes(q) ||
          c.municipality.toLowerCase().includes(q) ||
          c.caseNumber.toLowerCase().includes(q),
      )
      .slice(0, 12);
  }, [cases, queueIds, search]);

  return (
    <section aria-label="Voice of the Archive Car-Mode Playlist" className="space-y-6">
      <audio
        ref={audioRef}
        preload="metadata"
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          if (el.duration > 0) {
            setProgressPct(Math.round((el.currentTime / el.duration) * 100));
          }
        }}
        onEnded={() => {
          if (currentIdx + 1 < queueCases.length) {
            playIndex(currentIdx + 1);
          } else {
            setPlaying(false);
            setProgressPct(100);
          }
        }}
      />

      <div className="bg-[#15171B] border border-[#9B8050]/35 rounded-sm p-5 sm:p-7 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
          <div className="space-y-1.5">
            <p className="text-xs font-mono text-[#9B8050] flex items-center gap-1.5">
              <Car className="w-3.5 h-3.5" />
              Lock Screen &amp; CarPlay Media Controls · Hands-Free Night Drive
            </p>
            <h2 className="font-editorial text-2xl sm:text-4xl text-[#F5EFE3]">
              Voice of the Archive: Car-Mode Playlist
            </h2>
            <p className="text-sm text-[#E5E5E5]/75">
              Queue Chester County case narrations back-to-back with automatic chapter advance, CarPlay/Lock Screen controls, and optional Night Soundscape layering.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAmbienceOn(!ambienceOn)}
            className={`min-h-[42px] px-4 py-2 rounded-sm border text-xs font-mono uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer shrink-0 ${
              ambienceOn
                ? 'bg-[#261E14] border-[#C0A36A] text-[#F5EFE3]'
                : 'bg-[#0C0E12] border-white/15 text-[#D8C7A3]'
            }`}
          >
            {ambienceOn ? <Volume2 className="w-4 h-4 text-[#C0A36A]" /> : <VolumeX className="w-4 h-4" />}
            Night Soundscape: {ambienceOn ? 'Layered ON' : 'OFF'}
          </button>
        </div>

        {/* Big Car-Mode Player Deck */}
        {currentCase && (
          <div className="bg-[#0B0D11] border border-[#9B8050]/40 rounded-sm p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#9B8050] flex items-center gap-1.5">
                  <Headphones className="w-3.5 h-3.5" />
                  Track {Math.min(currentIdx + 1, queueCases.length)} of {queueCases.length} · {currentCase.caseNumber}
                </p>
                <h3 className="font-editorial text-2xl sm:text-3xl text-[#F5EFE3] truncate">
                  {currentCase.title}
                </h3>
                <p className="text-xs font-mono text-[#D8C7A3]/80">
                  {currentCase.municipality} · {currentCase.historicalPeriod}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenCase(currentCase)}
                className="min-h-[40px] px-3.5 py-1.5 bg-[#16191F] border border-[#9B8050]/40 text-xs font-mono text-[#EFE3C8] rounded-sm inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-center shrink-0"
              >
                <BookOpen className="w-3.5 h-3.5 text-[#C0A36A]" />
                Open Dossier
              </button>
            </div>

            <div className="h-2 bg-[#1A1D24] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#B32632] transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => playIndex(currentIdx - 1)}
                  aria-label="Previous case narration"
                  className="w-12 h-12 rounded-sm bg-[#16191F] border border-[#9B8050]/35 flex items-center justify-center text-[#D8C7A3] hover:text-white cursor-pointer"
                >
                  <SkipBack className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={togglePlayPause}
                  aria-label={playing ? 'Pause narration' : 'Play narration'}
                  className="w-14 h-14 rounded-sm bg-[#8B0000] hover:bg-[#B32632] text-white flex items-center justify-center cursor-pointer shadow-[0_0_20px_rgba(139,0,0,0.45)]"
                >
                  {playing ? <Pause className="w-6 h-6" /> : <Play className="w-6 h-6 ml-0.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => playIndex(currentIdx + 1)}
                  aria-label="Next case narration"
                  className="w-12 h-12 rounded-sm bg-[#16191F] border border-[#9B8050]/35 flex items-center justify-center text-[#D8C7A3] hover:text-white cursor-pointer"
                >
                  <SkipForward className="w-5 h-5" />
                </button>
              </div>
              {statusNote && <p className="text-xs font-mono text-[#D8C7A3]/80">{statusNote}</p>}
            </div>
          </div>
        )}

        {/* Up Next Queue + Add Cases */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="space-y-2.5">
            <p className="text-xs font-mono uppercase tracking-wider text-[#9B8050] flex items-center gap-1.5">
              <ListMusic className="w-3.5 h-3.5" />
              Active Drive Queue ({queueCases.length})
            </p>
            <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
              {queueCases.map((cf, i) => {
                const isCurrent = i === currentIdx;
                return (
                  <div
                    key={cf.id}
                    className={`p-2.5 rounded-sm border flex items-center justify-between gap-2 ${
                      isCurrent
                        ? 'bg-[#221215] border-[#B32632]/70'
                        : 'bg-[#0C0E12] border-white/10'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => playIndex(i)}
                      className="flex-1 text-left min-w-0 cursor-pointer"
                    >
                      <p className="text-xs font-mono text-[#9B8050]">
                        #{i + 1} · {cf.caseNumber} {getTrackUrl(cf) ? '· Studio MP3' : '· Live Voice'}
                      </p>
                      <p className="text-sm text-[#E5E5E5] truncate">{cf.title}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeFromQueue(cf.id)}
                      aria-label={`Remove ${cf.title} from playlist`}
                      className="p-2 text-[#E5E5E5]/50 hover:text-red-300 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5">
            <p className="text-xs font-mono uppercase tracking-wider text-[#9B8050]">
              Add More Chester County Cases
            </p>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter cases by title or town..."
              className="w-full px-3 py-2 bg-[#0C0E12] border border-[#9B8050]/30 rounded-sm text-sm text-[#E5E5E5]"
            />
            <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
              {catalogMatches.map((cf) => (
                <div
                  key={cf.id}
                  className="p-2.5 rounded-sm bg-[#0C0E12] border border-white/10 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-mono text-[#9B8050]">{cf.caseNumber} · {cf.municipality}</p>
                    <p className="text-sm text-[#E5E5E5] truncate">{cf.title}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => addToQueue(cf.id)}
                    className="px-2.5 py-1.5 rounded-sm bg-[#16191F] border border-[#9B8050]/35 text-xs font-mono text-[#D8C7A3] hover:border-[#9B8050] inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" /> Queue
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
