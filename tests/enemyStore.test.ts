import { describe, expect, it } from "vitest";
import { EnemyStore, type EnemySpawnStats } from "../src/game/enemyStore";

function stats(overrides: Partial<EnemySpawnStats> = {}): EnemySpawnStats {
  return {
    type: 0,
    x: 10,
    y: 20,
    pathDist: 5,
    speed: 60,
    hp: 100,
    armor: 0,
    reward: 3,
    scoreValue: 10,
    ...overrides,
  };
}

describe("EnemyStore", () => {
  it("spawns entities and tracks capacity/free slots", () => {
    const store = new EnemyStore(2);
    expect(store.capacity).toBe(2);
    expect(store.activeCount).toBe(0);

    const a = store.spawn(stats());
    const b = store.spawn(stats({ type: 1 }));
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(store.activeCount).toBe(2);
    expect(store.freeCount).toBe(0);
    expect(store.spawn(stats())).toBeNull();

    expect(store.alive(a!)).toBe(true);
    expect(store.alive(b!)).toBe(true);
  });

  it("stores SoA fields correctly", () => {
    const store = new EnemyStore(4);
    const handle = store.spawn(
      stats({
        type: 3,
        x: 123.5,
        y: 456.25,
        pathDist: 42,
        speed: 77,
        hp: 250,
        armor: 6,
        reward: 12,
        scoreValue: 99,
        slowResist: 0.5,
        boss: true,
      }),
    )!;

    expect(store.type[handle.index]).toBe(3);
    expect(store.x[handle.index]).toBe(123.5);
    expect(store.y[handle.index]).toBe(456.25);
    expect(store.prevX[handle.index]).toBe(123.5);
    expect(store.pathDist[handle.index]).toBe(42);
    expect(store.speed[handle.index]).toBe(77);
    expect(store.hp[handle.index]).toBe(250);
    expect(store.maxHp[handle.index]).toBe(250);
    expect(store.armor[handle.index]).toBe(6);
    expect(store.reward[handle.index]).toBe(12);
    expect(store.scoreValue[handle.index]).toBe(99);
    expect(store.slowResist[handle.index]).toBe(0.5);
    expect(store.boss[handle.index]).toBe(1);
  });

  it("invalidates stale handles when a slot is reused", () => {
    const store = new EnemyStore(1);
    const first = store.spawn(stats())!;
    expect(store.remove(first.index)).toBe(true);
    expect(store.alive(first)).toBe(false);
    expect(store.activeCount).toBe(0);

    const second = store.spawn(stats())!;
    expect(second.index).toBe(first.index);
    expect(second.generation).not.toBe(first.generation);
    expect(store.alive(first)).toBe(false);
    expect(store.alive(second)).toBe(true);
  });

  it("removing twice is a no-op and does not corrupt the free list", () => {
    const store = new EnemyStore(2);
    const handle = store.spawn(stats())!;
    expect(store.remove(handle.index)).toBe(true);
    expect(store.remove(handle.index)).toBe(false);
    expect(store.freeCount).toBe(2);

    const a = store.spawn(stats());
    const b = store.spawn(stats());
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(store.activeCount).toBe(2);
  });

  it("clears all entities and can spawn again", () => {
    const store = new EnemyStore(3);
    const a = store.spawn(stats())!;
    store.spawn(stats());
    store.clear();
    expect(store.activeCount).toBe(0);
    expect(store.freeCount).toBe(3);
    expect(store.alive(a)).toBe(false);

    const again = store.spawn(stats())!;
    expect(store.activeCount).toBe(1);
    expect(store.alive(again)).toBe(true);
  });

  it("rejects invalid spawn stats", () => {
    const store = new EnemyStore(2);
    expect(() => store.spawn(stats({ hp: 0 }))).toThrow();
    expect(() => store.spawn(stats({ speed: -1 }))).toThrow();
    expect(() => store.spawn(stats({ x: Number.NaN }))).toThrow();
    expect(() => store.spawn(stats({ type: 1.5 }))).toThrow();
    expect(() => store.spawn(stats({ slowResist: 1.5 }))).toThrow();
    expect(store.activeCount).toBe(0);
  });

  it("ignores out-of-range handles", () => {
    const store = new EnemyStore(1);
    const handle = store.spawn(stats())!;
    expect(store.alive({ index: -1, generation: handle.generation })).toBe(
      false,
    );
    expect(store.alive({ index: 1, generation: handle.generation })).toBe(
      false,
    );
    expect(store.alive({ index: handle.index, generation: 999 })).toBe(false);
  });
});
