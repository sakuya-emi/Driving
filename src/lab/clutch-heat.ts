// Educational heat reservoir with a warning for sustained high-temperature slip.
export const clutchCoolingTime = 6;
export const clutchWarningHeat = 10_000;
export const clutchWarningHold = 3;

export interface HeatWarning { elapsed: number; active: boolean }

export function nextHeatWarning(previous: HeatWarning, heat: number, slipEnergy: number, dt: number): HeatWarning {
  if (heat < clutchWarningHeat) return { elapsed: 0, active: false };
  if (previous.active) return previous;
  const elapsed = slipEnergy > 0 ? previous.elapsed + dt : 0;
  return { elapsed, active: elapsed + 1e-9 >= clutchWarningHold };
}

export function nextClutchHeat(heat: number, slipEnergy: number, dt: number): number {
  const loss = -Math.expm1(-dt / clutchCoolingTime);
  return heat * (1 - loss) + slipEnergy / dt * clutchCoolingTime * loss;
}
