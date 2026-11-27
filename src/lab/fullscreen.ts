interface FullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
}

interface FullscreenRoot extends HTMLElement {
  webkitRequestFullscreen?: () => void | Promise<void>;
}


export function setupFullscreen(cockpit: HTMLElement, interrupt: () => void) {
  const entry = document.querySelector<HTMLButtonElement>("#enter-play")!;
  const retry = document.querySelector<HTMLButtonElement>("#fullscreen")!;
  const root: FullscreenRoot = document.documentElement;
  const doc: FullscreenDocument = document;
  const orientation = screen.orientation;
  const portrait = matchMedia("(orientation: portrait)");
  const canRequest = (typeof root.requestFullscreen === "function" && doc.fullscreenEnabled !== false) ||
    typeof root.webkitRequestFullscreen === "function";
  const isFullscreen = () => Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);

  async function enter() {
    try {
      if (!isFullscreen() && canRequest) {
        if (typeof root.requestFullscreen === "function" && doc.fullscreenEnabled !== false) {
          await root.requestFullscreen();
        } else {
          await root.webkitRequestFullscreen?.();
        }
      }
      if (isFullscreen()) await orientation?.lock?.("landscape");
    } catch {
      // Manual landscape and the normal viewport remain usable.
    } finally {
      retry.hidden = !canRequest || isFullscreen();
    }
  }

  function fullscreenChanged() {
    interrupt();
    retry.hidden = !canRequest || isFullscreen();
    if (!isFullscreen()) orientation?.unlock?.();
  }

  cockpit.inert = true;
  entry.focus({ preventScroll: true });
  entry.addEventListener("click", () => {
    // Request while the trusted activation is still available.
    void enter().finally(() => {
      entry.hidden = true;
      cockpit.inert = false;
      cockpit.querySelector<HTMLElement>("#guide:not([hidden]) #guide-retry")?.focus({ preventScroll: true });
    });
  }, { once: true });
  retry.addEventListener("click", () => { void enter(); });
  document.addEventListener("fullscreenchange", fullscreenChanged);
  document.addEventListener("webkitfullscreenchange", fullscreenChanged);
  portrait.addEventListener("change", interrupt);

  cockpit.addEventListener("contextmenu", event => {
    if (event.target instanceof Element && event.target.closest(".pedal, .shift-knob, canvas")) event.preventDefault();
  });
}
