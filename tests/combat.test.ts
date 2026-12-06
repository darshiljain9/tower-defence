import { describe, expect, it } from "vitest";
import { EnemyStore } from "../src/game/enemyStore";
import {
  computeDamage,
  healEnemy,
  hitEnemyRaw,
  laserTickDamage,
  healInRadius,
  hitEnemy,
  laserDps,
  slowInRadius,
  splashDamage,
} from "../src/game/combat";

function spawn(
  store: EnemyStore,
  x: number,
  y: number,
  overrides: Partial<Parameters<EnemyStore["spawn"]>[0]> = {},
) {
  const handle = store.spawn({
    type: 0,
    x,
    y,
    pathDist: x,
    speed: 0,
    hp: 100,
    armor: 0,
    reward: 3,
    scoreValue: 10,
    ...overrides,
  });
  if (!handle) throw new Error("test spawn failed");
  return handle;
}

describe("computeDamage", () => {
  it("subtracts flat armor", () => {
    expect(computeDamage(20, 5)).toBe(15);
  });

  it("applies armor pierce before subtraction", () => {
    expect(computeDamage(20, 10, 0.5)).toBe(15);
    expect(computeDamage(20, 10, 1)).toBe(20);
  });

  it("never goes below 1 damage for a positive hit", () => {
    expect(computeDamage(5, 50)).toBe(1);
    expect(computeDamage(0, 50)).toBe(0);
  });

  it("validates inputs", () => {
    expect(() => computeDamage(Number.NaN, 0)).toThrow();
    expect(() => computeDamage(10, -1)).toThrow();
    expect(() => computeDamage(10, 0, 1.5)).toThrow();
  });
});

describe("continuous laser damage", () => {
  it("keeps fractional tick damage instead of flooring each frame", () => {
    expect(laserTickDamage(16, 1, 0, 0)).toBeCloseTo(16);
    expect(laserTickDamage(16, 0.1, 0, 0)).toBeCloseTo(1.6);
    expect(laserTickDamage(16, 1, 10, 0.5)).toBeCloseTo(11);
  });

  it("can apply fractional raw damage without the per-shot floor", () => {
    const store = new EnemyStore(4);
    const h = spawn(store, 0, 0, { hp: 10 });
    const hit = hitEnemyRaw(store, h.index, h.generation, 0.5)!;
    expect(hit.damage).toBeCloseTo(0.5);
    expect(store.hp[h.index]).toBeCloseTo(9.5);
  });
});

describe("hitEnemy", () => {
  it("reduces HP without killing and leaves the enemy active", () => {
    const store = new EnemyStore(4);
    const h = spawn(store, 0, 0);
    const hit = hitEnemy(store, h.index, h.generation, 30)!;

    expect(hit.damage).toBe(30);
    expect(hit.killed).toBe(false);
    expect(hit.death).toBeNull();
    expect(store.hp[h.index]).toBe(70);
    expect(store.alive(h)).toBe(true);
  });

  it("kills, removes, and returns reward/score metadata", () => {
    const store = new EnemyStore(4);
    const h = spawn(store, 0, 0, { type: 3, hp: 20, armor: 2 });
    const hit = hitEnemy(store, h.index, h.generation, 50)!;

    expect(hit.killed).toBe(true);
    expect(hit.death).not.toBeNull();
    expect(hit.death!.reward).toBe(3);
    expect(hit.death!.scoreValue).toBe(10);
    expect(hit.death!.type).toBe(3);
    expect(store.alive(h)).toBe(false);
    expect(store.activeCount).toBe(0);
  });

  it("rejects stale handles and dead slots", () => {
    const store = new EnemyStore(4);
    const h = spawn(store, 0, 0);
    expect(hitEnemy(store, h.index, h.generation + 1, 10)).toBeNull();
    store.remove(h.index);
    expect(hitEnemy(store, h.index, h.generation, 10)).toBeNull();
  });
});

describe("splashDamage", () => {
  it("applies center-to-edge falloff and ignores outside targets", () => {
    const store = new EnemyStore(8);
    const center = spawn(store, 0, 0);
    const mid = spawn(store, 50, 0);
    const edge = spawn(store, 100, 0);
    const outside = spawn(store, 101, 0);

    splashDamage(store, 0, 0, 100, 40, 0, true);

    expect(store.hp[center.index]).toBe(60);
    expect(store.hp[mid.index]).toBe(70);
    expect(store.hp[edge.index]).toBe(80);
    expect(store.hp[outside.index]).toBe(100);
  });

  it("can disable falloff", () => {
    const store = new EnemyStore(4);
    const edge = spawn(store, 100, 0);
    splashDamage(store, 0, 0, 100, 40, 0, false);
    expect(store.hp[edge.index]).toBe(60);
  });
});

describe("slow and heal area effects", () => {
  it("slows only enemies in radius, with boss resistance", () => {
    const store = new EnemyStore(8);
    const normal = spawn(store, 10, 0);
    const boss = spawn(store, 50, 0, { slowResist: 0.5, boss: true });
    const outside = spawn(store, 200, 0);

    const affected = slowInRadius(store, 0, 0, 100, 0.5, 2, 0);
    expect(affected).toBe(2);
    expect(store.slowFactor[normal.index]).toBeCloseTo(0.5);
    expect(store.slowFactor[boss.index]).toBeCloseTo(0.75);
    expect(store.slowFactor[outside.index]).toBe(1);
  });

  it("heals without exceeding max HP", () => {
    const store = new EnemyStore(4);
    const h = spawn(store, 0, 0, { hp: 100 });
    store.hp[h.index] = 50;

    expect(healEnemy(store, h.index, 20)).toBe(20);
    expect(store.hp[h.index]).toBe(70);
    expect(healEnemy(store, h.index, 100)).toBe(30);
    expect(store.hp[h.index]).toBe(100);
  });

  it("heals in radius and can exclude the healer", () => {
    const store = new EnemyStore(8);
    const healer = spawn(store, 0, 0, { hp: 100 });
    const ally = spawn(store, 20, 0, { hp: 100 });
    store.hp[healer.index] = 10;
    store.hp[ally.index] = 10;

    const healed = healInRadius(store, 0, 0, 100, 15, healer.index);
    expect(healed).toBe(1);
    expect(store.hp[healer.index]).toBe(10);
    expect(store.hp[ally.index]).toBe(25);
  });
});

describe("laserDps", () => {
  it("ramps from base to max over two seconds", () => {
    expect(laserDps(16, 32, 0)).toBe(16);
    expect(laserDps(16, 32, 1)).toBe(24);
    expect(laserDps(16, 32, 2)).toBe(32);
    expect(laserDps(16, 32, 5)).toBe(32);
  });

  it("validates inputs", () => {
    expect(() => laserDps(16, 32, -1)).toThrow();
    expect(() => laserDps(16, 10, 0)).toThrow();
  });
});
