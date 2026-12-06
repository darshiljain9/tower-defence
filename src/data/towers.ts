export const MAX_TOWER_LEVEL = 5;

export type TowerType = "repeater" | "cannon" | "snow" | "laser" | "nuke";
export type TargetMode = "first" | "strongest" | "weakest";

export const TOWER_TYPES: readonly TowerType[] = [
  "repeater",
  "cannon",
  "snow",
  "laser",
  "nuke",
];

export const TARGET_MODES: readonly TargetMode[] = [
  "first",
  "strongest",
  "weakest",
];

export interface TowerStats {
  range: number;
  fireRate: number;
  damage: number;
  splashRadius?: number;
  slowFactor?: number;
  slowDuration?: number;
  armorPierce?: number;
  rampDps?: number;
  reload?: number;
  blastRadius?: number;
  strikeDelay?: number;
}

export interface TowerDef {
  type: TowerType;
  name: string;
  role: string;
  baseCost: number;
  base: TowerStats;
}

export const TOWER_DEFS: Record<TowerType, TowerDef> = {
  repeater: {
    type: "repeater",
    name: "Repeater",
    role: "Fast single-target DPS",
    baseCost: 60,
    base: { range: 140, fireRate: 5, damage: 4 },
  },
  cannon: {
    type: "cannon",
    name: "Cannon",
    role: "Splash / pack clear",
    baseCost: 120,
    base: { range: 190, fireRate: 0.7, damage: 30, splashRadius: 45 },
  },
  snow: {
    type: "snow",
    name: "Snow Gun",
    role: "Slow support",
    baseCost: 90,
    base: {
      range: 160,
      fireRate: 2,
      damage: 3,
      splashRadius: 45,
      slowFactor: 0.65,
      slowDuration: 1.5,
    },
  },
  laser: {
    type: "laser",
    name: "Laser",
    role: "Ramping armor-piercing beam",
    baseCost: 150,
    base: {
      range: 190,
      fireRate: 1,
      damage: 16,
      armorPierce: 0.4,
      rampDps: 32,
    },
  },
  nuke: {
    type: "nuke",
    name: "Nuke",
    role: "Rare mega-AoE",
    baseCost: 300,
    base: {
      range: 260,
      fireRate: 1 / 16,
      damage: 220,
      blastRadius: 100,
      reload: 16,
      strikeDelay: 0.9,
    },
  },
};

const DAMAGE_MULT = [1, 1.35, 1.75, 2.2, 2.7] as const;
const RATE_MULT = [1, 1.08, 1.16, 1.24, 1.32] as const;
const RANGE_MULT = [1, 1.05, 1.1, 1.15, 1.2] as const;
const UPGRADE_COST_MULT = [0.8, 1.3, 2, 3] as const;
const SNOW_SLOW = [0.35, 0.4, 0.45, 0.5, 0.55] as const;
const SNOW_DURATION = [1.5, 1.75, 2, 2.25, 2.5] as const;
const LASER_PIERCE = [0.4, 0.45, 0.5, 0.55, 0.6] as const;
const NUKE_RELOAD = [16, 14.5, 13, 11.5, 10] as const;
const NUKE_RADIUS = [100, 105, 110, 115, 120] as const;

export function isTowerType(value: string): value is TowerType {
  return (TOWER_TYPES as readonly string[]).includes(value);
}

export function isTargetMode(value: string): value is TargetMode {
  return (TARGET_MODES as readonly string[]).includes(value);
}

export function upgradeCost(
  type: TowerType,
  currentLevel: number,
): number | null {
  if (currentLevel >= MAX_TOWER_LEVEL) return null;
  if (!Number.isInteger(currentLevel) || currentLevel < 1) {
    throw new Error("upgradeCost: currentLevel must be an integer in [1, 5]");
  }
  return Math.round(
    TOWER_DEFS[type].baseCost * UPGRADE_COST_MULT[currentLevel - 1]!,
  );
}

export function getTowerStats(type: TowerType, level: number): TowerStats {
  if (!Number.isInteger(level) || level < 1 || level > MAX_TOWER_LEVEL) {
    throw new Error("getTowerStats: level must be an integer in [1, 5]");
  }
  const def = TOWER_DEFS[type];
  const i = level - 1;
  const stats: TowerStats = {
    ...def.base,
    range: def.base.range * RANGE_MULT[i]!,
    damage: def.base.damage * DAMAGE_MULT[i]!,
    fireRate: def.base.fireRate * RATE_MULT[i]!,
  };

  if (type === "snow") {
    stats.slowFactor = 1 - SNOW_SLOW[i]!;
    stats.slowDuration = SNOW_DURATION[i]!;
  } else if (type === "laser") {
    stats.armorPierce = LASER_PIERCE[i]!;
    stats.rampDps = stats.damage * 2;
  } else if (type === "nuke") {
    stats.reload = NUKE_RELOAD[i]!;
    stats.fireRate = 1 / NUKE_RELOAD[i]!;
    stats.blastRadius = NUKE_RADIUS[i]!;
  }

  return stats;
}
