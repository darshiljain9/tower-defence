import { describe, expect, it } from "vitest";
import { GameState } from "../src/game/gameState";

describe("GameState initialization and commands", () => {
  it("starts in prep at wave 1 with the documented economy", () => {
    const game = new GameState();
    const snapshot = game.getSnapshot();

    expect(snapshot.phase).toBe("prep");
    expect(snapshot.wave).toBe(1);
    expect(snapshot.coins).toBe(300);
    expect(snapshot.core).toBe(20);
    expect(snapshot.score).toBe(0);
    expect(snapshot.canStartWave).toBe(true);
    expect(snapshot.towerCount).toBe(0);
  });

  it("places, upgrades, and sells towers through the economy", () => {
    const game = new GameState();
    expect(game.placeTower("repeater", 0)).toBe(true);
    expect(game.getSnapshot().coins).toBe(240);
    expect(game.getSnapshot().towerCount).toBe(1);
    expect(game.placeTower("repeater", 0)).toBe(false);

    expect(game.upgradeTower(0)).toBe(true);
    expect(game.getSnapshot().coins).toBe(192);

    expect(game.sellTower(0)).toBe(true);
    expect(game.getSnapshot().coins).toBe(192 + 75);
    expect(game.getSnapshot().towerCount).toBe(0);
  });

  it("rejects unaffordable placement and upgrades", () => {
    const game = new GameState();
    expect(game.placeTower("nuke", 0)).toBe(true);
    expect(game.getSnapshot().coins).toBe(0);
    expect(game.placeTower("repeater", 1)).toBe(false);
    expect(game.upgradeTower(0)).toBe(false);
  });

  it("changes targeting mode", () => {
    const game = new GameState();
    game.placeTower("repeater", 0);
    expect(game.setTargetMode(0, "strongest")).toBe(true);
    expect(game.getSnapshot().towers[0]!.targetMode).toBe("strongest");
    expect(game.setTargetMode(99, "first")).toBe(false);
  });

  it("waits for Start game, then auto-starts after a two-second notice", () => {
    const game = new GameState();
    expect(game.getSnapshot().runStarted).toBe(false);
    expect(game.getSnapshot().nextWaveIn).toBeNull();
    game.tick(10);
    expect(game.phase).toBe("prep");

    expect(game.startRun()).toBe(true);
    expect(game.getSnapshot().nextWaveIn).toBeCloseTo(2);
    expect(game.getSnapshot().nextWave?.groups.length).toBeGreaterThan(0);

    game.tick(1.8);
    expect(game.phase).toBe("prep");
    game.tick(0.3);
    expect(game.phase).toBe("combat");
  });

  it("can disable auto-start and start manually", () => {
    const game = new GameState({ autoStartWaves: false });
    game.tick(10);
    expect(game.phase).toBe("prep");
    expect(game.getSnapshot().nextWaveIn).toBeNull();
    expect(game.startWave()).toBe(true);
    expect(game.phase).toBe("combat");
  });

  it("starts a wave, spawns enemies, and exposes a snapshot", () => {
    const game = new GameState();
    expect(game.startWave()).toBe(true);
    expect(game.getSnapshot().phase).toBe("combat");
    expect(game.startWave()).toBe(false);

    game.tick(0.1);
    const snapshot = game.getSnapshot();
    expect(snapshot.enemyCount).toBe(1);
    expect(snapshot.canStartWave).toBe(false);
  });

  it("builds and upgrades only during prep/combat", () => {
    const game = new GameState();
    game.phase = "milestone";
    expect(game.placeTower("repeater", 0)).toBe(false);
    game.phase = "defeat";
    expect(game.placeTower("repeater", 0)).toBe(false);
  });
});

describe("GameState combat and wave flow", () => {
  it("kills some wave-1 drones, rewards score, and completes after leaks", () => {
    const game = new GameState();
    expect(game.placeTower("repeater", 0)).toBe(true);
    expect(game.placeTower("repeater", 1)).toBe(true);
    game.upgradeTower(0);
    game.upgradeTower(1);
    game.startWave();

    for (let i = 0; i < 900 && game.phase === "combat"; i++) {
      game.tick(0.1);
    }

    const snapshot = game.getSnapshot();
    expect(snapshot.kills).toBeGreaterThan(0);
    expect(snapshot.leaks).toBeGreaterThan(0);
    expect(snapshot.score).toBeGreaterThan(0);
    expect(snapshot.phase).toBe("prep");
    expect(snapshot.wave).toBe(2);
    expect(snapshot.enemyCount).toBe(0);
  });

  it("leaks reduce core and clear the wave", () => {
    const game = new GameState();
    game.startWave();

    for (let i = 0; i < 900 && game.phase === "combat"; i++) {
      game.tick(0.1);
    }

    const snapshot = game.getSnapshot();
    expect(snapshot.leaks).toBe(6);
    expect(snapshot.core).toBe(14);
    expect(snapshot.phase).toBe("prep");
    expect(snapshot.wave).toBe(2);
  });

  it("enters defeat when the core reaches zero", () => {
    const game = new GameState();
    game.economy.core = 1;
    game.startWave();

    for (let i = 0; i < 900 && game.phase === "combat"; i++) game.tick(0.1);

    const snapshot = game.getSnapshot();
    expect(snapshot.core).toBe(0);
    expect(snapshot.phase).toBe("defeat");
    expect(game.startWave()).toBe(false);
  });

  it("emits per-event sound cues for combat", () => {
    const game = new GameState();
    game.placeTower("repeater", 0);
    game.startWave();
    const sounds: string[] = [];
    for (let i = 0; i < 240; i++) {
      game.tick(0.05);
      sounds.push(...game.drainSoundEvents());
    }
    expect(sounds).toContain("shoot");
    expect(sounds).toContain("hit");
  });

  it("emits visible shot/impact effects when towers fire", () => {
    const game = new GameState();
    game.placeTower("repeater", 0);
    game.startWave();

    let sawShot = false;
    for (let i = 0; i < 240 && !sawShot; i++) {
      game.tick(0.05);
      sawShot = game
        .getEffects()
        .some((effect) => effect.kind === "tracer" || effect.kind === "impact");
    }
    expect(sawShot).toBe(true);

    for (let i = 0; i < 80; i++) game.tick(0.05);
    expect(game.getEffects().some((effect) => effect.kind === "tracer")).toBe(
      false,
    );
  });

  it("can end a run for score submission", () => {
    const game = new GameState();
    game.phase = "victory";
    expect(game.endRun()).toBe(true);
    expect(game.phase).toBe("ended");
    expect(game.startWave()).toBe(false);
    expect(game.endRun()).toBe(false);
  });

  it("flags milestones and wave-50 victory", () => {
    const game = new GameState();
    game.wave = 10;
    game.phase = "combat";
    (game as unknown as { completeWave(): void }).completeWave();
    expect(game.phase).toBe("milestone");
    expect(game.getSnapshot().core).toBe(20);

    game.wave = 50;
    game.phase = "combat";
    (game as unknown as { completeWave(): void }).completeWave();
    expect(game.phase).toBe("victory");
    expect(game.victoryReached).toBe(true);
    expect(game.getSnapshot().score).toBeGreaterThan(5000);
  });

  it("spawns splitter children and heals allies", () => {
    const game = new GameState();
    const spawn = (type: "splitter" | "healer" | "drone") =>
      (
        game as unknown as {
          spawnEnemy(
            type: "splitter" | "healer" | "drone",
            pathDist: number,
            mini: boolean,
          ): { index: number; generation: number } | null;
        }
      ).spawnEnemy(type, 0, false)!;

    const splitter = spawn("splitter");
    (
      game as unknown as {
        onDeath(death: {
          index: number;
          generation: number;
          type: number;
          boss: boolean;
          canSplit: boolean;
          x: number;
          y: number;
          pathDist: number;
          reward: number;
          scoreValue: number;
        }): void;
      }
    ).onDeath({
      index: splitter.index,
      generation: splitter.generation,
      type: 3,
      boss: false,
      canSplit: true,
      x: 0,
      y: 0,
      pathDist: 0,
      reward: 16,
      scoreValue: 20,
    });
    expect(game.enemies.activeCount).toBe(3);

    game.enemies.clear();
    const healer = spawn("healer");
    const ally = spawn("drone");
    game.enemies.hp[ally.index] = 10;
    (game as unknown as { healAllies(dt: number): void }).healAllies(1);
    expect(game.enemies.hp[ally.index]).toBe(18);
    expect(healer.index).not.toBe(ally.index);
  });

  it("continues from milestone/victory overlays", () => {
    const game = new GameState();
    game.phase = "milestone";
    game.wave = 10;
    expect(game.continueEndless()).toBe(true);
    expect(game.getSnapshot().phase).toBe("prep");
    expect(game.getSnapshot().wave).toBe(11);

    game.phase = "victory";
    game.wave = 50;
    expect(game.continueEndless()).toBe(true);
    expect(game.getSnapshot().phase).toBe("prep");
    expect(game.getSnapshot().wave).toBe(51);
  });

  it("emits and drains combat and waveClear sound events", () => {
    const game = new GameState();
    expect(game.placeTower("repeater", 0)).toBe(true);
    expect(game.startWave()).toBe(true);

    const seen = new Set<string>();
    for (let i = 0; i < 900; i++) {
      game.tick(0.1);
      for (const sound of game.drainSoundEvents()) {
        seen.add(sound);
      }
    }

    expect(seen.has("shoot")).toBe(true);
    expect(seen.has("hit")).toBe(true);
    expect(seen.has("waveClear")).toBe(true);
    expect(game.drainSoundEvents()).toEqual([]);
  });
});
