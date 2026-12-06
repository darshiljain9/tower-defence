import { LOCAL_LEADERBOARD_KEY, type StorageLike } from "../lib/storage";
import { validateName } from "./validate";

export interface LeaderboardEntry {
  name: string;
  score: number;
  wave: number;
  kills: number;
  createdAt: number;
}

const MAX_ENTRIES = 10;

function isEntry(value: unknown): value is LeaderboardEntry {
  if (typeof value !== "object" || value === null) return false;
  const e = value as Record<string, unknown>;
  return (
    validateName(e.name) !== null &&
    typeof e.score === "number" &&
    Number.isInteger(e.score) &&
    e.score >= 1 &&
    Number.isInteger(e.wave) &&
    (e.wave as number) >= 1 &&
    Number.isInteger(e.kills) &&
    (e.kills as number) >= 0 &&
    typeof e.createdAt === "number" &&
    Number.isFinite(e.createdAt)
  );
}

function sortBoard(entries: LeaderboardEntry[]): LeaderboardEntry[] {
  return entries
    .sort((a, b) => b.score - a.score || a.createdAt - b.createdAt)
    .slice(0, MAX_ENTRIES);
}

export function loadLocalLeaderboard(storage: StorageLike): LeaderboardEntry[] {
  try {
    const raw = storage.getItem(LOCAL_LEADERBOARD_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortBoard(parsed.filter(isEntry));
  } catch {
    return [];
  }
}

export function addLocalEntry(
  storage: StorageLike,
  entry: LeaderboardEntry,
): LeaderboardEntry[] {
  const name = validateName(entry.name);
  if (!name) throw new Error("addLocalEntry: invalid name");
  if (!Number.isInteger(entry.score) || entry.score < 1) {
    throw new Error("addLocalEntry: invalid score");
  }
  if (!Number.isInteger(entry.wave) || entry.wave < 1) {
    throw new Error("addLocalEntry: invalid wave");
  }
  if (!Number.isInteger(entry.kills) || entry.kills < 0) {
    throw new Error("addLocalEntry: invalid kills");
  }
  const safe: LeaderboardEntry = {
    name,
    score: entry.score,
    wave: entry.wave,
    kills: entry.kills,
    createdAt: Number.isFinite(entry.createdAt) ? entry.createdAt : Date.now(),
  };
  const board = sortBoard([...loadLocalLeaderboard(storage), safe]);
  storage.setItem(LOCAL_LEADERBOARD_KEY, JSON.stringify(board));
  return board;
}
