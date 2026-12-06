import type { SoundName } from "../audio/audio";
import { ENEMY_DEFS, scaleEnemy, type EnemyType } from "../data/enemies";
import { MAP, type GameMap } from "../data/map";
import {
  getTowerStats,
  isTowerType,
  upgradeCost,
  TOWER_DEFS,
  type TargetMode,
  type TowerType,
} from "../data/towers";
import { getWaveDef, type SpawnEvent } from "../data/waves";
import {
  healInRadius,
  hitEnemy,
  hitEnemyRaw,
  laserDps,
  laserTickDamage,
  slowInRadius,
  splashDamage,
  type EnemyDeath,
  type HitResult,
} from "./combat";
import { Economy } from "./economy";
import { stepEnemies } from "./enemyMovement";
import {
  EnemyStore,
  type EnemyHandle,
  type EnemySpawnStats,
} from "./enemyStore";
import { Path } from "./path";
import { generateScenery, type SceneryObject } from "./scenery";
import { SpatialHash } from "./spatialHash";
import { fireTower, rebuildEnemyHash, selectTarget } from "./targeting";
import { TowerStore, type Tower } from "./towers";
import { WaveSpawner } from "./waveSpawner";

export type Phase =
  "prep" | "combat" | "milestone" | "victory" | "defeat" | "ended";

export interface TowerSnapshot {
  id: number;
  type: TowerType;
  level: number;
  x: number;
  y: number;
  targetMode: TargetMode;
  invested: number;
  range: number;
  damage: number;
  fireRate: number;
}

export interface WavePreviewGroup {
  enemy: EnemyType;
  name: string;
  count: number;
}

export interface WavePreview {
  wave: number;
  boss: boolean;
  count: number;
  groups: WavePreviewGroup[];
}

export interface GameSnapshot {
  phase: Phase;
  wave: number;
  coins: number;
  core: number;
  score: number;
  kills: number;
  leaks: number;
  time: number;
  enemyCount: number;
  activeCap: number;
  towerCount: number;
  canStartWave: boolean;
  runStarted: boolean;
  focusedSceneryId: number | null;
  nextWaveIn: number | null;
  towers: TowerSnapshot[];
  bossHp: number | null;
  bossMaxHp: number | null;
  nextWave: WavePreview | null;
}

export interface NukeStrike {
  x: number;
  y: number;
  resolveAt: number;
  damage: number;
  radius: number;
}

export type VisualEffectKind =
  "tracer" | "shell" | "snow" | "nuke" | "impact" | "death" | "blast" | "leak";

/** Short-lived render-only feedback. Never read by simulation logic. */
export interface VisualEffect {
  kind: VisualEffectKind;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  until: number;
  radius: number;
}

export interface GameStateOptions {
  map?: GameMap;
  activeCap?: number;
  capacity?: number;
  autoStartWaves?: boolean;
  scenerySeed?: number;
}

export interface SceneryFocusResult {
  focused: boolean;
  padIndex: number | null;
}

const HEALER_ID = ENEMY_DEFS.healer.id;
const SPLITTER_TYPE: EnemyType = "splitter";
const ACTIVE_CAP = 800;
const CAPACITY = 1000;
const AUTO_START_SECONDS = 2;

/**
 * Owns one run. The framework-free simulation is driven by fixed steps from
 * `FixedStepLoop`; React only reads throttled snapshots and issues commands.
 */
export class GameState {
  readonly map: GameMap;
  readonly path: Path;
  readonly enemies: EnemyStore;
  readonly towers: TowerStore;
  readonly scenery: SceneryObject[];
  readonly hash: SpatialHash;
  readonly economy = new Economy();
  readonly activeCap: number;
  autoStartWaves: boolean;

  phase: Phase = "prep";
  wave = 1;
  time = 0;
  leaks = 0;
  victoryReached = false;
  runStarted = false;

  private spawner: WaveSpawner | null = null;
  private focusedSceneryId: number | null = null;
  private focusedEnemy: EnemyHandle | null = null;
  private prepEndsAt = 2;
  private readonly nukeStrikes: NukeStrike[] = [];
  private readonly visualEffects: VisualEffect[] = [];
  private readonly soundEvents: SoundName[] = [];

  constructor(options: GameStateOptions = {}) {
    this.map = options.map ?? MAP;
    this.path = new Path(this.map.path, 2);
    this.activeCap = options.activeCap ?? ACTIVE_CAP;
    const capacity = options.capacity ?? CAPACITY;
    if (this.activeCap > capacity) {
      throw new Error("GameState: activeCap cannot exceed enemy capacity");
    }
    this.enemies = new EnemyStore(capacity);
    this.towers = new TowerStore(this.map.pads);
    this.scenery = generateScenery(this.map, options.scenerySeed ?? 0x5eed, 26);
    this.hash = new SpatialHash(this.map.width, this.map.height, 100);
    this.autoStartWaves = options.autoStartWaves ?? true;
    this.prepEndsAt = this.autoStartWaves
      ? AUTO_START_SECONDS
      : Number.POSITIVE_INFINITY;
  }

  get canBuild(): boolean {
    return this.phase === "prep" || this.phase === "combat";
  }

  placeTower(type: TowerType, padIndex: number): boolean {
    if (!this.canBuild || !isTowerType(type)) return false;
    const cost = TOWER_DEFS[type].baseCost;
    if (!this.economy.canAfford(cost)) return false;
    const tower = this.towers.place(type, padIndex);
    if (!tower) return false;
    this.economy.spend(cost);
    return true;
  }

  upgradeTower(id: number): boolean {
    if (!this.canBuild) return false;
    const tower = this.towers.getTower(id);
    if (!tower) return false;
    const cost = upgradeCost(tower.type, tower.level);
    if (cost === null || !this.economy.canAfford(cost)) return false;
    const paid = this.towers.upgrade(id);
    if (paid === null) return false;
    this.economy.spend(paid);
    return true;
  }

  sellTower(id: number): boolean {
    if (!this.canBuild) return false;
    const refund = this.towers.sell(id);
    if (refund === null) return false;
    this.economy.earn(refund);
    return true;
  }

  setTargetMode(id: number, mode: TargetMode): boolean {
    return this.towers.setTargetMode(id, mode);
  }

  startRun(): boolean {
    if (this.phase !== "prep" || this.runStarted) return false;
    this.runStarted = true;
    this.prepEndsAt = this.autoStartWaves
      ? this.time + AUTO_START_SECONDS
      : Number.POSITIVE_INFINITY;
    return true;
  }

  startWave(): boolean {
    if (this.phase !== "prep") return false;
    this.runStarted = true;
    const spawner = new WaveSpawner(getWaveDef(this.wave));
    spawner.start();
    this.spawner = spawner;
    this.phase = "combat";
    return true;
  }

  focusScenery(id: number): SceneryFocusResult {
    const object = this.scenery.find((item) => item.id === id && item.alive);
    if (!object || (this.phase !== "prep" && this.phase !== "combat")) {
      return { focused: false, padIndex: null };
    }
    this.focusedSceneryId = id;
    this.focusedEnemy = null;
    return { focused: true, padIndex: null };
  }

  focusEnemy(handle: EnemyHandle): boolean {
    if (
      (this.phase !== "prep" && this.phase !== "combat") ||
      !this.enemies.alive(handle)
    ) {
      return false;
    }
    this.focusedSceneryId = null;
    this.focusedEnemy = handle;
    return true;
  }

  getFocusedEnemy(): EnemyHandle | null {
    if (!this.focusedEnemy) return null;
    if (!this.enemies.alive(this.focusedEnemy)) {
      this.focusedEnemy = null;
      return null;
    }
    return this.focusedEnemy;
  }

  getFocusedScenery(): SceneryObject | null {
    if (this.focusedSceneryId === null) return null;
    const object = this.scenery.find(
      (item) => item.id === this.focusedSceneryId && item.alive,
    );
    if (!object) {
      this.focusedSceneryId = null;
      return null;
    }
    return object;
  }

  setAutoStartWaves(enabled: boolean): void {
    this.autoStartWaves = enabled;
    if (this.phase === "prep") {
      this.prepEndsAt = enabled
        ? this.time + AUTO_START_SECONDS
        : Number.POSITIVE_INFINITY;
    }
  }

  continueEndless(): boolean {
    if (this.phase !== "milestone" && this.phase !== "victory") return false;
    this.phase = "prep";
    this.wave++;
    this.prepEndsAt = this.autoStartWaves
      ? this.time + AUTO_START_SECONDS
      : Number.POSITIVE_INFINITY;
    return true;
  }

  endRun(): boolean {
    if (this.phase === "defeat" || this.phase === "ended") return false;
    this.phase = "ended";
    this.spawner = null;
    return true;
  }

  tick(dt: number): void {
    if (!Number.isFinite(dt) || dt < 0) {
      throw new Error("GameState.tick: dt must be finite and >= 0");
    }
    if (this.phase === "prep") {
      if (!this.runStarted) return;
      this.time += dt;
      if (this.autoStartWaves && this.time >= this.prepEndsAt) {
        this.startWave();
      }
      return;
    }
    if (this.phase !== "combat" || !this.spawner) return;

    this.time += dt;
    this.pruneEffects();
    this.spawner.advance(
      dt,
      this.enemies.activeCount,
      this.activeCap,
      (event) => this.onSpawn(event),
    );

    const leaked = stepEnemies(this.enemies, this.path, dt, this.time);
    for (const handle of leaked) {
      if (!this.enemies.alive(handle)) continue;
      const damage = this.enemies.leakDamage[handle.index]!;
      this.addEffect({
        kind: "leak",
        x1: this.enemies.x[handle.index]!,
        y1: this.enemies.y[handle.index]!,
        x2: this.enemies.x[handle.index]!,
        y2: this.enemies.y[handle.index]!,
        radius: 18,
        until: this.time + 0.45,
      });
      this.enemies.remove(handle.index);
      this.leaks++;
      this.pushSound("leak");
      const core = this.economy.damageCore(damage);
      if (core <= 0) {
        this.phase = "defeat";
        return;
      }
    }

    this.healAllies(dt);
    rebuildEnemyHash(this.hash, this.enemies);
    this.updateTowers(dt);
    this.updateNukes();

    if (this.spawner.isComplete(this.enemies.activeCount)) {
      this.completeWave();
    }
  }

  getTelegraphs(): readonly NukeStrike[] {
    return this.nukeStrikes;
  }

  getEffects(): readonly VisualEffect[] {
    return this.visualEffects;
  }

  drainSoundEvents(): SoundName[] {
    if (this.soundEvents.length === 0) {
      return [];
    }
    return this.soundEvents.splice(0, this.soundEvents.length);
  }

  getSnapshot(): GameSnapshot {
    let bossHp: number | null = null;
    let bossMaxHp: number | null = null;
    for (let i = 0; i < this.enemies.capacity; i++) {
      if (this.enemies.active[i] && this.enemies.boss[i]) {
        bossHp = this.enemies.hp[i]!;
        bossMaxHp = this.enemies.maxHp[i]!;
        break;
      }
    }

    const towers: TowerSnapshot[] = [];
    for (const tower of this.towers.towers) {
      if (!tower) continue;
      const stats = getTowerStats(tower.type, tower.level);
      towers.push({
        id: tower.id,
        type: tower.type,
        level: tower.level,
        x: tower.x,
        y: tower.y,
        targetMode: tower.targetMode,
        invested: tower.invested,
        range: stats.range,
        damage: stats.damage,
        fireRate: stats.fireRate,
      });
    }

    return {
      phase: this.phase,
      wave: this.wave,
      coins: this.economy.coins,
      core: this.economy.core,
      score: this.economy.score,
      kills: this.economy.kills,
      leaks: this.leaks,
      time: this.time,
      enemyCount: this.enemies.activeCount,
      activeCap: this.activeCap,
      towerCount: towers.length,
      canStartWave: this.phase === "prep",
      runStarted: this.runStarted,
      focusedSceneryId: this.focusedSceneryId,
      nextWaveIn:
        this.phase === "prep" && this.runStarted && this.autoStartWaves
          ? Math.max(0, this.prepEndsAt - this.time)
          : null,
      towers,
      bossHp,
      bossMaxHp,
      nextWave: this.previewNextWave(),
    };
  }

  private previewNextWave(): GameSnapshot["nextWave"] {
    try {
      const def = getWaveDef(this.wave);
      const count = def.groups.reduce((sum, group) => sum + group.count, 0);
      return {
        wave: def.wave,
        boss: def.boss,
        count,
        groups: def.groups.map((group) => ({
          enemy: group.enemy,
          name: ENEMY_DEFS[group.enemy].name,
          count: group.count,
        })),
      };
    } catch {
      return null;
    }
  }

  private onSpawn(event: SpawnEvent): void {
    this.spawnEnemy(event.enemy, 0, false);
  }

  private spawnEnemy(
    type: EnemyType,
    pathDist: number,
    mini: boolean,
  ): EnemyHandle | null {
    if (this.enemies.activeCount >= this.activeCap) return null;
    const scaled = scaleEnemy(type, this.wave);
    const def = ENEMY_DEFS[type];
    const position = this.path.sampleAt(pathDist);

    const stats: EnemySpawnStats = {
      type: def.id,
      x: position.x,
      y: position.y,
      pathDist,
      speed: scaled.speed * (mini ? 1.1 : 1),
      hp: scaled.hp * (mini ? 0.4 : 1),
      armor: scaled.armor,
      reward: mini ? Math.max(1, Math.round(def.coins * 0.4)) : scaled.reward,
      scoreValue: mini
        ? Math.max(1, Math.round(def.score * 0.4))
        : scaled.scoreValue,
      leakDamage: scaled.leakDamage,
      slowResist: mini ? 0 : scaled.slowResist,
      boss: mini ? false : scaled.boss,
      canSplit: type === SPLITTER_TYPE && !mini,
    };
    return this.enemies.spawn(stats);
  }

  private healAllies(dt: number): void {
    if (dt <= 0) return;
    for (let i = 0; i < this.enemies.capacity; i++) {
      if (!this.enemies.active[i] || this.enemies.type[i] !== HEALER_ID)
        continue;
      healInRadius(
        this.enemies,
        this.enemies.x[i]!,
        this.enemies.y[i]!,
        70,
        8 * dt,
        i,
      );
    }
  }

  private updateTowers(dt: number): void {
    const focused = this.getFocusedScenery();
    const focusedEnemy = this.getFocusedEnemy();
    for (const tower of this.towers.towers) {
      if (!tower) continue;
      if (focused) {
        const stats = getTowerStats(tower.type, tower.level);
        if (
          Math.hypot(tower.x - focused.x, tower.y - focused.y) <= stats.range
        ) {
          if (this.fireAtScenery(tower, focused)) break;
          continue;
        }
      }
      if (tower.type === "laser") {
        this.updateLaser(tower, dt, focusedEnemy);
        continue;
      }

      const shot = fireTower(
        this.enemies,
        tower,
        this.hash,
        this.time,
        focusedEnemy,
      );
      if (!shot) continue;
      const target = shot.target;
      if (!this.enemies.alive(target)) continue;
      const tx = this.enemies.x[target.index]!;
      const ty = this.enemies.y[target.index]!;
      const stats = shot.stats;

      if (tower.type === "repeater") {
        this.pushSound("shoot");
        this.addEffect({
          kind: "tracer",
          x1: tower.x,
          y1: tower.y,
          x2: tx,
          y2: ty,
          radius: 3,
          until: this.time + 0.12,
        });
        this.addEffect({
          kind: "impact",
          x1: tx,
          y1: ty,
          x2: tx,
          y2: ty,
          radius: 7,
          until: this.time + 0.16,
        });
        const hit = hitEnemy(
          this.enemies,
          target.index,
          target.generation,
          stats.damage,
        );
        if (hit) {
          this.pushSound("hit");
        }
        if (hit?.death) this.onDeath(hit.death);
      } else if (tower.type === "cannon") {
        this.pushSound("boom");
        this.addEffect({
          kind: "shell",
          x1: tower.x,
          y1: tower.y,
          x2: tx,
          y2: ty,
          radius: 5,
          until: this.time + 0.2,
        });
        this.addEffect({
          kind: "impact",
          x1: tx,
          y1: ty,
          x2: tx,
          y2: ty,
          radius: 18,
          until: this.time + 0.24,
        });
        this.handleHits(
          splashDamage(
            this.enemies,
            tx,
            ty,
            stats.splashRadius ?? 45,
            stats.damage,
            0,
            true,
          ),
        );
      } else if (tower.type === "snow") {
        this.pushSound("slow");
        this.addEffect({
          kind: "snow",
          x1: tower.x,
          y1: tower.y,
          x2: tx,
          y2: ty,
          radius: 4,
          until: this.time + 0.2,
        });
        this.addEffect({
          kind: "impact",
          x1: tx,
          y1: ty,
          x2: tx,
          y2: ty,
          radius: 14,
          until: this.time + 0.26,
        });
        this.handleHits(
          splashDamage(
            this.enemies,
            tx,
            ty,
            stats.splashRadius ?? 45,
            stats.damage,
            0,
            true,
          ),
        );
        slowInRadius(
          this.enemies,
          tx,
          ty,
          stats.splashRadius ?? 45,
          stats.slowFactor ?? 0.65,
          stats.slowDuration ?? 1.5,
          this.time,
        );
      } else if (tower.type === "nuke") {
        this.pushSound("shoot");
        this.addEffect({
          kind: "nuke",
          x1: tower.x,
          y1: tower.y,
          x2: tx,
          y2: ty,
          radius: 7,
          until: this.time + (stats.strikeDelay ?? 0.9) + 0.1,
        });
        this.nukeStrikes.push({
          x: tx,
          y: ty,
          resolveAt: this.time + (stats.strikeDelay ?? 0.9),
          damage: stats.damage,
          radius: stats.blastRadius ?? 100,
        });
      }
    }
  }

  private fireAtScenery(tower: Tower, object: SceneryObject): boolean {
    if (this.time < tower.cooldownUntil) return false;
    const stats = getTowerStats(tower.type, tower.level);
    tower.cooldownUntil = this.time + 1 / stats.fireRate;
    object.hp = Math.max(0, object.hp - stats.damage);
    object.hitUntil = this.time + 0.2;
    const effectKind =
      tower.type === "cannon" || tower.type === "nuke"
        ? "shell"
        : tower.type === "snow"
          ? "snow"
          : "tracer";
    this.addEffect({
      kind: effectKind,
      x1: tower.x,
      y1: tower.y,
      x2: object.x,
      y2: object.y,
      radius: tower.type === "nuke" ? 7 : 4,
      until: this.time + 0.35,
    });
    this.addEffect({
      kind: "impact",
      x1: object.x,
      y1: object.y,
      x2: object.x,
      y2: object.y,
      radius: Math.min(24, object.width * 0.45),
      until: this.time + 0.26,
    });
    this.pushSound(
      tower.type === "cannon"
        ? "boom"
        : tower.type === "laser"
          ? "laser"
          : "shoot",
    );
    if (object.hp > 0) return false;

    object.alive = false;
    this.focusedSceneryId = null;
    this.addEffect({
      kind: "death",
      x1: object.x,
      y1: object.y,
      x2: object.x,
      y2: object.y,
      radius: object.width * 0.8,
      until: this.time + 0.4,
    });
    // Vacancy is intentionally random: sometimes a new build spot, sometimes
    // just cleared ground.
    if (Math.random() < 0.7) {
      this.towers.addPad({ x: object.x, y: object.y });
    }
    return true;
  }

  private updateLaser(
    tower: Tower,
    dt: number,
    preferred?: EnemyHandle | null,
  ): void {
    const stats = getTowerStats(tower.type, tower.level);
    const target = selectTarget(
      this.enemies,
      tower,
      this.hash,
      stats.range,
      preferred,
    );
    if (!target) {
      tower.laserTargetIndex = -1;
      tower.laserTargetGeneration = 0;
      tower.laserRampSeconds = 0;
      tower.targetIndex = -1;
      return;
    }

    if (
      target.index === tower.laserTargetIndex &&
      target.generation === tower.laserTargetGeneration
    ) {
      tower.laserRampSeconds += dt;
    } else {
      tower.laserTargetIndex = target.index;
      tower.laserTargetGeneration = target.generation;
      tower.laserRampSeconds = 0;
    }
    tower.targetIndex = target.index;
    tower.targetGeneration = target.generation;

    const dps = laserDps(
      stats.damage,
      stats.rampDps ?? stats.damage * 2,
      tower.laserRampSeconds,
    );
    const hit = hitEnemyRaw(
      this.enemies,
      target.index,
      target.generation,
      laserTickDamage(
        dps,
        dt,
        this.enemies.armor[target.index] ?? 0,
        stats.armorPierce ?? 0,
      ),
    );
    if (hit) {
      this.pushSound("laser");
    }
    if (hit?.death) this.onDeath(hit.death);
  }

  private updateNukes(): void {
    for (let i = this.nukeStrikes.length - 1; i >= 0; i--) {
      const strike = this.nukeStrikes[i]!;
      if (this.time < strike.resolveAt) continue;
      this.pushSound("nuke");
      this.addEffect({
        kind: "blast",
        x1: strike.x,
        y1: strike.y,
        x2: strike.x,
        y2: strike.y,
        radius: strike.radius,
        until: this.time + 0.5,
      });
      this.handleHits(
        splashDamage(
          this.enemies,
          strike.x,
          strike.y,
          strike.radius,
          strike.damage,
          0,
          false,
        ),
      );
      this.nukeStrikes.splice(i, 1);
    }
  }

  private handleHits(hits: HitResult[]): void {
    for (const hit of hits) {
      if (hit.death) this.onDeath(hit.death);
    }
  }

  private onDeath(death: EnemyDeath): void {
    this.pushSound("death");
    this.addEffect({
      kind: "death",
      x1: death.x,
      y1: death.y,
      x2: death.x,
      y2: death.y,
      radius: death.type === 5 ? 30 : death.type === 2 ? 20 : 13,
      until: this.time + 0.35,
    });
    this.economy.recordKill(
      this.economy.killCoins(death.reward, this.wave),
      this.economy.killScore(death.scoreValue, this.wave),
    );
    if (death.canSplit) {
      this.spawnEnemy(SPLITTER_TYPE, death.pathDist, true);
      this.spawnEnemy(SPLITTER_TYPE, death.pathDist, true);
    }
  }

  private pushSound(sound: SoundName): void {
    if (this.soundEvents.length >= 64) {
      this.soundEvents.shift();
    }
    this.soundEvents.push(sound);
  }

  private addEffect(effect: VisualEffect): void {
    if (this.visualEffects.length >= 260) {
      this.visualEffects.splice(0, this.visualEffects.length - 259);
    }
    this.visualEffects.push(effect);
  }

  private pruneEffects(): void {
    let write = 0;
    for (let read = 0; read < this.visualEffects.length; read++) {
      const effect = this.visualEffects[read]!;
      if (effect.until > this.time) {
        this.visualEffects[write] = effect;
        write++;
      }
    }
    this.visualEffects.length = write;
  }

  private completeWave(): void {
    this.economy.waveClear(this.wave);
    this.pushSound("waveClear");
    if (this.wave % 10 === 0) {
      this.economy.milestone(this.wave);
      if (this.wave === 50) {
        this.victoryReached = true;
        this.phase = "victory";
      } else {
        this.phase = "milestone";
      }
    } else {
      this.wave++;
      this.phase = "prep";
      this.prepEndsAt = this.autoStartWaves
        ? this.time + AUTO_START_SECONDS
        : Number.POSITIVE_INFINITY;
    }
    this.spawner = null;
  }
}
