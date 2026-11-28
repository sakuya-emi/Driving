import { parameters as p, RPM_TO_RAD_PER_SECOND } from "./parameters";
import type { DriverInput, Gear } from "./types";

export function unit(value: number): number {
  if (!Number.isFinite(value)) throw new RangeError("Pedal input must be finite");
  return Math.max(0, Math.min(1, value));
}

export function engineTorque(speed: number, throttle: number, idleAssist = true): number {
  const rpm = speed / RPM_TO_RAD_PER_SECOND;
  const curve = p.engine.fullThrottle;
  let fullTorque: number = curve[curve.length - 1][1];
  for (let i = 1; i < curve.length; i++) {
    const [upperRpm, upperTorque] = curve[i];
    if (rpm <= upperRpm) {
      const [lowerRpm, lowerTorque] = curve[i - 1];
      const fraction = Math.max(0, (rpm - lowerRpm) / (upperRpm - lowerRpm));
      fullTorque = lowerTorque + fraction * (upperTorque - lowerTorque);
      break;
    }
  }
  const rawLoss = p.engine.lossConstant + p.engine.lossSlope * speed;
  const lowSpeedWeight = 1 - unit((rpm - p.engine.idleRpm) / (p.engine.overrunFullLossRpm - p.engine.idleRpm));
  const liftOffWeight = 1 - unit(throttle / p.engine.idleThrottleFade);
  const loss = idleAssist ? rawLoss : rawLoss *
    (1 - (1 - p.engine.overrunLossAtIdle) * lowSpeedWeight * liftOffWeight);
  const idleSpeed = p.engine.idleRpm * RPM_TO_RAD_PER_SECOND;
  const idleCorrection = (loss + p.engine.idleGain * (idleSpeed - speed)) *
    liftOffWeight;
  const idle = idleAssist ? Math.min(p.engine.idleTorqueLimit, Math.max(0, idleCorrection)) : 0;
  // At partial throttle the available air charge tapers sooner with rpm.
  // The curve still limits output at low rpm and at full load.
  const noLoadRpm = p.engine.idleRpm +
    (p.engine.redlineRpm - p.engine.idleRpm) * throttle ** p.engine.throttleRpmExponent;
  const combustionNet = throttle * fullTorque - (1 - throttle) * loss;
  const airflowLimit = (p.engine.airflowSlope + p.engine.fullLoadAirflowGain * throttle ** 5) * (noLoadRpm - rpm);
  return (throttle === 0 ? -loss : Math.min(combustionNet, airflowLimit)) + idle;
}

export function clutchClampFraction(pedal: number) {
  const travel = (p.clutch.bitePedal - pedal) /
    (p.clutch.bitePedal - p.clutch.fullClampPedal);
  return unit(travel) ** p.clutch.clampExponent;
}

export function clutchCapacity(pedal: number) {
  const clampForce = p.clutch.maxClampForce * clutchClampFraction(pedal);
  const normalMoment = clampForce * p.clutch.effectiveRadius * p.clutch.frictionFaces;
  return {
    dynamic: p.clutch.dynamicFriction * normalMoment,
    static: p.clutch.staticFriction * normalMoment,
  };
}

export function canShift(current: Gear, requested: Gear, clutch: number): boolean {
  return current === requested || requested === 0 ||
    clutchClampFraction(unit(clutch)) < p.clutch.shiftClampLimit;
}

export const startClutchMinimum = 0.90;

export function startConditions(input: Pick<DriverInput, "gear" | "clutch" | "brake" | "handbrake">) {
  return {
    neutral: input.gear === 0,
    clutch: input.clutch >= startClutchMinimum,
    stoppedByBrake: input.brake > 0 || input.handbrake > 0,
  };
}

export function canStart(input: Parameters<typeof startConditions>[0]): boolean {
  const checks = startConditions(input);
  return checks.neutral && checks.clutch && checks.stoppedByBrake;
}

export function transmissionRatio(gear: Gear): number {
  return gear === 0 ? 0 : p.drivetrain.ratios[gear] * p.drivetrain.finalDrive;
}

export function efficiencyFactor(torque: number): number {
  return torque < 0 ? 1 / p.drivetrain.efficiency : p.drivetrain.efficiency;
}

export function wheelTorque(clutchTorque: number, ratio: number): number {
  return clutchTorque * ratio * efficiencyFactor(clutchTorque);
}

export function roadLoad(speed: number, input: DriverInput) {
  if (!Number.isFinite(input.grade)) throw new RangeError("Grade must be finite");
  const angle = Math.atan(input.grade);
  const weight = p.vehicle.mass * p.vehicle.gravity;
  const drag = 0.5 * p.vehicle.airDensity * p.vehicle.dragArea * speed * Math.abs(speed);
  const footBrake = p.vehicle.footBrakeForce * unit(input.brake);
  const parkingBrake = p.vehicle.handBrakeForce * unit(input.handbrake);
  return {
    force: -weight * Math.sin(angle) - drag,
    resistance: weight * Math.cos(angle) * p.vehicle.rollingCoefficient +
      footBrake + parkingBrake,
  };
}

/** Coulomb resistance opposes motion or balances the applied force at rest. */
export function netForce(speed: number, force: number, resistance: number): number {
  if (speed !== 0) return force - Math.sign(speed) * resistance;
  return Math.sign(force) * Math.max(0, Math.abs(force) - resistance);
}
