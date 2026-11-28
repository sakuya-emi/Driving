import { describe, expect, it } from "vitest";
import { FIXED_DT, step } from "./index";
import { clutchCoolingTime, clutchWarningHeat, nextClutchHeat, nextHeatWarning } from "../lab/clutch-heat";
import { scenario } from "../lab/lesson-data";
import { roadLoop, roadPhase, sceneryDepth } from "../lab/road-position";

describe("presentation models follow the physics", () => {
  it("moves roadside objects at the signed rate and stands still at fixed distance", () => {
    const second = 10 / 3.6;
    const atRest = sceneryDepth(4, 10, 1);
    expect(atRest - sceneryDepth(4 + second, 10, 1)).toBeCloseTo(second);
    expect(sceneryDepth(4 - second, 10, 1) - atRest).toBeCloseTo(second);
    expect(sceneryDepth(4, 10, 1)).toBe(atRest);
    expect(roadPhase(-1)).toBe(roadLoop - 1);
    expect(roadPhase(3 * roadLoop + 4)).toBe(4);
  });

  it("accumulates heat in a normal slip interval and cools without adding slip work", () => {
    const elapsed = clutchCoolingTime;
    const power = 22_000 / elapsed;
    let heat = 0;
    for (let t = 0; t < elapsed; t += FIXED_DT) heat = nextClutchHeat(heat, power * FIXED_DT, FIXED_DT);
    expect(heat).toBeGreaterThan(0);
    expect(heat).toBeLessThan(power * elapsed);
    const cooled = nextClutchHeat(heat, 0, elapsed);
    expect(cooled).toBeCloseTo(heat / Math.E, 8);
    expect(nextClutchHeat(clutchWarningHeat, power * 2 * FIXED_DT, FIXED_DT)).toBeGreaterThan(clutchWarningHeat);
  });

  it("warns only during sustained hot slip and clears once the clutch cools", () => {
    const initial = scenario({ gear: 1, grade: .10 });
    const held = { ...initial.input, clutch: .61, throttle: .51 };
    let state = initial.state;
    let heat = 0;
    let time = 0;
    let warning = { elapsed: 0, active: false };
    for (; time < 35 && !warning.active; time += FIXED_DT) {
      const next = step(state, held);
      const slip = next.slipEnergy - state.slipEnergy;
      state = next;
      heat = nextClutchHeat(heat, slip, FIXED_DT);
      warning = nextHeatWarning(warning, heat, slip, FIXED_DT);
    }
    expect(time).toBeGreaterThan(clutchCoolingTime);
    expect(warning.active).toBe(true);
    expect(state.speed).toBe(0);
    expect(state.engineMode).toBe("running");
    heat = nextClutchHeat(heat, 0, clutchCoolingTime);
    expect(nextHeatWarning(warning, heat, 0, clutchCoolingTime).active).toBe(false);
  });
});
