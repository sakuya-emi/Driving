import { parameters } from "../physics";

export type Pedal = "clutch" | "brake" | "throttle";
export const limitPedal = (value: number) => Math.max(0, Math.min(1, value));
const bite = parameters.clutch.bitePedal;
const bandEnd = 0.50;
const precision = 3;
const extra = (bite - bandEnd) * (precision - 1);

export function inBiteBand(depression: number) {
  return depression >= bandEnd && depression < bite;
}

function travelFor(depression: number) {
  return (depression + Math.max(0, Math.min(bite, depression) - bandEnd) * (precision - 1)) / (1 + extra);
}

function depressionFor(travel: number) {
  const coordinate = limitPedal(travel) * (1 + extra);
  if (coordinate < bandEnd) return coordinate;
  if (coordinate > bite + extra) return limitPedal(coordinate - extra);
  return bandEnd + (coordinate - bandEnd) / precision;
}

export function dragPedal(name: Pedal, start: number, startY: number, endY: number, top: number, bottom: number) {
  if (endY === startY) return start;
  const edge = Math.min(13, (bottom - top) * .14);
  const low = top + edge;
  const high = bottom - edge;
  // Hit the virtual stop slightly inside the panel, even when browser chrome
  // or an OS gesture keeps a pointer short of the physical screen edge.
  if (endY > startY && endY >= high) return 1;
  if (endY < startY && endY <= low) return 0;
  const down = endY > startY;
  const span = Math.max(1, down ? high - startY : startY - low);
  const base = name === "clutch" ? travelFor(start) : start;
  const travel = limitPedal(base + (endY - startY) / span * (down ? 1 - base : base));
  const value = name === "clutch" ? depressionFor(travel) : travel;
  return value <= 0.03 ? 0 : value >= 0.97 ? 1 : value;
}
