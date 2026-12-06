import { describe, expect, it } from "vitest";
import { Path } from "../src/game/path";

const SQUARE = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
];

describe("Path", () => {
  it("rejects a path with fewer than two points", () => {
    expect(() => new Path([])).toThrow();
    expect(() => new Path([{ x: 1, y: 1 }])).toThrow();
  });

  it("computes total length and cumulative segment lengths", () => {
    const path = new Path(SQUARE);
    expect(path.length).toBe(200);
    expect(path.segmentLengths).toEqual([100, 100]);
  });

  it("finds a position at a distance, clamped to the path", () => {
    const path = new Path(SQUARE);
    expect(path.positionAt(-10)).toEqual({ x: 0, y: 0 });
    expect(path.positionAt(0)).toEqual({ x: 0, y: 0 });
    expect(path.positionAt(50)).toEqual({ x: 50, y: 0 });
    expect(path.positionAt(150)).toEqual({ x: 100, y: 50 });
    expect(path.positionAt(10_000)).toEqual({ x: 100, y: 100 });
  });

  it("returns the tangent/normal of the containing segment", () => {
    const path = new Path(SQUARE);
    expect(path.tangentAt(50)).toEqual({ x: 1, y: 0 });
    expect(path.normalAt(50)).toEqual({ x: 0, y: 1 });
    expect(path.tangentAt(150)).toEqual({ x: 0, y: 1 });
    expect(path.normalAt(150)).toEqual({ x: -1, y: 0 });
  });

  it("builds a dense distance LUT whose samples match the polyline", () => {
    const path = new Path(SQUARE, 1);
    expect(path.lut.length).toBeGreaterThanOrEqual(201);
    const sample = path.sampleAt(75);
    expect(sample.x).toBeCloseTo(75);
    expect(sample.y).toBeCloseTo(0);
  });

  it("indexes the LUT monotonically", () => {
    const path = new Path(SQUARE, 1);
    expect(path.lutIndices.length).toBe(path.lut.length);
    for (let i = 1; i < path.lutIndices.length; i++) {
      expect(path.lutIndices[i]).toBeGreaterThanOrEqual(
        path.lutIndices[i - 1]!,
      );
    }
  });

  it("reports whether a distance is at/past the leak point", () => {
    const path = new Path(SQUARE);
    expect(path.isAtEnd(199.9)).toBe(false);
    expect(path.isAtEnd(200)).toBe(true);
    expect(path.isAtEnd(250)).toBe(true);
  });
});
