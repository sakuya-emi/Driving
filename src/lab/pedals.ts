import { parameters, type DriverInput } from "../physics";

type Pedal = "clutch" | "brake" | "throttle";
const names: Pedal[] = ["clutch", "brake", "throttle"];
const limit = (value: number) => Math.max(0, Math.min(1, value));
const bite = parameters.clutch.bitePedal;
const bandEnd = 0.50;
const precision = 3;
const extra = (bite - bandEnd) * (precision - 1);
const springTime: Record<Pedal, number> = { clutch: 0.12, brake: 0.08, throttle: 0.08 };

export function inBiteBand(depression: number) {
  return depression >= bandEnd && depression < bite;
}

function travelFor(depression: number) {
  return (depression + Math.max(0, Math.min(bite, depression) - bandEnd) * (precision - 1)) / (1 + extra);
}

function depressionFor(travel: number) {
  const coordinate = limit(travel) * (1 + extra);
  if (coordinate < bandEnd) return coordinate;
  if (coordinate > bite + extra) return limit(coordinate - extra);
  return bandEnd + (coordinate - bandEnd) / precision;
}

export function dragPedal(name: Pedal, start: number, startY: number, endY: number, top: number, bottom: number) {
  if (endY === startY) return start;
  if (endY >= bottom) return 1;
  if (endY <= top) return 0;
  const down = endY > startY;
  const span = Math.max(1, down ? bottom - startY : startY - top);
  const base = name === "clutch" ? travelFor(start) : start;
  const travel = limit(base + (endY - startY) / span * (down ? 1 - base : base));
  const value = name === "clutch" ? depressionFor(travel) : travel;
  return value <= 0.03 ? 0 : value >= 0.97 ? 1 : value;
}

export function bindPedals(elements: Record<Pedal, HTMLElement>, read: () => DriverInput,
  change: (update: Partial<DriverInput>) => void, holdAssist: () => boolean) {
  const active = new Map<number, { name: Pedal; y: number; start: number; top: number; bottom: number }>();
  const returning = new Set<Pedal>();
  const activeKeys = new Map<Pedal, Set<string>>();
  const isHeld = (name: Pedal) => [...active.values()].some(pointer => pointer.name === name) ||
    (activeKeys.get(name)?.size ?? 0) > 0;
  function release(name: Pedal) {
    if (!holdAssist() && !isHeld(name)) returning.add(name);
  }

  for (const name of names) {
    const element = elements[name];
    const keys = new Set<string>();
    activeKeys.set(name, keys);
    element.addEventListener("pointerdown", event => {
      if (event.button !== 0 || isHeld(name)) return;
      event.preventDefault();
      const { top, bottom } = element.getBoundingClientRect();
      const y = Math.max(top, Math.min(bottom, event.clientY));
      const start = name === "brake" && read()[name] === 0 ? 0.5 : read()[name];
      returning.delete(name);
      active.set(event.pointerId, { name, y, start, top, bottom });
      element.setPointerCapture(event.pointerId);
      if (start !== read()[name]) change({ [name]: start });
    });
    element.addEventListener("pointermove", event => {
      const pointer = active.get(event.pointerId);
      if (pointer?.name !== name) return;
      change({ [name]: dragPedal(name, pointer.start, pointer.y, event.clientY, pointer.top, pointer.bottom) });
    });
    function finish(event: PointerEvent) {
      if (active.get(event.pointerId)?.name !== name) return;
      active.delete(event.pointerId);
      release(name);
    }
    element.addEventListener("pointerup", finish);
    element.addEventListener("pointercancel", finish);
    element.addEventListener("lostpointercapture", finish);
    element.addEventListener("keydown", event => {
      if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", " "].includes(event.key)) return;
      event.preventDefault();
      if ([...active.values()].some(pointer => pointer.name === name)) return;
      keys.add(event.key);
      returning.delete(name);
      const value = read()[name];
      const next = event.key === "Home" ? 0 : event.key === "End" ? 1 : event.key === " " ? 0.5 :
        limit(value + (event.key === "ArrowUp" || event.key === "ArrowRight" ? 0.06 : -0.06));
      change({ [name]: next });
    });
    element.addEventListener("keyup", event => {
      if (keys.delete(event.key)) release(name);
    });
    element.addEventListener("blur", () => {
      keys.clear();
      release(name);
    });
  }

  return {
    advance(dt: number) {
      if (!returning.size) return;
      const update: Partial<Record<Pedal, number>> = {};
      for (const name of returning) {
        const next = Math.max(0, read()[name] - dt / springTime[name]);
        if (next === 0) returning.delete(name);
        update[name] = next;
      }
      change(update);
    },
    releaseUnheld() {
      for (const name of names) release(name);
    },
    reset() {
      const captured = [...active];
      const interrupted = names.filter(name => isHeld(name) || returning.has(name));
      active.clear();
      returning.clear();
      for (const keys of activeKeys.values()) keys.clear();
      for (const [id, pointer] of captured) {
        if (elements[pointer.name].hasPointerCapture(id)) elements[pointer.name].releasePointerCapture(id);
      }
      return interrupted;
    },
  };
}
