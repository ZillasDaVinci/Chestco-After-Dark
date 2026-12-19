import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Loader2, Pause, Play, Square, Volume2, X } from 'lucide-react';
let engine: Promise<any> | undefined;
function loadEngine() {
  const url = 'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.min.js';
  engine ??= import(/* @vite-ignore */ url).then(({ KokoroTTS }) =>
    KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8', device: 'wasm' })
  ).catch(error => { engine = undefined; throw error; });
  return engine;
}

function warmVoice() {
  try { if (!engine && !sessionStorage.getItem("chestco-listened")) return; } catch { return; }
  const connection = (navigator as any).connection;
  if (!connection?.saveData && !/2g/.test(connection?.effectiveType || '')) {
    void loadEngine().catch(() => {});
  }
}

async function renderSpeech(text: string, voice: string, archive: boolean) {
  let cache: Cache | undefined;
  let key = '';
  if (archive && window.caches && crypto.subtle) {
    try {
      const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(voice + ':' + text));
      key = new URL('./_speech/' + Array.from(new Uint8Array(bytes)).join('-'), document.baseURI).href;
      cache = await caches.open('chestco-narration-v1');
      const hit = await cache.match(key);
      if (hit) return URL.createObjectURL(await hit.blob());
    } catch { cache = undefined; }
  }
  try { sessionStorage.setItem("chestco-listened", "1"); } catch {}
  const tts = await loadEngine();
  const result = await tts.generate(text, { voice, speed: 0.96 });
  const blob = result.toBlob();
  if (cache) {
    const bucket = cache;
    void bucket.put(key, new Response(blob)).then(async () => {
      const keys = await bucket.keys();
      for (const old of keys.slice(0, Math.max(0, keys.length - 64))) await bucket.delete(old);
    }).catch(() => {});
  }
  return URL.createObjectURL(blob);
}

function segments(text: string) {
  const parts: string[] = [];
  while (text.length > (parts.length ? 180 : 85)) {
    const head = text.slice(0, parts.length ? 180 : 85);
    const end = Math.max(head.lastIndexOf('. '), head.lastIndexOf('? '), head.lastIndexOf('! '));
    const cut = end >= 32 ? end + 1 : head.lastIndexOf(' ') > 0 ? head.lastIndexOf(' ') : head.length;
    parts.push(text.slice(0, cut));
    text = text.slice(cut).trimStart();
  }
  if (text) parts.push(text);
  return parts;
}

export type NarrationVoice = 'am_michael' | 'af_heart';
export type NarrationDockMode = 'default' | 'chat';

interface PlayOptions {
  isAutoPlay?: boolean;
  narrator?: NarrationVoice;
}

interface NarrationContextValue {
  activeId: string | null;
  activeTitle: string;
  isPlaying: boolean;
  isLoading: boolean;
  autoplayBlocked: boolean;
  error: string;
  voice: NarrationVoice;
  setVoice: (v: NarrationVoice) => void;
  setDockMode: (mode: NarrationDockMode) => void;
  unlockAudio: () => void;
  playText: (id: string, title: string, text: string, options?: PlayOptions) => Promise<void>;
  togglePause: () => void;
  stop: () => void;
  clearError: () => void;
}

const NarrationContext = createContext<NarrationContextValue | null>(null);

const VOICE_OPTIONS: Array<{ id: NarrationVoice; label: string }> = [
  { id: 'am_michael', label: 'Michael' },
  { id: 'af_heart', label: 'Heart' },
];

// Minimal valid 1-sample silent WAV used strictly to unlock audio playback inside a direct user gesture (iOS Safari)
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

function stripMarkdownForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^---$/gm, ' ')
    .replace(/^[*•◆-]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export const AudioNarrationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeTitle, setActiveTitle] = useState('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [error, setError] = useState('');
  const [voice, setVoice] = useState<NarrationVoice>('am_michael');
  const [usingBrowserFallback, setUsingBrowserFallback] = useState(false);
  const [dockMode, setDockMode] = useState<NarrationDockMode>('default');

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUnlockedRef = useRef(false);
  const cacheRef = useRef<Map<string, string>>(new Map());
  const requestIdRef = useRef(0);
  const activeIdRef = useRef<string | null>(null);
  const isPlayingRef = useRef(false);
  const isLoadingRef = useRef(false);

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);
  useEffect(() => {
    isLoadingRef.current = isLoading;
  }, [isLoading]);

  const ensureAudioElement = useCallback(() => {
    if (!audioRef.current) {
      const el = new Audio();
      el.preload = 'auto';
      el.setAttribute('playsinline', 'true');
      el.setAttribute('webkit-playsinline', 'true');
      audioRef.current = el;
    }
    return audioRef.current;
  }, []);

  /**
   * Synchronously unlocks the persistent <audio> element during a direct user tap/submit
   * so asynchronous TTS audio fetched moments later can auto-play reliably on iOS Safari.
   */
  const unlockAudio = useCallback(() => {
    if (typeof window === 'undefined') return;
    const audio = ensureAudioElement();
    // Do not interrupt active speech playback if already playing real audio
    if (audioUnlockedRef.current && isPlayingRef.current) return;

    try {
      const prevSrc = audio.src;
      const wasEmpty = !prevSrc || prevSrc === SILENT_WAV_DATA_URI || audio.paused;
      if (wasEmpty && !isPlayingRef.current) {
        audio.src = SILENT_WAV_DATA_URI;
        audio.muted = true;
        const p = audio.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            audio.pause();
            audio.currentTime = 0;
            audio.muted = false;
            audioUnlockedRef.current = true;
          }).catch(() => {
            audio.muted = false;
          });
        } else {
          audio.muted = false;
          audioUnlockedRef.current = true;
        }
      }
    } catch {
      audio.muted = false;
    }

    // Gently prime browser speechSynthesis queue only if not already speaking
    if ('speechSynthesis' in window && !window.speechSynthesis.speaking && !audioUnlockedRef.current) {
      try {
        const silentUtt = new SpeechSynthesisUtterance(' ');
        silentUtt.volume = 0;
        silentUtt.rate = 2;
        window.speechSynthesis.speak(silentUtt);
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser speech priming denials
      }
    }
  }, [ensureAudioElement]);

  const stop = useCallback(() => {
    requestIdRef.current += 1;
    if (audioRef.current) {
      audioRef.current.pause();
      try {
        audioRef.current.currentTime = 0;
      } catch {
        // Ignore seek errors on unloaded media
      }
      audioRef.current.muted = false;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsPlaying(false);
    setIsLoading(false);
    setAutoplayBlocked(false);
    setActiveId(null);
    setActiveTitle('');
    setUsingBrowserFallback(false);
  }, []);

  useEffect(() => {
    const cache = cacheRef.current;
    return () => {
      requestIdRef.current++;
      if (audioRef.current) {
        audioRef.current.pause();
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      cache.forEach((url) => URL.revokeObjectURL(url));
      cache.clear();
    };
  }, []);

  const playBrowserSpeech = useCallback((id: string, title: string, text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setError('Voice playback is not supported in this browser.');
      setIsLoading(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.94;
    utterance.pitch = 0.94;
    utterance.onstart = () => {
      setActiveId(id);
      setActiveTitle(title);
      setUsingBrowserFallback(true);
      setAutoplayBlocked(false);
      setIsLoading(false);
      setIsPlaying(true);
    };
    utterance.onend = () => {
      setIsPlaying(false);
      setUsingBrowserFallback(false);
    };
    utterance.onerror = () => {
      setIsPlaying(false);
      setIsLoading(false);
      setUsingBrowserFallback(false);
    };
    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      setAutoplayBlocked(true);
      setIsLoading(false);
    }
  }, []);

  const story = useRef<{id:string; title:string; rawText:string} | null>(null);
  const playText = useCallback(
    async (id: string, title: string, rawText: string, options?: PlayOptions) => {
      const text = stripMarkdownForSpeech(rawText);
      if (!text) return;
      story.current = {id, title, rawText};
      const narrator = options?.narrator ?? voice;
      const isAutoPlay = Boolean(options?.isAutoPlay);

      // Direct user clicks on the active item toggle play/pause (skip toggle on autoplay)
      if (!isAutoPlay && activeIdRef.current === id && !isLoadingRef.current) {
        if (usingBrowserFallback && 'speechSynthesis' in window) {
          if (isPlayingRef.current) {
            window.speechSynthesis.pause();
            setIsPlaying(false);
          } else {
            window.speechSynthesis.resume();
            setIsPlaying(true);
          }
          return;
        }
        if (audioRef.current && audioRef.current.src && audioRef.current.src !== SILENT_WAV_DATA_URI) {
          if (isPlayingRef.current) {
            audioRef.current.pause();
            setIsPlaying(false);
          } else {
            try {
              audioRef.current.muted = false;
              await audioRef.current.play();
              setAutoplayBlocked(false);
              setIsPlaying(true);
            } catch {
              setIsPlaying(false);
              setAutoplayBlocked(true);
            }
          }
          return;
        }
      }

      // If this is a direct gesture, ensure the audio element is primed immediately before awaiting fetch
      if (!isAutoPlay) {
        unlockAudio();
      }

      // Cancel previous playback safely without resetting requestId incorrectly
      if (audioRef.current) {
        audioRef.current.pause();
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }

      setError('');
      setAutoplayBlocked(false);
      setActiveId(id);
      setActiveTitle(title);
      setIsLoading(true);
      setIsPlaying(false);
      setUsingBrowserFallback(false);
      const myReq = ++requestIdRef.current;

      const parts = segments(text);
      const archive = /-(overview|history|legend|activity|alternatives|fvf-all|timeline|sources)$/.test(id);
      let ahead: Promise<string | undefined> | undefined;
      const prepare = async (i: number) => {
        if (myReq !== requestIdRef.current) return;
        const k = narrator + '::' + parts[i];
        const cached = cacheRef.current.get(k);
        if (cached) return cached;
        const url = await renderSpeech(parts[i], narrator, archive);
        if (myReq !== requestIdRef.current) { URL.revokeObjectURL(url); return; }
        cacheRef.current.set(k, url);
        if (cacheRef.current.size > 16) {
          const first = cacheRef.current.keys().next().value;
          if (first) {
            URL.revokeObjectURL(cacheRef.current.get(first)!);
            cacheRef.current.delete(first);
          }
        }
        return url;
      };
      const playPart = async (index: number): Promise<void> => {
      if (myReq !== requestIdRef.current) return;
      setIsLoading(true);
      setIsPlaying(false);
      try {
        const pending = ahead;
        ahead = undefined;
        const blobUrl = await pending ?? await prepare(index);
        if (!blobUrl || myReq !== requestIdRef.current) return;
        const audio = ensureAudioElement();
        audio.muted = false;
        audio.src = blobUrl;
        audio.onplaying = () => {
          if (myReq === requestIdRef.current && !ahead && index + 1 < parts.length) {
            ahead = prepare(index + 1).catch(() => undefined);
          }
        };
        audio.onended = () => {
          if (myReq !== requestIdRef.current) return;
          if (index + 1 < parts.length) void playPart(index + 1);
          else { setIsPlaying(false); setActiveId(null); audio.removeAttribute('src'); }
        };
        audio.onerror = () => {
          setError('Audio playback error.');
          setIsPlaying(false);
          setIsLoading(false);
        };

        try {
          await audio.play();
          if (requestIdRef.current === myReq) {
            audioUnlockedRef.current = true;
            setIsLoading(false);
            setIsPlaying(true);
            setAutoplayBlocked(false);
            setUsingBrowserFallback(false);
          }
        } catch (playErr) {
          // If the browser blocked async autoplay (common on iOS Safari), keep the ready AI audio
          // queued and offer an instant one-tap Play button rather than falling back silently.
          const isNotAllowed =
            playErr instanceof DOMException &&
            (playErr.name === 'NotAllowedError' || playErr.name === 'AbortError');
          if (requestIdRef.current === myReq) {
            setIsLoading(false);
            setIsPlaying(false);
            if (isNotAllowed) {
              setAutoplayBlocked(true);
              setError('');
            } else {
              setError('Unable to start AI audio playback.');
            }
          }
        }
      } catch (err) {
        if (requestIdRef.current !== myReq) return;
        setError('Local narrator unavailable. Using device voice.');
        playBrowserSpeech(id, title, parts.slice(index).join(' '));
      }
      };
      await playPart(0);
    },
    [ensureAudioElement, playBrowserSpeech, unlockAudio, usingBrowserFallback, voice]
  );

  const changeVoice = (narrator: NarrationVoice) => {
    if (voice === narrator) return;
    setVoice(narrator);
    const item = story.current;
    if (item && activeId === item.id) {
      if (!isPlaying && !isLoading) { stop(); return; }
      unlockAudio();
      void playText(item.id, item.title, item.rawText, { isAutoPlay: true, narrator });
    }
  };

  const togglePause = useCallback(() => {
    if (usingBrowserFallback && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      if (isPlaying) {
        window.speechSynthesis.pause();
        setIsPlaying(false);
      } else {
        window.speechSynthesis.resume();
        setIsPlaying(true);
      }
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio.muted = false;
      audio
        .play()
        .then(() => {
          audioUnlockedRef.current = true;
          setAutoplayBlocked(false);
          setIsPlaying(true);
        })
        .catch(() => setIsPlaying(false));
    }
  }, [isPlaying, usingBrowserFallback]);

  // In chat mode on mobile, dock right below the sticky header so the player never covers the composer.
  const positionClass =
    dockMode === 'chat'
      ? 'top-[62px] md:top-auto md:bottom-5 left-3 right-3 md:left-auto md:right-5 md:w-[390px]'
      : 'bottom-[68px] md:bottom-5 left-3 right-3 md:left-auto md:right-5 md:w-[400px]';

  return (
    <NarrationContext.Provider
      value={{
        activeId,
        activeTitle,
        isPlaying,
        isLoading,
        autoplayBlocked,
        error,
        voice,
        setVoice: changeVoice,
        setDockMode,
        unlockAudio,
        playText,
        togglePause,
        stop,
        clearError: () => setError(''),
      }}
    >
      {children}
      {(activeId || error) && (
        <div
          role="region"
          aria-label="Audio narration player"
          className={`fixed ${positionClass} z-40 bg-[#15171B]/95 backdrop-blur-md border border-[#9B8050]/45 rounded-xl px-3.5 py-2.5 shadow-2xl`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex items-center gap-2.5">
              {isLoading ? (
                <Loader2 className="w-4 h-4 text-[#D8C7A3] animate-spin shrink-0" />
              ) : (
                <Volume2 className={`w-4 h-4 shrink-0 ${autoplayBlocked ? 'text-[#D8C7A3]' : 'text-[#B32632]'}`} />
              )}
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-[#9B8050] truncate">
                  {isLoading
                    ? 'Preparing narration…'
                    : autoplayBlocked
                    ? 'Ready — tap Play to listen'
                    : usingBrowserFallback
                    ? 'Device Voice'
                    : `Narrator · ${voice === 'am_michael' ? 'Michael' : 'Heart'}`}
                </p>
                <p className="text-xs text-[#E5E5E5] truncate">
                  {activeTitle || 'Audio Narration'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <select
                aria-label="Select narration voice"
                value={voice}
                onChange={(e) => changeVoice(e.target.value as NarrationVoice)}
                className="bg-[#08090B] border border-white/15 rounded-lg px-2 py-1 text-[11px] text-[#D8C7A3] focus:outline-none"
              >
                {VOICE_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
              {activeId && !isLoading && (
                <button
                  onClick={togglePause}
                  aria-label={isPlaying ? 'Pause narration' : 'Play narration'}
                  className={`min-h-[34px] rounded-lg flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                    autoplayBlocked
                      ? 'px-2.5 bg-[#B32632] hover:bg-[#C92C3A] text-[#E5E5E5] text-[11px] font-medium whitespace-nowrap'
                      : 'min-w-[34px] bg-[#8B0000] hover:bg-[#B32632] text-[#E5E5E5]'
                  }`}
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {autoplayBlocked && <span>Play</span>}
                </button>
              )}
              <button
                onClick={() => {
                  stop();
                  setError('');
                }}
                aria-label="Stop narration"
                className="min-w-[34px] min-h-[34px] bg-[#08090B] hover:bg-[#1D2026] border border-white/15 text-[#D8C7A3] rounded-lg flex items-center justify-center cursor-pointer"
              >
                {activeId ? <Square className="w-3 h-3" /> : <X className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
          {error && (
            <p className="mt-1.5 text-[11px] text-[#D8C7A3]/80 leading-snug">{error}</p>
          )}
        </div>
      )}
    </NarrationContext.Provider>
  );
};

export function useNarration() {
  const ctx = useContext(NarrationContext);
  if (!ctx) {
    throw new Error('useNarration must be used inside AudioNarrationProvider');
  }
  return ctx;
}

interface NarrateButtonProps {
  id: string;
  title: string;
  text: string;
  label?: string;
  compact?: boolean;
  className?: string;
}

export const NarrateButton: React.FC<NarrateButtonProps> = ({
  id,
  title,
  text,
  label = 'Listen',
  compact = false,
  className = '',
}) => {
  const { activeId, isPlaying, isLoading, autoplayBlocked, playText, voice, setVoice } = useNarration();
  const isThis = activeId === id;
  const activePlaying = isThis && isPlaying;
  const activeLoading = isThis && isLoading;
  const activeReady = isThis && autoplayBlocked && !isPlaying && !isLoading;

  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-1.5">
    <button
      type="button"
      onPointerEnter={warmVoice}
      onFocus={warmVoice}
      onClick={() => playText(id, title, text)}
      disabled={activeLoading || !text.trim()}
      aria-label={`${activePlaying ? 'Pause' : 'Listen to'} ${title}`}
      className={`inline-flex items-center gap-1.5 rounded-lg border transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 ${
        compact ? 'px-2.5 py-1.5 text-[11px]' : 'min-h-[36px] px-3 py-1.5 text-xs font-medium'
      } ${
        activePlaying || activeLoading || activeReady
          ? 'bg-[#8B0000]/25 border-[#B32632] text-[#E5E5E5]'
          : 'bg-[#15171B] hover:bg-[#1D2026] border-white/10 hover:border-[#9B8050]/45 text-[#D8C7A3] hover:text-[#E5E5E5]'
      } ${className}`}
    >
      {activeLoading ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
      ) : activePlaying ? (
        <Pause className="w-3.5 h-3.5 shrink-0" />
      ) : (
        <Volume2 className="w-3.5 h-3.5 shrink-0" />
      )}
      <span>
        {activeLoading ? 'Preparing...' : activePlaying ? 'Pause' : activeReady ? 'Play Audio' : label}
      </span>
    </button>
    <select
      aria-label={`Narrator for ${title}`}
      title="Voice for all sections"
      className="rounded-lg border border-white/15 bg-[#15171B] px-2 py-1.5 text-xs text-[#D8C7A3]"
      value={voice}
      onChange={(e) => setVoice(e.target.value as NarrationVoice)}
    >
      {VOICE_OPTIONS.map(v => <option key={v.id} value={v.id}>{v.label}</option>)}
    </select>
    </span>
  );
};
