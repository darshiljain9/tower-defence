import { describe, expect, it } from "vitest";
import {
  addLocalEntry,
  loadLocalLeaderboard,
  type LeaderboardEntry,
} from "../src/leaderboard/local";
import { validateName, validateSubmission } from "../src/leaderboard/validate";

class MemoryStorage {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

function entry(
  name: string,
  score: number,
  wave = 10,
  createdAt = 1,
): LeaderboardEntry {
  return { name, score, wave, kills: 10, createdAt };
}

describe("leaderboard validation", () => {
  it("normalizes valid names", () => {
    expect(validateName("  Ada_1 ")).toBe("Ada_1");
    expect(validateName("Grace Hopper")).toBe("Grace Hopper");
  });

  it("rejects bad names", () => {
    expect(validateName("ab")).toBeNull();
    expect(validateName("a".repeat(17))).toBeNull();
    expect(validateName("bad!name")).toBeNull();
    expect(validateName(42)).toBeNull();
  });

  it("validates a score submission", () => {
    const result = validateSubmission({
      name: "Ada",
      score: 1234,
      wave: 12,
      kills: 42,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.name).toBe("Ada");
      expect(result.value.score).toBe(1234);
    }
  });

  it("rejects malformed submissions", () => {
    expect(validateSubmission(null).ok).toBe(false);
    expect(
      validateSubmission({ name: "Ada", score: -1, wave: 1, kills: 1 }).ok,
    ).toBe(false);
    expect(
      validateSubmission({ name: "Ada", score: 1.5, wave: 1, kills: 1 }).ok,
    ).toBe(false);
    expect(
      validateSubmission({ name: "Ada", score: 1, wave: 0, kills: 1 }).ok,
    ).toBe(false);
    expect(
      validateSubmission({ name: "Ada", score: 1, wave: 1, kills: -1 }).ok,
    ).toBe(false);
  });
});

describe("local leaderboard", () => {
  it("returns an empty board for missing/corrupt storage", () => {
    const storage = new MemoryStorage();
    expect(loadLocalLeaderboard(storage)).toEqual([]);
    storage.setItem("coreline.leaderboard.v1", "{");
    expect(loadLocalLeaderboard(storage)).toEqual([]);
  });

  it("sorts by score, keeps the top 10, and persists", () => {
    const storage = new MemoryStorage();
    for (let i = 1; i <= 12; i++) {
      addLocalEntry(
        storage,
        entry(`P${String(i).padStart(2, "0")}`, i * 100, 1, i),
      );
    }
    const board = loadLocalLeaderboard(storage);
    expect(board).toHaveLength(10);
    expect(board[0]!.score).toBe(1200);
    expect(board[9]!.score).toBe(300);
    expect(loadLocalLeaderboard(storage)[0]!.score).toBe(1200);
  });

  it("rejects invalid entries", () => {
    const storage = new MemoryStorage();
    expect(() => addLocalEntry(storage, entry("x", 100))).toThrow();
    expect(() => addLocalEntry(storage, entry("Ada", -1))).toThrow();
  });
});
