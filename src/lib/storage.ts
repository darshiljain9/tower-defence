export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export const LOCAL_LEADERBOARD_KEY = "coreline.leaderboard.v1";
export const SETTINGS_KEY = "coreline.settings.v1";
export const BEST_KEY = "coreline.best.v1";

export interface GameSettings {
  muted: boolean;
  name: string;
  autoPause: boolean;
  autoWave: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  muted: false,
  name: "",
  autoPause: true,
  autoWave: true,
};

export function loadSettings(storage: StorageLike): GameSettings {
  try {
    const raw = storage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) {
      return { ...DEFAULT_SETTINGS };
    }
    const record = parsed as Record<string, unknown>;
    if (typeof record.muted !== "boolean" || typeof record.name !== "string") {
      return { ...DEFAULT_SETTINGS };
    }
    return {
      muted: record.muted,
      name: record.name,
      autoPause:
        typeof record.autoPause === "boolean" ? record.autoPause : true,
      autoWave: typeof record.autoWave === "boolean" ? record.autoWave : true,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(
  storage: StorageLike,
  settings: GameSettings,
): void {
  storage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export interface PersonalBest {
  score: number;
  wave: number;
  kills: number;
}

const ZERO_BEST: PersonalBest = { score: 0, wave: 0, kills: 0 };

export function loadBest(storage: StorageLike): PersonalBest {
  try {
    const raw = storage.getItem(BEST_KEY);
    if (!raw) return { ...ZERO_BEST };
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return { ...ZERO_BEST };
    const record = parsed as Record<string, unknown>;
    const score = record.score;
    const wave = record.wave;
    const kills = record.kills;
    if (
      typeof score !== "number" ||
      !Number.isInteger(score) ||
      score < 0 ||
      typeof wave !== "number" ||
      !Number.isInteger(wave) ||
      wave < 0 ||
      typeof kills !== "number" ||
      !Number.isInteger(kills) ||
      kills < 0
    ) {
      return { ...ZERO_BEST };
    }
    return { score, wave, kills };
  } catch {
    return { ...ZERO_BEST };
  }
}

export function recordBest(
  storage: StorageLike,
  run: PersonalBest,
): PersonalBest {
  const current = loadBest(storage);
  if (run.score > current.score) {
    storage.setItem(BEST_KEY, JSON.stringify(run));
    return run;
  }
  return current;
}
