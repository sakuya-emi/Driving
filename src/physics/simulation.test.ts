import { describe, expect, it } from "vitest";
import { FIXED_DT, initialState, parameters as p, RPM_TO_RAD_PER_SECOND, step } from "./index";
import type { DriverInput, Gear, SimulationState } from "./index";

const idleInput: DriverInput = {
  gear: 0, throttle: 0, clutch: 1, brake: 0, handbrake: 0, grade: 0, starter: false,
};

function run(seconds: number, input: Partial<DriverInput>, state = initialState({ gear: input.gear })) {
  const frames: SimulationState[] = [];
  const controls = { ...idleInput, ...input };
  for (let i = 0; i < Math.round(seconds / FIXED_DT); i++) {
    state = step(state, controls);
    frames.push(state);
  }
  return { state, frames };
}

function rpm(state: SimulationState) {
  return state.engineSpeed / RPM_TO_RAD_PER_SECOND;
}

function launch() {
  const controls = { gear: 1, throttle: 0.48, clutch: 0.55 } as const;
  let { state, frames } = run(1.5, controls);
  for (let tick = 1; tick <= 480; tick++) {
    state = step(state, { ...idleInput, ...controls, clutch: 0.55 * (1 - tick / 480) });
    frames.push(state);
  }
  const steady = run(0.5, { ...controls, clutch: 0 }, state);
  return { state: steady.state, frames: frames.concat(steady.frames) };
}

describe("Phase 0 driving experiments", () => {
  it("returns to and holds idle on level ground", () => {
    const { state, frames } = run(5, {}, initialState({ rpm: 1100 }));
    expect(rpm(state)).toBeCloseTo(p.engine.idleRpm, 6);
    expect(frames.every(s => s.speed === 0 && s.engineMode === "running")).toBe(true);
  });

  it("stalls after a sustained low-rpm episode on a first-gear clutch dump", () => {
    const { frames, state } = run(1, { gear: 1, clutch: 0 });
    const low = frames.findIndex(s => rpm(s) < p.engine.stallEnterRpm);
    const stall = frames.findIndex(s => s.engineMode === "stalled");
    expect(low).toBeGreaterThanOrEqual(0);
    expect((stall - low + 1) * FIXED_DT).toBeCloseTo(p.engine.stallDelay, 8);
    expect(state.engineSpeed).toBe(0);
    expect(state.clutchMode).toBe("slipping");
  });

  it("keeps the low-rpm timer through the hysteresis band and clears it on recovery", () => {
    const { frames, state } = run(0.3, {}, initialState({ rpm: 490 }));
    const inBand = frames.find(s => rpm(s) >= p.engine.stallEnterRpm && rpm(s) < p.engine.stallRecoverRpm);
    expect(inBand?.lowRpmTicks).toBeGreaterThan(0);
    expect(rpm(state)).toBeGreaterThan(p.engine.stallRecoverRpm);
    expect(state.lowRpmTicks).toBe(0);
    expect(state.engineMode).toBe("running");
  });

  it("stalls at zero rpm immediately even while the low-rpm timer is below 0.3 seconds", () => {
    const { state, frames } = run(0.2, { gear: 1, clutch: 0, brake: 1, handbrake: 1 });
    expect(frames.every(s => s.speed === 0)).toBe(true);
    expect(state.engineMode).toBe("stalled");
    expect(state.engineSpeed).toBe(0);
    expect(state.lowRpmTicks * FIXED_DT).toBeLessThan(p.engine.stallDelay);
  });

  it("requires neutral, sufficient clutch and brake together on a new starter press", () => {
    const off = initialState({ rpm: 0 });
    const request = { ...idleInput, brake: 0.5, starter: true };
    for (const input of [{ ...request, clutch: 0.89 }, { ...request, brake: 0 }, { ...request, gear: 1 as const }]) {
      const denied = step(off, input);
      expect(denied.engineMode).toBe("stalled");
      expect(step(denied, request).engineMode).toBe("stalled");
    }
    expect(step(off, { ...request, brake: 0, clutch: 0.90, handbrake: 1 }).engineMode).toBe("running");
    const restarted = step(off, request);
    expect(rpm(restarted)).toBeCloseTo(800);
    expect(restarted.engineMode).toBe("running");
  });

  it("launches with partial engagement and locks exactly once without chattering", () => {
    const { state, frames } = launch();
    expect(frames.some(s => s.speed > 0 && s.clutchMode === "slipping")).toBe(true);
    expect(frames.every(s => s.engineMode === "running")).toBe(true);
    expect(state.speed).toBeGreaterThan(2);
    expect(state.clutchMode).toBe("locked");
    expect(state.engineSpeed).toBe(state.transmissionSpeed);
    const transitions = frames.filter((s, i) => i > 0 && frames[i - 1].clutchMode !== s.clutchMode);
    expect(transitions.map(s => s.clutchMode)).toEqual(["locked"]);
    const locked = frames.filter(s => s.clutchMode === "locked");
    expect(locked.every(s => s.slipEnergy === locked[0].slipEnergy)).toBe(true);
  });

  it("breaks a synchronized lock when a brake load exceeds static capacity", () => {
    const { state } = launch();
    const input = { ...idleInput, gear: 1 as const, throttle: 0.25, clutch: 0.50 };
    const steady = step(state, input);
    expect(steady.clutchMode).toBe("locked");
    const overloaded = step(steady, { ...input, brake: 1 });
    expect(overloaded.clutchMode).toBe("slipping");
    expect(overloaded.engineSpeed).toBeGreaterThan(overloaded.transmissionSpeed ?? Infinity);
    const clamp = p.clutch.maxClampForce * ((p.clutch.bitePedal - input.clutch) /
      (p.clutch.bitePedal - p.clutch.fullClampPedal)) ** p.clutch.clampExponent;
    expect(overloaded.clutchTorque).toBeCloseTo(
      p.clutch.dynamicFriction * clamp * p.clutch.effectiveRadius * p.clutch.frictionFaces,
    );
  });

  it("holds on a 10% grade while drive builds and moves uphill after release", () => {
    const input = { grade: 0.10, gear: 1, throttle: 0.85, clutch: 0.42 } as const;
    const noDrive = run(0.5, { ...input, clutch: 1, handbrake: 1 });
    const held = run(0.35, { ...input, handbrake: 1 }, noDrive.state);
    expect([...noDrive.frames, ...held.frames].every(s => s.speed === 0)).toBe(true);
    const gravity = p.vehicle.mass * p.vehicle.gravity * Math.sin(Math.atan(input.grade));
    expect(held.state.wheelTorque / p.vehicle.tireRadius).toBeGreaterThan(gravity);
    const released = run(0.6, input, held.state);
    expect(released.frames.every(s => s.speed > 0)).toBe(true);
    expect(released.state.engineMode).toBe("running");
    expect(run(0.25, { grade: 0.10 }).state.speed).toBeLessThan(0);
  });

  it("engine-brakes more strongly in low gear and applies inverse efficiency under backdrive", () => {
    function coast(gear: Exclude<Gear, 0>) {
      const speed = 10;
      const ratio = p.drivetrain.ratios[gear] * p.drivetrain.finalDrive;
      const start = initialState({ gear, speed, rpm: speed * ratio / p.vehicle.tireRadius / RPM_TO_RAD_PER_SECOND });
      const next = step(start, { ...idleInput, gear, clutch: 0 });
      expect(next.clutchMode).toBe("locked");
      expect(next.clutchTorque).toBeLessThan(0);
      expect(next.wheelTorque).toBeCloseTo(next.clutchTorque * ratio / p.drivetrain.efficiency, 10);
      expect(next.wheelTorque).toBeLessThan(next.clutchTorque * ratio);

      const k = ratio / p.vehicle.tireRadius;
      const bareMass = p.vehicle.mass + p.drivetrain.wheelInertia / p.vehicle.tireRadius ** 2 +
        p.drivetrain.inputInertia * k ** 2;
      const lockedMass = bareMass + p.engine.inertia * k ** 2 / p.drivetrain.efficiency;
      const external = -p.vehicle.mass * p.vehicle.gravity * p.vehicle.rollingCoefficient -
        0.5 * p.vehicle.airDensity * p.vehicle.dragArea * speed ** 2;
      const engineLoss = p.engine.lossConstant + p.engine.lossSlope * k * speed;
      const expectedAcceleration = (external - k * engineLoss / p.drivetrain.efficiency) / lockedMass;
      expect((next.speed - speed) / FIXED_DT).toBeCloseTo(expectedAcceleration, 10);
      return next;
    }
    const low = coast(1);
    const high = coast(4);
    expect(low.wheelTorque).toBeLessThan(high.wheelTorque);
    expect(low.speed).toBeLessThan(high.speed);
  });

  it("accumulates nonnegative slip energy in both directions", () => {
    const { frames } = run(0.4, { gear: 1, throttle: 0.6, clutch: 0.53, handbrake: 1 });
    expect(frames[0].slipEnergy).toBeGreaterThan(0);
    expect(frames.every((s, i) => i === 0 || s.slipEnergy > frames[i - 1].slipEnergy)).toBe(true);
    const backdrive = step(initialState({ speed: 8, gear: 1 }), { ...idleInput, gear: 1, clutch: 0.5 });
    expect(backdrive.clutchTorque).toBeLessThan(0);
    expect(backdrive.slipEnergy).toBeGreaterThan(0);
  });

  it("reports disconnected, sliding and synchronized states from the drivetrain", () => {
    const gear = 1;
    const speed = 5;
    const ratio = p.drivetrain.ratios[gear] * p.drivetrain.finalDrive;
    const driving = initialState({ speed, gear });
    const open = step(driving, { ...idleInput, gear, clutch: 0.8 });
    expect(open.clutchMode).toBe("disconnected");
    expect(open.wheelTorque).toBe(0);
    const moving = step(driving, { ...idleInput, gear, clutch: 0.4 });
    expect(moving.clutchMode).toBe("slipping");
    expect(moving.engineSpeed).not.toBe(moving.transmissionSpeed);

    const rpm = speed * ratio / p.vehicle.tireRadius / RPM_TO_RAD_PER_SECOND;
    const synchronized = step(initialState({ speed, rpm, gear }), { ...idleInput, gear, clutch: 0.4 });
    expect(synchronized.clutchMode).toBe("locked");
    expect(synchronized.engineSpeed).toBe(synchronized.transmissionSpeed);
    const reopened = step(synchronized, { ...idleInput, gear, clutch: 0.8 });
    expect(reopened.clutchMode).toBe("disconnected");
  });

  it("applies proportional braking without snapping a rolling car to rest", () => {
    const rollback = initialState({ speed: -19 / 3.6 });
    const grade = 0.1;
    const update = (brake: number) => step(rollback, { ...idleInput, grade, brake });
    const coast = update(0);
    const half = update(0.5);
    const full = update(1);
    expect(full.speed).toBeLessThan(0);
    expect(half.speed).toBeGreaterThan(rollback.speed);
    expect(half.speed - coast.speed).toBeCloseTo((full.speed - coast.speed) * 0.5, 10);
    const stopped = run(2.6, { grade, brake: 0.5 }, rollback);
    expect(stopped.frames.every(frame => frame.speed <= 0)).toBe(true);
    expect(stopped.state.speed).toBe(0);
    expect(run(0.5, { grade, brake: 0.1 }).state.speed).toBeLessThan(0);
  });

  it("rejects engaged shifts between gears and permits clutch-open and neutral shifts", () => {
    const first = initialState({ gear: 1 });
    const attempt = { ...idleInput, gear: 2 as const, clutch: 0.4 };
    const rejected = step(first, attempt);
    const reference = step(first, { ...attempt, gear: 1 });
    expect(rejected).toStrictEqual({ ...reference, gearRejected: true });
    expect(step(first, { ...attempt, clutch: 0.8 }).gear).toBe(2);
    const neutral = step(first, { ...attempt, gear: 0 });
    expect(neutral.gear).toBe(0);
    expect(neutral.clutchMode).toBe("disconnected");
    expect(step(neutral, attempt).gear).toBe(0);
    expect(step(neutral, { ...attempt, clutch: 1 }).gear).toBe(2);
  });

  it("can pull a loaded gear into neutral without adding heat", () => {
    const moving = launch().state;
    const next = step(moving, { ...idleInput, gear: 0, clutch: 0, throttle: .5 });
    expect(next.gearRejected).toBe(false);
    expect(next.gear).toBe(0);
    expect(next.speed).toBeGreaterThan(0);
    expect(next.slipEnergy).toBe(moving.slipEnergy);
  });

  it("does not sustain locked idle creep when the accelerator is released", () => {
    const speed = 1.7;
    const ratio = p.drivetrain.ratios[1] * p.drivetrain.finalDrive;
    const initial = initialState({ gear: 1, speed, rpm: speed * ratio /
      p.vehicle.tireRadius / RPM_TO_RAD_PER_SECOND });
    const { state, frames } = run(3, { gear: 1, clutch: 0 }, initial);
    expect(frames[0].clutchMode).toBe("locked");
    expect(state.speed).toBeLessThan(speed - 0.5);
  });

  it("stalls within three seconds when braking to rest in locked first gear", () => {
    const speed = 1.7;
    const ratio = p.drivetrain.ratios[1] * p.drivetrain.finalDrive;
    const initial = initialState({ gear: 1, speed, rpm: speed * ratio /
      p.vehicle.tireRadius / RPM_TO_RAD_PER_SECOND });
    const { state, frames } = run(3, { gear: 1, clutch: 0, brake: 0.12 }, initial);
    expect(frames[0].clutchMode).toBe("locked");
    const stalled = frames.findIndex(s => s.engineMode === "stalled");
    expect(stalled).toBeGreaterThanOrEqual(0);
    expect((stalled + 1) * FIXED_DT).toBeLessThan(3);
    expect(state.speed).toBe(0);
  });

  it("limits free revs deterministically near the redline and responds progressively to throttle", () => {
    const wide = run(20, { throttle: 1 });
    expect(rpm(wide.state)).toBeGreaterThan(6600);
    expect(rpm(wide.state)).toBeLessThanOrEqual(p.engine.redlineRpm);
    expect(wide.state).toStrictEqual(run(20, { throttle: 1 }).state);
    expect(rpm(run(20, { throttle: .37 }).state)).toBeLessThan(rpm(run(20, { throttle: .49 }).state));
  });

  it("balances moderate throttle against clutch reaction torque while held on a slope", () => {
    const { state } = run(20, { gear: 1, clutch: .61, throttle: .51, handbrake: 1, grade: .10 });
    expect(state.speed).toBe(0);
    expect(state.clutchMode).toBe("slipping");
    expect(rpm(state)).toBeGreaterThan(800);
    expect(rpm(state)).toBeLessThan(2500);
    expect(rpm(state)).toBeLessThan(rpm(run(20, { throttle: .51 }).state));
  });

  it("respects the first-gear redline and dissipates only a few kJ in a normal launch", () => {
    const launched = launch().state;
    expect(launched.slipEnergy).toBeGreaterThan(1000);
    expect(launched.slipEnergy).toBeLessThan(10000);
    const full = run(35, { gear: 1, throttle: 1, clutch: 0 }, launched);
    const speedLimit = p.engine.redlineRpm * RPM_TO_RAD_PER_SECOND * p.vehicle.tireRadius /
      (p.drivetrain.ratios[1] * p.drivetrain.finalDrive);
    expect(Math.max(...full.frames.map(s => s.speed))).toBeLessThanOrEqual(speedLimit);
    const coast = run(2, { gear: 1, throttle: .01, clutch: 0 }, full.state);
    expect(coast.state.speed).toBeLessThan(full.state.speed);
  });

  it("rejects every loaded neutral engagement without motion, stall or extra clutch heat", () => {
    for (const speed of [0, 8]) {
      for (const throttle of [0, .49]) {
        const neutral = run(4, { throttle }, initialState({ speed })).state;
        for (const gear of [1, 2, 3, 4, 5] as const) {
          const input = { ...idleInput, throttle, clutch: 0 };
          const coast = step(neutral, input);
          const rejected = step(neutral, { ...input, gear });
          expect(rejected).toStrictEqual({ ...coast, gearRejected: true });
          expect(rejected.slipEnergy).toBe(neutral.slipEnergy);
          expect(rejected.engineMode).toBe("running");
          expect(step(neutral, { ...input, gear, clutch: 1 }).gear).toBe(gear);
        }
      }
    }
  });

  it("replays identical tick inputs with an exactly equal full state", () => {
    const inputs: DriverInput[] = Array.from({ length: 1800 }, (_, tick) => ({
      ...idleInput,
      gear: tick < 260 ? 1 : tick < 280 ? 0 : tick < 1400 ? 1 : 2,
      clutch: tick < 260 ? 0 : tick < 450 ? 1 : Math.max(0, 0.55 - (tick - 450) / 1000),
      starter: tick === 265,
      throttle: tick > 290 && tick < 1250 ? 0.53 : 0,
      grade: tick > 600 ? 0.03 : 0,
      brake: tick > 1600 ? 0.6 : 0,
    }));
    const replay = () => inputs.reduce(step, initialState());
    expect(replay()).toStrictEqual(replay());
  });
});
