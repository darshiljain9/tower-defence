import { describe, expect, it } from "vitest";
import { EnemyStore, type EnemyHandle } from "../src/game/enemyStore";
import { Path } from "../src/game/path";
import { SpatialHash } from "../src/game/spatialHash";
import { TowerStore } from "../src/game/towers";
import {
  fireTower,
  rebuildEnemyHash,
  selectTarget,
} from "../src/game/targeting";

const PATH = new Path(
  [
    { x: 0, y: 0 },
    { x: 1000, y: 0 },
  ],
  1,
);

function enemy(
  store: EnemyStore,
  x: number,
  y: number,
  pathDist: number,
  hp = 100,
): EnemyHandle {
  const handle = store.spawn({
    type: 0,
    x,
    y,
    pathDist,
    speed: 0,
    hp,
    armor: 0,
    reward: 1,
    scoreValue: 1,
  });
  if (!handle) throw new Error("test spawn failed");
  return handle;
}

describe("targeting", () => {
  it("rebuilds a hash from active enemies only", () => {
    const store = new EnemyStore(8);
    const a = enemy(store, 50, 0, 50);
    enemy(store, 100, 0, 100);
    store.remove(a.index);

    const hash = new SpatialHash(1000, 1000, 50);
    rebuildEnemyHash(hash, store);
    const ids = hash.queryRect(0, 0, 200, 200);
    expect(ids).toHaveLength(1);
    expect(store.active[ids[0]!]).toBe(1);
  });

  it("selects First by furthest path distance within range", () => {
    const store = new EnemyStore(8);
    const towers = new TowerStore([{ x: 0, y: 0 }]);
    const tower = towers.place("repeater", 0)!;
    const near = enemy(store, 50, 0, 50, 500);
    const far = enemy(store, 100, 0, 100, 10);
    enemy(store, 300, 0, 300, 999);

    const hash = new SpatialHash(1000, 1000, 50);
    rebuildEnemyHash(hash, store);
    const target = selectTarget(store, tower, hash, 140);

    expect(target).not.toBeNull();
    expect(target!.index).toBe(far.index);
    expect(target!.index).not.toBe(near.index);
  });

  it("selects Strongest and Weakest by HP", () => {
    const store = new EnemyStore(8);
    const towers = new TowerStore([{ x: 0, y: 0 }]);
    const tower = towers.place("repeater", 0)!;
    const low = enemy(store, 50, 0, 50, 20);
    const high = enemy(store, 80, 0, 80, 200);

    const hash = new SpatialHash(1000, 1000, 50);
    rebuildEnemyHash(hash, store);

    tower.targetMode = "strongest";
    expect(selectTarget(store, tower, hash, 140)!.index).toBe(high.index);

    tower.targetMode = "weakest";
    expect(selectTarget(store, tower, hash, 140)!.index).toBe(low.index);
  });

  it("breaks equal primary scores by path distance", () => {
    const store = new EnemyStore(8);
    const towers = new TowerStore([{ x: 0, y: 0 }]);
    const tower = towers.place("repeater", 0)!;
    const behind = enemy(store, 50, 0, 50, 100);
    const ahead = enemy(store, 80, 0, 80, 100);

    const hash = new SpatialHash(1000, 1000, 50);
    rebuildEnemyHash(hash, store);

    tower.targetMode = "strongest";
    expect(selectTarget(store, tower, hash, 140)!.index).toBe(ahead.index);

    tower.targetMode = "weakest";
    expect(selectTarget(store, tower, hash, 140)!.index).toBe(ahead.index);
    expect(behind.index).not.toBe(ahead.index);
  });

  it("uses a circle, not just the hash rectangle", () => {
    const store = new EnemyStore(8);
    const towers = new TowerStore([{ x: 0, y: 0 }]);
    const tower = towers.place("repeater", 0)!;
    enemy(store, 100, 100, 50, 100);

    const hash = new SpatialHash(1000, 1000, 50);
    rebuildEnemyHash(hash, store);

    expect(selectTarget(store, tower, hash, 140)).toBeNull();
  });

  it("returns null when there are no targets in range", () => {
    const store = new EnemyStore(8);
    const towers = new TowerStore([{ x: 0, y: 0 }]);
    const tower = towers.place("repeater", 0)!;
    enemy(store, 500, 0, 500);

    const hash = new SpatialHash(1000, 1000, 50);
    rebuildEnemyHash(hash, store);
    expect(selectTarget(store, tower, hash, 140)).toBeNull();
  });

  it("fires on cooldown and records the target", () => {
    const store = new EnemyStore(8);
    const towers = new TowerStore([{ x: 0, y: 0 }]);
    const tower = towers.place("repeater", 0)!;
    const target = enemy(store, 50, 0, 50);

    const hash = new SpatialHash(1000, 1000, 50);
    rebuildEnemyHash(hash, store);

    const first = fireTower(store, tower, hash, 10);
    expect(first).not.toBeNull();
    expect(first!.target.index).toBe(target.index);
    expect(first!.cooldownUntil).toBeCloseTo(10.2);
    expect(tower.targetIndex).toBe(target.index);
    expect(tower.targetGeneration).toBe(target.generation);

    expect(fireTower(store, tower, hash, 10.1)).toBeNull();
    expect(fireTower(store, tower, hash, 10.2)).not.toBeNull();
  });

  it("honors an explicit preferred target when it is in range", () => {
    const store = new EnemyStore(8);
    const towers = new TowerStore([{ x: 0, y: 0 }]);
    const tower = towers.place("repeater", 0)!;
    const near = enemy(store, 40, 0, 40);
    const far = enemy(store, 90, 0, 90);

    const hash = new SpatialHash(1000, 1000, 50);
    rebuildEnemyHash(hash, store);

    const shot = fireTower(store, tower, hash, 0, far);
    expect(shot?.target.index).toBe(far.index);
    expect(shot?.target.index).not.toBe(near.index);
  });

  it("falls back to normal targeting when the preferred target is out of range", () => {
    const store = new EnemyStore(8);
    const towers = new TowerStore([{ x: 0, y: 0 }]);
    const tower = towers.place("repeater", 0)!;
    const near = enemy(store, 40, 0, 40);
    const far = enemy(store, 500, 0, 500);

    const hash = new SpatialHash(1000, 1000, 50);
    rebuildEnemyHash(hash, store);
    const shot = fireTower(store, tower, hash, 0, far);
    expect(shot?.target.index).toBe(near.index);
  });

  it("does not fire if the selected target was removed", () => {
    const store = new EnemyStore(8);
    const towers = new TowerStore([{ x: 0, y: 0 }]);
    const tower = towers.place("repeater", 0)!;
    const target = enemy(store, 50, 0, 50);

    const hash = new SpatialHash(1000, 1000, 50);
    rebuildEnemyHash(hash, store);
    store.remove(target.index);

    expect(fireTower(store, tower, hash, 0)).toBeNull();
  });

  it("uses upgraded range", () => {
    const store = new EnemyStore(8);
    const towers = new TowerStore([{ x: 0, y: 0 }]);
    const tower = towers.place("repeater", 0)!;
    enemy(store, 145, 0, 145);

    const hash = new SpatialHash(1000, 1000, 50);
    rebuildEnemyHash(hash, store);
    expect(selectTarget(store, tower, hash, 140)).toBeNull();

    towers.upgrade(tower.id);
    towers.upgrade(tower.id);
    const upgraded = towers.statsOf(tower);
    expect(selectTarget(store, tower, hash, upgraded.range)).not.toBeNull();
  });
});
