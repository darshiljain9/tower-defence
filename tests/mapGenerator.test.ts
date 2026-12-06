import { describe, expect, it } from "vitest";
import { generateMap } from "../src/data/mapGenerator";

function distanceToPath(
  point: { x: number; y: number },
  path: readonly { x: number; y: number }[],
): number {
  let best = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i]!;
    const b = path[i + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = dx * dx + dy * dy;
    const t =
      len === 0
        ? 0
        : Math.max(
            0,
            Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / len),
          );
    best = Math.min(
      best,
      Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy)),
    );
  }
  return best;
}

describe("procedural map generation", () => {
  it("is deterministic for a seed and varies across seeds", () => {
    expect(generateMap(123)).toEqual(generateMap(123));
    expect(generateMap(123).path).not.toEqual(generateMap(124).path);
    expect(generateMap(123).pads).not.toEqual(generateMap(124).pads);
  });

  it("creates a playable left-to-right path inside the world", () => {
    for (const seed of [1, 2, 99, 12345]) {
      const map = generateMap(seed);
      expect(map.path.length).toBeGreaterThanOrEqual(5);
      expect(map.path[0]!.x).toBeLessThan(0);
      expect(map.path[map.path.length - 1]!.x).toBeGreaterThan(map.width - 100);
      for (let i = 0; i < map.path.length; i++) {
        const p = map.path[i]!;
        expect(p.y).toBeGreaterThanOrEqual(100);
        expect(p.y).toBeLessThanOrEqual(map.height - 100);
        if (i > 0) expect(p.x).toBeGreaterThan(map.path[i - 1]!.x);
      }
    }
  });

  it("creates enough spaced pads clear of the path", () => {
    for (const seed of [1, 2, 99, 12345]) {
      const map = generateMap(seed);
      expect(map.pads.length).toBeGreaterThanOrEqual(24);
      for (const pad of map.pads) {
        expect(pad.x).toBeGreaterThanOrEqual(60);
        expect(pad.x).toBeLessThanOrEqual(map.width - 60);
        expect(pad.y).toBeGreaterThanOrEqual(60);
        expect(pad.y).toBeLessThanOrEqual(map.height - 60);
        expect(distanceToPath(pad, map.path)).toBeGreaterThanOrEqual(50);
      }
      for (let i = 0; i < map.pads.length; i++) {
        for (let j = i + 1; j < map.pads.length; j++) {
          const a = map.pads[i]!;
          const b = map.pads[j]!;
          expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(60);
        }
      }
    }
  });
});
