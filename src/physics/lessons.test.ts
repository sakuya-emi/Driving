import { describe, expect, it } from "vitest";
import { FIXED_DT, step } from "./index";
import { lessons, rpm } from "../lab/lesson-data";
import { nextClutchHeat, nextHeatWarning } from "../lab/clutch-heat";

describe("lesson checkpoints and demonstrations", () => {
  for (const lesson of lessons) {
    it.each([false, true])(`${lesson.title} completes its checkpoints (linked=%s)`, linked => {
      let frame = (linked ? lesson.sequence : undefined)?.() ?? lesson.seed();
      const checks = linked ? [...(lesson.prefix ?? []), ...lesson.checks] : lesson.checks;
      let warning = { elapsed: 0, active: false };
      let warned = false;
      let heat = 0;
      for (const check of checks) {
        const initial = check.prepare?.() ?? frame;
        frame = initial;
        let sustained = 0;
        const required = check.hold ?? .18;
        for (let i = 0; i < 15 / FIXED_DT && sustained < required; i++) {
          const input = { ...frame.input, starter: false, ...check.demo(initial, i * FIXED_DT) };
          const state = step(frame.state, input);
          const slip = state.slipEnergy - frame.state.slipEnergy;
          heat = nextClutchHeat(heat, slip, FIXED_DT);
          warning = nextHeatWarning(warning, heat, slip, FIXED_DT);
          warned ||= warning.active;
          frame = { state, input, distance: frame.distance + (frame.state.speed + state.speed) / 2 * FIXED_DT };
          if (check.allowStall && state.engineMode === "stalled") { sustained = required; break; }
          sustained = check.done(frame) ? sustained + FIXED_DT : 0;
        }
        expect(sustained, `${check.title} (rpm=${Math.round(rpm(frame))}, gear=${frame.state.gear}, speed=${frame.state.speed.toFixed(1)}, engine=${frame.state.engineMode})`).toBeGreaterThanOrEqual(required);
      }
      if (lesson.title === "半クラッチ") {
        expect(frame.state.speed * 3.6).toBeGreaterThanOrEqual(5);
        expect(frame.distance).toBeGreaterThanOrEqual(4);
      }
      if (lesson.title === "変速") expect(frame.state.gear).toBe(3);
      if (lesson.title === "坂道発進") {
        expect(frame.distance).toBeGreaterThanOrEqual(8);
        expect(warned).toBe(false);
      }
    });
  }
});
