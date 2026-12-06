export interface Rng {
  /** Float in [0, 1). */
  next(): number;
  /** Integer in [min, max). */
  int(min: number, max: number): number;
  /** Uniform choice from a non-empty array. */
  pick<T>(items: readonly T[]): T;
}

/**
 * Small deterministic PRNG (mulberry32). All gameplay randomness must come
 * from a seeded instance so waves/runs are reproducible.
 */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    next,
    int(min: number, max: number): number {
      if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
        throw new Error("Rng.int: expected finite min < max");
      }
      return Math.floor(min + next() * (max - min));
    },
    pick<T>(items: readonly T[]): T {
      if (items.length === 0) {
        throw new Error("Rng.pick: cannot pick from an empty array");
      }
      return items[Math.floor(next() * items.length)] as T;
    },
  };
}
