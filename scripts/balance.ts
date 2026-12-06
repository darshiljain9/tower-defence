import { GameState } from "../src/game/gameState";
import { TOWER_DEFS, upgradeCost, type TowerType } from "../src/data/towers";
import type { MapPoint } from "../src/data/map";

const STEP = 0.05;
const MAX_WAVE_SECONDS = 240;
const MAX_WAVES = 60;

function pointToSegmentDistance(p: MapPoint, a: MapPoint, b: MapPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq),
  );
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function buildOrder(game: GameState): number[] {
  return game.towers.pads
    .map((pad, index) => {
      let best = Infinity;
      for (let i = 0; i < game.map.path.length - 1; i++) {
        best = Math.min(
          best,
          pointToSegmentDistance(pad, game.map.path[i]!, game.map.path[i + 1]!),
        );
      }
      return { index, distance: best };
    })
    .sort((a, b) => a.distance - b.distance)
    .map((entry) => entry.index);
}

function spendCoins(game: GameState, wave: number): void {
  const order = buildOrder(game);
  const types: TowerType[] =
    wave < 5
      ? ["repeater", "cannon"]
      : wave < 8
        ? ["repeater", "cannon", "snow"]
        : ["repeater", "cannon", "snow", "laser"];

  for (let pass = 0; pass < 6; pass++) {
    let changed = false;
    // Build breadth first; upgrades only after a reasonable pad coverage.
    for (const padIndex of order) {
      const tower = game.towers.getTowerAtPad(padIndex);
      if (tower) continue;
      const type = types[(padIndex + wave) % types.length]!;
      if (game.economy.canAfford(TOWER_DEFS[type].baseCost)) {
        if (game.placeTower(type, padIndex)) changed = true;
      }
    }
    if (game.towers.towers.filter(Boolean).length >= 10) {
      for (const tower of game.towers.towers) {
        if (!tower) continue;
        const cost = upgradeCost(tower.type, tower.level);
        if (cost !== null && game.economy.canAfford(cost)) {
          if (game.upgradeTower(tower.id)) changed = true;
        }
      }
    }
    if (!changed) break;
  }
}

function run(): void {
  const game = new GameState();
  let wave = 1;

  for (; wave <= MAX_WAVES; wave++) {
    if (game.phase === "defeat") break;
    spendCoins(game, game.wave);
    const before = game.getSnapshot();
    if (!game.startWave()) {
      if (game.phase === "milestone" || game.phase === "victory") {
        game.continueEndless();
        continue;
      }
      break;
    }

    let seconds = 0;
    while (game.phase === "combat" && seconds < MAX_WAVE_SECONDS) {
      game.tick(STEP);
      seconds += STEP;
    }

    const after = game.getSnapshot();
    console.log(
      `wave ${before.wave.toString().padStart(2)} | phase ${after.phase.padEnd(9)} | core ${after.core
        .toString()
        .padStart(2)} | coins ${Math.round(after.coins)
        .toString()
        .padStart(5)} | score ${Math.round(after.score)
        .toString()
        .padStart(8)} | towers ${after.towerCount} | ${seconds.toFixed(0)}s`,
    );

    if (game.phase === "milestone" || game.phase === "victory") {
      game.continueEndless();
    }
  }

  const final = game.getSnapshot();
  console.log(
    `\nRESULT wave=${final.wave} phase=${final.phase} core=${final.core} score=${final.score} kills=${final.kills} towers=${final.towerCount}`,
  );
}

run();
