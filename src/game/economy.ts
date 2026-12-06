export interface WaveReward {
  coins: number;
  score: number;
}

export interface MilestoneReward extends WaveReward {
  core: number;
  victoryBonus: boolean;
}

const STARTING_COINS = 300;
const STARTING_CORE = 20;
const MAX_CORE = 20;

function assertFiniteNonNegative(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`Economy: ${name} must be finite and >= 0`);
  }
}

function assertWave(wave: number): void {
  if (!Number.isInteger(wave) || wave < 1) {
    throw new Error("Economy: wave must be an integer >= 1");
  }
}

/**
 * Run economy and score. Coins are integer rewards; upgrades/placement costs
 * are deducted by the caller through `spend`.
 */
export class Economy {
  coins = STARTING_COINS;
  core = STARTING_CORE;
  score = 0;
  kills = 0;
  private victoryAwarded = false;

  canAfford(cost: number): boolean {
    assertFiniteNonNegative(cost, "cost");
    return this.coins >= cost;
  }

  spend(cost: number): boolean {
    assertFiniteNonNegative(cost, "cost");
    if (this.coins < cost) return false;
    this.coins -= cost;
    return true;
  }

  earn(coins: number): void {
    assertFiniteNonNegative(coins, "coins");
    this.coins += coins;
  }

  addScore(points: number): void {
    assertFiniteNonNegative(points, "points");
    this.score += points;
  }

  recordKill(coins: number, score: number): void {
    assertFiniteNonNegative(coins, "coins");
    assertFiniteNonNegative(score, "score");
    this.coins += coins;
    this.score += score;
    this.kills++;
  }

  killCoins(baseCoins: number, wave: number): number {
    assertFiniteNonNegative(baseCoins, "baseCoins");
    assertWave(wave);
    return Math.round(baseCoins * (1 + 0.02 * (wave - 1)));
  }

  killScore(baseScore: number, wave: number): number {
    assertFiniteNonNegative(baseScore, "baseScore");
    assertWave(wave);
    return Math.round(baseScore * (1 + 0.03 * (wave - 1)));
  }

  waveClear(wave: number): WaveReward {
    assertWave(wave);
    const reward = { coins: 40 + 8 * wave, score: 50 + 10 * wave };
    this.coins += reward.coins;
    this.score += reward.score;
    return reward;
  }

  milestone(wave: number): MilestoneReward {
    if (!Number.isInteger(wave) || wave < 10 || wave % 10 !== 0) {
      throw new Error(
        "Economy.milestone: wave must be a positive multiple of 10",
      );
    }
    const index = wave / 10;
    const coins = 100 + 50 * index;
    const score = 500 + 100 * index;
    let victoryBonus = false;
    if (wave === 50 && !this.victoryAwarded) {
      this.victoryAwarded = true;
      victoryBonus = true;
    }

    const coreBefore = this.core;
    this.core = Math.min(MAX_CORE, this.core + 1);
    this.coins += coins;
    this.score += score + (victoryBonus ? 5000 : 0);

    return {
      coins,
      score: score + (victoryBonus ? 5000 : 0),
      core: this.core - coreBefore,
      victoryBonus,
    };
  }

  /** Returns the new core value (clamped at zero). */
  damageCore(amount: number): number {
    assertFiniteNonNegative(amount, "amount");
    this.core = Math.max(0, this.core - amount);
    return this.core;
  }
}
