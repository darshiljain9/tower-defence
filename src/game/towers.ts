import type { Point } from "./path";
import {
  getTowerStats,
  isTargetMode,
  isTowerType,
  MAX_TOWER_LEVEL,
  TOWER_DEFS,
  upgradeCost,
  type TargetMode,
  type TowerType,
} from "../data/towers";

export interface Tower {
  /** Stable id for this map: the pad index. */
  id: number;
  padIndex: number;
  type: TowerType;
  x: number;
  y: number;
  level: number;
  invested: number;
  targetMode: TargetMode;
  cooldownUntil: number;
  targetIndex: number;
  targetGeneration: number;
  laserTargetIndex: number;
  laserTargetGeneration: number;
  laserRampSeconds: number;
}

/**
 * One tower per fixed build pad. Towers are few enough that plain objects are
 * simpler than SoA; the hot path is targeting/combat, not tower allocation.
 *
 * Placement/upgrade costs are returned to the caller but not deducted here;
 * the economy owns coins and validates affordability.
 */
export class TowerStore {
  readonly pads: readonly Point[];
  readonly towers: (Tower | null)[];

  constructor(pads: readonly Point[]) {
    this.pads = pads.map((pad) => {
      if (!Number.isFinite(pad.x) || !Number.isFinite(pad.y)) {
        throw new Error("TowerStore: pad coordinates must be finite");
      }
      return { x: pad.x, y: pad.y };
    });
    this.towers = new Array<Tower | null>(this.pads.length).fill(null);
  }

  get padCount(): number {
    return this.pads.length;
  }

  /** Opens a new build spot (used when destructible scenery is cleared). */
  addPad(point: Point): number | null {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
    for (const pad of this.pads) {
      if (Math.hypot(pad.x - point.x, pad.y - point.y) < 48) return null;
    }
    const index = this.pads.length;
    (this.pads as Point[]).push({ x: point.x, y: point.y });
    this.towers.push(null);
    return index;
  }

  getTowerAtPad(padIndex: number): Tower | null {
    if (!this.isPad(padIndex)) return null;
    return this.towers[padIndex] ?? null;
  }

  getTower(id: number): Tower | null {
    return this.getTowerAtPad(id);
  }

  place(type: TowerType, padIndex: number): Tower | null {
    if (!isTowerType(type) || !this.isPad(padIndex)) return null;
    if (this.towers[padIndex]) return null;

    const pad = this.pads[padIndex]!;
    const tower: Tower = {
      id: padIndex,
      padIndex,
      type,
      x: pad.x,
      y: pad.y,
      level: 1,
      invested: TOWER_DEFS[type].baseCost,
      targetMode: "first",
      cooldownUntil: 0,
      targetIndex: -1,
      targetGeneration: 0,
      laserTargetIndex: -1,
      laserTargetGeneration: 0,
      laserRampSeconds: 0,
    };
    this.towers[padIndex] = tower;
    return tower;
  }

  /** Returns the cost paid, or null if the tower is missing/maxed. */
  upgrade(id: number): number | null {
    const tower = this.getTower(id);
    if (!tower || tower.level >= MAX_TOWER_LEVEL) return null;
    const cost = upgradeCost(tower.type, tower.level);
    if (cost === null) return null;
    tower.level++;
    tower.invested += cost;
    return cost;
  }

  /** Removes the tower and returns the 70% refund. */
  sell(id: number): number | null {
    const tower = this.getTower(id);
    if (!tower) return null;
    const refund = Math.floor(tower.invested * 0.7);
    this.towers[id] = null;
    return refund;
  }

  setTargetMode(id: number, mode: TargetMode): boolean {
    if (!isTargetMode(mode)) {
      throw new Error(`TowerStore.setTargetMode: invalid mode "${mode}"`);
    }
    const tower = this.getTower(id);
    if (!tower) return false;
    tower.targetMode = mode;
    return true;
  }

  /** Read-only stats helper for UI/combat. */
  statsOf(tower: Tower) {
    return getTowerStats(tower.type, tower.level);
  }

  private isPad(index: number): boolean {
    return Number.isInteger(index) && index >= 0 && index < this.pads.length;
  }
}
