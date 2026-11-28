import type { CameraView, Lighting, RenderQuality, ViewOptions } from "./vehicle-view";

export function setupViewSettings() {
  const camera = document.querySelector<HTMLSelectElement>("#vehicle-camera")!;
  const quality = document.querySelector<HTMLSelectElement>("#vehicle-quality")!;
  const lighting = document.querySelector<HTMLSelectElement>("#vehicle-light")!;
  const seatHeight = document.querySelector<HTMLInputElement>("#seat-height")!;
  const seatReach = document.querySelector<HTMLInputElement>("#seat-reach")!;
  const fov = document.querySelector<HTMLInputElement>("#view-fov")!;
  const steering = document.querySelector<HTMLInputElement>("#view-steering")!;
  const settings = { quality, lighting, seatHeight, seatReach, fov };
  const storageKey = "clutch-lab.view-settings";
  quality.value = matchMedia("(pointer: coarse)").matches ? "low" : "standard";
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "{}") as Record<string, unknown>;
    for (const [name, field] of Object.entries(settings)) {
      const value = saved[name];
      if (typeof value !== "string") continue;
      if (field instanceof HTMLSelectElement && ![...field.options].some(option => option.value === value)) continue;
      if (field instanceof HTMLInputElement && (!Number.isFinite(Number(value)) ||
          Number(value) < Number(field.min) || Number(value) > Number(field.max))) continue;
      field.value = value;
    }
  } catch {
    // Preferences are optional in private browsing and restricted contexts.
  }

  const options: ViewOptions = {
    view: "driver", quality: "standard", lighting: "sunset",
    seatHeight: 0, seatReach: 0, fieldOfView: 49, steering: 0,
  };
  function update() {
    options.view = camera.value as CameraView;
    options.quality = quality.value as RenderQuality;
    options.lighting = lighting.value as Lighting;
    options.seatHeight = seatHeight.valueAsNumber / 100;
    options.seatReach = seatReach.valueAsNumber / 100;
    options.fieldOfView = fov.valueAsNumber;
    options.steering = steering.valueAsNumber / 100;
    for (const field of [seatHeight, seatReach, fov]) field.disabled = options.view !== "driver";
    seatHeight.setAttribute("aria-valuetext", `${seatHeight.value} cm`);
    seatReach.setAttribute("aria-valuetext", `${seatReach.value} cm`);
    fov.setAttribute("aria-valuetext", `${fov.value} 度`);
  }
  for (const field of [camera, steering, ...Object.values(settings)]) field.addEventListener("input", update);
  for (const field of Object.values(settings)) field.addEventListener("change", () => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(
        Object.entries(settings).map(([name, entry]) => [name, entry.value]),
      )));
    } catch {
      // Current settings continue to work when storage is unavailable.
    }
  });
  update();
  return () => options;
}
