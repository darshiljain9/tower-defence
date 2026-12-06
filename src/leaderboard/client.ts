import type { LeaderboardEntry } from "./local";

export interface GlobalBoardResult {
  online: boolean;
  entries: LeaderboardEntry[];
}

const TIMEOUT_MS = 3500;

export async function fetchGlobalLeaderboard(): Promise<GlobalBoardResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch("/api/leaderboard", {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) return { online: false, entries: [] };
    const data = (await response.json()) as {
      online?: boolean;
      entries?: LeaderboardEntry[];
    };
    return {
      online: data.online === true,
      entries: Array.isArray(data.entries) ? data.entries : [],
    };
  } catch {
    return { online: false, entries: [] };
  } finally {
    clearTimeout(timer);
  }
}
