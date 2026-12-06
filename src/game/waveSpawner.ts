import type { SpawnEvent, WaveDef } from "../data/waves";
import { buildSpawnQueue } from "../data/waves";

const TIME_EPSILON = 1e-9;

/**
 * One timer for the whole wave (no per-enemy timers). Spawn events are emitted
 * by elapsed wave time; if the active cap is full, the event stays pending and
 * is retried on a later tick.
 */
export class WaveSpawner {
  readonly queue: SpawnEvent[];
  private index = 0;
  private elapsedValue = 0;

  constructor(def: WaveDef) {
    this.queue = buildSpawnQueue(def);
  }

  get elapsed(): number {
    return this.elapsedValue;
  }

  get remaining(): number {
    return this.queue.length - this.index;
  }

  get finished(): boolean {
    return this.index >= this.queue.length;
  }

  start(): void {
    this.index = 0;
    this.elapsedValue = 0;
  }

  advance(
    dt: number,
    activeCount: number,
    cap: number,
    spawn: (event: SpawnEvent) => void,
  ): number {
    if (!Number.isFinite(dt) || dt < 0) {
      throw new Error("WaveSpawner.advance: dt must be finite and >= 0");
    }
    if (!Number.isFinite(activeCount) || activeCount < 0) {
      throw new Error("WaveSpawner.advance: activeCount must be >= 0");
    }
    if (!Number.isInteger(cap) || cap < 0) {
      throw new Error("WaveSpawner.advance: cap must be an integer >= 0");
    }

    this.elapsedValue += dt;
    let spawned = 0;

    while (
      this.index < this.queue.length &&
      this.queue[this.index]!.time <= this.elapsedValue + TIME_EPSILON &&
      activeCount < cap
    ) {
      spawn(this.queue[this.index]!);
      this.index++;
      activeCount++;
      spawned++;
    }
    return spawned;
  }

  isComplete(activeCount: number): boolean {
    return this.finished && activeCount === 0;
  }
}
