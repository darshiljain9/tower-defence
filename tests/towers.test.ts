import { describe, expect, it } from "vitest";
import { TowerStore } from "../src/game/towers";
import {
  getTowerStats,
  MAX_TOWER_LEVEL,
  TOWER_DEFS,
  upgradeCost,
} from "../src/data/towers";

const PADS = [
  { x: 10, y: 20 },
  { x: 30, y: 40 },
  { x: 50, y: 60 },
];

describe("tower data", () => {
  it("defines the five towers with the documented base costs", () => {
    expect(TOWER_DEFS.repeater.baseCost).toBe(60);
    expect(TOWER_DEFS.cannon.baseCost).toBe(120);
    expect(TOWER_DEFS.snow.baseCost).toBe(90);
    expect(TOWER_DEFS.laser.baseCost).toBe(150);
    expect(TOWER_DEFS.nuke.baseCost).toBe(300);
    expect(MAX_TOWER_LEVEL).toBe(5);
  });

  it("computes upgrade costs from base cost multipliers", () => {
    expect(upgradeCost("repeater", 1)).toBe(48);
    expect(upgradeCost("repeater", 2)).toBe(78);
    expect(upgradeCost("repeater", 3)).toBe(120);
    expect(upgradeCost("repeater", 4)).toBe(180);
    expect(upgradeCost("repeater", 5)).toBeNull();
  });

  it("applies level multipliers and tower-specific growth", () => {
    const snow = getTowerStats("snow", 3);
    expect(snow.range).toBeCloseTo(176);
    expect(snow.damage).toBeCloseTo(5.25);
    expect(snow.fireRate).toBeCloseTo(2.32);
    expect(snow.slowFactor).toBeCloseTo(0.55);
    expect(snow.slowDuration).toBeCloseTo(2);

    const nuke = getTowerStats("nuke", 5);
    expect(nuke.reload).toBeCloseTo(10);
    expect(nuke.blastRadius).toBeCloseTo(120);

    const laser = getTowerStats("laser", 2);
    expect(laser.armorPierce).toBeCloseTo(0.45);
  });
});

describe("TowerStore", () => {
  it("places a tower on an empty pad with base stats", () => {
    const store = new TowerStore(PADS);
    const tower = store.place("repeater", 0);

    expect(tower).not.toBeNull();
    expect(tower!.type).toBe("repeater");
    expect(tower!.level).toBe(1);
    expect(tower!.targetMode).toBe("first");
    expect(tower!.invested).toBe(60);
    expect(tower!.x).toBe(10);
    expect(tower!.y).toBe(20);
    expect(store.getTowerAtPad(0)).toBe(tower);
  });

  it("rejects occupied pads, invalid pads, and unknown tower types", () => {
    const store = new TowerStore(PADS);
    expect(store.place("repeater", 0)).not.toBeNull();
    expect(store.place("cannon", 0)).toBeNull();
    expect(store.place("repeater", -1)).toBeNull();
    expect(store.place("repeater", 99)).toBeNull();
    expect(store.place("bogus" as never, 1)).toBeNull();
  });

  it("upgrades through five levels and accumulates invested coins", () => {
    const store = new TowerStore(PADS);
    const tower = store.place("repeater", 0)!;

    expect(store.upgrade(tower.id)).toBe(48);
    expect(tower.level).toBe(2);
    expect(tower.invested).toBe(108);

    expect(store.upgrade(tower.id)).toBe(78);
    expect(store.upgrade(tower.id)).toBe(120);
    expect(store.upgrade(tower.id)).toBe(180);
    expect(tower.level).toBe(5);
    expect(tower.invested).toBe(486);
    expect(store.upgrade(tower.id)).toBeNull();
    expect(tower.level).toBe(5);
  });

  it("sells for 70% of total investment and frees the pad", () => {
    const store = new TowerStore(PADS);
    const tower = store.place("repeater", 0)!;
    store.upgrade(tower.id);

    expect(store.sell(tower.id)).toBe(75);
    expect(store.getTowerAtPad(0)).toBeNull();
    expect(store.getTower(tower.id)).toBeNull();
    expect(store.sell(tower.id)).toBeNull();
    expect(store.place("cannon", 0)).not.toBeNull();
  });

  it("changes targeting modes and rejects invalid ones", () => {
    const store = new TowerStore(PADS);
    const tower = store.place("cannon", 1)!;
    expect(store.setTargetMode(tower.id, "strongest")).toBe(true);
    expect(tower.targetMode).toBe("strongest");
    expect(store.setTargetMode(tower.id, "weakest")).toBe(true);
    expect(tower.targetMode).toBe("weakest");
    expect(() => store.setTargetMode(tower.id, "nope" as never)).toThrow();
    expect(store.setTargetMode(99, "first")).toBe(false);
  });

  it("does not allow operations on missing towers", () => {
    const store = new TowerStore(PADS);
    expect(store.upgrade(1)).toBeNull();
    expect(store.setTargetMode(1, "first")).toBe(false);
    expect(store.sell(1)).toBeNull();
  });
});
