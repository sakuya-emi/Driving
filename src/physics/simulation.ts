import { canShift, canStart, clutchCapacity, efficiencyFactor, engineTorque, netForce, roadLoad,
  transmissionRatio, unit, wheelTorque } from "./model";
import { FIXED_DT, parameters as p, RPM_TO_RAD_PER_SECOND } from "./parameters";
import type { DriverInput, Gear, SimulationState } from "./types";

export function initialState({ speed = 0, rpm = p.engine.idleRpm, gear = 0 }: {
  speed?: number;
  rpm?: number;
  gear?: Gear;
} = {}): SimulationState {
  if (!Number.isFinite(speed) || !Number.isFinite(rpm) || rpm < 0) {
    throw new RangeError("Initial speed must be finite and rpm must be finite and nonnegative");
  }
  return {
    tick: 0, gear, gearRejected: false, engineMode: rpm === 0 ? "stalled" : "running", clutchMode: "disconnected",
    engineSpeed: rpm * RPM_TO_RAD_PER_SECOND,
    transmissionSpeed: gear === 0 ? null : speed * transmissionRatio(gear) / p.vehicle.tireRadius, speed, lowRpmTicks: 0,
    starterPressed: false, clutchTorque: 0, wheelTorque: 0, slipEnergy: 0,
  };
}

/** Advances exactly one 1/240 second tick. Keep input sequences indexed by tick. */
export function step(state: SimulationState, input: DriverInput): SimulationState {
  const gearRejected = !canShift(state.gear, input.gear, input.clutch);
  const gear = gearRejected ? state.gear : input.gear;
  const ratio = transmissionRatio(gear);
  const { tireRadius } = p.vehicle;
  const k = ratio / tireRadius;
  const mass = p.vehicle.mass + p.drivetrain.wheelInertia / tireRadius ** 2 +
    p.drivetrain.inputInertia * k ** 2;
  const inertia = p.engine.inertia;
  const capacity = clutchCapacity(unit(input.clutch));
  const coupled = ratio !== 0 && capacity.static > 0;
  let engineSpeed = state.engineSpeed;
  let speed = state.speed;
  let engineMode = state.engineMode;
  let clutchMode = coupled && gear === state.gear ? state.clutchMode : "slipping";
  let lowRpmTicks = state.lowRpmTicks;
  let clutchTorque = 0;
  let slipEnergy = state.slipEnergy;

  if (engineMode === "stalled" && input.starter && !state.starterPressed && canStart(input)) {
    engineMode = "running";
    engineSpeed = p.engine.idleRpm * RPM_TO_RAD_PER_SECOND;
    lowRpmTicks = 0;
  }

  // Hold sampled engine torque and aerodynamic drag constant between fixed ticks.
  // The capped idle governor stabilizes the unloaded or slipping engine.
  // With a locked clutch it must not propel the vehicle at closed throttle.
  const te = engineTorque(engineSpeed, unit(input.throttle), clutchMode !== "locked");
  const { force, resistance } = roadLoad(speed, input);
  let remaining = FIXED_DT;

  while (remaining > 0) {
    const running = engineMode === "running";
    const gap = engineSpeed - k * speed;

    // The sign of the unconstrained relative acceleration also determines the
    // sign of the constraint torque. Solve the corresponding efficiency branch.
    const freeAcceleration = netForce(speed, force, resistance) / mass;
    const alpha = efficiencyFactor(te - inertia * k * freeAcceleration);
    const lockedAcceleration = netForce(speed, force + alpha * k * te, resistance) /
      (mass + alpha * inertia * k ** 2);
    const requiredTorque = te - inertia * k * lockedAcceleration;

    const canLock = running && coupled && Math.abs(requiredTorque) <= capacity.static;
    const nearSync = Math.abs(gap) <= p.clutch.syncTolerance;
    const locked = canLock && (clutchMode === "locked" || nearSync);
    clutchMode = locked ? "locked" : "slipping";

    if (locked) {
      engineSpeed = k * speed;
      clutchTorque = requiredTorque;
    } else if (coupled) {
      const direction = nearSync ? (running ? Math.sign(requiredTorque) : 0) : Math.sign(gap);
      clutchTorque = capacity.dynamic * direction;
    } else {
      clutchTorque = 0;
    }

    const drive = wheelTorque(clutchTorque, ratio) / tireRadius;
    const vehicleAcceleration = locked ? lockedAcceleration :
      netForce(speed, force + drive, resistance) / mass;
    const engineAcceleration = running ? (te - clutchTorque) / inertia : 0;

    // Resolve zero-speed events inside the tick so braking cannot change sign
    // spuriously and dynamic friction cannot carry a slip through synchronism.
    const stopTime = speed * vehicleAcceleration < 0 ? -speed / vehicleAcceleration : Infinity;
    const stallTime = running && engineAcceleration < 0 ?
      -engineSpeed / engineAcceleration : Infinity;
    const gapRate = engineAcceleration - k * vehicleAcceleration;
    const hitSync = coupled && !locked && !nearSync && gap * gapRate < 0;
    const syncTime = hitSync ? -gap / gapRate : Infinity;
    const dt = Math.min(remaining, stopTime, stallTime, syncTime);

    speed = dt === stopTime ? 0 : speed + vehicleAcceleration * dt;

    if (locked) {
      engineSpeed = k * speed;
    } else if (running) {
      engineSpeed = dt === syncTime ? k * speed : Math.max(0, engineSpeed + engineAcceleration * dt);
    }

    if (coupled && !locked) {
      const finalGap = engineSpeed - k * speed;
      slipEnergy += Math.abs(clutchTorque) * (Math.abs(gap) + Math.abs(finalGap)) * dt / 2;
    }

    if (dt === stallTime || (running && engineSpeed <= 0)) {
      engineMode = "stalled";
      clutchMode = "slipping";
      engineSpeed = 0;
    }
    remaining -= dt;
  }

  if (engineMode === "running") {
    const rpm = engineSpeed / RPM_TO_RAD_PER_SECOND;
    if (rpm >= p.engine.stallRecoverRpm) {
      lowRpmTicks = 0;
    } else if (rpm < p.engine.stallEnterRpm || lowRpmTicks > 0) {
      lowRpmTicks += 1;
    }
    if (lowRpmTicks >= Math.ceil(p.engine.stallDelay / FIXED_DT)) {
      engineMode = "stalled";
      clutchMode = "slipping";
      engineSpeed = 0;
    }
  }

  return {
    tick: state.tick + 1,
    gear,
    gearRejected,
    engineMode,
    clutchMode: coupled ? clutchMode : "disconnected",
    engineSpeed,
    transmissionSpeed: ratio === 0 ? null : k * speed,
    speed,
    lowRpmTicks,
    starterPressed: input.starter,
    clutchTorque,
    wheelTorque: wheelTorque(clutchTorque, ratio),
    slipEnergy,
  };
}
