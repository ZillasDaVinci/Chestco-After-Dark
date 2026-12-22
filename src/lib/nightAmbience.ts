export interface SoundscapeMix {
  master: number; // 0..1
  wind: number; // 0..1
  crickets: number; // 0..1
  rain: number; // 0..1
  fireplace: number; // 0..1
}

export const DEFAULT_SOUNDSCAPE_MIX: SoundscapeMix = {
  master: 0.75,
  wind: 0.75,
  crickets: 0.65,
  rain: 0,
  fireplace: 0,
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
    mix: { wind: 0.75, crickets: 0.65, rain: 0, fireplace: 0 },
  },
  {
    id: 'rainy-graveyard',
    label: 'Rainy Graveyard',
    mix: { wind: 0.4, crickets: 0.15, rain: 0.8, fireplace: 0 },
  },
  {
    id: 'haunted-hearth',
    label: 'Haunted Hearth',
    mix: { wind: 0.25, crickets: 0, rain: 0.35, fireplace: 0.82 },
  },
  {
    id: 'deep-woods',
    label: 'Deep Woods',
    mix: { wind: 0.55, crickets: 0.85, rain: 0.2, fireplace: 0 },
  },
];

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

/**
 * Procedural 4-channel midnight soundscape synthesizer:
 *   1) Midnight Wind (brown noise + slowly drifting bandpass gust LFO)
 *   2) Distant Crickets (organic Chester County night chirps)
 *   3) Distant Rain (pink noise rain bed + gentle squall modulation)
 *   4) Crackling Fireplace (warm low hearth rumble + procedural wood crackles)
 *
 * Uses Web Audio API only — zero external audio downloads, smooth narration ducking,
 * live channel mixing, and gentle ASMR sleep-timer fade-out.
 */
export class NightAmbienceEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private cricketGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private fireplaceGain: GainNode | null = null;

  private sources: AudioScheduledSourceNode[] = [];
  private cricketTimer: number | null = null;
  private crackleTimer: number | null = null;
  private disposeTimer: number | null = null;

  private running = false;
  private ducked = false;
  private mix: SoundscapeMix = { ...DEFAULT_SOUNDSCAPE_MIX };

  private static readonly MAX_MASTER_GAIN = 0.34;
  private static readonly DUCK_MULTIPLIER = 0.24;

  constructor(initialMix?: Partial<SoundscapeMix>) {
    if (initialMix) {
      this.mix = {
        master: clamp01(initialMix.master ?? DEFAULT_SOUNDSCAPE_MIX.master),
        wind: clamp01(initialMix.wind ?? DEFAULT_SOUNDSCAPE_MIX.wind),
        crickets: clamp01(initialMix.crickets ?? DEFAULT_SOUNDSCAPE_MIX.crickets),
        rain: clamp01(initialMix.rain ?? DEFAULT_SOUNDSCAPE_MIX.rain),
        fireplace: clamp01(initialMix.fireplace ?? DEFAULT_SOUNDSCAPE_MIX.fireplace),
      };
    }
  }

  public isRunning(): boolean {
    return this.running;
  }

  public getMix(): SoundscapeMix {
    return { ...this.mix };
  }

  private computeMasterTarget(): number {
    const base = Math.max(0.0001, this.mix.master * NightAmbienceEngine.MAX_MASTER_GAIN);
    return this.ducked ? Math.max(0.0001, base * NightAmbienceEngine.DUCK_MULTIPLIER) : base;
  }

  public start(): boolean {
    if (this.disposeTimer !== null) {
      window.clearTimeout(this.disposeTimer);
      this.disposeTimer = null;
    }
    if (this.running && this.ctx && this.ctx.state !== 'closed') {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {
          /* ignore resume errors */
        });
      }
      this.applyMixToNodes(0.35);
      return true;
    }

    // Ensure any previous closing context is fully cleaned up before creating a new one
    this.dispose();

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;
      const now = ctx.currentTime;

      const master = ctx.createGain();
      master.gain.setValueAtTime(0.0001, now);
      master.gain.exponentialRampToValueAtTime(this.computeMasterTarget(), now + 1.1);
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

      // Soft pink noise buffer (5s seamless loop) for distant rain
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

      // 2) Crickets bus (individual chirps scheduled dynamically)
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

      // 4) Crackling Fireplace channel (warm hearth bed + procedural crackles)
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

      this.running = true;

      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {
          /* ignore resume errors */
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

      return true;
    } catch {
      this.dispose();
      return false;
    }
  }

  public setMix(partial: Partial<SoundscapeMix>) {
    this.mix = {
      master: partial.master !== undefined ? clamp01(partial.master) : this.mix.master,
      wind: partial.wind !== undefined ? clamp01(partial.wind) : this.mix.wind,
      crickets: partial.crickets !== undefined ? clamp01(partial.crickets) : this.mix.crickets,
      rain: partial.rain !== undefined ? clamp01(partial.rain) : this.mix.rain,
      fireplace: partial.fireplace !== undefined ? clamp01(partial.fireplace) : this.mix.fireplace,
    };
    this.applyMixToNodes(0.08);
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
    } catch {
      // Ignore gain scheduling errors on closing contexts
    }
  }

  /**
   * Unlocks a suspended AudioContext inside a user gesture and ensures gain is audible.
   */
  public resume(): boolean {
    if (!this.running || !this.ctx || this.ctx.state === 'closed') {
      return this.start();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx
        .resume()
        .then(() => {
          if (!this.running || !this.ctx || !this.masterGain) return;
          const now = this.ctx.currentTime;
          this.masterGain.gain.cancelScheduledValues(now);
          this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
          this.masterGain.gain.exponentialRampToValueAtTime(this.computeMasterTarget(), now + 0.8);
        })
        .catch(() => {
          /* ignore resume errors */
        });
    }
    return true;
  }

  public isAudioUnlocked(): boolean {
    return Boolean(this.running && this.ctx && this.ctx.state === 'running');
  }

  /**
   * Gently lowers night ambience while voice narration is playing, and restores afterward.
   */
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

  /** Smooth multi-second fade-out used by the ASMR Sleep Timer before muting. */
  public fadeOutAndStop(durationSec = 6) {
    this.stopWithFade(Math.max(0.35, durationSec));
  }

  public stop() {
    this.stopWithFade(0.35);
  }

  private stopWithFade(fadeSec: number) {
    if (!this.running) return;
    this.running = false;
    if (this.cricketTimer !== null) {
      window.clearTimeout(this.cricketTimer);
      this.cricketTimer = null;
    }
    if (this.crackleTimer !== null) {
      window.clearTimeout(this.crackleTimer);
      this.crackleTimer = null;
    }
    if (this.disposeTimer !== null) {
      window.clearTimeout(this.disposeTimer);
      this.disposeTimer = null;
    }
    const ctx = this.ctx;
    const master = this.masterGain;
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
    if (this.cricketTimer !== null) {
      window.clearTimeout(this.cricketTimer);
      this.cricketTimer = null;
    }
    if (this.crackleTimer !== null) {
      window.clearTimeout(this.crackleTimer);
      this.crackleTimer = null;
    }
    if (this.disposeTimer !== null) {
      window.clearTimeout(this.disposeTimer);
      this.disposeTimer = null;
    }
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
    this.masterGain = null;
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx && ctx.state !== 'closed') {
      void ctx.close().catch(() => {
        /* ignore close errors */
      });
    }
  }
}
