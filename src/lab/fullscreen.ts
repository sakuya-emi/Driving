interface FullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
}

interface FullscreenRoot extends HTMLElement {
  webkitRequestFullscreen?: () => void | Promise<void>;
}

export function setupFullscreen(cockpit: HTMLElement, interrupt: () => void) {
  const entry = document.querySelector<HTMLButtonElement>("#enter-play")!;
  const fullscreenButton = document.querySelector<HTMLButtonElement>("#fullscreen")!;
  const root: FullscreenRoot = document.documentElement;
  const doc: FullscreenDocument = document;
  const orientation = screen.orientation;
  const portrait = matchMedia("(orientation: portrait)");
  const canRequest = (typeof root.requestFullscreen === "function" && doc.fullscreenEnabled !== false) ||
    typeof root.webkitRequestFullscreen === "function";
  const isFullscreen = () => Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
  let wasFullscreen = isFullscreen();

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
      fullscreenButton.hidden = !canRequest || isFullscreen();
    }
  }

  function fullscreenChanged() {
    const fullscreen = isFullscreen();
    if (wasFullscreen && !fullscreen) {
      interrupt();
      orientation?.unlock?.();
    }
    wasFullscreen = fullscreen;
    fullscreenButton.hidden = !canRequest || fullscreen;
  }

  cockpit.inert = true;
  entry.focus({ preventScroll: true });
  entry.addEventListener("click", () => {
    // Native display changes can block the browser UI itself. Start in the
    // regular viewport and request fullscreen only from its own button.
    entry.hidden = true;
    cockpit.inert = false;
    fullscreenButton.hidden = !canRequest || isFullscreen();
    cockpit.querySelector<HTMLElement>("#guide:not([hidden]) #guide-retry")?.focus({ preventScroll: true });
  }, { once: true });
  fullscreenButton.addEventListener("click", () => { void enter(); });
  document.addEventListener("fullscreenchange", fullscreenChanged);
  document.addEventListener("webkitfullscreenchange", fullscreenChanged);
  if (typeof portrait.addEventListener === "function") {
    portrait.addEventListener("change", interrupt);
  } else {
    portrait.addListener?.(interrupt);
  }

  cockpit.addEventListener("contextmenu", event => {
    if (event.target instanceof Element && event.target.closest(".pedal, .shift-knob, canvas")) event.preventDefault();
  });
}
