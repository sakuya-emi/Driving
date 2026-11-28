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

it("checks the seven tutorial topics against the physics in their teaching order", () => {
  const driving = tutorialSteps.filter(stage => stage.number > 0);
  let frame: TutorialFrame = { ...driving[0].initial(), rollback: 0, suspension: 0 };
  let last: TutorialFrame | undefined;
  let checkIndex = 0;
  let held = 0;
  function reset(index: number) {
    if (!driving[index].keepPrevious) frame = { ...driving[index].initial(), rollback: 0, suspension: 0 };
    last = undefined;
    checkIndex = 0;
    held = 0;
  }
  function drive(index: number, seconds: number, inputs: Partial<DriverInput> | ((time: number) => Partial<DriverInput>)) {
    const current = driving[index];
    for (let t = 0; t < seconds; t += FIXED_DT) {
      const check = current.checks[checkIndex];
      if (!check) return;
      const input = { ...frame.input, starter: false, ...(typeof inputs === "function" ? inputs(t) : inputs) };
      const state = step(frame.state, input);
      const distance = (frame.state.speed + state.speed) / 2 * FIXED_DT;
      frame = { state, input, distance: frame.distance + distance,
        rollback: frame.rollback + Math.max(0, -distance), suspension: frame.suspension };
      const target = frame.state.speed === 0 && input.handbrake ? Math.max(0, Math.min(1, hillSurplus(frame) / 950)) : 0;
      frame.suspension += (target - frame.suspension) * 7 * FIXED_DT;
      expect(current.failure?.(frame)).toBeUndefined();
      held = check.met(frame, last) ? held + FIXED_DT : 0;
      if (held + 1e-10 >= (check.duration ?? FIXED_DT)) {
        last = frame;
        held = 0;
        checkIndex++;
      }
    }
  }
  const complete = (i: number) => expect(checkIndex,
    `${driving[i].title}, next=${driving[i].checks[checkIndex]?.label}, speed=${frame.state.speed}, engine=${frame.state.engineMode}`)
    .toBe(driving[i].checks.length);

  reset(0);
  drive(0, .1, { brake: .5 });
  drive(0, .05, { clutch: 1 });
  drive(0, 1.2, t => ({ starter: t < .05 }));
  complete(0);

  reset(1);
  drive(1, .05, { clutch: 1 });
  drive(1, .2, { gear: 4 });
  expect(checkIndex).toBe(2);
  drive(1, .05, { gear: 2 });
  drive(1, .05, { gear: 0 });
  complete(1);

  reset(2);
  drive(2, .05, { gear: 1, clutch: 1 });
  drive(2, .6, { clutch: 0 });
  complete(2);
  expect(frame.state.engineMode).toBe("stalled");
  expect(frame.state.speed).toBe(0);

  reset(3);
  drive(3, .05, { clutch: 1, gear: 1 });
  drive(3, .05, { handbrake: 0 });
  drive(3, 4.75, t => ({ clutch: Math.max(.57, 1 - t * .65) }));
  drive(3, 1, t => ({ clutch: Math.max(0, .57 - t * 2.4) }));
  complete(3);

  reset(4);
  drive(4, .05, { clutch: 1 });
  drive(4, 1.2, { brake: .55 });
  complete(4);
  expect(frame.state.speed).toBe(0);
  expect(frame.state.engineMode).toBe("running");

  reset(5);
  drive(5, .05, { clutch: 1, gear: 1 });
  drive(5, 2.3, { throttle: .34 });
  drive(5, .05, { handbrake: 0 });
  drive(5, 2, { clutch: .55, throttle: .48 });
  drive(5, 5, t => ({ clutch: Math.max(0, .55 * (1 - t / 2)), throttle: .58 }));
  complete(5);

  reset(6);
  drive(6, 3, { throttle: 0 });
  expect(frame.state.speed * 3.6).toBeGreaterThan(13);
  drive(6, 3, { clutch: 1 });
  drive(6, .6, { gear: 2 });
  drive(6, 7, t => ({ clutch: Math.max(0, 1 - t / 1.1), throttle: .66 }));
  complete(6);

  reset(7);
  drive(7, 2.7, { throttle: .44 });
  drive(7, .05, { clutch: 1 });
  drive(7, .05, { gear: 1 });
  drive(7, 1.5, t => ({ clutch: Math.max(.49, 1 - t * .65), throttle: .62 }));
  drive(7, 5, t => ({ handbrake: 0, throttle: .69, clutch: Math.max(0, .49 - Math.max(0, t - .7) * .21) }));
  complete(7);
});
