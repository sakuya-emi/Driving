import type { DriverInput } from "../physics";
import { dragPedal, limitPedal as limit } from "./pedal-travel";
import type { Pedal } from "./pedal-travel";

const names: Pedal[] = ["clutch", "brake", "throttle"];
const springTime: Record<Pedal, number> = { clutch: 0.12, brake: 0.08, throttle: 0.08 };

export function bindPedals(elements: Record<Pedal, HTMLElement>, read: () => DriverInput,
  change: (update: Partial<DriverInput>, deliberate?: boolean) => void, holdAssist: () => boolean,
  allow: (name: Pedal) => boolean) {
  const active = new Map<number, { name: Pedal; y: number; start: number; top: number; bottom: number }>();
  const returning = new Set<Pedal>();
  const keyPairs: Record<Pedal, [string, string]> = {
    clutch: ["KeyQ", "KeyA"], brake: ["KeyW", "KeyS"], throttle: ["KeyE", "KeyD"],
  };
  const shortcuts = new Set<string>();
  const activeKeys = new Map<Pedal, Set<string>>();
  const isHeld = (name: Pedal) => [...active.values()].some(pointer => pointer.name === name) ||
    (activeKeys.get(name)?.size ?? 0) > 0 || keyPairs[name].some(key => shortcuts.has(key));
  function release(name: Pedal) {
    if (!holdAssist() && !isHeld(name)) returning.add(name);
  }

  for (const name of names) {
    const element = elements[name];
    const keys = new Set<string>();
    activeKeys.set(name, keys);
    element.addEventListener("pointerdown", event => {
      if (event.button !== 0 || !allow(name) || isHeld(name)) return;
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
      if (pointer?.name !== name || !allow(name)) return;
      change({ [name]: dragPedal(name, pointer.start, pointer.y, event.clientY, pointer.top, pointer.bottom) });
    });
    function finish(event: PointerEvent) {
      if (active.get(event.pointerId)?.name !== name) return;
      const pointer = active.get(event.pointerId)!;
      if (event.type === "pointerup" && event.clientY !== pointer.y && allow(name)) {
        change({ [name]: dragPedal(name, pointer.start, pointer.y, event.clientY, pointer.top, pointer.bottom) });
      }
      active.delete(event.pointerId);
      release(name);
    }
    element.addEventListener("pointerup", finish);
    element.addEventListener("pointercancel", finish);
    element.addEventListener("lostpointercapture", finish);
    element.addEventListener("keydown", event => {
      if (!allow(name) || !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", " "].includes(event.key)) return;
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

  window.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey || document.querySelector("#cockpit")?.hasAttribute("inert") ||
        (event.target instanceof Element && event.target.closest("select, input, textarea"))) return;
    const name = names.find(pedal => keyPairs[pedal].includes(event.code));
    if (!name || !allow(name) || [...active.values()].some(pointer => pointer.name === name)) return;
    event.preventDefault();
    returning.delete(name);
    shortcuts.add(event.code);
  });
  window.addEventListener("keyup", event => {
    if (!shortcuts.delete(event.code)) return;
    const name = names.find(pedal => keyPairs[pedal].includes(event.code));
    if (name) release(name);
  });
  window.addEventListener("blur", () => {
    shortcuts.clear();
    for (const name of names) release(name);
  });

  return {
    advance(dt: number) {
      if (shortcuts.size) {
        const targets: Partial<Record<Pedal, number>> = {};
        for (const name of names) {
          const [apply, ease] = keyPairs[name].map(key => Number(shortcuts.has(key)));
          if (!allow(name) || (!apply && !ease)) continue;
          const rate = name === "brake" ? 3 : name === "clutch" ? (ease ? .28 : 2.7) : .85;
          targets[name] = limit(read()[name] + (apply - ease) * rate * dt);
        }
        if (Object.keys(targets).length) change(targets);
      }
      if (!returning.size) return;
      const update: Partial<Record<Pedal, number>> = {};
      for (const name of returning) {
        const next = Math.max(0, read()[name] - dt / springTime[name]);
        if (next === 0) returning.delete(name);
        update[name] = next;
      }
      change(update, false);
    },
    releaseUnheld() {
      for (const name of names) release(name);
    },
    reset() {
      const captured = [...active];
      const interrupted = names.filter(name => isHeld(name) || returning.has(name));
      active.clear();
      returning.clear();
      shortcuts.clear();
      for (const keys of activeKeys.values()) keys.clear();
      for (const [id, pointer] of captured) {
        if (elements[pointer.name].hasPointerCapture(id)) elements[pointer.name].releasePointerCapture(id);
      }
      return interrupted;
    },
  };
}
