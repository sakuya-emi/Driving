export const roadLoop = 160;
export function roadPhase(distance: number) {
  return ((distance % roadLoop) + roadLoop) % roadLoop;
}

/** Repeats scenery while keeping its physical displacement in either direction. */
export function sceneryDepth(distance: number, spacing: number, index: number) {
  return spacing * (index + 1) - ((distance % spacing) + spacing) % spacing;
}
