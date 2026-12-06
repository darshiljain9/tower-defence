import type { EnemyHandle, EnemyStore } from "./enemyStore";
import type { Path } from "./path";

/**
 * Slow status is stored as a multiplier plus a simulation-time deadline.
 * `slowFactor` is 1 when unslowed; lower is stronger.
 */
export function effectiveSpeed(
  store: EnemyStore,
  index: number,
  now: number,
): number {
  if (!Number.isFinite(now)) {
    throw new Error("effectiveSpeed: now must be finite");
  }
  if (store.slowUntil[index]! > now) {
    return store.speed[index]! * store.slowFactor[index]!;
  }
  return store.speed[index]!;
}

/**
 * Apply a slow with boss resistance. The strongest slow wins; the deadline is
 * refreshed to the latest requested deadline. Returns false for dead slots.
 */
export function applySlow(
  store: EnemyStore,
  index: number,
  now: number,
  factor: number,
  duration: number,
): boolean {
  if (!Number.isFinite(now)) {
    throw new Error("applySlow: now must be finite");
  }
  if (!Number.isFinite(factor) || factor < 0 || factor > 1) {
    throw new Error("applySlow: factor must be in [0, 1]");
  }
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error("applySlow: duration must be a finite number > 0");
  }
  if (!store.isActive(index)) return false;

  const until = now + duration;
  const resist = store.slowResist[index]!;
  const slowed = 1 - (1 - factor) * (1 - resist);
  const existingUntil = store.slowUntil[index]!;
  const expired = existingUntil <= now;

  if (expired || slowed < store.slowFactor[index]!) {
    store.slowFactor[index] = slowed;
  }
  if (expired || until > existingUntil) {
    store.slowUntil[index] = until;
  }
  return true;
}

/**
 * Advance all active enemies by path distance.
 *
 * Updates previous transforms for render interpolation, applies slow state,
 * clamps to the end, and returns handles that reached the Core/leak point. The
 * caller decides whether to damage the Core and remove them.
 */
export function stepEnemies(
  store: EnemyStore,
  path: Path,
  dt: number,
  now: number,
): EnemyHandle[] {
  if (!Number.isFinite(dt) || dt < 0) {
    throw new Error("stepEnemies: dt must be a finite number >= 0");
  }
  if (!Number.isFinite(now)) {
    throw new Error("stepEnemies: now must be finite");
  }

  const leaked: EnemyHandle[] = [];
  const length = path.length;

  for (let i = 0; i < store.capacity; i++) {
    if (!store.active[i]) continue;

    if (store.slowUntil[i]! <= now) {
      store.slowFactor[i] = 1;
    }

    store.prevX[i] = store.x[i]!;
    store.prevY[i] = store.y[i]!;
    store.prevPathDist[i] = store.pathDist[i]!;

    const speed = effectiveSpeed(store, i, now);
    let d = store.pathDist[i]! + speed * dt;
    if (d >= length) {
      d = length;
      leaked.push({ index: i, generation: store.generation[i]! });
    }
    store.pathDist[i] = d;

    const position = path.sampleAt(d);
    store.x[i] = position.x;
    store.y[i] = position.y;
  }

  return leaked;
}
