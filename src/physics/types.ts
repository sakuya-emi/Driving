import type { parameters } from "./parameters";

export type Gear = 0 | keyof typeof parameters.drivetrain.ratios;
export type ClutchMode = "disconnected" | "slipping" | "locked";
export type EngineMode = "running" | "stalled";

export interface DriverInput {
  readonly gear: Gear;
  /** Pedal inputs are normalized to [0, 1]. A clutch value of 1 opens it. */
  readonly throttle: number;
  readonly clutch: number;
  readonly brake: number;
  readonly handbrake: number;
  /** Rise divided by horizontal run. Positive is uphill, e.g. 0.10 for 10%. */
  readonly grade: number;
  readonly starter: boolean;
}

export interface SimulationState {
  readonly tick: number;
  readonly gear: Gear;
  readonly gearRejected: boolean;
  readonly engineMode: EngineMode;
  readonly clutchMode: ClutchMode;
  readonly engineSpeed: number;
  readonly transmissionSpeed: number | null;
  readonly speed: number;
  readonly lowRpmTicks: number;
  readonly starterPressed: boolean;
  readonly clutchTorque: number;
  readonly wheelTorque: number;
  readonly slipEnergy: number;
}
