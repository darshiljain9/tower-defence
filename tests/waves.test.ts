import { describe, expect, it } from "vitest";
import { scaleEnemy, hpScale } from "../src/data/enemies";
import {
  buildSpawnQueue,
  generateEndlessWave,
  getWaveDef,
  HAND_AUTHORED_WAVES,
} from "../src/data/waves";
import { WaveSpawner } from "../src/game/waveSpawner";

describe("enemy scaling", () => {
  it("scales HP, armor, and speed by wave", () => {
    const first = scaleEnemy("drone", 1);
    expect(first.hp).toBeCloseTo(90);
    expect(first.speed).toBeCloseTo(55);
    expect(first.armor).toBe(0);

    const wave10 = scaleEnemy("drone", 10);
    expect(wave10.hp).toBeCloseTo(90 * hpScale(10));
    expect(wave10.armor).toBe(0);
    expect(wave10.speed).toBeCloseTo(55 * 1.036);

    const tank = scaleEnemy("tank", 20);
    expect(tank.armor).toBe(5);
  });

  it("caps armor and speed bonuses", () => {
    const late = scaleEnemy("tank", 500);
    expect(late.armor).toBe(16);
    expect(late.speed).toBeCloseTo(32 * 1.4);
  });

  it("applies boss HP and slow resistance", () => {
    const boss = scaleEnemy("boss", 10);
    expect(boss.hp).toBeCloseTo(3500 * hpScale(10) * 1.5);
    expect(boss.slowResist).toBe(0.5);
    expect(boss.boss).toBe(true);
    expect(boss.leakDamage).toBe(5);
  });
});

describe("hand-authored waves", () => {
  it("defines waves 1-10 with a boss on wave 10", () => {
    expect(HAND_AUTHORED_WAVES).toHaveLength(10);
    expect(getWaveDef(10).boss).toBe(true);
    expect(getWaveDef(1).boss).toBe(false);
  });

  it("generates deterministic endless waves with bosses every 10", () => {
    expect(getWaveDef(11).boss).toBe(false);
    expect(getWaveDef(20).boss).toBe(true);
    expect(getWaveDef(50).boss).toBe(true);
    expect(generateEndlessWave(37)).toEqual(generateEndlessWave(37));

    const types = new Set<string>();
    for (let wave = 11; wave <= 30; wave++) {
      for (const group of getWaveDef(wave).groups) types.add(group.enemy);
    }
    expect(types).toEqual(
      new Set(["drone", "runner", "tank", "splitter", "healer", "boss"]),
    );
  });

  it("builds a deterministic, time-sorted spawn queue", () => {
    const def = getWaveDef(3);
    const a = buildSpawnQueue(def);
    const b = buildSpawnQueue(def);
    expect(a).toEqual(b);
    expect(a).toHaveLength(14);
    for (let i = 1; i < a.length; i++) {
      expect(a[i]!.time).toBeGreaterThanOrEqual(a[i - 1]!.time);
    }
  });

  it("includes the boss in the wave-10 queue", () => {
    const queue = buildSpawnQueue(getWaveDef(10));
    expect(queue.some((event) => event.enemy === "boss")).toBe(true);
  });
});

describe("WaveSpawner", () => {
  it("emits events by elapsed time using one wave timer", () => {
    const spawner = new WaveSpawner(getWaveDef(1));
    const spawned: string[] = [];
    const spawn = (event: { enemy: string }) => spawned.push(event.enemy);

    spawner.start();
    expect(spawner.advance(0, 0, 800, spawn)).toBe(1);
    expect(spawner.advance(0.7, 0, 800, spawn)).toBe(0);
    expect(spawner.advance(0.1, 0, 800, spawn)).toBe(1);
    expect(spawned).toEqual(["drone", "drone"]);
  });

  it("waits while the active cap is full", () => {
    const spawner = new WaveSpawner(getWaveDef(1));
    let count = 0;
    const spawn = () => {
      count++;
    };

    spawner.start();
    expect(spawner.advance(10, 1, 1, spawn)).toBe(0);
    expect(spawner.advance(0, 0, 1, spawn)).toBe(1);
    expect(count).toBe(1);
  });

  it("is complete only when the queue is empty and no enemies remain", () => {
    const spawner = new WaveSpawner({
      wave: 99,
      boss: false,
      groups: [{ enemy: "drone", count: 2, interval: 1, delay: 0 }],
    });
    spawner.start();
    expect(spawner.advance(10, 0, 800, () => {})).toBe(2);
    expect(spawner.finished).toBe(true);
    expect(spawner.isComplete(1)).toBe(false);
    expect(spawner.isComplete(0)).toBe(true);
  });

  it("validates advance arguments", () => {
    const spawner = new WaveSpawner(getWaveDef(1));
    expect(() => spawner.advance(-1, 0, 800, () => {})).toThrow();
    expect(() => spawner.advance(1, -1, 800, () => {})).toThrow();
    expect(() => spawner.advance(1, 0, 1.5, () => {})).toThrow();
  });
});
