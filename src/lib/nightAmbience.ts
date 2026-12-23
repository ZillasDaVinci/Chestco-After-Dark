export type SoundChannelKey =
  | 'wind'
  | 'crickets'
  | 'rain'
  | 'thunder'
  | 'fireplace'
  | 'woods'
  | 'owls';

export const SOUND_CHANNEL_KEYS: readonly SoundChannelKey[] = [
  'wind',
  'crickets',
  'rain',
  'thunder',
  'fireplace',
  'woods',
  'owls',
] as const;

export interface SoundscapeMix {
  master: number; // 0..1
  wind: number; // 0..1
  crickets: number; // 0..1
  rain: number; // 0..1
  thunder: number; // 0..1 (distant rolling valley thunder)
  fireplace: number; // 0..1
  woods: number; // 0..1 (rustling forest canopy & nocturnal valley creek)
  owls: number; // 0..1 (distant Great Horned & Barred Owls)
  frogs?: number; // 0..1 (Chester County pond & creek frogs at night)
}

export const DEFAULT_SOUNDSCAPE_MIX: SoundscapeMix = {
  master: 0.75,
  wind: 0.75,
  crickets: 0.65,
  rain: 0,
  thunder: 0,
  fireplace: 0,
  woods: 0,
  owls: 0,
  frogs: 0,
};

export type SoundscapePresetId =
  | 'chester-midnight'
  | 'thunderstorm'
  | 'rainy-graveyard'
  | 'haunted-hearth'
  | 'deep-woods'
  | 'owl-hollow';

export interface SoundscapePreset {
  id: SoundscapePresetId;
  label: string;
  mix: Omit<SoundscapeMix, 'master'>;
}

export const SOUNDSCAPE_PRESETS: SoundscapePreset[] = [
  {
    id: 'chester-midnight',
    label: 'Chester Midnight',
    mix: { wind: 0.75, crickets: 0.65, rain: 0, thunder: 0, fireplace: 0, woods: 0, owls: 0 },
  },
  {
    id: 'thunderstorm',
    label: 'Midnight Storm',
    mix: { wind: 0.45, crickets: 0, rain: 0.85, thunder: 0.85, fireplace: 0, woods: 0.1, owls: 0 },
  },
  {
    id: 'rainy-graveyard',
    label: 'Rainy Graveyard',
    mix: { wind: 0.35, crickets: 0.05, rain: 0.75, thunder: 0.35, fireplace: 0, woods: 0.15, owls: 0.35 },
  },
  {
    id: 'haunted-hearth',
    label: 'Haunted Hearth',
    mix: { wind: 0.2, crickets: 0, rain: 0.35, thunder: 0.25, fireplace: 0.88, woods: 0, owls: 0 },
  },
  {
    id: 'deep-woods',
    label: 'Deep Woods',
    mix: { wind: 0.15, crickets: 0.3, rain: 0, thunder: 0, fireplace: 0, woods: 0.88, owls: 0.7 },
  },
  {
    id: 'owl-hollow',
    label: 'Owl Hollow',
    mix: { wind: 0.25, crickets: 0.45, rain: 0, thunder: 0, fireplace: 0, woods: 0.45, owls: 0.92 },
  },
];

export interface CustomSoundscapePreset {
  id: string;
  label: string;
  mix: SoundscapeMix;
  createdAt: number;
}

export function matchSoundscapePresetId(mix: SoundscapeMix): SoundscapePresetId | 'custom' {
  for (const preset of SOUNDSCAPE_PRESETS) {
    const matches = SOUND_CHANNEL_KEYS.every(
      (k) => Math.abs((mix[k] ?? 0) - preset.mix[k]) < 0.05
    );
    if (matches) return preset.id;
  }
  return 'custom';
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

const SHARE_MIX_KEYS: ReadonlyArray<keyof SoundscapeMix> = [
  'master',
  'wind',
  'crickets',
  'rain',
  'thunder',
  'fireplace',
  'woods',
  'owls',
];

/**
 * Encodes a SoundscapeMix (and optional custom label) into a compact, URL-safe token.
 * Format: v1.<m>.<w>.<c>.<r>.<t>.<f>.<wd>.<o>[~<uri-encoded-label>]
 */
export function encodeSoundscapeMixParam(mix: SoundscapeMix, label?: string): string {
  const nums = SHARE_MIX_KEYS.map((k) => Math.round(clamp01(mix[k] ?? 0) * 100));
  const core = `v1.${nums.join('.')}`;
  const cleanLabel = (label || '').trim().slice(0, 40);
  if (!cleanLabel) return core;
  return `${core}~${encodeURIComponent(cleanLabel)}`;
}

/**
 * Decodes a compact `?asmr=...` share parameter back into a validated SoundscapeMix.
 */
export function decodeSoundscapeMixParam(
  raw: string | null | undefined
): { mix: SoundscapeMix; label?: string } | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('v1.')) return null;

  const tildeIdx = trimmed.indexOf('~');
  const core = tildeIdx >= 0 ? trimmed.slice(0, tildeIdx) : trimmed;
  const rawLabel = tildeIdx >= 0 ? trimmed.slice(tildeIdx + 1) : '';
  const parts = core.split('.');
  if (parts.length !== 1 + SHARE_MIX_KEYS.length) return null;

  const mix: SoundscapeMix = { ...DEFAULT_SOUNDSCAPE_MIX };
  for (let i = 0; i < SHARE_MIX_KEYS.length; i++) {
    const n = Number(parts[i + 1]);
    if (!Number.isFinite(n) || n < 0 || n > 100) return null;
    mix[SHARE_MIX_KEYS[i]] = clamp01(n / 100);
  }

  let label: string | undefined;
  if (rawLabel) {
    try {
      const decoded = decodeURIComponent(rawLabel).trim().slice(0, 40);
      if (decoded) label = decoded;
    } catch {
      // Ignore malformed label encoding
    }
  }
  return { mix, label };
}

export function buildShareableSoundscapeUrl(
  mix: SoundscapeMix,
  label?: string,
  baseUrl?: string
): string {
  const token = encodeSoundscapeMixParam(mix, label);
  const originHref =
    baseUrl ??
    (typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://chestcoafterdark.com/');
  try {
    const url = new URL(originHref);
    url.searchParams.set('asmr', token);
    return url.toString();
  } catch {
    return `${originHref.split('?')[0]}?asmr=${encodeURIComponent(token)}`;
  }
}

export function readSharedSoundscapeFromLocation(
  search?: string,
  hash?: string
): { mix: SoundscapeMix; label?: string } | null {
  const s = search ?? (typeof window !== 'undefined' ? window.location.search : '');
  const h = hash ?? (typeof window !== 'undefined' ? window.location.hash : '');

  if (s) {
    try {
      const params = new URLSearchParams(s);
      const token = params.get('asmr');
      const decoded = decodeSoundscapeMixParam(token);
      if (decoded) return decoded;
    } catch {
      // Ignore invalid query string
    }
  }

  if (h && h.includes('asmr=')) {
    const queryPart = h.includes('?') ? h.slice(h.indexOf('?') + 1) : h.replace(/^#/, '');
    try {
      const params = new URLSearchParams(queryPart);
      const token = params.get('asmr');
      const decoded = decodeSoundscapeMixParam(token);
      if (decoded) return decoded;
    } catch {
      // Ignore invalid hash params
    }
  }

  return null;
}

// Tiny valid 8kHz 16-bit mono all-zero PCM silent WAV (~0.1s).
// Playing an unmuted silent WAV inside a user gesture forces iOS Safari/WKWebView
// out of the "Ambient" audio category (silenced by the iPhone hardware mute switch)
// into the "Playback" category so Web Audio plays reliably even with the side switch on silent.
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

/**
 * On iOS 17+ Safari/PWA, setting navigator.audioSession.type = 'playback' allows
 * Web Audio to play reliably even when the iPhone hardware mute switch is on.
 */
function configureIOSAudioSession(): boolean {
  try {
    const nav = navigator as unknown as { audioSession?: { type: string } };
    if (nav?.audioSession) {
      if (nav.audioSession.type !== 'playback') {
        nav.audioSession.type = 'playback';
      }
      return true;
    }
  } catch {
    // Ignore on browsers without AudioSession API
  }
  return false;
}

/**
 * Procedural 7-channel midnight soundscape synthesizer:
 *   1) Midnight Wind (brown noise + slowly drifting bandpass gust LFO)
 *   2) Distant Crickets (organic Chester County night chirps)
 *   3) Distant Rain (pink noise rain bed + gentle squall modulation)
 *   4) Distant Thunder (rolling valley thunderclaps & deep sub-rumble echoes)
 *   5) Crackling Fireplace (warm low hearth rumble + procedural wood crackles)
 *   6) Deep Woods (rustling oak/hemlock canopy, nocturnal valley creek & distant frogs)
 *   7) Owls (distant Pennsylvania Great Horned & Barred Owl calls)
 *
 * Uses Web Audio API only — zero external audio downloads, iOS Safari/PWA gesture-safe
 * audio unlock, smooth narration ducking, live channel mixing, and ASMR sleep fade-out.
 */
export class NightAmbienceEngine {
  private ctx: AudioContext | null = null;
  private sampledPlaybackAt = 0;
  private iosUnlockAudio: HTMLAudioElement | null = null;
  private brownBuffer: AudioBuffer | null = null;
  private pinkBuffer: AudioBuffer | null = null;
  private owlSampleBuffer: AudioBuffer | null = null;
  private owlSampleLoading: Promise<AudioBuffer | null> | null = null;
  private pendingOwlCue = false;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private cricketGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private thunderGain: GainNode | null = null;
  private fireplaceGain: GainNode | null = null;
  private woodsGain: GainNode | null = null;
  private owlsGain: GainNode | null = null;
  private frogsGain: GainNode | null = null;

  private sources: AudioScheduledSourceNode[] = [];
  private cricketTimer: number | null = null;
  private crackleTimer: number | null = null;
  private thunderTimer: number | null = null;
  private owlTimer: number | null = null;
  private frogTimer: number | null = null;
  private frogsChannelTimer: number | null = null;
  private disposeTimer: number | null = null;

  private running = false;
  private ducked = false;
  private createdBeforeGesture = false;
  private lastGestureStartAt = 0;
  private lastFrogCueAt = 0;
  private mix: SoundscapeMix = { ...DEFAULT_SOUNDSCAPE_MIX };
  private onStateChange: ((unlocked: boolean) => void) | null = null;

  private static readonly MAX_MASTER_GAIN = 0.34;
  private static readonly DUCK_MULTIPLIER = 0.24;

  constructor(initialMix?: Partial<SoundscapeMix>, onStateChange?: (unlocked: boolean) => void) {
    if (initialMix) {
      this.mix = {
        master: clamp01(initialMix.master ?? DEFAULT_SOUNDSCAPE_MIX.master),
        wind: clamp01(initialMix.wind ?? DEFAULT_SOUNDSCAPE_MIX.wind),
        crickets: clamp01(initialMix.crickets ?? DEFAULT_SOUNDSCAPE_MIX.crickets),
        rain: clamp01(initialMix.rain ?? DEFAULT_SOUNDSCAPE_MIX.rain),
        thunder: clamp01(initialMix.thunder ?? DEFAULT_SOUNDSCAPE_MIX.thunder),
        fireplace: clamp01(initialMix.fireplace ?? DEFAULT_SOUNDSCAPE_MIX.fireplace),
        woods: clamp01(initialMix.woods ?? DEFAULT_SOUNDSCAPE_MIX.woods),
        owls: clamp01(initialMix.owls ?? DEFAULT_SOUNDSCAPE_MIX.owls),
        frogs: clamp01(initialMix.frogs ?? 0),
      };
    }
    this.onStateChange = onStateChange ?? null;
  }

  public setOnStateChange(cb: ((unlocked: boolean) => void) | null) {
    this.onStateChange = cb;
  }

  public isRunning(): boolean {
    return this.running;
  }

  public getMix(): SoundscapeMix {
    return { ...this.mix };
  }

  private notifyState() {
    this.onStateChange?.(this.isAudioUnlocked());
  }

  private computeMasterTarget(): number {
    const base = Math.max(0.0001, this.mix.master * NightAmbienceEngine.MAX_MASTER_GAIN);
    return this.ducked ? Math.max(0.0001, base * NightAmbienceEngine.DUCK_MULTIPLIER) : base;
  }

  private kickIOSHardwareUnlock(ctx: AudioContext) {
    try {
      const unlockBuf = ctx.createBuffer(1, 1, 22050);
      const unlockSrc = ctx.createBufferSource();
      unlockSrc.buffer = unlockBuf;
      unlockSrc.connect(ctx.destination);
      unlockSrc.start(0);
    } catch {
      // Ignore if context is closing
    }
  }

  /**
   * Unlocks the iOS hardware playback audio session inside a user gesture so
   * Web Audio plays reliably on iPhone even when the side Silent/Ringer switch is ON.
   */
  private unlockIOSPlaybackSession(hasNativeAudioSession: boolean) {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return;
    try {
      if (!this.iosUnlockAudio) {
        const el = new Audio(SILENT_WAV_DATA_URI);
        el.preload = 'auto';
        el.setAttribute('playsinline', 'true');
        el.setAttribute('webkit-playsinline', 'true');
        el.muted = false;
        el.volume = 1;
        this.iosUnlockAudio = el;
      }
      this.iosUnlockAudio.loop = !hasNativeAudioSession;
      if (this.iosUnlockAudio.paused) {
        const playPromise = this.iosUnlockAudio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            // Ignore autoplay rejection before user gesture
          });
        }
      }
    } catch {
      // Ignore audio element errors
    }
  }

  private stopIOSPlaybackSession() {
    if (this.iosUnlockAudio) {
      try {
        this.iosUnlockAudio.pause();
        this.iosUnlockAudio.currentTime = 0;
      } catch {
        // Ignore
      }
    }
  }

  /**
   * Starts (or restarts cleanly on iOS inside a user gesture) the procedural soundscape.
   * Pass `fromUserGesture = true` whenever invoked from a touchstart/touchend/click/keydown handler.
   */
  public start(fromUserGesture = false): boolean {
    if (this.disposeTimer !== null) {
      window.clearTimeout(this.disposeTimer);
      this.disposeTimer = null;
    }

    const hasNativeSession = configureIOSAudioSession();
    if (fromUserGesture) {
      this.unlockIOSPlaybackSession(hasNativeSession);
    }

    if (this.running && this.ctx && this.ctx.state !== 'closed') {
      if (this.ctx.state === 'running') {
        this.createdBeforeGesture = false;
        this.applyMixToNodes(0.25);
        this.notifyState();
        return true;
      }

      const recentlyGestureStarted = Date.now() - this.lastGestureStartAt < 180;
      if (fromUserGesture && (this.createdBeforeGesture || !recentlyGestureStarted)) {
        this.dispose();
      } else {
        if (fromUserGesture) {
          this.kickIOSHardwareUnlock(this.ctx);
        }
        void this.ctx
          .resume()
          .then(() => {
            if (!this.running || !this.ctx || !this.masterGain) return;
            const now = this.ctx.currentTime;
            this.masterGain.gain.cancelScheduledValues(now);
            this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
            this.masterGain.gain.exponentialRampToValueAtTime(this.computeMasterTarget(), now + 0.45);
            this.notifyState();
          })
          .catch(() => {
            /* ignore resume errors */
          });
        this.notifyState();
        return true;
      }
    }

    this.dispose();

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;
      this.createdBeforeGesture = !fromUserGesture;
      if (fromUserGesture) {
        this.lastGestureStartAt = Date.now();
        this.unlockIOSPlaybackSession(hasNativeSession);
      }

      ctx.onstatechange = () => {
        if (this.ctx !== ctx) return;
        if (ctx.state === 'running' && this.running && this.masterGain) {
          this.createdBeforeGesture = false;
          const now = ctx.currentTime;
          try {
            this.masterGain.gain.cancelScheduledValues(now);
            this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
            this.masterGain.gain.exponentialRampToValueAtTime(this.computeMasterTarget(), now + 0.7);
          } catch {
            // Ignore scheduling errors
          }
        }
        this.notifyState();
      };

      if (fromUserGesture) {
        this.kickIOSHardwareUnlock(ctx);
      }

      const now = ctx.currentTime;

      const master = ctx.createGain();
      master.gain.setValueAtTime(0.0001, now);
      master.gain.exponentialRampToValueAtTime(this.computeMasterTarget(), now + 0.9);
      master.connect(ctx.destination);
      this.masterGain = master;

      const sampleRate = ctx.sampleRate;

      // Shared brown-tinted noise buffer (4s seamless loop)
      const brownLen = sampleRate * 4;
      const brownBuffer = ctx.createBuffer(1, brownLen, sampleRate);
      const brownData = brownBuffer.getChannelData(0);
      let lastBrown = 0;
      for (let i = 0; i < brownLen; i++) {
        const white = Math.random() * 2 - 1;
        lastBrown = (lastBrown + 0.025 * white) / 1.025;
        brownData[i] = lastBrown * 2.8;
      }
      this.brownBuffer = brownBuffer;

      // Soft pink noise buffer (5s seamless loop) for distant rain & rustling canopy leaves
      const pinkLen = sampleRate * 5;
      const pinkBuffer = ctx.createBuffer(1, pinkLen, sampleRate);
      const pinkData = pinkBuffer.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < pinkLen; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        pinkData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.095;
        b6 = white * 0.115926;
      }
      this.pinkBuffer = pinkBuffer;

      // 1) Midnight Wind channel
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = brownBuffer;
      windSrc.loop = true;

      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.setValueAtTime(240, now);
      windFilter.Q.setValueAtTime(0.85, now);

      const windLfo = ctx.createOscillator();
      windLfo.type = 'sine';
      windLfo.frequency.setValueAtTime(0.11, now);
      const windLfoDepth = ctx.createGain();
      windLfoDepth.gain.setValueAtTime(115, now);
      windLfo.connect(windLfoDepth);
      windLfoDepth.connect(windFilter.frequency);

      const windGain = ctx.createGain();
      windGain.gain.setValueAtTime(this.mix.wind * 0.42, now);

      windSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(master);
      windSrc.start();
      windLfo.start();
      this.sources.push(windSrc, windLfo);
      this.windGain = windGain;

      // 2) Crickets bus
      const cricketGain = ctx.createGain();
      cricketGain.gain.setValueAtTime(this.mix.crickets, now);
      cricketGain.connect(master);
      this.cricketGain = cricketGain;

      // 3) Distant Rain channel
      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = pinkBuffer;
      rainSrc.loop = true;

      const rainHp = ctx.createBiquadFilter();
      rainHp.type = 'highpass';
      rainHp.frequency.setValueAtTime(340, now);

      const rainLp = ctx.createBiquadFilter();
      rainLp.type = 'lowpass';
      rainLp.frequency.setValueAtTime(2150, now);

      const rainLfo = ctx.createOscillator();
      rainLfo.type = 'sine';
      rainLfo.frequency.setValueAtTime(0.065, now);
      const rainLfoDepth = ctx.createGain();
      rainLfoDepth.gain.setValueAtTime(380, now);
      rainLfo.connect(rainLfoDepth);
      rainLfoDepth.connect(rainLp.frequency);

      const rainGain = ctx.createGain();
      rainGain.gain.setValueAtTime(this.mix.rain * 0.44, now);

      rainSrc.connect(rainHp);
      rainHp.connect(rainLp);
      rainLp.connect(rainGain);
      rainGain.connect(master);
      rainSrc.start();
      rainLfo.start();
      this.sources.push(rainSrc, rainLfo);
      this.rainGain = rainGain;

      // 4) Distant Thunder bus
      const thunderGain = ctx.createGain();
      thunderGain.gain.setValueAtTime(this.mix.thunder * 0.95, now);
      thunderGain.connect(master);
      this.thunderGain = thunderGain;

      // 5) Crackling Fireplace channel
      const hearthSrc = ctx.createBufferSource();
      hearthSrc.buffer = brownBuffer;
      hearthSrc.loop = true;

      const hearthFilter = ctx.createBiquadFilter();
      hearthFilter.type = 'lowpass';
      hearthFilter.frequency.setValueAtTime(145, now);
      hearthFilter.Q.setValueAtTime(0.7, now);

      const hearthBedGain = ctx.createGain();
      hearthBedGain.gain.setValueAtTime(0.55, now);

      const fireplaceGain = ctx.createGain();
      fireplaceGain.gain.setValueAtTime(this.mix.fireplace * 0.62, now);

      hearthSrc.connect(hearthFilter);
      hearthFilter.connect(hearthBedGain);
      hearthBedGain.connect(fireplaceGain);
      fireplaceGain.connect(master);
      hearthSrc.start();
      this.sources.push(hearthSrc);
      this.fireplaceGain = fireplaceGain;

      // 6) Deep Woods channel (rustling tree canopy + quiet valley creek + subtle night frogs)
      const woodsGain = ctx.createGain();
      woodsGain.gain.setValueAtTime(this.mix.woods * 0.68, now);
      woodsGain.connect(master);
      this.woodsGain = woodsGain;

      const canopySrc = ctx.createBufferSource();
      canopySrc.buffer = pinkBuffer;
      canopySrc.loop = true;

      const canopyFilter = ctx.createBiquadFilter();
      canopyFilter.type = 'bandpass';
      canopyFilter.frequency.setValueAtTime(1180, now);
      canopyFilter.Q.setValueAtTime(1.15, now);

      const canopyGain = ctx.createGain();
      canopyGain.gain.setValueAtTime(0.18, now);

      const canopyLfo = ctx.createOscillator();
      canopyLfo.type = 'sine';
      canopyLfo.frequency.setValueAtTime(0.16, now);
      const canopyLfoDepth = ctx.createGain();
      canopyLfoDepth.gain.setValueAtTime(0.11, now);
      canopyLfo.connect(canopyLfoDepth);
      canopyLfoDepth.connect(canopyGain.gain);

      canopySrc.connect(canopyFilter);
      canopyFilter.connect(canopyGain);
      canopyGain.connect(woodsGain);
      canopySrc.start();
      canopyLfo.start();
      this.sources.push(canopySrc, canopyLfo);

      const creekSrc = ctx.createBufferSource();
      creekSrc.buffer = brownBuffer;
      creekSrc.loop = true;

      const creekFilter = ctx.createBiquadFilter();
      creekFilter.type = 'bandpass';
      creekFilter.frequency.setValueAtTime(620, now);
      creekFilter.Q.setValueAtTime(2.4, now);

      const creekLfo = ctx.createOscillator();
      creekLfo.type = 'sine';
      creekLfo.frequency.setValueAtTime(0.32, now);
      const creekLfoDepth = ctx.createGain();
      creekLfoDepth.gain.setValueAtTime(140, now);
      creekLfo.connect(creekLfoDepth);
      creekLfoDepth.connect(creekFilter.frequency);

      const creekGain = ctx.createGain();
      creekGain.gain.setValueAtTime(0.14, now);

      creekSrc.connect(creekFilter);
      creekFilter.connect(creekGain);
      creekGain.connect(woodsGain);
      creekSrc.start();
      creekLfo.start();
      this.sources.push(creekSrc, creekLfo);

      // 7) Dedicated Owls bus (adjustable independently on top of any soundscape)
      const owlsGain = ctx.createGain();
      owlsGain.gain.setValueAtTime(this.mix.owls * 0.9, now);
      owlsGain.connect(master);
      this.owlsGain = owlsGain;

      // 8) Frogs at Night dedicated creek & marsh chorus bus
      const frogsGain = ctx.createGain();
      frogsGain.gain.setValueAtTime((this.mix.frogs ?? 0) * 1.15, now);
      frogsGain.connect(master);
      this.frogsGain = frogsGain;

      this.sampledPlaybackAt = ctx.currentTime;
      this.running = true;

      if (ctx.state !== 'running') {
        void ctx
          .resume()
          .then(() => this.notifyState())
          .catch(() => {
            /* ignore autoplay block until user gesture */
          });
      }

      // Schedule organic distant Chester County cricket phrases
      const scheduleCricket = () => {
        if (!this.running || !this.ctx || !this.cricketGain) return;
        if (this.ctx.state === 'running' && this.mix.crickets > 0.02) {
          this.playCricketPhrase(this.ctx, this.cricketGain);
        }
        const nextMs = 1350 + Math.random() * 2500;
        this.cricketTimer = window.setTimeout(scheduleCricket, nextMs);
      };
      this.cricketTimer = window.setTimeout(scheduleCricket, 650);

      // Schedule gentle procedural wood crackles/pops for fireplace channel
      const scheduleCrackle = () => {
        if (!this.running || !this.ctx || !this.fireplaceGain) return;
        if (this.ctx.state === 'running' && this.mix.fireplace > 0.02) {
          this.playWoodCrackle(this.ctx, this.fireplaceGain);
        }
        const nextMs = 110 + Math.random() * 480;
        this.crackleTimer = window.setTimeout(scheduleCrackle, nextMs);
      };
      this.crackleTimer = window.setTimeout(scheduleCrackle, 240);

      // Schedule rolling distant valley thunderclaps for Thunder channel
      const scheduleThunder = () => {
        if (!this.running || !this.ctx || !this.thunderGain) return;
        if (this.ctx.state === 'running' && this.mix.thunder > 0.04) {
          this.playDistantThunder(this.ctx, this.thunderGain);
        }
        const nextMs = 8500 + Math.random() * 11500;
        this.thunderTimer = window.setTimeout(scheduleThunder, nextMs);
      };
      this.thunderTimer = window.setTimeout(scheduleThunder, 1600);

      // Schedule real distant Great Horned Owl calls for Owls channel
      if (this.mix.owls > 0.04) {
        void this.ensureOwlSample(ctx);
      }
      const scheduleOwl = () => {
        if (!this.running || !this.ctx || !this.owlsGain) return;
        if (this.ctx.state === 'running' && this.mix.owls > 0.04) {
          this.playDistantOwlCall(this.ctx, this.owlsGain);
        }
        const nextMs = 9500 + Math.random() * 8500;
        this.owlTimer = window.setTimeout(scheduleOwl, nextMs);
      };
      this.owlTimer = window.setTimeout(scheduleOwl, 1400);

      // Schedule subtle distant valley frog calls for Deep Woods channel
      const scheduleFrog = () => {
        if (!this.running || !this.ctx || !this.woodsGain) return;
        if (this.ctx.state === 'running' && this.mix.woods > 0.05) {
          this.playNightFrogCall(this.ctx, this.woodsGain);
        }
        const nextMs = 3800 + Math.random() * 5200;
        this.frogTimer = window.setTimeout(scheduleFrog, nextMs);
      };
      this.frogTimer = window.setTimeout(scheduleFrog, 2600);

      // Schedule Chester County Frogs at Night chorus (Bullfrogs, Green Frogs & Spring Peepers)
      const scheduleFrogsChannel = () => {
        if (!this.running || !this.ctx || !this.frogsGain) return;
        if (this.ctx.state === 'running' && (this.mix.frogs ?? 0) > 0.04) {
          this.playNightFrogChorus(this.ctx, this.frogsGain);
        }
        const nextMs = 1550 + Math.random() * 2650;
        this.frogsChannelTimer = window.setTimeout(scheduleFrogsChannel, nextMs);
      };
      this.frogsChannelTimer = window.setTimeout(
        scheduleFrogsChannel,
        (this.mix.frogs ?? 0) > 0.04 ? 320 : 1600
      );

      this.notifyState();
      return true;
    } catch {
      this.dispose();
      return false;
    }
  }

  public setMix(partial: Partial<SoundscapeMix>) {
    const prevThunder = this.mix.thunder;
    const prevOwls = this.mix.owls;
    const prevFrogs = this.mix.frogs ?? 0;

    this.mix = {
      master: partial.master !== undefined ? clamp01(partial.master) : this.mix.master,
      wind: partial.wind !== undefined ? clamp01(partial.wind) : this.mix.wind,
      crickets: partial.crickets !== undefined ? clamp01(partial.crickets) : this.mix.crickets,
      rain: partial.rain !== undefined ? clamp01(partial.rain) : this.mix.rain,
      thunder: partial.thunder !== undefined ? clamp01(partial.thunder) : this.mix.thunder,
      fireplace: partial.fireplace !== undefined ? clamp01(partial.fireplace) : this.mix.fireplace,
      woods: partial.woods !== undefined ? clamp01(partial.woods) : this.mix.woods,
      owls: partial.owls !== undefined ? clamp01(partial.owls) : this.mix.owls,
      frogs: partial.frogs !== undefined ? clamp01(partial.frogs) : (this.mix.frogs ?? 0),
    };
    this.applyMixToNodes(0.08);

    // Give immediate audible cues when raising Thunder, Owls, or Frogs at Night
    if (this.running && this.ctx && this.ctx.state === 'running') {
      if (prevThunder <= 0.04 && this.mix.thunder > 0.14 && this.thunderGain) {
        this.playDistantThunder(this.ctx, this.thunderGain);
      }
      if (prevOwls <= 0.04 && this.mix.owls > 0.14 && this.owlsGain) {
        this.playDistantOwlCall(this.ctx, this.owlsGain, true);
      }
      const nextFrogs = this.mix.frogs ?? 0;
      const nowMs = Date.now();
      if (
        nextFrogs > 0.06 &&
        nextFrogs > prevFrogs + 0.005 &&
        nowMs - this.lastFrogCueAt > 900 &&
        this.frogsGain
      ) {
        this.lastFrogCueAt = nowMs;
        try {
          this.frogsGain.gain.setValueAtTime(nextFrogs * 1.15, this.ctx.currentTime);
        } catch {
          // ignore
        }
        this.playNightFrogChorus(this.ctx, this.frogsGain, true);
      }
    }
  }

  private applyMixToNodes(timeConstant: number) {
    if (!this.running || !this.ctx) return;
    const now = this.ctx.currentTime;
    try {
      if (this.masterGain) {
        this.masterGain.gain.setTargetAtTime(this.computeMasterTarget(), now, timeConstant);
      }
      if (this.windGain) {
        this.windGain.gain.setTargetAtTime(this.mix.wind * 0.42, now, timeConstant);
      }
      if (this.cricketGain) {
        this.cricketGain.gain.setTargetAtTime(this.mix.crickets, now, timeConstant);
      }
      if (this.rainGain) {
        this.rainGain.gain.setTargetAtTime(this.mix.rain * 0.44, now, timeConstant);
      }
      if (this.thunderGain) {
        this.thunderGain.gain.setTargetAtTime(this.mix.thunder * 0.95, now, timeConstant);
      }
      if (this.fireplaceGain) {
        this.fireplaceGain.gain.setTargetAtTime(this.mix.fireplace * 0.62, now, timeConstant);
      }
      if (this.woodsGain) {
        this.woodsGain.gain.setTargetAtTime(this.mix.woods * 0.68, now, timeConstant);
      }
      if (this.owlsGain) {
        this.owlsGain.gain.setTargetAtTime(this.mix.owls * 0.9, now, timeConstant);
      }
      if (this.frogsGain) {
        this.frogsGain.gain.setTargetAtTime((this.mix.frogs ?? 0) * 1.15, now, timeConstant);
      }
    } catch {
      // Ignore gain scheduling errors on closing contexts
    }
  }

  public resume(): boolean {
    const hasNativeSession = configureIOSAudioSession();
    this.unlockIOSPlaybackSession(hasNativeSession);
    if (!this.running || !this.ctx || this.ctx.state === 'closed') {
      return this.start(true);
    }
    if (this.ctx.state !== 'running') {
      const recentlyGestureStarted = Date.now() - this.lastGestureStartAt < 250;
      if (this.createdBeforeGesture && !recentlyGestureStarted) {
        return this.start(true);
      }
      this.kickIOSHardwareUnlock(this.ctx);
      void this.ctx
        .resume()
        .then(() => {
          if (!this.running || !this.ctx || !this.masterGain) return;
          const now = this.ctx.currentTime;
          this.masterGain.gain.cancelScheduledValues(now);
          this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
          this.masterGain.gain.exponentialRampToValueAtTime(this.computeMasterTarget(), now + 0.6);
          this.notifyState();
        })
        .catch(() => {
          this.start(true);
        });
    }
    return true;
  }

  // Web Audio time stops during suspension. Consume it once so changing a
  // mix, switching views and the interval cannot count the same time twice.
  public consumePlaybackSeconds(): number {
    if (!this.running || !this.ctx) return 0;
    const now = this.ctx.currentTime;
    const seconds = Math.max(0, now - this.sampledPlaybackAt);
    this.sampledPlaybackAt = now;
    return seconds;
  }

  public isAudioUnlocked(): boolean {
    return Boolean(this.running && this.ctx && this.ctx.state === 'running');
  }

  public setDucked(ducked: boolean) {
    this.ducked = ducked;
    if (!this.running || !this.ctx || !this.masterGain) return;
    try {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
      this.masterGain.gain.exponentialRampToValueAtTime(this.computeMasterTarget(), now + 0.5);
    } catch {
      // Ignore gain scheduling issues
    }
  }

  private playCricketPhrase(ctx: AudioContext, dest: AudioNode) {
    const now = ctx.currentTime;
    const baseFreq = 4150 + Math.random() * 380;
    const pulses = 3 + Math.floor(Math.random() * 2);
    const volume = 0.02 + Math.random() * 0.016;

    for (let i = 0; i < pulses; i++) {
      const start = now + i * 0.068;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq, start);
      osc.frequency.linearRampToValueAtTime(baseFreq - 120, start + 0.042);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(volume, start + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, start + 0.048);

      osc.connect(env);
      env.connect(dest);
      osc.start(start);
      osc.stop(start + 0.055);
    }
  }

  private playWoodCrackle(ctx: AudioContext, dest: AudioNode) {
    const now = ctx.currentTime;
    const sampleRate = ctx.sampleRate;
    const durSec = 0.014 + Math.random() * 0.022;
    const len = Math.max(64, Math.floor(sampleRate * durSec));
    const buf = ctx.createBuffer(1, len, sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const decay = Math.pow(1 - i / len, 2.4);
      ch[i] = (Math.random() * 2 - 1) * decay;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1100 + Math.random() * 2600, now);
    filter.Q.setValueAtTime(1.8 + Math.random() * 2.5, now);

    const env = ctx.createGain();
    const isBigPop = Math.random() > 0.78;
    const peak = isBigPop ? 0.34 + Math.random() * 0.2 : 0.1 + Math.random() * 0.14;
    env.gain.setValueAtTime(peak, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + durSec);

    src.connect(filter);
    filter.connect(env);
    env.connect(dest);
    src.start(now);
    src.stop(now + durSec + 0.01);
  }

  /**
   * Rolling distant Chester County valley thunder:
   * sweeping low-pass brown-noise rumble with secondary valley echo swells + soft sub-bass body.
   */
  private playDistantThunder(ctx: AudioContext, dest: AudioNode) {
    if (!this.brownBuffer) return;
    const now = ctx.currentTime + 0.06;
    const totalDur = 4.6 + Math.random() * 2.4;
    const peak = 0.55 + Math.random() * 0.32;
    const isCloserCrack = Math.random() > 0.55;

    const src = ctx.createBufferSource();
    src.buffer = this.brownBuffer;
    src.loop = true;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.setValueAtTime(1.1 + Math.random() * 0.6, now);
    lp.frequency.setValueAtTime(isCloserCrack ? 310 + Math.random() * 110 : 195 + Math.random() * 75, now);
    lp.frequency.exponentialRampToValueAtTime(92, now + 1.35);
    lp.frequency.exponentialRampToValueAtTime(58, now + totalDur);

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(34, now);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    // Initial distant strike / swell
    env.gain.linearRampToValueAtTime(peak, now + (isCloserCrack ? 0.14 : 0.42));
    env.gain.exponentialRampToValueAtTime(peak * 0.34, now + 0.95);
    // Secondary rolling valley rebound
    const echo1 = 1.2 + Math.random() * 0.45;
    env.gain.linearRampToValueAtTime(peak * 0.72, now + echo1);
    env.gain.exponentialRampToValueAtTime(peak * 0.22, now + echo1 + 0.95);
    // Third faint distant hill echo
    const echo2 = echo1 + 1.25 + Math.random() * 0.4;
    if (echo2 + 0.9 < totalDur) {
      env.gain.linearRampToValueAtTime(peak * 0.36, now + echo2);
    }
    env.gain.exponentialRampToValueAtTime(0.0001, now + totalDur);

    src.connect(lp);
    lp.connect(hp);
    hp.connect(env);
    env.connect(dest);
    src.start(now, Math.random() * 2.5);
    src.stop(now + totalDur + 0.08);

    // Subtle deep sub-rumble bed for warmth on both headphones and mobile speakers
    const subOsc = ctx.createOscillator();
    subOsc.type = 'triangle';
    const subFreq = 46 + Math.random() * 14;
    subOsc.frequency.setValueAtTime(subFreq * 1.18, now);
    subOsc.frequency.exponentialRampToValueAtTime(subFreq * 0.78, now + totalDur * 0.85);

    const subLp = ctx.createBiquadFilter();
    subLp.type = 'lowpass';
    subLp.frequency.setValueAtTime(95, now);

    const subEnv = ctx.createGain();
    subEnv.gain.setValueAtTime(0.0001, now);
    subEnv.gain.linearRampToValueAtTime(peak * 0.24, now + 0.32);
    subEnv.gain.exponentialRampToValueAtTime(0.0001, now + totalDur * 0.88);

    subOsc.connect(subLp);
    subLp.connect(subEnv);
    subEnv.connect(dest);
    subOsc.start(now);
    subOsc.stop(now + totalDur);
  }

  /**
   * Loads and decodes the real wild Great Horned Owl field recording once per AudioContext.
   */
  private ensureOwlSample(ctx: AudioContext): Promise<AudioBuffer | null> {
    if (this.owlSampleBuffer) return Promise.resolve(this.owlSampleBuffer);
    if (this.owlSampleLoading) return this.owlSampleLoading;

    const rawBase =
      (typeof import.meta !== 'undefined' &&
        (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL) ||
      '/';
    const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
    const url = `${base}audio/ambience/great-horned-owl.mp3`;
    this.owlSampleLoading = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((arr) => ctx.decodeAudioData(arr.slice(0)))
      .then((decoded) => {
        if (this.ctx === ctx) {
          this.owlSampleBuffer = decoded;
        }
        return decoded;
      })
      .catch(() => null)
      .finally(() => {
        if (this.ctx === ctx) {
          this.owlSampleLoading = null;
        }
      });
    return this.owlSampleLoading;
  }

  /**
   * Plays an authentic wild Pennsylvania Great Horned Owl field recording
   * with natural treeline stereo placement, subtle pitch/distance variation,
   * soft woodland valley echo, and an occasional distant answering mate.
   */
  private playDistantOwlCall(ctx: AudioContext, dest: AudioNode, isImmediateCue = false) {
    if (this.owlSampleBuffer) {
      this.playRecordedOwlPhrase(ctx, dest, this.owlSampleBuffer);
      return;
    }

    if (isImmediateCue) {
      this.pendingOwlCue = true;
    }

    void this.ensureOwlSample(ctx).then((decoded) => {
      if (!this.running || this.ctx !== ctx || !this.owlsGain || this.mix.owls <= 0.04) return;
      if (ctx.state !== 'running') return;
      if (decoded) {
        if (this.pendingOwlCue || isImmediateCue) {
          this.pendingOwlCue = false;
          this.playRecordedOwlPhrase(ctx, this.owlsGain, decoded);
        }
      } else {
        // Offline-only ultra-mellow fallback if the MP3 was never cached yet
        this.pendingOwlCue = false;
        this.playMellowFallbackOwl(ctx, this.owlsGain);
      }
    });
  }

  private playRecordedOwlPhrase(ctx: AudioContext, dest: AudioNode, buffer: AudioBuffer) {
    const now = ctx.currentTime + 0.06;
    const pan = Math.random() * 1.3 - 0.65;

    // Main owl across the treeline
    const mainRate = 0.94 + Math.random() * 0.11;
    this.triggerRecordedOwlVoice(ctx, dest, buffer, now, mainRate, 0.56 + Math.random() * 0.14, pan, 1950);

    // ~34% chance of a softer, slightly deeper/higher distant mate answering from across the hollow
    if (Math.random() > 0.66) {
      const delay = 3.9 + Math.random() * 1.4;
      const mateRate = mainRate > 1.0 ? 0.89 + Math.random() * 0.05 : 1.04 + Math.random() * 0.07;
      const matePan = Math.max(-0.82, Math.min(0.82, -pan * 0.85 + (Math.random() * 0.2 - 0.1)));
      this.triggerRecordedOwlVoice(ctx, dest, buffer, now + delay, mateRate, 0.27 + Math.random() * 0.08, matePan, 1180);
    }
  }

  private triggerRecordedOwlVoice(
    ctx: AudioContext,
    dest: AudioNode,
    buffer: AudioBuffer,
    startAt: number,
    playbackRate: number,
    gainLevel: number,
    stereoPan: number,
    distanceCutoffHz: number
  ) {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(playbackRate, startAt);

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(140, startAt);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(distanceCutoffHz, startAt);
    lp.Q.setValueAtTime(0.65, startAt);

    const env = ctx.createGain();
    const playDur = buffer.duration / playbackRate;
    env.gain.setValueAtTime(0.0001, startAt);
    env.gain.linearRampToValueAtTime(gainLevel, startAt + 0.16);
    env.gain.setValueAtTime(gainLevel, startAt + Math.max(0.25, playDur - 0.35));
    env.gain.exponentialRampToValueAtTime(0.0001, startAt + playDur + 0.05);

    src.connect(hp);
    hp.connect(lp);
    lp.connect(env);

    let outNode: AudioNode = env;
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-0.85, Math.min(0.85, stereoPan)), startAt);
      env.connect(panner);
      outNode = panner;
    }

    // Direct treeline signal
    outNode.connect(dest);

    // Subtle soft valley echo reflection
    const echoDelay = ctx.createDelay(0.9);
    echoDelay.delayTime.setValueAtTime(0.38, startAt);
    const echoLp = ctx.createBiquadFilter();
    echoLp.type = 'lowpass';
    echoLp.frequency.setValueAtTime(720, startAt);
    const echoGain = ctx.createGain();
    echoGain.gain.setValueAtTime(0.22, startAt);

    outNode.connect(echoDelay);
    echoDelay.connect(echoLp);
    echoLp.connect(echoGain);
    echoGain.connect(dest);

    src.start(startAt);
    src.stop(startAt + playDur + 0.12);
  }

  /** Ultra-mellow, zero-vibrato distant two-hoot offline fallback if MP3 is uncached. */
  private playMellowFallbackOwl(ctx: AudioContext, dest: AudioNode) {
    const now = ctx.currentTime + 0.08;
    const baseFreq = 228 + Math.random() * 24;
    const notes: Array<[number, number, number]> = [
      [0.0, 0.38, 1.0],
      [0.68, 0.56, 0.96],
    ];
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, now);
    lp.connect(dest);

    for (const [offset, dur, mult] of notes) {
      const t0 = now + offset;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq * mult, t0);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * mult * 0.93, t0 + dur);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(0.06, t0 + 0.12);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + 0.06);

      osc.connect(env);
      env.connect(lp);
      osc.start(t0);
      osc.stop(t0 + dur + 0.1);
    }
  }

  /** Subtle distant woodland creek bullfrog / night resonance pulse. */
  private playNightFrogCall(ctx: AudioContext, dest: AudioNode) {
    const now = ctx.currentTime;
    const baseFreq = 148 + Math.random() * 26;
    const croaks = 1 + Math.floor(Math.random() * 2);

    for (let i = 0; i < croaks; i++) {
      const start = now + i * 0.52;
      const dur = 0.28 + Math.random() * 0.12;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(baseFreq, start);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.84, start + dur);

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(290, start);
      bp.Q.setValueAtTime(3.2, start);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(0.045, start + 0.04);
      env.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      osc.connect(bp);
      bp.connect(env);
      env.connect(dest);
      osc.start(start);
      osc.stop(start + dur + 0.03);
    }
  }

  /**
   * Authentic Chester County "Frogs at Night" creek & marsh chorus:
   * blends deep American Bullfrog "jug-o'-rum" croaks, Green Frog banjo-string twangs,
   * and distant Spring Peeper melodic chirps across stereo space.
   */
  private playNightFrogChorus(ctx: AudioContext, dest: AudioNode, isImmediateCue = false) {
    const baseNow = ctx.currentTime + (isImmediateCue ? 0.02 : 0.05);

    const routePan = (node: AudioNode, pan: number, at: number) => {
      if (typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(Math.max(-0.85, Math.min(0.85, pan)), at);
        node.connect(panner);
        panner.connect(dest);
      } else {
        node.connect(dest);
      }
    };

    // 1) Deep American Bullfrog ("jug-o'-rum" resonant low croak with vocal-sac modulation)
    const triggerBullfrog = (startAt: number, pan: number) => {
      const calls = isImmediateCue ? 2 : 2 + Math.floor(Math.random() * 2);
      const baseHz = 96 + Math.random() * 24;
      for (let i = 0; i < calls; i++) {
        const t0 = startAt + i * (0.62 + Math.random() * 0.14);
        const dur = 0.36 + Math.random() * 0.14;

        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(baseHz * 1.08, t0);
        osc.frequency.exponentialRampToValueAtTime(baseHz * 0.88, t0 + dur);

        // Throat-sac vibrato / warble modulation
        const mod = ctx.createOscillator();
        mod.type = 'sine';
        mod.frequency.setValueAtTime(28 + Math.random() * 10, t0);
        const modDepth = ctx.createGain();
        modDepth.gain.setValueAtTime(14, t0);
        mod.connect(modDepth);
        modDepth.connect(osc.frequency);

        // Dual vocal-sac formants (low chest resonance + nasal croak overtone)
        const f1 = ctx.createBiquadFilter();
        f1.type = 'bandpass';
        f1.frequency.setValueAtTime(240 + Math.random() * 55, t0);
        f1.Q.setValueAtTime(2.8, t0);

        const f2 = ctx.createBiquadFilter();
        f2.type = 'bandpass';
        f2.frequency.setValueAtTime(640 + Math.random() * 120, t0);
        f2.Q.setValueAtTime(3.6, t0);

        const g1 = ctx.createGain();
        g1.gain.setValueAtTime(0.65, t0);
        const g2 = ctx.createGain();
        g2.gain.setValueAtTime(0.32, t0);

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(0.28 + Math.random() * 0.08, t0 + 0.055);
        env.gain.setValueAtTime(0.24, t0 + dur * 0.55);
        env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

        osc.connect(f1);
        f1.connect(g1);
        g1.connect(env);

        osc.connect(f2);
        f2.connect(g2);
        g2.connect(env);

        routePan(env, pan, t0);
        osc.start(t0);
        mod.start(t0);
        osc.stop(t0 + dur + 0.04);
        mod.stop(t0 + dur + 0.04);
      }
    };

    // 2) Eastern PA Green Frog ("gunk!" loose banjo-string pluck along the creek bank)
    const triggerGreenFrog = (startAt: number, pan: number) => {
      const plucks = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < plucks; i++) {
        const t0 = startAt + i * (0.34 + Math.random() * 0.16);
        const dur = 0.18 + Math.random() * 0.06;
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        const fStart = 350 + Math.random() * 75;
        osc.frequency.setValueAtTime(fStart, t0);
        osc.frequency.exponentialRampToValueAtTime(fStart * 0.72, t0 + dur);

        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(520 + Math.random() * 140, t0);
        bp.Q.setValueAtTime(3.0, t0);

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(0.22 + Math.random() * 0.07, t0 + 0.015);
        env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

        osc.connect(bp);
        bp.connect(env);
        routePan(env, pan, t0);
        osc.start(t0);
        osc.stop(t0 + dur + 0.03);
      }
    };

    // 3) Spring Peepers (clear upward-slurred nocturnal wetland peeps in stereo)
    const triggerPeepers = (startAt: number) => {
      const count = 2 + Math.floor(Math.random() * 4);
      for (let i = 0; i < count; i++) {
        const t0 = startAt + i * (0.28 + Math.random() * 0.24) + Math.random() * 0.12;
        const dur = 0.085 + Math.random() * 0.04;
        const fBase = 2150 + Math.random() * 520;
        const pan = Math.random() * 1.5 - 0.75;

        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(fBase, t0);
        osc.frequency.exponentialRampToValueAtTime(fBase * 1.14, t0 + dur);

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(0.055 + Math.random() * 0.03, t0 + 0.014);
        env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

        osc.connect(env);
        routePan(env, pan, t0);
        osc.start(t0);
        osc.stop(t0 + dur + 0.02);
      }
    };

    if (isImmediateCue) {
      // Immediate crisp preview: bullfrog + gentle peepers
      triggerBullfrog(baseNow, -0.35 + Math.random() * 0.7);
      triggerPeepers(baseNow + 0.18);
      return;
    }

    const roll = Math.random();
    const pan = Math.random() * 1.4 - 0.7;
    if (roll < 0.42) {
      triggerBullfrog(baseNow, pan);
      if (Math.random() > 0.45) triggerPeepers(baseNow + 0.25);
    } else if (roll < 0.72) {
      triggerGreenFrog(baseNow, pan);
      if (Math.random() > 0.5) triggerPeepers(baseNow + 0.15);
    } else {
      triggerPeepers(baseNow);
      if (Math.random() > 0.55) triggerBullfrog(baseNow + 0.4, -pan * 0.8);
    }
  }

  /** Smooth multi-second fade-out used by the ASMR Sleep Timer before muting. */
  public fadeOutAndStop(durationSec = 6) {
    this.stopWithFade(Math.max(0.35, durationSec));
  }

  public stop() {
    this.stopWithFade(0.35);
  }

  private clearAllTimers() {
    if (this.cricketTimer !== null) {
      window.clearTimeout(this.cricketTimer);
      this.cricketTimer = null;
    }
    if (this.crackleTimer !== null) {
      window.clearTimeout(this.crackleTimer);
      this.crackleTimer = null;
    }
    if (this.thunderTimer !== null) {
      window.clearTimeout(this.thunderTimer);
      this.thunderTimer = null;
    }
    if (this.owlTimer !== null) {
      window.clearTimeout(this.owlTimer);
      this.owlTimer = null;
    }
    if (this.frogTimer !== null) {
      window.clearTimeout(this.frogTimer);
      this.frogTimer = null;
    }
    if (this.frogsChannelTimer !== null) {
      window.clearTimeout(this.frogsChannelTimer);
      this.frogsChannelTimer = null;
    }
    if (this.disposeTimer !== null) {
      window.clearTimeout(this.disposeTimer);
      this.disposeTimer = null;
    }
  }

  private stopWithFade(fadeSec: number) {
    if (!this.running) {
      this.notifyState();
      return;
    }
    this.running = false;
    this.clearAllTimers();
    const ctx = this.ctx;
    const master = this.masterGain;
    this.notifyState();
    if (ctx && master) {
      try {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), ctx.currentTime);
        master.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + fadeSec);
      } catch {
        // Ignore ramp errors on closing context
      }
      this.disposeTimer = window.setTimeout(() => {
        this.disposeTimer = null;
        this.dispose();
      }, Math.round(fadeSec * 1000) + 60);
    } else {
      this.dispose();
    }
  }

  public dispose() {
    this.running = false;
    this.createdBeforeGesture = false;
    this.clearAllTimers();
    for (const src of this.sources) {
      try {
        src.stop();
      } catch {
        /* already stopped */
      }
    }
    this.sources = [];
    this.brownBuffer = null;
    this.pinkBuffer = null;
    this.owlSampleBuffer = null;
    this.owlSampleLoading = null;
    this.pendingOwlCue = false;
    this.windGain = null;
    this.cricketGain = null;
    this.rainGain = null;
    this.thunderGain = null;
    this.fireplaceGain = null;
    this.woodsGain = null;
    this.owlsGain = null;
    this.frogsGain = null;
    this.masterGain = null;
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx && ctx.state !== 'closed') {
      ctx.onstatechange = null;
      void ctx.close().catch(() => {
        /* ignore close errors */
      });
    }
    this.stopIOSPlaybackSession();
    this.notifyState();
  }
}
