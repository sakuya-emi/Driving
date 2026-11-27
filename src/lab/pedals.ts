import { parameters, type DriverInput } from "../physics";

type Pedal = "clutch" | "brake" | "throttle";
const limit = (value: number) => Math.max(0, Math.min(1, value));
const bite = parameters.clutch.bitePedal;
const bandEnd = 0.50; // Training target, expressed as physical pedal depression.
const precision = 3;

export function inBiteBand(depression: number) {
  return depression >= bandEnd && depression < bite;
}

// The same gesture takes three times as much travel through the bite band.
export function dragPedal(name: Pedal, depression: number, distance: number) {
  const travel = distance / 145;
  if (name !== "clutch") return limit(depression + travel);
  const extra = (bite - bandEnd) * (precision - 1);
  const coordinate = depression + Math.max(0, Math.min(bite, depression) - bandEnd) * (precision - 1);
  const next = coordinate + travel;
  if (next < bandEnd) return limit(next);
  if (next > bite + extra) return limit(next - extra);
  return bandEnd + (next - bandEnd) / precision;
}

export function bindPedals(elements: Record<Pedal, HTMLElement>, read: () => DriverInput,
  change: (name: Pedal, value: number) => void) {
  const active = new Map<number, { name: Pedal; lastY: number }>();
  for (const name of Object.keys(elements) as Pedal[]) {
    const element = elements[name];
    element.addEventListener("pointerdown", event => {
      if (event.button !== 0 || [...active.values()].some(pointer => pointer.name === name)) return;
      event.preventDefault();
      active.set(event.pointerId, { name, lastY: event.clientY });
      element.setPointerCapture(event.pointerId);
      if (name === "brake") change(name, 0.5);
    });
    element.addEventListener("pointermove", event => {
      const pointer = active.get(event.pointerId);
      if (pointer?.name !== name) return;
      const distance = event.clientY - pointer.lastY;
      pointer.lastY = event.clientY;
      if (distance !== 0) change(name, dragPedal(name, read()[name], distance));
    });
    function finish(event: PointerEvent) {
      if (active.get(event.pointerId)?.name !== name) return;
      active.delete(event.pointerId);
      if (name === "brake") change(name, 0);
    }
    element.addEventListener("pointerup", finish);
    element.addEventListener("pointercancel", finish);
    element.addEventListener("lostpointercapture", finish);
    element.addEventListener("keydown", event => {
      if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", " "].includes(event.key)) return;
      if (event.key === " " && name !== "brake") return;
      event.preventDefault();
      const value = name === "clutch" ? 1 - read()[name] : read()[name];
      const next = event.key === "Home" ? 0 : event.key === "End" ? 1 : event.key === " " ? 0.5 :
        limit(value + (event.key === "ArrowUp" || event.key === "ArrowRight" ? 0.02 : -0.02));
      change(name, name === "clutch" ? 1 - next : next);
    });
    element.addEventListener("keyup", event => {
      if (name === "brake" && event.key === " ") change(name, 0);
    });
    element.addEventListener("blur", () => {
      if (name === "brake" && ![...active.values()].some(pointer => pointer.name === name)) change(name, 0);
    });
  }
}
