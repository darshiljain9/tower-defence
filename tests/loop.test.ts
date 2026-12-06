import { describe, expect, it } from "vitest";
import { FixedStepLoop } from "../src/game/loop";

function stepsAtRefreshRate(hz: number): number {
  const loop = new FixedStepLoop();
  let steps = 0;
  const frames = hz * 2;
  for (let i = 0; i < frames; i++) {
    steps += loop.advance(1 / hz);
  }
  return steps;
}

describe("FixedStepLoop", () => {
  it("runs 60 simulation steps per simulated second at 60 Hz input", () => {
    const loop = new FixedStepLoop();
    let steps = 0;
    for (let i = 0; i < 60; i++) {
      steps += loop.advance(1 / 60);
    }
    expect(steps).toBeGreaterThanOrEqual(59);
    expect(steps).toBeLessThanOrEqual(61);
  });

  it("is refresh-rate independent at 30/60/144 Hz", () => {
    expect(stepsAtRefreshRate(30)).toBeCloseTo(120, 0);
    expect(stepsAtRefreshRate(60)).toBeCloseTo(120, 0);
    expect(stepsAtRefreshRate(144)).toBeCloseTo(120, 0);
  });

  it("applies speed multipliers", () => {
    const loop = new FixedStepLoop();
    loop.setSpeed(2);
    let steps = 0;
    for (let i = 0; i < 60; i++) {
      steps += loop.advance(1 / 60);
    }
    expect(steps).toBeGreaterThanOrEqual(119);
    expect(steps).toBeLessThanOrEqual(121);
  });

  it("does not advance while paused", () => {
    const loop = new FixedStepLoop();
    loop.setPaused(true);
    let steps = 0;
    for (let i = 0; i < 120; i++) {
      steps += loop.advance(1 / 60);
    }
    expect(steps).toBe(0);
    expect(loop.alpha).toBe(0);
  });

  it("resets the accumulator when paused", () => {
    const loop = new FixedStepLoop();
    loop.advance(1 / 120);

    expect(loop.alpha).toBeGreaterThan(0);

    loop.setPaused(true);

    expect(loop.accumulator).toBe(0);
    expect(loop.alpha).toBe(0);
  });

  it("caps catch-up steps and drops the backlog", () => {
    const loop = new FixedStepLoop({ maxSteps: 8 });

    expect(loop.advance(10)).toBe(8);
    expect(loop.accumulator).toBe(0);
    expect(loop.advance(1 / 60)).toBe(1);
  });

  it("clamps negative and non-finite deltas", () => {
    const loop = new FixedStepLoop();

    expect(loop.advance(-1)).toBe(0);
    expect(loop.advance(Number.NaN)).toBe(0);
    expect(loop.advance(Number.POSITIVE_INFINITY)).toBe(0);
    expect(loop.accumulator).toBe(0);
  });

  it("keeps alpha in [0, 1)", () => {
    const loop = new FixedStepLoop();
    loop.advance(1 / 120);

    expect(loop.alpha).toBeGreaterThan(0);
    expect(loop.alpha).toBeLessThan(1);
  });

  it("rejects invalid speed and construction options", () => {
    expect(() => new FixedStepLoop({ step: 0 })).toThrow(
      "step must be a finite number > 0",
    );
    expect(() => new FixedStepLoop({ maxSteps: 0 })).toThrow(
      "maxSteps must be an integer >= 1",
    );

    const loop = new FixedStepLoop();

    expect(() => {
      loop.setSpeed(0);
    }).toThrow("speed must be a finite number > 0");
    expect(() => {
      loop.setSpeed(-1);
    }).toThrow("speed must be a finite number > 0");
    expect(() => {
      loop.setSpeed(Number.NaN);
    }).toThrow("speed must be a finite number > 0");
  });
});
