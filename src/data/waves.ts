import type { EnemyType } from "./enemies";

export interface WaveGroup {
  enemy: EnemyType;
  count: number;
  interval: number;
  delay: number;
}

export interface WaveDef {
  wave: number;
  groups: WaveGroup[];
  boss: boolean;
}

export interface SpawnEvent {
  time: number;
  enemy: EnemyType;
}

/** Waves 1–10 introduce one mechanic at a time. Wave 11+ is generated. */
export const HAND_AUTHORED_WAVES: readonly WaveDef[] = [
  {
    wave: 1,
    boss: false,
    groups: [{ enemy: "drone", count: 6, interval: 0.8, delay: 0 }],
  },
  {
    wave: 2,
    boss: false,
    groups: [{ enemy: "drone", count: 10, interval: 0.7, delay: 0 }],
  },
  {
    wave: 3,
    boss: false,
    groups: [
      { enemy: "drone", count: 8, interval: 0.7, delay: 0 },
      { enemy: "runner", count: 6, interval: 0.6, delay: 2 },
    ],
  },
  {
    wave: 4,
    boss: false,
    groups: [
      { enemy: "drone", count: 6, interval: 0.7, delay: 0 },
      { enemy: "tank", count: 4, interval: 1.2, delay: 2 },
    ],
  },
  {
    wave: 5,
    boss: false,
    groups: [
      { enemy: "runner", count: 8, interval: 0.5, delay: 0 },
      { enemy: "tank", count: 5, interval: 1.1, delay: 3 },
    ],
  },
  {
    wave: 6,
    boss: false,
    groups: [
      { enemy: "drone", count: 8, interval: 0.6, delay: 0 },
      { enemy: "splitter", count: 6, interval: 1, delay: 2 },
    ],
  },
  {
    wave: 7,
    boss: false,
    groups: [
      { enemy: "runner", count: 8, interval: 0.5, delay: 0 },
      { enemy: "splitter", count: 6, interval: 0.9, delay: 2 },
      { enemy: "tank", count: 4, interval: 1.2, delay: 4 },
    ],
  },
  {
    wave: 8,
    boss: false,
    groups: [
      { enemy: "drone", count: 6, interval: 0.6, delay: 0 },
      { enemy: "healer", count: 4, interval: 1.2, delay: 2 },
      { enemy: "tank", count: 6, interval: 1, delay: 4 },
    ],
  },
  {
    wave: 9,
    boss: false,
    groups: [
      { enemy: "runner", count: 10, interval: 0.4, delay: 0 },
      { enemy: "splitter", count: 8, interval: 0.8, delay: 2 },
      { enemy: "healer", count: 3, interval: 1.5, delay: 5 },
      { enemy: "tank", count: 5, interval: 1, delay: 6 },
    ],
  },
  {
    wave: 10,
    boss: true,
    groups: [
      { enemy: "boss", count: 1, interval: 1, delay: 0 },
      { enemy: "drone", count: 8, interval: 0.6, delay: 1 },
      { enemy: "tank", count: 4, interval: 1.2, delay: 3 },
      { enemy: "healer", count: 2, interval: 2, delay: 5 },
    ],
  },
];

export function buildSpawnQueue(def: WaveDef): SpawnEvent[] {
  const events: SpawnEvent[] = [];
  for (const group of def.groups) {
    if (!Number.isInteger(group.count) || group.count < 1) {
      throw new Error("buildSpawnQueue: group count must be an integer >= 1");
    }
    if (!Number.isFinite(group.interval) || group.interval <= 0) {
      throw new Error("buildSpawnQueue: group interval must be > 0");
    }
    if (!Number.isFinite(group.delay) || group.delay < 0) {
      throw new Error("buildSpawnQueue: group delay must be >= 0");
    }
    for (let i = 0; i < group.count; i++) {
      events.push({
        time: group.delay + i * group.interval,
        enemy: group.enemy,
      });
    }
  }
  events.sort((a, b) => a.time - b.time);
  return events;
}

const INTERVALS: Record<EnemyType, number> = {
  drone: 0.5,
  runner: 0.35,
  tank: 1,
  splitter: 0.7,
  healer: 1.4,
  boss: 1,
};

/**
 * Deterministic endless template. Counts grow with the wave budget while
 * respecting a hard cap; bosses appear every 10th wave. No RNG: every player
 * sees the same composition for a given wave.
 */
export function generateEndlessWave(wave: number): WaveDef {
  if (!Number.isInteger(wave) || wave < 11) {
    throw new Error("generateEndlessWave: wave must be an integer >= 11");
  }

  const boss = wave % 10 === 0;
  const budget = Math.min(320, 12 + wave * 2);
  const template = wave % 5;
  const groups: WaveGroup[] = [];

  const push = (enemy: EnemyType, count: number, delay: number): void => {
    if (count < 1) return;
    groups.push({
      enemy,
      count,
      interval: INTERVALS[enemy],
      delay,
    });
  };

  if (boss) push("boss", 1, 0);

  if (template === 0) {
    // Healer escort.
    const healers = Math.max(2, Math.floor(budget * 0.08));
    const tanks = Math.max(2, Math.floor(budget * 0.16));
    push("healer", healers, boss ? 1.5 : 0);
    push("tank", tanks, boss ? 2.5 : 1);
    push("drone", Math.max(1, budget - healers - tanks), boss ? 4 : 2.5);
  } else if (template === 1) {
    // Swarm.
    const runners = Math.max(2, Math.floor(budget * 0.5));
    push("runner", runners, boss ? 1.5 : 0);
    push("drone", Math.max(1, budget - runners), boss ? 2.5 : 1.5);
  } else if (template === 2) {
    // Armored column.
    const tanks = Math.max(2, Math.floor(budget * 0.25));
    const runners = Math.max(2, Math.floor(budget * 0.3));
    push("tank", tanks, boss ? 1.5 : 0);
    push("runner", runners, boss ? 2.5 : 1.5);
    push("drone", Math.max(1, budget - tanks - runners), boss ? 3.5 : 2.5);
  } else if (template === 3) {
    // Splitter pressure.
    const splitters = Math.max(2, Math.floor(budget * 0.3));
    push("splitter", splitters, boss ? 1.5 : 0);
    push("drone", Math.max(1, budget - splitters), boss ? 3 : 1.5);
  } else {
    // Mixed.
    const tanks = Math.max(1, Math.floor(budget * 0.15));
    const splitters = Math.max(1, Math.floor(budget * 0.15));
    const runners = Math.max(1, Math.floor(budget * 0.25));
    push("tank", tanks, boss ? 1.5 : 0);
    push("runner", runners, boss ? 2.5 : 1);
    push("splitter", splitters, boss ? 3.5 : 2);
    push(
      "drone",
      Math.max(1, budget - tanks - splitters - runners),
      boss ? 4.5 : 3,
    );
  }

  return { wave, groups, boss };
}

/** Hand-authored waves 1–10; wave 11+ uses the deterministic endless template. */
export function getWaveDef(wave: number): WaveDef {
  if (!Number.isInteger(wave) || wave < 1) {
    throw new Error("getWaveDef: wave must be an integer >= 1");
  }
  const def = HAND_AUTHORED_WAVES[wave - 1];
  return def ?? generateEndlessWave(wave);
}
