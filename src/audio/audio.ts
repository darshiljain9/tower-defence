import { AudioThrottle } from "./throttle";

export type SoundName =
  | "ui"
  | "place"
  | "upgrade"
  | "sell"
  | "start"
  | "shoot"
  | "hit"
  | "boom"
  | "slow"
  | "laser"
  | "nuke"
  | "leak"
  | "death"
  | "move"
  | "waveClear"
  | "milestone"
  | "victory"
  | "defeat";

const THROTTLE_MS: Record<SoundName, number> = {
  ui: 40,
  place: 50,
  upgrade: 60,
  sell: 60,
  start: 200,
  shoot: 45,
  hit: 55,
  boom: 90,
  slow: 80,
  laser: 120,
  nuke: 200,
  leak: 180,
  death: 45,
  move: 520,
  waveClear: 250,
  milestone: 0,
  victory: 0,
  defeat: 0,
};

type WebkitWindow = Window & { webkitAudioContext?: typeof AudioContext };

/** Procedural WebAudio SFX. No files, no network; safe to fail silently. */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private mutedValue = false;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private readonly throttle = new AudioThrottle();

  get muted(): boolean {
    return this.mutedValue;
  }

  getDebugState(): {
    unlocked: boolean;
    state: AudioContextState | "none";
    music: boolean;
  } {
    return {
      unlocked: this.ctx !== null,
      state: this.ctx?.state ?? "none",
      music: this.musicTimer !== null,
    };
  }

  setMuted(muted: boolean): void {
    this.mutedValue = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(
        muted ? 0 : 0.55,
        this.ctx.currentTime,
        0.01,
      );
    }
    if (muted) {
      this.stopMusic();
    } else {
      this.startMusic();
    }
  }

  async unlock(): Promise<void> {
    if (this.mutedValue) return;
    if (!this.ctx) {
      const w = window as WebkitWindow;
      const Ctor = window.AudioContext ?? w.webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.55;
      this.master.connect(this.ctx.destination);
      this.noiseBuffer = this.makeNoise(this.ctx);
    }
    if (this.ctx.state === "suspended") {
      await this.ctx.resume();
    }
    this.startMusic();
  }

  private startMusic(): void {
    if (
      this.mutedValue ||
      !this.ctx ||
      !this.master ||
      this.musicTimer !== null
    ) {
      return;
    }
    const tick = () => {
      if (this.mutedValue || !this.ctx || !this.master) return;
      const notes = [110, 146.83, 164.81, 130.81, 196, 164.81, 146.83, 130.81];
      const note = notes[this.musicStep % notes.length]!;
      this.tone(note, 0.72, "sine", 0.04);
      this.tone(note * 2, 0.28, "triangle", 0.012);
      if (this.musicStep % 4 === 0) {
        this.tone(note / 2, 1.4, "sine", 0.02);
      }
      this.musicStep++;
    };
    this.musicTimer = window.setInterval(tick, 760);
    tick();
  }

  private stopMusic(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  play(name: SoundName): void {
    if (this.mutedValue || !this.ctx || !this.master) return;
    const now = performance.now();
    if (!this.throttle.tryAcquire(name, now, THROTTLE_MS[name])) return;
    try {
      this.synth(name);
    } catch {
      // Audio is non-fatal.
    }
  }

  dispose(): void {
    this.stopMusic();
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
  }

  private makeNoise(ctx: AudioContext): AudioBuffer {
    const buffer = ctx.createBuffer(
      1,
      Math.floor(ctx.sampleRate * 0.8),
      ctx.sampleRate,
    );
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  private tone(
    frequency: number,
    duration: number,
    type: OscillatorType,
    gain: number,
    slideTo?: number,
    delay = 0,
  ): void {
    const ctx = this.ctx!;
    const master = this.master!;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, start);
    if (slideTo !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, slideTo),
        start + duration,
      );
    }
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(gain, start + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(env).connect(master);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  private noise(
    duration: number,
    gain: number,
    cutoff: number,
    delay = 0,
  ): void {
    const ctx = this.ctx!;
    if (!this.noiseBuffer) return;
    const start = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = cutoff;
    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, start);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter).connect(env).connect(this.master!);
    source.start(start);
    source.stop(start + duration + 0.02);
  }

  private synth(name: SoundName): void {
    switch (name) {
      case "ui":
        this.tone(520, 0.035, "square", 0.08, 620);
        break;
      case "place":
        this.tone(220, 0.1, "triangle", 0.18, 340);
        this.tone(440, 0.08, "sine", 0.1, 520, 0.02);
        break;
      case "upgrade":
        this.tone(330, 0.1, "sine", 0.1, 660);
        this.tone(660, 0.12, "sine", 0.08, 880, 0.07);
        break;
      case "sell":
        this.tone(440, 0.1, "sine", 0.09, 220);
        break;
      case "start":
        this.tone(160, 0.2, "sawtooth", 0.07, 360);
        break;
      case "shoot":
        this.tone(900, 0.03, "square", 0.06, 650);
        break;
      case "hit":
        this.noise(0.04, 0.08, 950);
        this.tone(240, 0.04, "triangle", 0.06, 130);
        break;
      case "boom":
        this.noise(0.18, 0.25, 500);
        this.tone(90, 0.18, "sine", 0.15, 45);
        break;
      case "slow":
        this.tone(620, 0.12, "sine", 0.07, 300);
        break;
      case "laser":
        this.tone(480, 0.09, "sawtooth", 0.06, 560);
        break;
      case "nuke":
        this.noise(0.5, 0.3, 320);
        this.tone(80, 0.5, "sine", 0.2, 35);
        break;
      case "leak":
        this.tone(140, 0.2, "square", 0.14, 90);
        break;
      case "death":
        this.tone(320, 0.07, "triangle", 0.09, 150);
        break;
      case "move":
        this.noise(0.06, 0.035, 260);
        this.tone(72, 0.07, "sine", 0.03, 62);
        break;
      case "waveClear":
        this.tone(440, 0.1, "sine", 0.08);
        this.tone(587, 0.16, "sine", 0.09, undefined, 0.09);
        break;
      case "milestone":
        this.tone(523, 0.12, "sine", 0.09);
        this.tone(659, 0.12, "sine", 0.09, undefined, 0.1);
        this.tone(784, 0.2, "sine", 0.1, undefined, 0.2);
        break;
      case "victory":
        this.tone(523, 0.14, "sine", 0.09);
        this.tone(659, 0.14, "sine", 0.09, undefined, 0.12);
        this.tone(784, 0.14, "sine", 0.1, undefined, 0.24);
        this.tone(1046, 0.34, "sine", 0.12, undefined, 0.36);
        break;
      case "defeat":
        this.tone(220, 0.28, "triangle", 0.1, 110);
        this.tone(110, 0.4, "sine", 0.08, 55, 0.2);
        break;
    }
  }
}
