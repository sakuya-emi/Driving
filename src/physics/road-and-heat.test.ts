import { describe, expect, it } from "vitest";
import { FIXED_DT } from "./index";
import { clutchCoolingTime, clutchWarningHeat, nextClutchHeat } from "../lab/clutch-heat";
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
    expect(heat).toBeLessThan(clutchWarningHeat);
    const cooled = nextClutchHeat(heat, 0, elapsed);
    expect(cooled).toBeCloseTo(heat / Math.E, 8);
    expect(nextClutchHeat(clutchWarningHeat, power * 2 * FIXED_DT, FIXED_DT)).toBeGreaterThan(clutchWarningHeat);
  });
});
