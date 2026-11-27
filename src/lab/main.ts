import "./style.css";
import type { createCockpit } from "./cockpit";
import { FIXED_DT, initialState, parameters, RPM_TO_RAD_PER_SECOND, step } from "../physics";
import type { DriverInput, Gear } from "../physics";
import { canShift, clutchCapacity } from "../physics/model";
import { bindPedals, inBiteBand } from "./pedals";
import { bindShifter } from "./shifter";
import { setupTutorial } from "./tutorial";
import { setupFullscreen } from "./fullscreen";

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const cockpitRoot = get("cockpit");
const pedals = { clutch: get("clutch"), brake: get("brake"), throttle: get("throttle") };
const handbrake = get("handbrake");
const starter = get("starter");
const grade = get("grade");
const sound = get("sound");
const status = get("status");
const message = get("message");
const inset = get("clutch-inset");
const needle = document.querySelector("#tach-needle");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const initialControls: DriverInput = {
  gear: 0, throttle: 0, clutch: 0, brake: 0, handbrake: 1, grade: 0, starter: false,
};
let state = initialState();
let controls = initialControls;
let cockpit: ReturnType<typeof createCockpit> = null;
let distance = 0;
let appliedGrade = 0;
let engineAngle = 0;
let inputAngle = 0;
let heat = 0;
let previousFrame: number | null = null;
let remainder = 0;
let pulseUntil = 0;
let pitchOffset = 0;
let inBand = false;
let starterQueued = false;
let audio: { context: AudioContext; oscillator: OscillatorNode; gain: GainNode } | undefined;
let audible = false;
let holdAssist = false;
const assist = get("hold-assist");

const plates = ["flywheel", "disc", "pressure"].map(name => document.querySelector(`#inset-${name}`));
for (const plate of plates) {
  if (plate) plate.innerHTML = '<circle r="32"/><circle r="8"/><path d="M0-31V-8M0 8V31M-31 0H-8M8 0H31M17-17l5-5"/>';
}

function text(element: Element, value: string) {
  if (element.textContent !== value) element.textContent = value;
}

function feedback(kind: "bite" | "stall" | "gear") {
  navigator.vibrate?.(kind === "bite" ? 24 : kind === "stall" ? [45, 35, 65] : [24, 24, 24]);
  pitchOffset = kind === "bite" ? -16 : kind === "stall" ? -32 : 60;
  pulseUntil = performance.now() + (kind === "bite" ? 155 : 300);
  inset.dataset.feedback = "";
  void inset.offsetWidth;
  inset.dataset.feedback = kind;
  if (audio && audible && kind === "stall") {
    const { context, oscillator, gain } = audio;
    const now = context.currentTime;
    oscillator.frequency.setTargetAtTime(54, now, 0.035);
    gain.gain.setValueAtTime(0.04, now);
    gain.gain.setTargetAtTime(0, now + 0.1, 0.045);
  }
}

function updateControls(update: Partial<DriverInput>) {
  controls = { ...controls, ...update };
  const nextBand = inBiteBand(controls.clutch);
  if (nextBand && !inBand) feedback("bite");
  inBand = nextBand;
  pedals.clutch.classList.toggle("in-band", inBand);
  for (const name of ["clutch", "brake", "throttle"] as const) {
    const value = controls[name];
    const percent = value === 0 || value === 1 ? value * 100 : Math.max(1, Math.min(99, Math.round(value * 100)));
    pedals[name].style.setProperty("--pedal", `${percent}%`);
    pedals[name].style.setProperty("--travel", String(controls[name]));
    pedals[name].setAttribute("aria-valuenow", String(percent));
    text(get(`${name}-value`), `${percent}%`);
  }
  handbrake.setAttribute("aria-pressed", String(controls.handbrake > 0));
  text(handbrake.querySelector("b")!, controls.handbrake ? "ON" : "OFF");
  grade.setAttribute("aria-pressed", String(controls.grade > 0));
  text(grade, controls.grade ? "10%の坂" : "平地");
}

function requestGear(gear: Gear) {
  if (!canShift(controls.gear, gear, controls.clutch)) {
    text(message, "ギア鳴り：クラッチを切るか、Nに戻してから変速");
    feedback("gear");
    return;
  }
  // Resolve the command at the next physics tick; show the accepted gear only.
  updateControls({ gear });
  text(message, "");
}

const shifter = bindShifter(get("gate"), get("shifter"), () => state.gear, requestGear);

function render() {
  const rpm = state.engineSpeed / RPM_TO_RAD_PER_SECOND;
  text(get("rpm"), String(Math.round(rpm)));
  text(get("cockpit-speed"), (Math.abs(state.speed) < 0.05 / 3.6 ? 0 : state.speed * 3.6).toFixed(1));
  text(get("distance"), distance.toFixed(1));
  text(get("energy"), (state.slipEnergy / 1000).toFixed(1));
  text(get("gear-value"), state.gear === 0 ? "N" : String(state.gear));
  status.dataset.mode = state.clutchMode;
  text(status, { disconnected: "切断", locked: "同期", slipping: "滑り" }[state.clutchMode]);
  status.hidden = state.engineMode === "stalled";
  starter.hidden = get("stall").hidden = state.engineMode !== "stalled";
  needle?.setAttribute("transform", `rotate(${-115 + 230 * Math.max(0, Math.min(rpm / 8000, 1))} 44 39)`);

  const clearance = 10 + 60 * Math.max(0, (controls.clutch - parameters.clutch.bitePedal) /
    (1 - parameters.clutch.bitePedal));
  const positions = [160 - clearance, 160, 160 + clearance];
  for (const [index, plate] of plates.entries()) {
    const angle = reducedMotion.matches ? 0 : index === 1 ? inputAngle : engineAngle;
    plate?.setAttribute("transform", `translate(${positions[index]} 52) scale(.37 1) rotate(${angle})`);
  }
  const ramp = heat < 0.5 ? [[54, 135, 194], [223, 133, 40]] : [[223, 133, 40], [187, 44, 40]];
  const blend = heat < 0.5 ? heat * 2 : (heat - 0.5) * 2;
  const color = ramp[0].map((start, channel) => Math.round(start + (ramp[1][channel] - start) * blend));
  inset.style.setProperty("--disc-color", `rgb(${color.join(", ")})`);
  shifter.render();
  cockpit?.({ distance, grade: appliedGrade });

  if (audio) {
    const now = audio.context.currentTime;
    const pulse = performance.now() < pulseUntil;
    if (pulse && state.engineMode === "stalled") return;
    audio.oscillator.frequency.setTargetAtTime(Math.max(22, 40 + rpm / 25 + (pulse ? pitchOffset : 0)), now, 0.04);
    const lowRpm = state.lowRpmTicks > 0 && Math.floor(state.tick / 16) % 2 === 0;
    audio.gain.gain.setTargetAtTime(audible && state.engineMode === "running" ? (lowRpm ? 0.015 : 0.045) : 0, now, 0.03);
  }
}

function frame(now: number) {
  if (previousFrame !== null) remainder += Math.min((now - previousFrame) / 1000, 0.1);
  previousFrame = now;
  while (remainder >= FIXED_DT) {
    pedalInput.advance(FIXED_DT);
    const before = state;
    state = step(state, { ...controls, starter: starterQueued });
    starterQueued = false;
    if (state.gearRejected) {
      updateControls({ gear: state.gear });
      text(message, "ギア鳴り：クラッチを切るか、Nに戻してから変速");
      feedback("gear");
    }
    if (before.engineMode !== "stalled" && state.engineMode === "stalled") {
      feedback("stall");
      text(message, "クラッチを切るかNに戻して再始動");
    }
    if (before.engineMode === "stalled" && state.engineMode === "running") text(message, "");
    heat = Math.min(1, heat * Math.exp(-FIXED_DT / 2) + (state.slipEnergy - before.slipEnergy) / 6000);
    engineAngle = (engineAngle + state.engineSpeed * FIXED_DT * 8) % 360;
    inputAngle = (inputAngle + (state.transmissionSpeed ?? 0) * FIXED_DT * 8) % 360;
    distance += (before.speed + state.speed) / 2 * FIXED_DT;
    appliedGrade += (controls.grade - appliedGrade) * Math.min(1, 6 * FIXED_DT);
    remainder -= FIXED_DT;
  }
  render();
  requestAnimationFrame(frame);
}

const pedalInput = bindPedals(pedals, () => controls, updateControls,
  () => holdAssist && get("tutorial").hidden === true);
function renderAssist() {
  const enabled = holdAssist && get("tutorial").hidden === true;
  assist.setAttribute("aria-pressed", String(enabled));
  text(assist, enabled ? "保持 オン" : "保持 オフ");
  if (!enabled) pedalInput.releaseUnheld();
}
assist.addEventListener("click", () => {
  holdAssist = !holdAssist;
  renderAssist();
});
handbrake.addEventListener("click", () => updateControls({ handbrake: Number(controls.handbrake === 0) }));
grade.addEventListener("click", () => updateControls({ grade: controls.grade ? 0 : 0.1 }));
starter.addEventListener("click", () => {
  if (controls.gear !== 0 && clutchCapacity(controls.clutch).static > 0) {
    text(message, "クラッチを切るか、Nに戻してください");
  } else {
    starterQueued = true;
  }
});
get("reset").addEventListener("click", () => {
  pedalInput.reset();
  shifter.cancel();
  state = initialState();
  distance = appliedGrade = engineAngle = inputAngle = heat = remainder = pulseUntil = 0;
  starterQueued = false;
  updateControls(initialControls);
  text(message, "");
  render();
});
sound.addEventListener("click", async () => {
  try {
    if (!audio) {
      const context = new AudioContext();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      gain.gain.value = 0;
      oscillator.type = "triangle";
      oscillator.connect(gain).connect(context.destination);
      oscillator.start();
      audio = { context, oscillator, gain };
    }
    if (!audible) await audio.context.resume();
    audible = !audible;
    sound.setAttribute("aria-pressed", String(audible));
    text(sound, audible ? "合成音 オン" : "合成音 オフ");
  } catch {
    text(message, "このブラウザーでは合成音を使えません");
  }
});
document.addEventListener("keydown", event => {
  if (!get("tutorial").hidden || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
      (event.target instanceof Element && event.target.closest("button, [role=slider]"))) return;
  if (/^[0-5]$/.test(event.key)) { requestGear(Number(event.key) as Gear); return; }

});
function interruptInput() {
  const held = pedalInput.reset();
  shifter.cancel();
  if (!holdAssist || get("tutorial").hidden !== true) {
    updateControls({ throttle: 0, brake: 0, clutch: 0 });
  } else {
    const update: Partial<Record<"throttle" | "brake" | "clutch", number>> = {};
    for (const name of held) update[name] = 0;
    updateControls(update);
  }
}

document.addEventListener("visibilitychange", () => {
  previousFrame = null;
  if (document.hidden) interruptInput();
  if (document.hidden && audio) audio.gain.gain.value = 0;
});
updateControls(initialControls);
render();
setupTutorial(renderAssist);
setupFullscreen(cockpitRoot, interruptInput);
requestAnimationFrame(frame);
void import("./cockpit").then(({ createCockpit }) => {
  cockpit = createCockpit(cockpitRoot);
}).catch(() => {
  cockpitRoot.querySelector<HTMLElement>(".cockpit-fallback")!.hidden = false;
});
