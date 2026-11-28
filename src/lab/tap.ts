export function bindTap(button: HTMLElement, action: () => void, activateOnPress = false) {
  let touch: { id: number; x: number; y: number } | undefined;
  let lastTouch = -Infinity;
  // A second finger does not always produce a synthetic click while a pedal
  // already owns the primary touch. Use that finger's pointer events directly.
  button.addEventListener("pointerdown", event => {
    if (event.pointerType !== "touch" || touch) return;
    touch = { id: event.pointerId, x: event.clientX, y: event.clientY };
    button.setPointerCapture(event.pointerId);
    if (activateOnPress) { lastTouch = performance.now(); action(); }
  });
  button.addEventListener("pointerup", event => {
    if (touch?.id !== event.pointerId) return;
    const moved = Math.hypot(event.clientX - touch.x, event.clientY - touch.y);
    touch = undefined;
    lastTouch = performance.now();
    if (!activateOnPress && moved <= 16) action();
  });
  for (const type of ["pointercancel", "lostpointercapture"] as const) {
    button.addEventListener(type, event => { if (touch?.id === event.pointerId) touch = undefined; });
  }
  button.addEventListener("click", event => {
    if (event.detail > 0 && performance.now() - lastTouch < 450) return;
    action();
  });
}
