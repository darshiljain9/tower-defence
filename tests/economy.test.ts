import { describe, expect, it } from "vitest";
import { Economy } from "../src/game/economy";

describe("Economy", () => {
  it("starts with the documented values", () => {
    const economy = new Economy();
    expect(economy.coins).toBe(300);
    expect(economy.core).toBe(20);
    expect(economy.score).toBe(0);
    expect(economy.kills).toBe(0);
  });

  it("spends only when affordable", () => {
    const economy = new Economy();
    expect(economy.canAfford(60)).toBe(true);
    expect(economy.spend(60)).toBe(true);
    expect(economy.coins).toBe(240);
    expect(economy.spend(500)).toBe(false);
    expect(economy.coins).toBe(240);
    expect(() => economy.spend(-1)).toThrow();
  });

  it("earns coins and score", () => {
    const economy = new Economy();
    economy.earn(25);
    economy.addScore(100);
    expect(economy.coins).toBe(325);
    expect(economy.score).toBe(100);
    expect(() => economy.earn(Number.NaN)).toThrow();
    expect(() => economy.addScore(-1)).toThrow();
  });

  it("scales kill coins and score by wave", () => {
    const economy = new Economy();
    expect(economy.killCoins(10, 1)).toBe(10);
    expect(economy.killCoins(10, 51)).toBe(20);
    expect(economy.killScore(10, 1)).toBe(10);
    expect(economy.killScore(10, 51)).toBe(25);
  });

  it("applies wave-clear rewards", () => {
    const economy = new Economy();
    const reward = economy.waveClear(1);
    expect(reward.coins).toBe(48);
    expect(reward.score).toBe(60);
    expect(economy.coins).toBe(348);
    expect(economy.score).toBe(60);

    economy.waveClear(10);
    expect(economy.coins).toBe(348 + 120);
    expect(economy.score).toBe(60 + 150);
  });

  it("applies milestone coins, core, and score", () => {
    const economy = new Economy();
    economy.damageCore(5);
    const reward = economy.milestone(10);

    expect(reward.coins).toBe(150);
    expect(reward.core).toBe(1);
    expect(reward.score).toBe(600);
    expect(economy.coins).toBe(450);
    expect(economy.core).toBe(16);
    expect(economy.score).toBe(600);
  });

  it("caps core at 20", () => {
    const economy = new Economy();
    economy.milestone(10);
    expect(economy.core).toBe(20);
  });

  it("awards the wave-50 victory bonus once", () => {
    const economy = new Economy();
    const first = economy.milestone(50);
    expect(first.coins).toBe(350);
    expect(first.score).toBe(6000);
    expect(economy.score).toBe(6000);

    const second = economy.milestone(50);
    expect(second.score).toBe(1000);
    expect(economy.score).toBe(7000);
  });

  it("rejects invalid waves and non-milestone waves", () => {
    const economy = new Economy();
    expect(() => economy.waveClear(0)).toThrow();
    expect(() => economy.killCoins(1, 0)).toThrow();
    expect(() => economy.milestone(11)).toThrow();
  });

  it("damages the core without going below zero", () => {
    const economy = new Economy();
    expect(economy.damageCore(5)).toBe(15);
    expect(economy.damageCore(100)).toBe(0);
    expect(economy.core).toBe(0);
    expect(() => economy.damageCore(-1)).toThrow();
  });
});
