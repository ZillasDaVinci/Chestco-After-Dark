/**
 * Procedural midnight ambience synthesizer (soft Chester County wind + distant crickets).
 * Uses Web Audio API only — zero external audio files, muted by default, clean fade & disposal.
 */
export class NightAmbienceEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windSource: AudioBufferSourceNode | null = null;
  private windLfo: OscillatorNode | null = null;
  private cricketTimer: number | null = null;
  private disposeTimer: number | null = null;
  private running = false;
  private ducked = false;

  private static readonly NORMAL_GAIN = 0.24;
  private static readonly DUCKED_GAIN = 0.055;

  public isRunning(): boolean {
    return this.running;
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

      const targetGain = this.ducked
        ? NightAmbienceEngine.DUCKED_GAIN
        : NightAmbienceEngine.NORMAL_GAIN;

      const master = ctx.createGain();
      master.gain.setValueAtTime(0.0001, ctx.currentTime);
      master.gain.exponentialRampToValueAtTime(targetGain, ctx.currentTime + 1.2);
      master.connect(ctx.destination);
      this.masterGain = master;

      // 1) Soft midnight wind: brown-tinted noise buffer through a slowly drifting bandpass filter
      const sampleRate = ctx.sampleRate;
      const bufferLen = sampleRate * 4;
      const noiseBuffer = ctx.createBuffer(1, bufferLen, sampleRate);
      const data = noiseBuffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferLen; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.025 * white) / 1.025;
        data[i] = lastOut * 2.8;
      }

      const wind = ctx.createBufferSource();
      wind.buffer = noiseBuffer;
      wind.loop = true;

      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.setValueAtTime(240, ctx.currentTime);
      windFilter.Q.setValueAtTime(0.85, ctx.currentTime);

      const windGain = ctx.createGain();
      windGain.gain.setValueAtTime(0.32, ctx.currentTime);

      // Slow gust swell LFO
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(0.11, ctx.currentTime);
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.setValueAtTime(115, ctx.currentTime);
      lfo.connect(lfoDepth);
      lfoDepth.connect(windFilter.frequency);

      wind.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(master);

      wind.start();
      lfo.start();
      this.windSource = wind;
      this.windLfo = lfo;
      this.running = true;

      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {
          /* ignore resume errors */
        });
      }

      // 2) Subtle distant Chester County crickets on organic irregular pauses
      const scheduleCricket = () => {
        if (!this.running || !this.ctx || !this.masterGain) return;
        if (this.ctx.state === 'running') {
          this.playCricketPhrase(this.ctx, this.masterGain);
        }
        const nextMs = 1500 + Math.random() * 2600;
        this.cricketTimer = window.setTimeout(scheduleCricket, nextMs);
      };
      this.cricketTimer = window.setTimeout(scheduleCricket, 700);
      return true;
    } catch {
      this.dispose();
      return false;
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
      const target = this.ducked
        ? NightAmbienceEngine.DUCKED_GAIN
        : NightAmbienceEngine.NORMAL_GAIN;
      void this.ctx
        .resume()
        .then(() => {
          if (!this.running || !this.ctx || !this.masterGain) return;
          const now = this.ctx.currentTime;
          this.masterGain.gain.cancelScheduledValues(now);
          this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
          this.masterGain.gain.exponentialRampToValueAtTime(target, now + 0.9);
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
    const target = ducked ? NightAmbienceEngine.DUCKED_GAIN : NightAmbienceEngine.NORMAL_GAIN;
    try {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
      this.masterGain.gain.exponentialRampToValueAtTime(target, now + 0.5);
    } catch {
      // Ignore gain scheduling issues
    }
  }

  private playCricketPhrase(ctx: AudioContext, dest: AudioNode) {
    const now = ctx.currentTime;
    const baseFreq = 4150 + Math.random() * 380;
    const pulses = 3 + Math.floor(Math.random() * 2); // 3–4 short chirps
    const volume = 0.016 + Math.random() * 0.014;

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

  public stop() {
    if (!this.running) return;
    this.running = false;
    if (this.cricketTimer !== null) {
      window.clearTimeout(this.cricketTimer);
      this.cricketTimer = null;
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
        master.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
      } catch {
        // Ignore ramp errors on closing context
      }
      this.disposeTimer = window.setTimeout(() => {
        this.disposeTimer = null;
        this.dispose();
      }, 380);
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
    if (this.disposeTimer !== null) {
      window.clearTimeout(this.disposeTimer);
      this.disposeTimer = null;
    }
    try {
      this.windSource?.stop();
    } catch {
      /* already stopped */
    }
    try {
      this.windLfo?.stop();
    } catch {
      /* already stopped */
    }
    this.windSource = null;
    this.windLfo = null;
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
