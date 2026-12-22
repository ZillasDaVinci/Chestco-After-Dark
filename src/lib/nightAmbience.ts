export interface SoundscapeMix {
  master: number; // 0..1
  wind: number; // 0..1
  crickets: number; // 0..1
  rain: number; // 0..1
  fireplace: number; // 0..1
  woods: number; // 0..1 (rustling forest canopy, distant Great Horned Owl & nocturnal creek)
}

export const DEFAULT_SOUNDSCAPE_MIX: SoundscapeMix = {
  master: 0.75,
  wind: 0.75,
  crickets: 0.65,
  rain: 0,
  fireplace: 0,
  woods: 0,
};

export interface SoundscapePreset {
  id: string;
  label: string;
  mix: Omit<SoundscapeMix, 'master'>;
}

export const SOUNDSCAPE_PRESETS: SoundscapePreset[] = [
  {
    id: 'chester-midnight',
    label: 'Chester Midnight',
    mix: { wind: 0.75, crickets: 0.65, rain: 0, fireplace: 0, woods: 0 },
  },
  {
    id: 'rainy-graveyard',
    label: 'Rainy Graveyard',
    mix: { wind: 0.35, crickets: 0.05, rain: 0.85, fireplace: 0, woods: 0.15 },
  },
  {
    id: 'haunted-hearth',
    label: 'Haunted Hearth',
    mix: { wind: 0.2, crickets: 0, rain: 0.35, fireplace: 0.88, woods: 0 },
  },
  {
    id: 'deep-woods',
    label: 'Deep Woods',
    mix: { wind: 0.15, crickets: 0.3, rain: 0, fireplace: 0, woods: 0.92 },
  },
];

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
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
 * Procedural 5-channel midnight soundscape synthesizer:
 *   1) Midnight Wind (brown noise + slowly drifting bandpass gust LFO)
 *   2) Distant Crickets (organic Chester County night chirps)
 *   3) Distant Rain (pink noise rain bed + gentle squall modulation)
 *   4) Crackling Fireplace (warm low hearth rumble + procedural wood crackles)
 *   5) Deep Woods & Owl (rustling oak/hemlock canopy, distant Great Horned Owl hoots & night frogs)
 *
 * Uses Web Audio API only — zero external audio downloads, iOS Safari/PWA gesture-safe
 * audio unlock, smooth narration ducking, live channel mixing, and ASMR sleep fade-out.
 */
export class NightAmbienceEngine {
  private ctx: AudioContext | null = null;
  private iosUnlockAudio: HTMLAudioElement | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private cricketGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private fireplaceGain: GainNode | null = null;
  private woodsGain: GainNode | null = null;

  private sources: AudioScheduledSourceNode[] = [];
  private cricketTimer: number | null = null;
  private crackleTimer: number | null = null;
  private owlTimer: number | null = null;
  private frogTimer: number | null = null;
  private disposeTimer: number | null = null;

  private running = false;
  private ducked = false;
  private createdBeforeGesture = false;
  private lastGestureStartAt = 0;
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
        fireplace: clamp01(initialMix.fireplace ?? DEFAULT_SOUNDSCAPE_MIX.fireplace),
        woods: clamp01(initialMix.woods ?? DEFAULT_SOUNDSCAPE_MIX.woods),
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
      // On older iOS / WKWebView without navigator.audioSession, keep the silent element
      // gently looping while ambience is running so iOS stays in Playback mode.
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

      const recentlyGestureStarted = Date.now() - this.lastGestureStartAt < 250;
      if (fromUserGesture && this.createdBeforeGesture && !recentlyGestureStarted) {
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
            this.masterGain.gain.exponentialRampToValueAtTime(this.computeMasterTarget(), now + 0.6);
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

      // 4) Crackling Fireplace channel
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

      // 5) Deep Woods & Owl channel (high-mid rustling tree canopy + distant Great Horned Owl + creek frogs)
      const woodsGain = ctx.createGain();
      woodsGain.gain.setValueAtTime(this.mix.woods * 0.68, now);
      woodsGain.connect(master);
      this.woodsGain = woodsGain;

      // Rustling forest leaves bed (higher, airier shimmer than open-field wind)
      const canopySrc = ctx.createBufferSource();
      canopySrc.buffer = pinkBuffer;
      canopySrc.loop = true;

      const canopyFilter = ctx.createBiquadFilter();
      canopyFilter.type = 'bandpass';
      canopyFilter.frequency.setValueAtTime(1180, now);
      canopyFilter.Q.setValueAtTime(1.15, now);

      const canopyGain = ctx.createGain();
      canopyGain.gain.setValueAtTime(0.18, now);

      // Slow organic gust swells through tree branches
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

      // Quiet babbling valley creek bed under the trees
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

      // Schedule distant Great Horned Owl calls for Deep Woods channel
      const scheduleOwl = () => {
        if (!this.running || !this.ctx || !this.woodsGain) return;
        if (this.ctx.state === 'running' && this.mix.woods > 0.05) {
          this.playDistantOwlCall(this.ctx, this.woodsGain);
        }
        const nextMs = 6500 + Math.random() * 8500;
        this.owlTimer = window.setTimeout(scheduleOwl, nextMs);
      };
      this.owlTimer = window.setTimeout(scheduleOwl, 1200);

      // Schedule subtle distant hollow tree-frog / night valley calls for Deep Woods channel
      const scheduleFrog = () => {
        if (!this.running || !this.ctx || !this.woodsGain) return;
        if (this.ctx.state === 'running' && this.mix.woods > 0.05) {
          this.playNightFrogCall(this.ctx, this.woodsGain);
        }
        const nextMs = 3800 + Math.random() * 5200;
        this.frogTimer = window.setTimeout(scheduleFrog, nextMs);
      };
      this.frogTimer = window.setTimeout(scheduleFrog, 2600);

      this.notifyState();
      return true;
    } catch {
      this.dispose();
      return false;
    }
  }

  public setMix(partial: Partial<SoundscapeMix>) {
    const prevWoods = this.mix.woods;
    this.mix = {
      master: partial.master !== undefined ? clamp01(partial.master) : this.mix.master,
      wind: partial.wind !== undefined ? clamp01(partial.wind) : this.mix.wind,
      crickets: partial.crickets !== undefined ? clamp01(partial.crickets) : this.mix.crickets,
      rain: partial.rain !== undefined ? clamp01(partial.rain) : this.mix.rain,
      fireplace: partial.fireplace !== undefined ? clamp01(partial.fireplace) : this.mix.fireplace,
      woods: partial.woods !== undefined ? clamp01(partial.woods) : this.mix.woods,
    };
    this.applyMixToNodes(0.08);

    // Give immediate atmospheric owl cue when switching into Deep Woods from 0
    if (
      prevWoods <= 0.05 &&
      this.mix.woods > 0.45 &&
      this.running &&
      this.ctx &&
      this.ctx.state === 'running' &&
      this.woodsGain
    ) {
      this.playDistantOwlCall(this.ctx, this.woodsGain);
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
      if (this.fireplaceGain) {
        this.fireplaceGain.gain.setTargetAtTime(this.mix.fireplace * 0.62, now, timeConstant);
      }
      if (this.woodsGain) {
        this.woodsGain.gain.setTargetAtTime(this.mix.woods * 0.68, now, timeConstant);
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
   * Distant Pennsylvania Great Horned Owl cadence ("hoo ... hoo-hoo ... hoo")
   * with soft valley low-pass filtering and slight pitch drop for realism.
   */
  private playDistantOwlCall(ctx: AudioContext, dest: AudioNode) {
    const now = ctx.currentTime + 0.08;
    const baseFreq = 335 + Math.random() * 48;
    const vol = 0.075 + Math.random() * 0.035;
    // [offsetSec, durationSec, pitchMultiplier, gainScale]
    const notes: Array<[number, number, number, number]> = [
      [0.0, 0.36, 1.0, 0.85],
      [0.72, 0.17, 1.03, 0.7],
      [0.95, 0.19, 1.01, 0.8],
      [1.34, 0.56, 0.94, 1.0],
    ];

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(640, now);
    lp.connect(dest);

    for (const [offset, dur, mult, gScale] of notes) {
      const start = now + offset;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq * mult * 1.02, start);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * mult * 0.95, start + dur);

      // Subtle warm overtone for breathy woodland resonance
      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(baseFreq * mult * 2.0, start);
      const ovGain = ctx.createGain();
      ovGain.gain.setValueAtTime(0.08, start);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(vol * gScale, start + 0.06);
      env.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      osc.connect(env);
      osc2.connect(ovGain);
      ovGain.connect(env);
      env.connect(lp);

      osc.start(start);
      osc2.start(start);
      osc.stop(start + dur + 0.04);
      osc2.stop(start + dur + 0.04);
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
    if (this.owlTimer !== null) {
      window.clearTimeout(this.owlTimer);
      this.owlTimer = null;
    }
    if (this.frogTimer !== null) {
      window.clearTimeout(this.frogTimer);
      this.frogTimer = null;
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
    this.windGain = null;
    this.cricketGain = null;
    this.rainGain = null;
    this.fireplaceGain = null;
    this.woodsGain = null;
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
