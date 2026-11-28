import { expect, it } from "vitest";
import { FIXED_DT, step } from "./index";
import type { DriverInput } from "./index";
import { hillSurplus } from "../lab/lesson-data";
import { dragPedal } from "../lab/pedal-travel";
import { tutorialSteps } from "../tutorial/steps";
import type { TutorialFrame } from "../tutorial/steps";

it("snaps a single gesture to both endpoints even from the bottom edge", () => {
  for (const pedal of ["clutch", "brake", "throttle"] as const) {
    expect(dragPedal(pedal, 0, 160, 194, 100, 200)).toBe(1);
    expect(dragPedal(pedal, 1, 198, 110, 100, 200)).toBe(0);
    expect(dragPedal(pedal, 1, 198, 70, 100, 200)).toBe(0);
    expect(dragPedal(pedal, 0.4, 160, 160, 100, 200)).toBe(0.4);
  }
});

it("checks a controlled stroke and return on each introductory pedal", () => {
  for (const lesson of tutorialSteps.filter(stage => stage.practice)) {
    const start = lesson.initial();
    const idle = { ...start, rollback: 0, suspension: 0 };
    const pressed = { ...idle, input: { ...idle.input, [lesson.practice!]: .75 } };
    expect(lesson.checks[0].met(idle)).toBe(false);
    expect(lesson.checks[0].met(pressed)).toBe(true);
    expect(lesson.checks[1].met(pressed)).toBe(false);
    expect(lesson.checks[1].met(idle)).toBe(true);
    expect(lesson.behind(pressed)).not.toBe(lesson.behind(idle));
  }
});

it("completes all six initial tutorial steps through physical checkpoints", () => {
  const driving = tutorialSteps.filter(stage => !stage.practice);
  let frame: TutorialFrame;
  let checkIndex = 0;
  let held = 0;
  function reset(index: number) {
    if (!driving[index].keepPrevious) frame = { ...driving[index].initial(), rollback: 0, suspension: 0 };
    checkIndex = 0;
    held = 0;
  }
  function drive(index: number, seconds: number, inputs: Partial<DriverInput> | ((time: number) => Partial<DriverInput>)) {
    const current = driving[index];
    for (let t = 0; t < seconds; t += FIXED_DT) {
      const input = { ...frame.input, starter: false, ...(typeof inputs === "function" ? inputs(t) : inputs) };
      const state = step(frame.state, input);
      const displacement = (frame.state.speed + state.speed) / 2 * FIXED_DT;
      frame = { state, input, distance: frame.distance + displacement,
        rollback: frame.rollback + Math.max(0, -displacement), suspension: frame.suspension };
      const target = frame.state.speed === 0 && input.handbrake ? Math.max(0, Math.min(1, hillSurplus(frame) / 950)) : 0;
      frame.suspension += (target - frame.suspension) * 7 * FIXED_DT;
      expect(current.failure?.(frame)).toBeUndefined();
      const check = current.checks[checkIndex];
      if (!check) return;
      held = check.met(frame) ? held + FIXED_DT : 0;
      if (held + 1e-10 >= (check.duration ?? FIXED_DT)) { held = 0; checkIndex++; }
    }
  }
  const complete = (i: number) => expect(checkIndex,
    `step ${i + 1}, rpm=${Math.round(frame.state.engineSpeed * 60 / (2 * Math.PI))}, speed=${frame.state.speed}, gear=${frame.state.gear}, heat=${frame.state.slipEnergy}, engine=${frame.state.engineMode}`)
    .toBe(driving[i].checks.length);

  reset(0);
  drive(0, 1.2, t => ({ clutch: .91, starter: t < .05 }));
  complete(0);

  reset(1);
  drive(1, .05, { clutch: 1, gear: 1 });
  drive(1, .05, { handbrake: 0 });
  drive(1, 4.75, t => ({ clutch: Math.max(.57, 1 - t * .65) }));
  drive(1, 1, t => ({ clutch: Math.max(0, .57 - t * 2.4) }));
  complete(1);

  reset(2);
  drive(2, .08, { brake: .16 });
  drive(2, 1.2, { clutch: 1, brake: .55 });
  complete(2);

  reset(3);
  drive(3, .03, { clutch: 1, gear: 1 });
  drive(3, 2.3, { throttle: .34 });
  drive(3, .03, { handbrake: 0 });
  drive(3, 2, { clutch: .55, throttle: .48 });
  drive(3, 5, t => ({ clutch: Math.max(0, .55 * (1 - t / 2)), throttle: .58 }));
  complete(3);

  reset(4);
  drive(4, .02, { throttle: 0 });
  drive(4, .08, { clutch: 1, gear: 2 });
  drive(4, 7, t => ({ clutch: Math.max(0, 1 - t / 1.1), throttle: .66 }));
  complete(4);

  reset(5);
  drive(5, .04, { clutch: 1, gear: 1 });
  drive(5, 2.7, { throttle: .44 });
  drive(5, 1.5, t => ({ clutch: Math.max(.49, 1 - t * .65), throttle: .62 }));
  drive(5, 5, t => ({ handbrake: 0, throttle: .69, clutch: Math.max(0, .49 - Math.max(0, t - .7) * .21) }));
  complete(5);
});
