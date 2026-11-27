import type { Gear } from "../physics";

const positions: Record<Gear, [number, number]> = {
  0: [0.5, 0.5], 1: [1 / 6, 0.17], 2: [1 / 6, 0.83],
  3: [0.5, 0.17], 4: [0.5, 0.83], 5: [5 / 6, 0.17],
};

export function bindShifter(gate: HTMLElement, lever: HTMLButtonElement, read: () => Gear,
  shift: (gear: Gear) => void) {
  let drag: { id: number; x: number; y: number; startX: number; startY: number; moved: boolean; column: number; inNeutral: boolean } | null = null;
  const label = (gear: Gear) => gear === 0 ? "N" : String(gear);
  function place(x: number, y: number) {
    lever.style.left = `${x * 100}%`;
    lever.style.top = `${y * 100}%`;
  }
  function render() {
    if (drag) return;
    const gear = read();
    place(...positions[gear]);
    if (lever.textContent !== label(gear)) lever.textContent = label(gear);
    lever.setAttribute("aria-label", `シフトレバー ${label(gear)}。ドラッグ、矢印または数字キーで変速`);
  }
  lever.addEventListener("pointerdown", event => {
    if (event.button !== 0 || drag) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY,
      startX: event.clientX, startY: event.clientY, moved: false,
      column: Math.floor(positions[read()][0] * 3), inNeutral: read() === 0 };
    lever.setPointerCapture(event.pointerId);
  });
  function destination() {
    const [x, y] = positions[read()];
    const { width, height } = gate.getBoundingClientRect();
    return [
      Math.max(1 / 6, Math.min(5 / 6, x + (drag!.x - drag!.startX) / width)),
      Math.max(0.17, Math.min(0.83, y + (drag!.y - drag!.startY) / height)),
    ];
  }
  lever.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId) return;
    drag.x = event.clientX;
    drag.y = event.clientY;
    drag.moved ||= Math.hypot(drag.x - drag.startX, drag.y - drag.startY) >= 8;
    if (drag.moved) {
      const [x, y] = destination();
      // The lever moves laterally only through the neutral crossbar.
      const inNeutral = y > 0.35 && y < 0.65;
      if (inNeutral || drag.inNeutral) drag.column = Math.min(2, Math.floor(x * 3));
      drag.inNeutral = inNeutral;
      const columnX = [1 / 6, 0.5, 5 / 6][drag.column];
      place(inNeutral ? x : columnX, drag.column === 2 ? Math.min(y, 0.5) : y);
    }
  });
  function finish(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return;
    const [, y] = destination();
    const { moved, column } = drag;
    drag = null;
    if (moved && event.type === "pointerup") {
      const gear: Gear = y < 0.34 ? ([1, 3, 5] as const)[column] :
        y > 0.66 ? ([2, 4, 0] as const)[column] : 0;
      shift(gear);
    }
    render();
  }
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
    lever.addEventListener(type, finish);
  }
  lever.addEventListener("keydown", event => {
    const gear = read();
    if (/^[0-5]$/.test(event.key)) shift(Number(event.key) as Gear);
    else if (event.key === "Escape" || event.key === "n") shift(0);
    else if (event.key === "ArrowUp") shift(gear === 2 ? 1 : gear === 4 || gear === 0 ? 3 : gear);
    else if (event.key === "ArrowDown") shift(gear === 1 ? 2 : gear === 3 || gear === 0 ? 4 : gear === 5 ? 0 : gear);
    else if (event.key === "ArrowLeft") shift(gear === 3 || gear === 0 ? 1 : gear === 5 ? 3 : gear === 4 ? 2 : gear);
    else if (event.key === "ArrowRight") shift(gear === 1 ? 3 : gear === 3 || gear === 0 ? 5 : gear === 2 ? 4 : gear);
    else return;
    event.preventDefault();
  });
  render();
  return {
    render,
    cancel() {
      if (!drag) return;
      const { id } = drag;
      drag = null;
      if (lever.hasPointerCapture(id)) lever.releasePointerCapture(id);
      render();
    },
  };
}
