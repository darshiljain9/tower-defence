const DEFAULT_STEP_SECONDS = 1 / 60;
const DEFAULT_MAX_STEPS = 8;
const MAX_DELTA_SECONDS = 0.25;
const STEP_EPSILON = 1e-9;

export interface FixedStepLoopOptions {
  /** Simulation step size in seconds. Defaults to 1/60. */
  step?: number;
  /** Maximum catch-up steps per advance call. Defaults to 8. */
  maxSteps?: number;
}

/**
 * Fixed-timestep accumulator shared by the whole game.
 *
 * Rendering runs at the display refresh rate; simulation runs at a fixed rate
 * so game speed/balance are identical on 30/60/144 Hz displays. There is no
 * per-entity timer anywhere in the engine.
 */
export class FixedStepLoop {
  readonly step: number;
  readonly maxSteps: number;

  private accumulatorValue = 0;
  private pausedValue = false;
  private speedValue = 1;

  constructor(options: FixedStepLoopOptions = {}) {
    const step = options.step ?? DEFAULT_STEP_SECONDS;
    const maxSteps = options.maxSteps ?? DEFAULT_MAX_STEPS;

    if (!Number.isFinite(step) || step <= 0) {
      throw new Error("FixedStepLoop: step must be a finite number > 0");
    }
    if (!Number.isInteger(maxSteps) || maxSteps < 1) {
      throw new Error("FixedStepLoop: maxSteps must be an integer >= 1");
    }

    this.step = step;
    this.maxSteps = maxSteps;
  }

  get accumulator(): number {
    return this.accumulatorValue;
  }

  /** Interpolation fraction between the previous and current simulation state. */
  get alpha(): number {
    return Math.min(1, Math.max(0, this.accumulatorValue / this.step));
  }

  get paused(): boolean {
    return this.pausedValue;
  }

  get speed(): number {
    return this.speedValue;
  }

  setPaused(paused: boolean): void {
    this.pausedValue = paused;
    if (paused) {
      this.accumulatorValue = 0;
    }
  }

  setSpeed(speed: number): void {
    if (!Number.isFinite(speed) || speed <= 0) {
      throw new Error("FixedStepLoop: speed must be a finite number > 0");
    }
    this.speedValue = speed;
  }

  reset(): void {
    this.accumulatorValue = 0;
  }

  /**
   * Advance by a wall-clock delta in seconds.
   * Returns the number of fixed simulation steps that should be executed.
   */
  advance(deltaSeconds: number): number {
    if (this.pausedValue) {
      return 0;
    }

    const delta = Number.isFinite(deltaSeconds)
      ? Math.max(0, Math.min(deltaSeconds, MAX_DELTA_SECONDS))
      : 0;

    if (delta === 0) {
      return 0;
    }

    this.accumulatorValue += delta * this.speedValue;

    let steps = 0;
    while (
      this.accumulatorValue + STEP_EPSILON >= this.step &&
      steps < this.maxSteps
    ) {
      this.accumulatorValue -= this.step;
      steps++;
    }

    // If the backlog still exceeds the catch-up cap, drop it instead of
    // Spiralling (e.g. after a long stall or tab switch).
    if (steps === this.maxSteps && this.accumulatorValue >= this.step) {
      this.accumulatorValue = 0;
    }

    if (this.accumulatorValue < 0) {
      this.accumulatorValue = 0;
    }

    return steps;
  }
}
