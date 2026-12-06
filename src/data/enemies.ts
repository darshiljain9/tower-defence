export type EnemyType =
  "drone" | "runner" | "tank" | "splitter" | "healer" | "boss";

export const ENEMY_TYPES: readonly EnemyType[] = [
  "drone",
  "runner",
  "tank",
  "splitter",
  "healer",
  "boss",
];

export interface EnemyDef {
  id: number;
  type: EnemyType;
  name: string;
  hp: number;
  speed: number;
  armor: number;
  leakDamage: number;
  coins: number;
  score: number;
  boss: boolean;
}

export const ENEMY_DEFS: Record<EnemyType, EnemyDef> = {
  drone: {
    id: 0,
    type: "drone",
    name: "Drone",
    hp: 90,
    speed: 55,
    armor: 0,
    leakDamage: 1,
    coins: 8,
    score: 10,
    boss: false,
  },
  runner: {
    id: 1,
    type: "runner",
    name: "Runner",
    hp: 55,
    speed: 110,
    armor: 0,
    leakDamage: 1,
    coins: 10,
    score: 12,
    boss: false,
  },
  tank: {
    id: 2,
    type: "tank",
    name: "Tank",
    hp: 380,
    speed: 32,
    armor: 4,
    leakDamage: 2,
    coins: 24,
    score: 30,
    boss: false,
  },
  splitter: {
    id: 3,
    type: "splitter",
    name: "Splitter",
    hp: 150,
    speed: 50,
    armor: 1,
    leakDamage: 1,
    coins: 16,
    score: 20,
    boss: false,
  },
  healer: {
    id: 4,
    type: "healer",
    name: "Healer",
    hp: 130,
    speed: 48,
    armor: 0,
    leakDamage: 1,
    coins: 20,
    score: 25,
    boss: false,
  },
  boss: {
    id: 5,
    type: "boss",
    name: "Boss",
    hp: 3500,
    speed: 28,
    armor: 8,
    leakDamage: 5,
    coins: 300,
    score: 500,
    boss: true,
  },
};

export interface ScaledEnemyStats {
  hp: number;
  speed: number;
  armor: number;
  leakDamage: number;
  reward: number;
  scoreValue: number;
  slowResist: number;
  boss: boolean;
}

export function enemyDef(type: EnemyType): EnemyDef {
  return ENEMY_DEFS[type];
}

export function enemyDefById(id: number): EnemyDef {
  const def = ENEMY_TYPES[id];
  if (!def) throw new Error(`enemyDefById: unknown enemy id ${id}`);
  return ENEMY_DEFS[def];
}

export function hpScale(wave: number): number {
  return Math.pow(1.035, wave - 1);
}

/** Wave-scaled spawn stats; coin/score scaling is applied by the Economy. */
export function scaleEnemy(type: EnemyType, wave: number): ScaledEnemyStats {
  if (!Number.isInteger(wave) || wave < 1) {
    throw new Error("scaleEnemy: wave must be an integer >= 1");
  }
  const def = ENEMY_DEFS[type];
  const hp = def.hp * hpScale(wave) * (def.boss ? 1.5 : 1);
  const armor = def.armor + Math.min(12, Math.floor(wave / 20));
  const speed = def.speed * (1 + Math.min(0.4, 0.004 * (wave - 1)));
  return {
    hp,
    speed,
    armor,
    leakDamage: def.leakDamage,
    reward: def.coins,
    scoreValue: def.score,
    slowResist: def.boss ? 0.5 : 0,
    boss: def.boss,
  };
}
