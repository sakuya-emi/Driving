// The classification of every value is also recorded in docs/physics-parameters.md.
export const FIXED_DT = 1 / 240; // Required by the Phase 0 specification.
export const RPM_TO_RAD_PER_SECOND = 2 * Math.PI / 60; // Unit conversion.

export const parameters = {
  engine: {
    inertia: 0.20, // Educational assumption, kg m², including flywheel.
    idleRpm: 800, // Specification target.
    idleGain: 1.8, // Educational assumption, Nm per rad/s of underspeed.
    idleTorqueLimit: 34, // Educational assumption, Nm.
    idleThrottleFade: 0.2, // Educational assumption, normalized pedal input.
    stallEnterRpm: 500, // Specification target.
    stallRecoverRpm: 550, // Educational assumption, hysteresis band.
    stallDelay: 0.3, // Specification target, seconds.
    // Educational curve for a representative 1.5 L NA engine: [rpm, net Nm at full throttle].
    fullThrottle: [[0, 0], [500, 38], [800, 63], [1500, 97], [2500, 124],
      [3500, 140], [4500, 150], [5500, 143], [6500, 122], [7000, 0]],
    lossConstant: 9, // Educational assumption, Nm at closed throttle.
    redlineRpm: 6800, // Educational limit for powered operation.
    throttleRpmExponent: 1.7, // Educational part-throttle response.
    fullLoadAirflowGain: 0.09, // Keeps rated torque available at full throttle.
    airflowSlope: 0.018, // Educational torque taper, Nm/rpm.
    lossSlope: 0.055, // Educational assumption, Nm per rad/s.
    overrunLossAtIdle: 0.35, // Educational assumption, fraction with clutch locked and accelerator released.
    overrunFullLossRpm: 3000, // Educational assumption, restores unscaled engine braking by the top of the shift band.
  },
  clutch: {
    staticFriction: 0.34, // Educational assumption, dry clutch.
    dynamicFriction: 0.28, // Educational assumption, dry clutch.
    effectiveRadius: 0.09, // Representative passenger-car dimension, m.
    frictionFaces: 2, // Representative single-plate clutch, both faces.
    maxClampForce: 5000, // Educational assumption, N.
    bitePedal: 0.7, // Educational assumption, starts contacting below 70% depressed.
    fullClampPedal: 0.15, // Educational assumption, fully clamped at or below 15%.
    clampExponent: 2, // Educational assumption, progressive engagement.
    shiftClampLimit: 0.05, // Training interlock fraction of maximum clamp load.
    syncTolerance: 1e-8, // Numerical threshold only, rad/s.
  },
  drivetrain: {
    ratios: {1: 3.55, 2: 1.95, 3: 1.28, 4: 0.97, 5: 0.77}, // Representative ratios.
    finalDrive: 4.10, // Representative final drive ratio.
    efficiency: 0.88, // Representative value within the specification's range.
    inputInertia: 0.015, // Educational assumption, kg m² at gearbox input.
    wheelInertia: 3.6, // Educational assumption, combined kg m² at wheel speed.
  },
  vehicle: {
    mass: 1200, // Representative compact car mass, kg.
    tireRadius: 0.30, // Representative effective radius, m.
    dragArea: 0.65, // Representative Cd × A, m².
    rollingCoefficient: 0.012, // Representative rolling-resistance coefficient.
    footBrakeForce: 9000, // Educational assumption, N at full pedal.
    handBrakeForce: 2800, // Educational assumption, N at full application.
    airDensity: 1.225, // Standard sea-level density, kg/m³ (ISO 2533).
    gravity: 9.80665, // Conventional standard gravity, m/s² (BIPM SI Brochure).
  },
} as const;
