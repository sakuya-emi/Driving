import { describe, expect, it } from "vitest";
import { FIXED_DT, step } from "./index";
import { lessons, rpm } from "../lab/lesson-data";

describe("lesson checkpoints and demonstrations", () => {
  for (const lesson of lessons) {
    it.each([false, true])(`${lesson.title} completes its checkpoints (linked=%s)`, linked => {
      let frame = (linked ? lesson.sequence : undefined)?.() ?? lesson.seed();
      const checks = linked ? [...(lesson.prefix ?? []), ...lesson.checks] : lesson.checks;
      for (const check of checks) {
        const initial = check.prepare?.() ?? frame;
        frame = initial;
        let sustained = 0;
        for (let i = 0; i < 15 / FIXED_DT && sustained < .18; i++) {
          const input = { ...frame.input, starter: false, ...check.demo(initial, i * FIXED_DT) };
          const state = step(frame.state, input);
          frame = { state, input, distance: frame.distance + (frame.state.speed + state.speed) / 2 * FIXED_DT };
          if (check.allowStall && state.engineMode === "stalled") { sustained = .18; break; }
          sustained = check.done(frame) ? sustained + FIXED_DT : 0;
        }
        expect(sustained, `${check.title} (rpm=${Math.round(rpm(frame))}, gear=${frame.state.gear}, speed=${frame.state.speed.toFixed(1)}, engine=${frame.state.engineMode})`).toBeGreaterThanOrEqual(.18);
      }
    });
  }
});
