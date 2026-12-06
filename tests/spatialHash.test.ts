import { describe, expect, it } from "vitest";
import { SpatialHash } from "../src/game/spatialHash";

describe("SpatialHash", () => {
  it("rejects invalid dimensions", () => {
    expect(() => new SpatialHash(0, 100, 10)).toThrow();
    expect(() => new SpatialHash(100, 0, 10)).toThrow();
    expect(() => new SpatialHash(100, 100, 0)).toThrow();
    expect(() => new SpatialHash(Number.NaN, 100, 10)).toThrow();
  });

  it("computes grid dimensions from world size and cell size", () => {
    const hash = new SpatialHash(100, 50, 10);
    expect(hash.cols).toBe(10);
    expect(hash.rows).toBe(5);
    expect(hash.cellCount).toBe(50);
  });

  it("inserts and finds entities in a queried rectangle", () => {
    const hash = new SpatialHash(100, 100, 10);
    hash.insert(1, 5, 5);
    hash.insert(2, 15, 15);
    hash.insert(3, 95, 95);

    expect(hash.queryRect(0, 0, 9, 9).sort()).toEqual([1]);
    expect(hash.queryRect(0, 0, 20, 20).sort()).toEqual([1, 2]);
    expect(hash.queryRect(90, 90, 100, 100).sort()).toEqual([3]);
    expect(hash.queryRect(30, 30, 40, 40)).toEqual([]);
  });

  it("clamps entities at and beyond world edges into edge cells", () => {
    const hash = new SpatialHash(100, 100, 10);
    hash.insert(1, 0, 0);
    hash.insert(2, 100, 100);
    hash.insert(3, -50, 150);

    expect(hash.queryRect(0, 0, 0, 0).sort()).toEqual([1]);
    expect(hash.queryRect(99, 99, 100, 100).sort()).toEqual([2]);
    expect(hash.queryRect(0, 99, 100, 100).sort()).toEqual([2, 3]);
  });

  it("clears all cells without changing dimensions", () => {
    const hash = new SpatialHash(100, 100, 10);
    hash.insert(1, 5, 5);
    hash.clear();
    expect(hash.queryRect(0, 0, 100, 100)).toEqual([]);
    expect(hash.cols).toBe(10);
    expect(hash.rows).toBe(10);
  });

  it("reuses an output array", () => {
    const hash = new SpatialHash(100, 100, 10);
    hash.insert(1, 5, 5);
    hash.insert(2, 25, 25);
    const out: number[] = [99];
    const result = hash.queryRect(0, 0, 30, 30, out);
    expect(result).toBe(out);
    expect(out.sort()).toEqual([1, 2]);
  });

  it("returns an empty array for inverted or out-of-world rectangles", () => {
    const hash = new SpatialHash(100, 100, 10);
    hash.insert(1, 5, 5);
    expect(hash.queryRect(50, 50, 10, 10)).toEqual([]);
    expect(hash.queryRect(-100, -100, -50, -50)).toEqual([]);
    expect(hash.queryRect(200, 200, 300, 300)).toEqual([]);
  });

  it("does not duplicate an entity queried across multiple cells", () => {
    const hash = new SpatialHash(100, 100, 10);
    hash.insert(7, 5, 5);
    const result = hash.queryRect(0, 0, 50, 50);
    expect(result).toEqual([7]);
  });
});
