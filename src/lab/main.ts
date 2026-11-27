import "./style.css";
import type { createCockpit } from "./cockpit";
import { FIXED_DT, parameters, RPM_TO_RAD_PER_SECOND, step } from "../physics";
import type { DriverInput, Gear } from "../physics";
import { canShift, clutchCapacity, engineTorque } from "../physics/model";
import { chapters } from "./experiments";
import { drawGraph } from "./graph";
import type { Sample } from "./graph";
import { bindPedals, inBiteBand } from "./pedals";

function get<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element: ${id}`);
  return element as T;
}

const chapterNav = get("chapters");
const experimentSelect = get<HTMLSelectElement>("experiment");
const gears = [...document.querySelectorAll<HTMLButtonElement>("[data-gear]")];
const pedals = {
  clutch: get("clutch"),
  throttle: get("throttle"),
  brake: get("brake"),
};
const handbrake = get<HTMLButtonElement>("handbrake");
const grade = get<HTMLInputElement>("grade");
const play = get<HTMLButtonElement>("play");
const demoButton = get<HTMLButtonElement>("demo");
const sound = get<HTMLButtonElement>("sound");
const takeaway = get("takeaway");
const message = get("message");
const status = get("status");
const graph = get<HTMLCanvasElement>("graph");
const cockpitRoot = get("cockpit");
const tachNeedle = document.querySelector("#tach-needle");
const cockpitSpeed = get("cockpit-speed");
let cockpit: ReturnType<typeof createCockpit> = null;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const format = new Intl.NumberFormat("ja-JP");
const digits = new Intl.NumberFormat("ja-JP", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const readings = {
  rpm: get("rpm"), speed: get("speed"), torque: get("torque"), energy: get("energy"),
  elapsed: get("elapsed"), comparison: get("comparison"),
};
let chapter = chapters[3];
let experiment = chapter.experiments[0];
let state = experiment.start(experiment.controls(0).gear);
let controls = experiment.controls(0);
let demo = false;
let running = false;
let previousFrame: number | null = null;
let remainder = 0;
let scheduledFrame = 0;
let engineAngle = 0;
let inputAngle = 0;
let distance = 0;
let appliedGrade = 0;
const samples: Sample[] = [];
let audio: { context: AudioContext; oscillator: OscillatorNode; gain: GainNode } | undefined;
let audible = false;

function text(element: HTMLElement, value: string) {
  if (element.textContent !== value) element.textContent = value;
}

function record() {
  const input = state.transmissionSpeed;
  const time = state.tick * FIXED_DT;
  const sample = {
    time, engine: state.engineSpeed / RPM_TO_RAD_PER_SECOND,
    input: input === null ? null : input / RPM_TO_RAD_PER_SECOND,
  };
  if (samples.at(-1)?.time === time) samples[samples.length - 1] = sample;
  else samples.push(sample);
  while (samples.length > 1 && samples[0].time < time - 10) samples.shift();
}

const inset = get("clutch-inset");
const plates = [
  document.querySelector("#inset-flywheel"),
  document.querySelector("#inset-disc"),
  document.querySelector("#inset-pressure"),
];
for (const plate of plates) {
  if (plate) plate.innerHTML = '<circle r="32"/><circle r="8"/><path d="M0-31V-8M0 8V31M-31 0H-8M8 0H31M17-17l5-5"/>';
}
let heat = 0;
let pulseUntil = 0;
let pitchOffset = 0;
let inBand = false;

function feedback(kind: "bite" | "stall" | "gear") {
  if (typeof navigator.vibrate === "function") {
    navigator.vibrate(kind === "bite" ? 24 : kind === "stall" ? [45, 35, 65] : [24, 24, 24]);
  }
  pitchOffset = kind === "bite" ? -16 : kind === "stall" ? -32 : 60;
  pulseUntil = performance.now() + (kind === "bite" ? 155 : 300);
  inset.dataset.feedback = "";
  void inset.offsetWidth;
  inset.dataset.feedback = kind;
  if (audio && audible) {
    const { context, oscillator, gain } = audio;
    const now = context.currentTime;
    oscillator.frequency.setTargetAtTime(kind === "gear" ? 90 : 54, now, 0.035);
    gain.gain.setValueAtTime(0.04, now);
    gain.gain.setTargetAtTime(0, now + 0.1, 0.045);
  }
}

function updateBite() {
  const next = inBiteBand(controls.clutch);
  if (next && !inBand) feedback("bite");
  inBand = next;
}

function updateControls() {
  for (const button of gears) button.setAttribute("aria-pressed", String(Number(button.dataset.gear) === controls.gear));
  for (const name of Object.keys(pedals) as (keyof typeof pedals)[]) {
    const percent = Math.round((name === "clutch" ? 1 - controls.clutch : controls[name]) * 100);
    pedals[name].style.setProperty("--pedal", `${percent}%`);
    pedals[name].setAttribute("aria-valuenow", String(percent));
    text(get(`${name}-value`), `${percent}%`);
  }
  pedals.clutch.classList.toggle("in-band", inBand);
  handbrake.setAttribute("aria-pressed", String(controls.handbrake > 0));
  grade.checked = controls.grade > 0;
}

function render() {
  const rpm = state.engineSpeed / RPM_TO_RAD_PER_SECOND;
  const inputSpeed = state.transmissionSpeed;
  text(readings.rpm, format.format(Math.round(rpm)));
  text(readings.speed, digits.format(Math.abs(state.speed) < 0.05 / 3.6 ? 0 : state.speed * 3.6));
  text(readings.torque, format.format(Math.round(state.wheelTorque) || 0));
  text(readings.energy, format.format(Math.round(state.slipEnergy)));
  text(readings.elapsed, `${(state.tick * FIXED_DT).toFixed(1)} s`);
  const difference = inputSpeed === null ? "ニュートラルでは駆動系側の線は表示されません。" :
    `軸の回転差 ${format.format(Math.round(Math.abs(state.engineSpeed - inputSpeed) / RPM_TO_RAD_PER_SECOND))} rpm`;
  const netTorque = state.engineMode === "running" ? engineTorque(state.engineSpeed, controls.throttle) : 0;
  const slopeResistance = parameters.vehicle.mass * parameters.vehicle.gravity * Math.sin(Math.atan(controls.grade));
  if (chapter.id === "1") {
    text(readings.comparison, `エンジンの正味トルク ${format.format(Math.round(netTorque) || 0)} N·m。 ${difference}`);
  } else if (chapter.id === "8") {
    const drive = state.wheelTorque / parameters.vehicle.tireRadius;
    text(readings.comparison, `駆動力 ${format.format(Math.round(drive))} N ／ 坂から受ける後ろ向きの力 ${format.format(Math.round(slopeResistance))} N`);
  } else {
    text(readings.comparison, difference);
  }

  const mode = state.clutchMode;
  status.dataset.mode = mode;
  text(status, { disconnected: "切断", locked: "同期", slipping: "半クラッチ（滑り中）" }[mode]);
  get("stall").hidden = state.engineMode !== "stalled";
  text(play, running ? "一時停止" : state.tick > 0 ? "操作を再開" : "操作を開始");
  text(demoButton, demo && running ? "↻ お手本を最初から" : "▷ お手本を再生");

  const heading = -115 + 230 * Math.max(0, Math.min(rpm / 8000, 1));
  tachNeedle?.setAttribute("transform", `rotate(${heading} 44 39)`);
  text(cockpitSpeed, (state.speed * 3.6).toFixed(1));
  cockpit?.({ distance, grade: appliedGrade });
  const move = !reducedMotion.matches;
  // The cutaway exaggerates clearance so it remains legible on a phone.
  const clearance = 10 + 60 * Math.max(0, (controls.clutch - parameters.clutch.bitePedal) /
    (1 - parameters.clutch.bitePedal));
  const positions = [160 - clearance, 160, 160 + clearance];
  for (const [index, plate] of plates.entries()) {
    const angle = index === 1 ? inputAngle : engineAngle;
    plate?.setAttribute("transform", `translate(${positions[index]} 52) scale(.37 1) rotate(${move ? angle : 0})`);
  }
  const ramp = heat < 0.5 ? [[54, 135, 194], [223, 133, 40]] : [[223, 133, 40], [187, 44, 40]];
  const blend = (heat * 2) % 1 || (heat === 1 ? 1 : 0);
  const color = ramp[0].map((start, channel) => Math.round(start + (ramp[1][channel] - start) * blend));
  inset.style.setProperty("--disc-color", `rgb(${color.join(", ")})`);

  drawGraph(graph, samples);
  if (audio) {
    const now = audio.context.currentTime;
    const pulse = performance.now() < pulseUntil;
    if (pulse && (!running || state.engineMode === "stalled")) return;
    audio.oscillator.frequency.setTargetAtTime(Math.max(22, 40 + rpm / 25 + (pulse ? pitchOffset : 0)), now, 0.04);
    const lowRpm = state.lowRpmTicks > 0 && Math.floor(state.tick / 16) % 2 === 0;
    audio.gain.gain.setTargetAtTime(
      audible && running && state.engineMode === "running" ? (lowRpm ? 0.015 : 0.045) : 0,
      now, 0.03,
    );
  }
}

function reset() {
  running = false;
  demo = false;
  previousFrame = null;
  cancelAnimationFrame(scheduledFrame);
  scheduledFrame = 0;
  remainder = 0;
  engineAngle = inputAngle = distance = heat = pulseUntil = 0;
  inset.dataset.feedback = "";
  const setup = experiment.controls(0);
  appliedGrade = setup.grade;
  state = experiment.start(setup.gear);
  // Demos set their own commands on play. Manual experiments start disengaged
  // when stopped, with the parking brake holding a hill scenario.
  controls = state.speed === 0 ? { ...setup, throttle: 0, clutch: 1 } : setup;
  inBand = inBiteBand(controls.clutch);
  message.textContent = "";
  takeaway.hidden = true;
  samples.length = 0;
  record();
  updateControls();
  render();
}

function frame(now: number) {
  scheduledFrame = 0;
  if (!running) return;
  if (previousFrame !== null) remainder += Math.min((now - previousFrame) / 1000, 0.1);
  previousFrame = now;
  while (remainder >= FIXED_DT && running) {
    if (demo) controls = experiment.controls(state.tick);
    updateBite();
    const before = state;
    state = step(state, controls);
    if (before.engineMode !== "stalled" && state.engineMode === "stalled") feedback("stall");
    const slipPower = (state.slipEnergy - before.slipEnergy) / FIXED_DT;
    heat = Math.min(1, heat * Math.exp(-FIXED_DT / 2) + slipPower * FIXED_DT / 6000);

    engineAngle = (engineAngle + state.engineSpeed * FIXED_DT * 8) % 360;
    inputAngle = (inputAngle + (state.transmissionSpeed ?? 0) * FIXED_DT * 8) % 360;
    // Visual odometry reads the fixed-tick vehicle velocity only.
    distance += (before.speed + state.speed) / 2 * FIXED_DT;
    appliedGrade += (controls.grade - appliedGrade) * Math.min(1, 6 * FIXED_DT);
    remainder -= FIXED_DT;
    if (state.tick % 8 === 0) record();
    if (demo && state.tick >= Math.round(experiment.duration / FIXED_DT)) {
      record();
      demo = running = false;
      text(takeaway, experiment.takeaway);
      takeaway.hidden = false;
    }
  }
  updateControls();
  render();
  if (running) scheduledFrame = requestAnimationFrame(frame);
}

function run() {
  running = true;
  previousFrame = null;
  if (!scheduledFrame) scheduledFrame = requestAnimationFrame(frame);
  render();
}

function selectChapter(index: number) {
  chapter = chapters[index];
  experiment = chapter.experiments[0];
  chapterNav.querySelectorAll("button").forEach((button, number) => {
    if (number === index) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  text(get("chapter-label"), `CH. ${chapter.id}`);
  text(get("title"), chapter.title);
  text(get("introduction"), chapter.introduction);
  text(get("watch"), chapter.watch);
  experimentSelect.replaceChildren(...chapter.experiments.map((item, number) => new Option(item.label, String(number))));
  reset();
}

for (const [index, item] of chapters.entries()) {
  const button = document.createElement("button");
  const number = document.createElement("span");
  button.type = "button";
  number.textContent = `Ch. ${item.id}`;
  button.append(number, item.title);
  button.addEventListener("click", () => selectChapter(index));
  chapterNav.append(button);
}

experimentSelect.addEventListener("change", () => {
  experiment = chapter.experiments[Number(experimentSelect.value)];
  reset();
});

get("reset").addEventListener("click", reset);
play.addEventListener("click", () => {
  message.textContent = "";
  if (running) {
    running = false;
    record();
    render();
  } else {
    run();
  }
});
demoButton.addEventListener("click", () => {
  reset();
  demo = true;
  controls = experiment.controls(0);
  record();
  updateControls();
  run();
});

function editControls(update: Partial<DriverInput>) {
  demo = false;
  takeaway.hidden = true;
  message.textContent = "";
  controls = { ...controls, ...update };
  if (!running) appliedGrade = controls.grade;
  updateBite();
  if (!running) record();
  updateControls();
  render();
}

bindPedals(pedals, () => controls, (name, value) => editControls({ [name]: value }));
for (const button of gears) {
  button.addEventListener("click", () => {
    const requested = Number(button.dataset.gear) as Gear;
    if (requested === state.gear) return;
    if (!canShift(state.gear, requested, controls.clutch)) {
      text(message, "ギア鳴り：クラッチを切るか、Nを経由して変速してください。");
      feedback("gear");
      return;
    }
    // Apply the command at a tick even while paused, so the next shift sees
    // the actual gear. Neutral is an allowed intermediate state.
    editControls({ gear: requested });
    state = step(state, controls);
    record();
    render();
  });
}
handbrake.addEventListener("click", () => editControls({ handbrake: Number(controls.handbrake === 0) }));
grade.addEventListener("change", () => editControls({ grade: grade.checked ? 0.1 : 0 }));
document.addEventListener("keydown", event => {
  if (event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
      (event.target instanceof Element && event.target.closest("button, select, input, [role=slider]"))) return;
  const keys: Record<string, [keyof Pick<DriverInput, "clutch" | "throttle" | "brake">, number]> = {
    q: ["clutch", 0.04], a: ["clutch", -0.04],
    e: ["throttle", 0.04], d: ["throttle", -0.04],
    w: ["brake", 0.04], s: ["brake", -0.04],
  };
  const binding = keys[event.key.toLowerCase()];
  if (!binding) return;
  const [name, delta] = binding;
  editControls({ [name]: Math.max(0, Math.min(1, controls[name] + delta)) });
});

get("starter").addEventListener("click", () => {
  if (state.engineMode === "running") {
    text(message, "エンジンはすでに回っています。");
    return;
  }
  if (controls.gear !== 0 && clutchCapacity(controls.clutch).static > 0) {
    text(message, "クラッチを踏むか、ニュートラルにして始動してください。");
    return;
  }
  demo = false;
  state = step(state, { ...controls, starter: true });
  record();
  text(message, "エンジンを始動しました。");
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
    render();
  } catch {
    text(message, "このブラウザーでは合成音を再生できません。");
  }
});

document.addEventListener("visibilitychange", () => {
  previousFrame = null;
  if (document.hidden && audio) audio.gain.gain.value = 0;
});
new ResizeObserver(render).observe(graph);
reducedMotion.addEventListener("change", render);
selectChapter(3);
// The controls and instruments remain usable if the optional 3D module fails.
void import("./cockpit").then(({ createCockpit }) => {
  cockpit = createCockpit(cockpitRoot);
  render();
}).catch(() => {
  const warning = cockpitRoot.querySelector<HTMLElement>(".cockpit-fallback");
  if (warning) warning.hidden = false;
});
