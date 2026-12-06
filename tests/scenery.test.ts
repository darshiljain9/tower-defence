import { describe, expect, it, vi } from "vitest";
import { MAP } from "../src/data/map";
import { generateScenery } from "../src/game/scenery";
import { GameState } from "../src/game/gameState";
import { TowerStore } from "../src/game/towers";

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

describe("destructible scenery generation", () => {
  it("is deterministic and creates a useful number of props", () => {
    const a = generateScenery(MAP, 42, 20);
    const b = generateScenery(MAP, 42, 20);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThanOrEqual(18);
    expect(generateScenery(MAP, 43, 20)).not.toEqual(a);
  });

  it("keeps props inside the world and clear of path/pads", () => {
    const objects = generateScenery(MAP, 99, 20);
    for (const object of objects) {
      expect(object.x).toBeGreaterThanOrEqual(60);
      expect(object.x).toBeLessThanOrEqual(MAP.width - 60);
      expect(object.y).toBeGreaterThanOrEqual(60);
      expect(object.y).toBeLessThanOrEqual(MAP.height - 60);
      expect(distanceToPath(object, MAP.path)).toBeGreaterThanOrEqual(50);
      for (const pad of MAP.pads) {
        expect(
          Math.hypot(pad.x - object.x, pad.y - object.y),
        ).toBeGreaterThanOrEqual(44);
      }
    }
  });
});

describe("destructible scenery attacks", () => {
  it("lets nearby towers damage and clear a clicked prop", () => {
    const game = new GameState({ scenerySeed: 7 });
    const object = game.scenery[0]!;
    const pad = game.towers.pads[0]!;
    object.x = pad.x + 60;
    object.y = pad.y;
    object.hp = 1;
    expect(game.placeTower("repeater", 0)).toBe(true);

    expect(game.focusScenery(object.id).focused).toBe(true);
    game.startWave();
    for (let i = 0; i < 40 && object.alive; i++) game.tick(0.05);
    expect(object.alive).toBe(false);
    expect(game.getEffects().some((effect) => effect.kind === "death")).toBe(
      true,
    );
    expect(game.getFocusedScenery()).toBeNull();
  });

  it("switches from filler focus to an enemy target when asked", () => {
    const game = new GameState({ scenerySeed: 7 });
    const object = game.scenery[0]!;
    expect(game.focusScenery(object.id).focused).toBe(true);
    const handle = game.enemies.spawn({
      type: 0,
      x: 50,
      y: 50,
      pathDist: 0,
      speed: 10,
      hp: 20,
      armor: 0,
      reward: 1,
      scoreValue: 1,
    })!;
    expect(game.focusEnemy(handle)).toBe(true);
    expect(game.getFocusedScenery()).toBeNull();
    expect(game.getFocusedEnemy()?.index).toBe(handle.index);
  });

  it("does nothing when no tower is in range", () => {
    const game = new GameState({ scenerySeed: 7 });
    const object = game.scenery[0]!;
    object.x = 20;
    object.y = 20;
    expect(game.focusScenery(object.id).focused).toBe(true);
    const hp = object.hp;
    game.startWave();
    for (let i = 0; i < 20; i++) game.tick(0.05);
    expect(object.hp).toBe(hp);
    expect(object.alive).toBe(true);
  });
});

describe("TowerStore.addPad", () => {
  it("extends pads and tower slots for a new vacancy", () => {
    const store = new TowerStore([
      { x: 100, y: 100 },
      { x: 200, y: 100 },
    ]);
    expect(store.addPad({ x: 100, y: 100 })).toBeNull();
    const index = store.addPad({ x: 100, y: 300 });
    expect(index).toBe(2);
    expect(store.padCount).toBe(3);
    expect(store.towers).toHaveLength(3);
  });
});
