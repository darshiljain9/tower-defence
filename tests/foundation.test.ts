import { describe, expect, it } from "vitest";
import { createRng } from "../src/game/rng";
import { clamp, distance, distanceSq, lerp } from "../src/game/math";
import { formatCompact } from "../src/game/format";

describe("createRng", () => {
  it("is deterministic for the same seed", () => {
    const a = createRng(42);
    const b = createRng(42);
    for (let i = 0; i < 20; i++) {
      expect(a.next()).toBe(b.next());
    }
  });

  it("produces different streams for different seeds", () => {
    expect(createRng(1).next()).not.toBe(createRng(2).next());
  });

  it("returns floats in [0, 1)", () => {
    const rng = createRng(7);
    for (let i = 0; i < 500; i++) {
      const value = rng.next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it("returns integers in the requested half-open range", () => {
    const rng = createRng(99);
    for (let i = 0; i < 200; i++) {
      const value = rng.int(3, 7);
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(3);
      expect(value).toBeLessThan(7);
    }
  });

  it("picks from a non-empty list and rejects an empty list", () => {
    const rng = createRng(5);
    expect(["a", "b", "c"]).toContain(rng.pick(["a", "b", "c"]));
    expect(() => rng.pick([])).toThrow();
  });
});

describe("math helpers", () => {
  it("clamps to the inclusive range", () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(11, 0, 10)).toBe(10);
  });

  it("lerps without clamping", () => {
    expect(lerp(10, 20, 0)).toBe(10);
    expect(lerp(10, 20, 0.5)).toBe(15);
    expect(lerp(10, 20, 1)).toBe(20);
    expect(lerp(10, 20, 2)).toBe(30);
  });

  it("computes squared and euclidean distance", () => {
    expect(distanceSq(0, 0, 3, 4)).toBe(25);
    expect(distance(0, 0, 3, 4)).toBe(5);
  });
});

describe("formatCompact", () => {
  it("formats small values as rounded integers", () => {
    expect(formatCompact(0)).toBe("0");
    expect(formatCompact(12.4)).toBe("12");
    expect(formatCompact(999)).toBe("999");
  });

  it("uses K/M/B/T units and trims trailing decimals", () => {
    expect(formatCompact(1_000)).toBe("1K");
    expect(formatCompact(1_500)).toBe("1.5K");
    expect(formatCompact(12_345)).toBe("12.3K");
    expect(formatCompact(123_456)).toBe("123K");
    expect(formatCompact(1_000_000)).toBe("1M");
    expect(formatCompact(1_234_567)).toBe("1.2M");
    expect(formatCompact(1_000_000_000)).toBe("1B");
    expect(formatCompact(1_000_000_000_000)).toBe("1T");
  });

  it("rounds up across a unit boundary", () => {
    expect(formatCompact(999_999)).toBe("1M");
  });

  it("handles negatives and non-finite values", () => {
    expect(formatCompact(-1_500)).toBe("-1.5K");
    expect(formatCompact(Number.NaN)).toBe("—");
    expect(formatCompact(Number.POSITIVE_INFINITY)).toBe("—");
  });
});
