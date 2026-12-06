import { getTowerStats, type TowerStats } from "../data/towers";
import type { EnemyHandle, EnemyStore } from "./enemyStore";
import { distanceSq } from "./math";
import type { SpatialHash } from "./spatialHash";
import type { Tower } from "./towers";

export interface Shot {
  target: EnemyHandle;
  stats: TowerStats;
  cooldownUntil: number;
}

/** Rebuild the per-tick targeting grid from active SoA positions. */
export function rebuildEnemyHash(hash: SpatialHash, store: EnemyStore): void {
  hash.clear();
  for (let i = 0; i < store.capacity; i++) {
    if (store.active[i]) {
      hash.insert(i, store.x[i]!, store.y[i]!);
    }
  }
}

/**
 * Pick one enemy inside `range` according to the tower's targeting mode.
 * Tie-break: furthest along the path, then lower entity index.
 */
export function selectTarget(
  store: EnemyStore,
  tower: Tower,
  hash: SpatialHash,
  range: number,
  preferred?: EnemyHandle | null,
): EnemyHandle | null {
  if (!Number.isFinite(range) || range <= 0) {
    throw new Error("selectTarget: range must be a finite number > 0");
  }

  const rangeSq = range * range;
  if (
    preferred &&
    store.alive(preferred) &&
    distanceSq(
      tower.x,
      tower.y,
      store.x[preferred.index]!,
      store.y[preferred.index]!,
    ) <= rangeSq
  ) {
    return preferred;
  }

  const candidates = hash.queryRect(
    tower.x - range,
    tower.y - range,
    tower.x + range,
    tower.y + range,
  );
  const mode = tower.targetMode;

  let bestIndex = -1;
  let bestScore = -Infinity;
  let bestPath = -Infinity;

  for (let i = 0; i < candidates.length; i++) {
    const index = candidates[i]!;
    if (!store.isActive(index)) continue;
    if (
      distanceSq(tower.x, tower.y, store.x[index]!, store.y[index]!) > rangeSq
    ) {
      continue;
    }

    const pathDist = store.pathDist[index]!;
    const score =
      mode === "first"
        ? pathDist
        : mode === "strongest"
          ? store.hp[index]!
          : -store.hp[index]!;

    if (
      score > bestScore ||
      (score === bestScore && pathDist > bestPath) ||
      (score === bestScore && pathDist === bestPath && index < bestIndex)
    ) {
      bestIndex = index;
      bestScore = score;
      bestPath = pathDist;
    }
  }

  if (bestIndex < 0) return null;
  return { index: bestIndex, generation: store.generation[bestIndex]! };
}

/**
 * Select a target, respect cooldown, and reserve the shot. Damage/projectile
 * creation is the combat module's job; this function only decides when/who.
 */
export function fireTower(
  store: EnemyStore,
  tower: Tower,
  hash: SpatialHash,
  now: number,
  preferred?: EnemyHandle | null,
): Shot | null {
  if (!Number.isFinite(now)) {
    throw new Error("fireTower: now must be finite");
  }
  if (now < tower.cooldownUntil) return null;

  const stats = getTowerStats(tower.type, tower.level);
  const target = selectTarget(store, tower, hash, stats.range, preferred);
  if (!target) return null;

  const cooldownUntil = now + 1 / stats.fireRate;
  tower.cooldownUntil = cooldownUntil;
  tower.targetIndex = target.index;
  tower.targetGeneration = target.generation;

  return { target, stats, cooldownUntil };
}
