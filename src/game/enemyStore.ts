export interface EnemyHandle {
  index: number;
  generation: number;
}

export interface EnemySpawnStats {
  type: number;
  x: number;
  y: number;
  pathDist: number;
  speed: number;
  hp: number;
  armor: number;
  reward: number;
  scoreValue: number;
  leakDamage?: number;
  slowResist?: number;
  boss?: boolean;
  canSplit?: boolean;
}

function isFiniteNonNegative(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

/**
 * Struct-of-arrays enemy storage with a free list and generation handles.
 *
 * - No per-entity objects/allocations while the game runs.
 * - A handle is valid only while its slot is active and its generation matches.
 * - Removing an enemy invalidates its handle; reusing the slot bumps generation.
 */
export class EnemyStore {
  readonly capacity: number;

  readonly type: Uint8Array;
  readonly active: Uint8Array;
  readonly generation: Uint32Array;
  readonly boss: Uint8Array;
  readonly canSplit: Uint8Array;

  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly prevX: Float32Array;
  readonly prevY: Float32Array;
  readonly pathDist: Float32Array;
  readonly prevPathDist: Float32Array;
  readonly speed: Float32Array;
  readonly hp: Float32Array;
  readonly maxHp: Float32Array;
  readonly armor: Float32Array;
  readonly reward: Float32Array;
  readonly scoreValue: Float32Array;
  readonly leakDamage: Float32Array;
  readonly slowFactor: Float32Array;
  readonly slowResist: Float32Array;
  readonly slowUntil: Float64Array;

  private readonly freeList: number[] = [];
  private activeCountValue = 0;

  constructor(capacity: number) {
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new Error("EnemyStore: capacity must be an integer >= 1");
    }
    this.capacity = capacity;
    this.type = new Uint8Array(capacity);
    this.active = new Uint8Array(capacity);
    this.generation = new Uint32Array(capacity);
    this.boss = new Uint8Array(capacity);
    this.canSplit = new Uint8Array(capacity);

    this.x = new Float32Array(capacity);
    this.y = new Float32Array(capacity);
    this.prevX = new Float32Array(capacity);
    this.prevY = new Float32Array(capacity);
    this.pathDist = new Float32Array(capacity);
    this.prevPathDist = new Float32Array(capacity);
    this.speed = new Float32Array(capacity);
    this.hp = new Float32Array(capacity);
    this.maxHp = new Float32Array(capacity);
    this.armor = new Float32Array(capacity);
    this.reward = new Float32Array(capacity);
    this.scoreValue = new Float32Array(capacity);
    this.leakDamage = new Float32Array(capacity);
    this.slowFactor = new Float32Array(capacity);
    this.slowResist = new Float32Array(capacity);
    this.slowUntil = new Float64Array(capacity);

    for (let i = capacity - 1; i >= 0; i--) this.freeList.push(i);
  }

  get activeCount(): number {
    return this.activeCountValue;
  }

  get freeCount(): number {
    return this.freeList.length;
  }

  spawn(stats: EnemySpawnStats): EnemyHandle | null {
    if (this.freeList.length === 0) return null;
    this.validateStats(stats);

    const index = this.freeList.pop()!;
    const generation = (this.generation[index]! + 1) >>> 0 || 1;
    this.generation[index] = generation;
    this.active[index] = 1;
    this.type[index] = stats.type;
    this.boss[index] = stats.boss ? 1 : 0;
    this.canSplit[index] = stats.canSplit ? 1 : 0;

    this.x[index] = stats.x;
    this.y[index] = stats.y;
    this.prevX[index] = stats.x;
    this.prevY[index] = stats.y;
    this.pathDist[index] = stats.pathDist;
    this.prevPathDist[index] = stats.pathDist;
    this.speed[index] = stats.speed;
    this.hp[index] = stats.hp;
    this.maxHp[index] = stats.hp;
    this.armor[index] = stats.armor;
    this.reward[index] = stats.reward;
    this.scoreValue[index] = stats.scoreValue;
    this.leakDamage[index] = stats.leakDamage ?? 1;
    this.slowFactor[index] = 1;
    this.slowResist[index] = stats.slowResist ?? 0;
    this.slowUntil[index] = 0;
    this.activeCountValue++;

    return { index, generation };
  }

  remove(index: number): boolean {
    if (!Number.isInteger(index) || index < 0 || index >= this.capacity) {
      return false;
    }
    if (!this.active[index]) return false;
    this.active[index] = 0;
    this.activeCountValue--;
    this.freeList.push(index);
    return true;
  }

  alive(handle: EnemyHandle): boolean {
    const { index, generation } = handle;
    if (!Number.isInteger(index) || index < 0 || index >= this.capacity) {
      return false;
    }
    return this.active[index] === 1 && this.generation[index] === generation;
  }

  isActive(index: number): boolean {
    return (
      Number.isInteger(index) &&
      index >= 0 &&
      index < this.capacity &&
      this.active[index] === 1
    );
  }

  clear(): void {
    this.active.fill(0);
    this.activeCountValue = 0;
    this.freeList.length = 0;
    for (let i = this.capacity - 1; i >= 0; i--) this.freeList.push(i);
  }

  private validateStats(stats: EnemySpawnStats): void {
    if (!Number.isInteger(stats.type) || stats.type < 0 || stats.type > 255) {
      throw new Error("EnemyStore.spawn: type must be an integer in [0, 255]");
    }
    if (!Number.isFinite(stats.x) || !Number.isFinite(stats.y)) {
      throw new Error("EnemyStore.spawn: x/y must be finite");
    }
    if (!isFiniteNonNegative(stats.pathDist)) {
      throw new Error("EnemyStore.spawn: pathDist must be finite and >= 0");
    }
    if (!isFiniteNonNegative(stats.speed)) {
      throw new Error("EnemyStore.spawn: speed must be finite and >= 0");
    }
    if (!Number.isFinite(stats.hp) || stats.hp <= 0) {
      throw new Error("EnemyStore.spawn: hp must be a finite number > 0");
    }
    if (!isFiniteNonNegative(stats.armor)) {
      throw new Error("EnemyStore.spawn: armor must be finite and >= 0");
    }
    if (!isFiniteNonNegative(stats.reward)) {
      throw new Error("EnemyStore.spawn: reward must be finite and >= 0");
    }
    if (!isFiniteNonNegative(stats.scoreValue)) {
      throw new Error("EnemyStore.spawn: scoreValue must be finite and >= 0");
    }
    if (
      stats.leakDamage !== undefined &&
      !isFiniteNonNegative(stats.leakDamage)
    ) {
      throw new Error("EnemyStore.spawn: leakDamage must be finite and >= 0");
    }
    if (stats.slowResist !== undefined) {
      if (
        !Number.isFinite(stats.slowResist) ||
        stats.slowResist < 0 ||
        stats.slowResist > 1
      ) {
        throw new Error("EnemyStore.spawn: slowResist must be in [0, 1]");
      }
    }
  }
}
