import { describe, expect, it } from "vitest";
import { computeFrameStats } from "../src/perf/metrics";

describe("computeFrameStats", () => {
  it("returns zeroed stats for an empty sample", () => {
    const stats = computeFrameStats([]);

    expect(stats.frameCount).toBe(0);
    expect(stats.fps).toBe(0);
    expect(stats.p95Ms).toBe(0);
    expect(stats.over33Pct).toBe(0);
  });

  it("computes FPS and percentiles from frame times", () => {
    const frames = Array.from({ length: 100 }, () => 16.6667);
    const stats = computeFrameStats(frames);

    expect(stats.frameCount).toBe(100);
    expect(stats.fps).toBeCloseTo(60, 0);
    expect(stats.p50Ms).toBeCloseTo(16.6667, 2);
    expect(stats.p95Ms).toBeCloseTo(16.6667, 2);
    expect(stats.p99Ms).toBeCloseTo(16.6667, 2);
    expect(stats.over33Pct).toBe(0);
  });

  it("computes the percentage of frames over 33 ms", () => {
    const stats = computeFrameStats([10, 20, 40, 50]);

    expect(stats.over33Pct).toBe(50);
    expect(stats.maxMs).toBe(50);
  });

  it("computes the 1% low from the worst frames", () => {
    const frames = [...Array.from({ length: 99 }, () => 16), 100];
    const stats = computeFrameStats(frames);

    expect(stats.onePercentLowFps).toBeCloseTo(10, 5);
  });

  it("excludes warm-up frames", () => {
    const stats = computeFrameStats([500, 500, 16, 16], { warmupFrames: 2 });

    expect(stats.frameCount).toBe(2);
    expect(stats.maxMs).toBe(16);
  });

  it("ignores non-positive/non-finite samples", () => {
    const stats = computeFrameStats([
      16,
      0,
      -1,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ]);

    expect(stats.frameCount).toBe(1);
    expect(stats.fps).toBeCloseTo(62.5, 1);
  });
});
