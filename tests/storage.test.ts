import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  loadBest,
  loadSettings,
  recordBest,
  saveSettings,
} from "../src/lib/storage";
import { AudioThrottle } from "../src/audio/throttle";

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

describe("settings persistence", () => {
  it("returns defaults for missing/corrupt data", () => {
    const storage = new MemoryStorage();
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
    storage.setItem("coreline.settings.v1", "{");
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
  });

  it("round-trips mute, name, and auto-pause", () => {
    const storage = new MemoryStorage();
    saveSettings(storage, {
      muted: true,
      name: "Ada",
      autoPause: false,
      autoWave: false,
    });
    expect(loadSettings(storage)).toEqual({
      muted: true,
      name: "Ada",
      autoPause: false,
      autoWave: false,
    });
  });

  it("defaults auto-pause on for older stored settings", () => {
    const storage = new MemoryStorage();
    storage.setItem(
      "coreline.settings.v1",
      JSON.stringify({ muted: true, name: "Ada" }),
    );
    expect(loadSettings(storage)).toEqual({
      muted: true,
      name: "Ada",
      autoPause: true,
      autoWave: true,
    });
  });

  it("ignores invalid fields", () => {
    const storage = new MemoryStorage();
    storage.setItem(
      "coreline.settings.v1",
      JSON.stringify({ muted: "yes", name: 42 }),
    );
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
  });
});

describe("personal best", () => {
  it("returns zeroes when absent", () => {
    const storage = new MemoryStorage();
    expect(loadBest(storage)).toEqual({ score: 0, wave: 0, kills: 0 });
  });

  it("records only a better score", () => {
    const storage = new MemoryStorage();
    expect(recordBest(storage, { score: 100, wave: 5, kills: 10 })).toEqual({
      score: 100,
      wave: 5,
      kills: 10,
    });
    expect(recordBest(storage, { score: 50, wave: 9, kills: 1 })).toEqual({
      score: 100,
      wave: 5,
      kills: 10,
    });
    expect(recordBest(storage, { score: 200, wave: 3, kills: 2 })).toEqual({
      score: 200,
      wave: 3,
      kills: 2,
    });
    expect(loadBest(storage)).toEqual({ score: 200, wave: 3, kills: 2 });
  });
});

describe("AudioThrottle", () => {
  it("allows one sound per interval per key", () => {
    const throttle = new AudioThrottle();
    expect(throttle.tryAcquire("shot", 1000, 50)).toBe(true);
    expect(throttle.tryAcquire("shot", 1020, 50)).toBe(false);
    expect(throttle.tryAcquire("shot", 1050, 50)).toBe(true);
    expect(throttle.tryAcquire("boom", 1050, 50)).toBe(true);
  });

  it("resets all keys", () => {
    const throttle = new AudioThrottle();
    throttle.tryAcquire("shot", 1000, 1000);
    expect(throttle.tryAcquire("shot", 1100, 1000)).toBe(false);
    throttle.reset();
    expect(throttle.tryAcquire("shot", 1100, 1000)).toBe(true);
  });
});
