import { describe, expect, it } from "vitest";
import {
  EnemyStore,
  type EnemyHandle,
  type EnemySpawnStats,
} from "../src/game/enemyStore";
import { Path } from "../src/game/path";
import {
  applySlow,
  effectiveSpeed,
  stepEnemies,
} from "../src/game/enemyMovement";

const PATH = new Path(
  [
    { x: 0, y: 0 },
    { x: 1000, y: 0 },
  ],
  1,
);

function spawn(
  store: EnemyStore,
  overrides: Partial<EnemySpawnStats> = {},
): EnemyHandle {
  const handle = store.spawn({
    type: 0,
    x: 0,
    y: 0,
    pathDist: 0,
    speed: 100,
    hp: 100,
    armor: 0,
    reward: 1,
    scoreValue: 1,
    ...overrides,
  });
  if (!handle) throw new Error("test spawn failed");
  return handle;
}

describe("enemy movement", () => {
  it("advances along the path and updates interpolation state", () => {
    const store = new EnemyStore(4);
    const h = spawn(store, { speed: 60 });
    const leaked = stepEnemies(store, PATH, 1, 0);

    expect(leaked).toEqual([]);
    expect(store.pathDist[h.index]).toBeCloseTo(60);
    expect(store.prevPathDist[h.index]).toBeCloseTo(0);
    expect(store.x[h.index]).toBeCloseTo(60);
    expect(store.y[h.index]).toBeCloseTo(0);
    expect(store.prevX[h.index]).toBeCloseTo(0);
    expect(store.prevY[h.index]).toBeCloseTo(0);
  });

  it("applies slow speed while the timestamp is active", () => {
    const store = new EnemyStore(4);
    const h = spawn(store);
    expect(applySlow(store, h.index, 0, 0.5, 1)).toBe(true);
    expect(store.slowFactor[h.index]).toBeCloseTo(0.5);
    expect(effectiveSpeed(store, h.index, 0.5)).toBeCloseTo(50);

    stepEnemies(store, PATH, 0.5, 0.5);
    expect(store.pathDist[h.index]).toBeCloseTo(25);
    expect(store.slowFactor[h.index]).toBeCloseTo(0.5);
  });

  it("restores full speed when slow expires", () => {
    const store = new EnemyStore(4);
    const h = spawn(store);
    applySlow(store, h.index, 0, 0.5, 1);

    stepEnemies(store, PATH, 0.5, 0.5);
    stepEnemies(store, PATH, 1, 1.5);

    expect(store.pathDist[h.index]).toBeCloseTo(125);
    expect(store.slowFactor[h.index]).toBe(1);
    expect(store.slowUntil[h.index]).toBe(1);
  });

  it("keeps the strongest slow and refreshes its duration", () => {
    const store = new EnemyStore(4);
    const h = spawn(store);

    applySlow(store, h.index, 0, 0.5, 2);
    applySlow(store, h.index, 0.5, 0.8, 5);
    expect(store.slowFactor[h.index]).toBeCloseTo(0.5);
    expect(store.slowUntil[h.index]).toBeCloseTo(5.5);

    applySlow(store, h.index, 1, 0.4, 1);
    expect(store.slowFactor[h.index]).toBeCloseTo(0.4);
    expect(store.slowUntil[h.index]).toBeCloseTo(5.5);
  });

  it("applies boss slow resistance", () => {
    const store = new EnemyStore(4);
    const h = spawn(store, { slowResist: 0.5 });

    applySlow(store, h.index, 0, 0.5, 2);
    expect(store.slowFactor[h.index]).toBeCloseTo(0.75);

    stepEnemies(store, PATH, 1, 0);
    expect(store.pathDist[h.index]).toBeCloseTo(75);
  });

  it("reports and clamps enemies that leak at the end", () => {
    const store = new EnemyStore(4);
    const h = spawn(store, { pathDist: 990, speed: 20, x: 990 });

    const leaked = stepEnemies(store, PATH, 1, 0);
    expect(leaked).toHaveLength(1);
    expect(leaked[0]!.index).toBe(h.index);
    expect(leaked[0]!.generation).toBe(h.generation);
    expect(store.alive(h)).toBe(true);
    expect(store.pathDist[h.index]).toBe(1000);
    expect(store.x[h.index]).toBe(1000);
  });

  it("skips inactive slots", () => {
    const store = new EnemyStore(4);
    const h = spawn(store);
    store.remove(h.index);
    expect(stepEnemies(store, PATH, 1, 0)).toEqual([]);
  });

  it("rejects invalid timing and slow parameters", () => {
    const store = new EnemyStore(4);
    const h = spawn(store);
    expect(() => stepEnemies(store, PATH, -1, 0)).toThrow();
    expect(() => stepEnemies(store, PATH, Number.NaN, 0)).toThrow();
    expect(() => stepEnemies(store, PATH, 1, Number.NaN)).toThrow();
    expect(() => applySlow(store, h.index, 0, 1.5, 1)).toThrow();
    expect(() => applySlow(store, h.index, 0, 0.5, 0)).toThrow();
    expect(applySlow(store, 99, 0, 0.5, 1)).toBe(false);
  });
});
