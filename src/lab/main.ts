import "./style.css";
import { FIXED_DT, parameters, RPM_TO_RAD_PER_SECOND, step } from "../physics";
import type { DriverInput, Gear } from "../physics";
import { engineTorque, transmissionRatio } from "../physics/model";
import { chapters } from "./experiments";
import { drawGraph } from "./graph";
import type { Sample } from "./graph";

function get<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element: ${id}`);
  return element as T;
}

const chapterNav = get("chapters");
const experimentSelect = get<HTMLSelectElement>("experiment");
const gear = get<HTMLSelectElement>("gear");
const pedals = {
  clutch: get<HTMLInputElement>("clutch"),
  throttle: get<HTMLInputElement>("throttle"),
  brake: get<HTMLInputElement>("brake"),
};
const handbrake = get<HTMLInputElement>("handbrake");
const grade = get<HTMLInputElement>("grade");
const play = get<HTMLButtonElement>("play");
const demoButton = get<HTMLButtonElement>("demo");
const sound = get<HTMLButtonElement>("sound");
const takeaway = get("takeaway");
const message = get("message");
const status = get("status");
const graph = get<HTMLCanvasElement>("graph");
const engineRotor = document.querySelector("#engine-rotor");
const gearRotor = document.querySelector("#gear-rotor");
const wheelRotor = document.querySelector("#wheel-rotor");
const clutchDisc = document.querySelector("#clutch-input");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const format = new Intl.NumberFormat("ja-JP");
const digits = new Intl.NumberFormat("ja-JP", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const readings = {
  rpm: get("rpm"), speed: get("speed"), torque: get("torque"), energy: get("energy"),
  elapsed: get("elapsed"), comparison: get("comparison"),
};
let chapter = chapters[3];
let experiment = chapter.experiments[0];
let state = experiment.start();
let controls = experiment.controls(0);
let demo = false;
let running = false;
let previousFrame: number | null = null;
let remainder = 0;
let scheduledFrame = 0;
let engineAngle = 0;
let inputAngle = 0;
let wheelAngle = 0;
const samples: Sample[] = [];
let audio: { context: AudioContext; oscillator: OscillatorNode; gain: GainNode } | undefined;
let audible = false;

function text(element: HTMLElement, value: string) {
  if (element.textContent !== value) element.textContent = value;
}

function shaftSpeed() {
  if (controls.gear === 0) return null;
  return state.speed * transmissionRatio(controls.gear) / parameters.vehicle.tireRadius;
}

function record() {
  const input = shaftSpeed();
  const time = state.tick * FIXED_DT;
  const sample = {
    time, engine: state.engineSpeed / RPM_TO_RAD_PER_SECOND,
    input: input === null ? null : input / RPM_TO_RAD_PER_SECOND,
  };
  if (samples.at(-1)?.time === time) samples[samples.length - 1] = sample;
  else samples.push(sample);
  while (samples.length > 1 && samples[0].time < time - 10) samples.shift();
}

function updateControls() {
  gear.value = String(controls.gear);
  for (const name of Object.keys(pedals) as (keyof typeof pedals)[]) {
    const percent = Math.round(controls[name] * 100);
    pedals[name].value = String(percent);
    text(get(`${name}-value`), `${percent}%`);
  }
  handbrake.checked = controls.handbrake > 0;
  grade.checked = controls.grade > 0;
}

function render() {
  const rpm = state.engineSpeed / RPM_TO_RAD_PER_SECOND;
  const inputSpeed = shaftSpeed();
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

  const mode = state.engineMode === "stalled" ? "stalled" :
    controls.gear === 0 || controls.clutch >= parameters.clutch.bitePedal ? "open" : state.clutchMode;
  status.dataset.mode = mode;
  text(status, { stalled: "エンスト", open: "動力を遮断", locked: "同期ロック", slipping: "クラッチ滑り" }[mode]);
  text(play, running ? "一時停止" : state.tick > 0 ? "操作を再開" : "操作を開始");
  text(demoButton, demo && running ? "↻ お手本を最初から" : "▷ お手本を再生");

  const plateOffset = mode === "locked" ? -13 : -11 * (1 - controls.clutch);
  clutchDisc?.setAttribute("transform", `translate(${plateOffset} 0)`);
  const move = !reducedMotion.matches;
  engineRotor?.setAttribute("transform", `rotate(${move ? engineAngle : 0} 88 55)`);
  gearRotor?.setAttribute("transform", `rotate(${move ? inputAngle : 0} 378 51)`);
  wheelRotor?.setAttribute("transform", `rotate(${move ? wheelAngle : 0} 557 55)`);

  drawGraph(graph, samples);
  if (audio) {
    const now = audio.context.currentTime;
    audio.oscillator.frequency.setTargetAtTime(40 + rpm / 25, now, 0.04);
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
  engineAngle = inputAngle = wheelAngle = 0;
  state = experiment.start();
  // Demos set their own commands on play. Manual experiments start disengaged
  // when stopped, with the parking brake holding a hill scenario.
  const setup = experiment.controls(0);
  controls = state.speed === 0 ? { ...setup, throttle: 0, clutch: 1 } : setup;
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
    state = step(state, controls);
    engineAngle = (engineAngle + state.engineSpeed * FIXED_DT * 8) % 360;
    inputAngle = (inputAngle + (state.transmissionSpeed ?? 0) * FIXED_DT * 8) % 360;
    wheelAngle = (wheelAngle + state.speed / parameters.vehicle.tireRadius * FIXED_DT * 25) % 360;
    remainder -= FIXED_DT;
    if (state.tick % 8 === 0) record();
    if (demo && state.tick >= Math.round(experiment.duration / FIXED_DT)) {
      record();
      demo = running = false;
      text(takeaway, experiment.takeaway);
      takeaway.hidden = false;
    }
  }
  if (demo || !takeaway.hidden) updateControls();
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

function editControls() {
  demo = false;
  takeaway.hidden = true;
  message.textContent = "";
  controls = {
    gear: Number(gear.value) as Gear,
    clutch: pedals.clutch.valueAsNumber / 100,
    throttle: pedals.throttle.valueAsNumber / 100,
    brake: pedals.brake.valueAsNumber / 100,
    handbrake: Number(handbrake.checked),
    grade: grade.checked ? 0.1 : 0,
    starter: false,
  };
  for (const name of Object.keys(pedals) as (keyof typeof pedals)[]) {
    text(get(`${name}-value`), `${pedals[name].value}%`);
  }
  if (!running) record();
  render();
}
for (const control of [gear, ...Object.values(pedals), handbrake, grade]) {
  control.addEventListener("input", editControls);
}

get("starter").addEventListener("click", () => {
  if (state.engineMode === "running") {
    text(message, "エンジンはすでに回っています。");
    return;
  }
  if (controls.gear !== 0 && controls.clutch < parameters.clutch.bitePedal) {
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
