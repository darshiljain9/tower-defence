export interface FrameStats {
  frameCount: number;
  fps: number;
  avgMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  onePercentLowFps: number;
  over33Pct: number;
}

export interface MetricsSnapshot extends FrameStats {
  simMsAvg: number;
  renderMsAvg: number;
  heapMB: number | null;
}

export interface ComputeFrameStatsOptions {
  /** Skip the first N valid samples (e.g. allocation/compile warm-up). */
  warmupFrames?: number;
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) {
    return 0;
  }
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(p * sorted.length) - 1),
  );
  return sorted[index] ?? 0;
}

/** Pure frame-time statistics, used by tests and the Stress Lab. */
export function computeFrameStats(
  frameTimes: readonly number[],
  options: ComputeFrameStatsOptions = {},
): FrameStats {
  const valid = frameTimes.filter((ms) => Number.isFinite(ms) && ms > 0);
  const warmup = Math.max(0, Math.floor(options.warmupFrames ?? 0));
  const frames = valid.slice(warmup);

  if (frames.length === 0) {
    return {
      avgMs: 0,
      fps: 0,
      frameCount: 0,
      maxMs: 0,
      onePercentLowFps: 0,
      over33Pct: 0,
      p50Ms: 0,
      p95Ms: 0,
      p99Ms: 0,
    };
  }

  const sorted = frames.toSorted((a, b) => a - b);
  const total = frames.reduce((sum, ms) => sum + ms, 0);
  const avgMs = total / frames.length;
  const maxMs = sorted.at(-1) ?? 0;
  const over33 = frames.reduce((count, ms) => count + (ms > 33 ? 1 : 0), 0);
  const worstCount = Math.max(1, Math.ceil(frames.length * 0.01));
  let worstTotal = 0;
  for (let i = 0; i < worstCount; i++) {
    worstTotal += sorted[sorted.length - 1 - i] ?? 0;
  }
  const worstAvg = worstTotal / worstCount;

  return {
    avgMs,
    fps: avgMs > 0 ? 1000 / avgMs : 0,
    frameCount: frames.length,
    maxMs,
    onePercentLowFps: worstAvg > 0 ? 1000 / worstAvg : 0,
    over33Pct: (over33 / frames.length) * 100,
    p50Ms: percentile(sorted, 0.5),
    p95Ms: percentile(sorted, 0.95),
    p99Ms: percentile(sorted, 0.99),
  };
}

function average(values: readonly number[]): number {
  if (values.length === 0) {
    return 0;
  }
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

interface MemoryPerformance extends Performance {
  memory?: { usedJSHeapSize: number };
}

/** Rolling sample collector for the in-game metrics overlay/Stress Lab. */
export class FrameSampler {
  private readonly frames: number[] = [];
  private readonly simTimes: number[] = [];
  private readonly renderTimes: number[] = [];
  private readonly maxSamples: number;

  constructor(maxSamples = 30_000) {
    this.maxSamples = maxSamples;
  }

  recordFrame(ms: number): void {
    if (!Number.isFinite(ms) || ms <= 0) {
      return;
    }
    if (this.frames.length >= this.maxSamples) {
      this.frames.splice(0, this.frames.length - this.maxSamples + 1);
    }
    this.frames.push(ms);
  }

  recordSim(ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) {
      return;
    }
    if (this.simTimes.length >= this.maxSamples) {
      this.simTimes.splice(0, this.simTimes.length - this.maxSamples + 1);
    }
    this.simTimes.push(ms);
  }

  recordRender(ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) {
      return;
    }
    if (this.renderTimes.length >= this.maxSamples) {
      this.renderTimes.splice(0, this.renderTimes.length - this.maxSamples + 1);
    }
    this.renderTimes.push(ms);
  }

  snapshot(options: ComputeFrameStatsOptions = {}): MetricsSnapshot {
    const stats = computeFrameStats(this.frames, options);
    const perf = performance as MemoryPerformance;
    const heapMB = perf.memory
      ? perf.memory.usedJSHeapSize / (1024 * 1024)
      : null;

    return {
      ...stats,
      heapMB,
      renderMsAvg: average(this.renderTimes),
      simMsAvg: average(this.simTimes),
    };
  }

  reset(): void {
    this.frames.length = 0;
    this.simTimes.length = 0;
    this.renderTimes.length = 0;
  }

  get sampleCount(): number {
    return this.frames.length;
  }
}
