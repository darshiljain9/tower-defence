import type { EnemyStore } from "./enemyStore";
import { applySlow } from "./enemyMovement";
import { clamp, distanceSq } from "./math";

export interface EnemyDeath {
  index: number;
  generation: number;
  type: number;
  boss: boolean;
  canSplit: boolean;
  x: number;
  y: number;
  pathDist: number;
  reward: number;
  scoreValue: number;
}

export interface HitResult {
  index: number;
  generation: number;
  damage: number;
  killed: boolean;
  death: EnemyDeath | null;
}

export function computeDamage(
  baseDamage: number,
  armor: number,
  armorPierce = 0,
): number {
  if (!Number.isFinite(baseDamage) || baseDamage < 0) {
    throw new Error("computeDamage: baseDamage must be finite and >= 0");
  }
  if (!Number.isFinite(armor) || armor < 0) {
    throw new Error("computeDamage: armor must be finite and >= 0");
  }
  if (!Number.isFinite(armorPierce) || armorPierce < 0 || armorPierce > 1) {
    throw new Error("computeDamage: armorPierce must be in [0, 1]");
  }
  if (baseDamage === 0) return 0;
  const effectiveArmor = armor * (1 - armorPierce);
  return Math.max(1, baseDamage - effectiveArmor);
}

/**
 * Apply damage to one live enemy. On death the slot is removed immediately and
 * a death event carries reward/score/splitter metadata to the caller.
 */
export function hitEnemyRaw(
  store: EnemyStore,
  index: number,
  generation: number,
  damage: number,
): HitResult | null {
  if (!store.alive({ index, generation })) return null;
  if (!Number.isFinite(damage) || damage <= 0) return null;

  const hp = Math.max(0, store.hp[index]! - damage);
  store.hp[index] = hp;

  if (hp > 0) {
    return { index, generation, damage, killed: false, death: null };
  }

  const death: EnemyDeath = {
    index,
    generation,
    type: store.type[index]!,
    boss: store.boss[index] === 1,
    canSplit: store.canSplit[index] === 1,
    x: store.x[index]!,
    y: store.y[index]!,
    pathDist: store.pathDist[index]!,
    reward: store.reward[index]!,
    scoreValue: store.scoreValue[index]!,
  };
  store.remove(index);
  return { index, generation, damage, killed: true, death };
}

export function hitEnemy(
  store: EnemyStore,
  index: number,
  generation: number,
  baseDamage: number,
  armorPierce = 0,
): HitResult | null {
  return hitEnemyRaw(
    store,
    index,
    generation,
    computeDamage(baseDamage, store.armor[index] ?? 0, armorPierce),
  );
}

export function laserTickDamage(
  dps: number,
  dt: number,
  armor: number,
  armorPierce = 0,
): number {
  if (!Number.isFinite(dps) || dps < 0) {
    throw new Error("laserTickDamage: dps must be finite and >= 0");
  }
  if (!Number.isFinite(dt) || dt < 0) {
    throw new Error("laserTickDamage: dt must be finite and >= 0");
  }
  if (!Number.isFinite(armor) || armor < 0) {
    throw new Error("laserTickDamage: armor must be finite and >= 0");
  }
  if (!Number.isFinite(armorPierce) || armorPierce < 0 || armorPierce > 1) {
    throw new Error("laserTickDamage: armorPierce must be in [0, 1]");
  }
  const effectiveDps = Math.max(0, dps - armor * (1 - armorPierce));
  return effectiveDps * dt;
}

/**
 * Circular splash with optional 100%→50% falloff from center to edge.
 * Uses the SoA arrays directly; callers may pre-filter with the spatial hash
 * when coordinating many towers, but the store loop is exact and simple.
 */
export function splashDamage(
  store: EnemyStore,
  centerX: number,
  centerY: number,
  radius: number,
  baseDamage: number,
  armorPierce = 0,
  falloff = true,
): HitResult[] {
  if (!Number.isFinite(radius) || radius <= 0) {
    throw new Error("splashDamage: radius must be a finite number > 0");
  }
  if (!Number.isFinite(centerX) || !Number.isFinite(centerY)) {
    throw new Error("splashDamage: center must be finite");
  }
  if (!Number.isFinite(baseDamage) || baseDamage < 0) {
    throw new Error("splashDamage: baseDamage must be finite and >= 0");
  }

  const radiusSq = radius * radius;
  const results: HitResult[] = [];

  for (let i = 0; i < store.capacity; i++) {
    if (!store.active[i]) continue;
    const dSq = distanceSq(centerX, centerY, store.x[i]!, store.y[i]!);
    if (dSq > radiusSq) continue;

    const distance = Math.sqrt(dSq);
    const factor = falloff ? 1 - 0.5 * (distance / radius) : 1;
    const hit = hitEnemy(
      store,
      i,
      store.generation[i]!,
      baseDamage * factor,
      armorPierce,
    );
    if (hit) results.push(hit);
  }

  return results;
}

export function slowInRadius(
  store: EnemyStore,
  centerX: number,
  centerY: number,
  radius: number,
  factor: number,
  duration: number,
  now: number,
): number {
  if (!Number.isFinite(radius) || radius <= 0) {
    throw new Error("slowInRadius: radius must be a finite number > 0");
  }
  if (!Number.isFinite(centerX) || !Number.isFinite(centerY)) {
    throw new Error("slowInRadius: center must be finite");
  }

  const radiusSq = radius * radius;
  let affected = 0;
  for (let i = 0; i < store.capacity; i++) {
    if (!store.active[i]) continue;
    if (distanceSq(centerX, centerY, store.x[i]!, store.y[i]!) > radiusSq) {
      continue;
    }
    if (applySlow(store, i, now, factor, duration)) affected++;
  }
  return affected;
}

/** Heal one live enemy, clamped to max HP. Returns actual HP restored. */
export function healEnemy(
  store: EnemyStore,
  index: number,
  amount: number,
): number {
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error("healEnemy: amount must be finite and >= 0");
  }
  if (!store.isActive(index)) return 0;
  const missing = store.maxHp[index]! - store.hp[index]!;
  const healed = clamp(amount, 0, missing);
  store.hp[index] = store.hp[index]! + healed;
  return healed;
}

export function healInRadius(
  store: EnemyStore,
  centerX: number,
  centerY: number,
  radius: number,
  amount: number,
  excludeIndex = -1,
): number {
  if (!Number.isFinite(radius) || radius <= 0) {
    throw new Error("healInRadius: radius must be a finite number > 0");
  }
  if (!Number.isFinite(centerX) || !Number.isFinite(centerY)) {
    throw new Error("healInRadius: center must be finite");
  }

  const radiusSq = radius * radius;
  let count = 0;
  for (let i = 0; i < store.capacity; i++) {
    if (i === excludeIndex || !store.active[i]) continue;
    if (distanceSq(centerX, centerY, store.x[i]!, store.y[i]!) > radiusSq) {
      continue;
    }
    if (healEnemy(store, i, amount) > 0) count++;
  }
  return count;
}

/** Laser DPS ramps from base to max over two seconds on the same target. */
export function laserDps(
  baseDps: number,
  maxDps: number,
  rampSeconds: number,
): number {
  if (!Number.isFinite(baseDps) || baseDps < 0) {
    throw new Error("laserDps: baseDps must be finite and >= 0");
  }
  if (!Number.isFinite(maxDps) || maxDps < baseDps) {
    throw new Error("laserDps: maxDps must be finite and >= baseDps");
  }
  if (!Number.isFinite(rampSeconds) || rampSeconds < 0) {
    throw new Error("laserDps: rampSeconds must be finite and >= 0");
  }
  const t = Math.min(1, rampSeconds / 2);
  return baseDps + (maxDps - baseDps) * t;
}
