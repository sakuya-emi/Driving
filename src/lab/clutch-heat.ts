// Educational heat reservoir. Use the observed six-second heating interval
// as a response time and the reported 22 kJ case as the warning reference.
export const clutchCoolingTime = 6;
export const clutchWarningHeat = 22_000;

export function nextClutchHeat(heat: number, slipEnergy: number, dt: number): number {
  const loss = -Math.expm1(-dt / clutchCoolingTime);
  return heat * (1 - loss) + slipEnergy / dt * clutchCoolingTime * loss;
}
