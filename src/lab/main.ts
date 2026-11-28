import "./style.css";
import type { createCockpit } from "./cockpit";
import { createRoadFallback } from "./road-view";
import { nextClutchHeat, clutchWarningHeat, nextHeatWarning } from "./clutch-heat";
import { FIXED_DT, initialState, parameters, RPM_TO_RAD_PER_SECOND, step } from "../physics";
import type { DriverInput, Gear } from "../physics";
import { canShift, canStart, startConditions, startClutchMinimum } from "../physics/model";
import { bindPedals } from "./pedals";
import { inBiteBand } from "./pedal-travel";
import { bindShifter } from "./shifter";
import { bindTap } from "./tap";
import { setupLessons } from "./lessons";
import { setupGuide } from "../tutorial/guide";
import { diagnoseStall } from "../tutorial/steps";
import { bands, hillForce, hillReadySurplus, hillSurplus, scenario } from "./lesson-data";
import type { Band, Frame, Control } from "./lesson-data";
import { setupFullscreen } from "./fullscreen";
import { setupViewSettings } from "./view-settings";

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
let state = initialState({ rpm: 0 });
let lesson: ReturnType<typeof setupLessons>;
let guide: ReturnType<typeof setupGuide>;
type Mode = "guide" | "lesson" | "free";
let mode: Mode = "guide";
const coach = () => mode === "guide" ? guide : mode === "lesson" ? lesson : undefined;
const allowed = (control: Control) => coach()?.allow(control) ?? true;
let rollback = 0;
let stalledPause = false;
let stallReason = "";
let suspension = 0;
let controls = initialControls;
let cockpit: ReturnType<typeof createCockpit> = null;
const road3d = get<HTMLCanvasElement>("road-3d");
const fallbackCanvas = get<HTMLCanvasElement>("road-fallback");
const roadFallback = createRoadFallback(fallbackCanvas);
const viewOptions = setupViewSettings();
const modelProgress = get("model-progress");
function setRoadAvailability(enabled: boolean) {
  road3d.hidden = !enabled;
  fallbackCanvas.hidden = enabled;
  cockpitRoot.querySelector<HTMLElement>(".cockpit-fallback")!.hidden = enabled;
  get("view-settings").hidden = !enabled;
}
let distance = 0;
let appliedGrade = 0;
let engineAngle = 0;
let inputAngle = 0;
let heat = 0;
let heatWarning = { elapsed: 0, active: false };
let previousFrame: number | null = null;
let remainder = 0;
let pulseUntil = 0;
let pitchOffset = 0;
let inBand = false;
let starterQueued = false;
let audio: { context: AudioContext; oscillator: OscillatorNode; gain: GainNode } | undefined;
let audible = false;
let holdAssist = false;
let guideAssist = true;
let lessonAssist = false;
const assistEnabled = () => mode === "guide" ? guideAssist : mode === "lesson" ? lessonAssist : holdAssist;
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
  if (audio && audible && kind !== "bite") {
    const { context, oscillator, gain } = audio;
    const now = context.currentTime;
    oscillator.frequency.setTargetAtTime(kind === "gear" ? 105 : 54, now, 0.035);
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
    const percent = value === 0 || value === 1 ? value * 100 : Math.max(1, Math.min(99, Math.floor(value * 100 + 1e-9)));
    pedals[name].style.setProperty("--pedal", `${percent}%`);
    pedals[name].style.setProperty("--travel", String(controls[name]));
    pedals[name].setAttribute("aria-valuenow", String(percent));
    text(get(`${name}-value`), `${percent}%`);
  }
  handbrake.setAttribute("aria-pressed", String(controls.handbrake > 0));
  text(handbrake.querySelector("b")!, controls.handbrake ? "ON" : "OFF");
  grade.setAttribute("aria-label", `勾配 ${Math.round(controls.grade * 100)}パーセント`);
  text(grade, `勾配 ${Math.round(controls.grade * 100)}%`);
}

function requestGear(gear: Gear) {
  if (!allowed("shifter")) return;
  coach()?.touch("shifter");
  if (!canShift(state.gear, gear, controls.clutch)) {
    text(message, "ギア鳴り：軸の力が抜けずシンクロが弾きました。クラッチを切ってください。");
    feedback("gear");
    if (mode === "guide") guide.hint("クラッチを奥まで踏んで、変速機への力を切ってから変えましょう。");
    return;
  }
  // Resolve the command at the next physics tick; show the accepted gear only.
  updateControls({ gear });
  text(message, "");
}

const shifter = bindShifter(get("gate"), get("shifter"), () => state.gear, requestGear);

const tachBands = new Map<Band, { group: SVGGElement; label: HTMLElement }>();
const bandNames: Record<Band, string> = { idle: "アイドル", launch: "発進", hill: "坂道", shift: "変速", red: "レッド" };
const svgNamespace = "http://www.w3.org/2000/svg";
const tachAngle = (rpm: number) => -114 + 228 * Math.max(0, Math.min(rpm / 8000, 1));
function tickPoint(rpm: number, radius: number) {
  const radians = tachAngle(rpm) * Math.PI / 180;
  return [63 + radius * Math.sin(radians), 60 - radius * Math.cos(radians)];
}
function arc(low: number, high: number, radius: number) {
  const largeArc = tachAngle(high) - tachAngle(low) > 180 ? 1 : 0;
  return `M${tickPoint(low, radius)}A${radius} ${radius} 0 ${largeArc} 1 ${tickPoint(high, radius)}`;
}
get("tach-scale").setAttribute("d", arc(0, 8000, 35));
for (let tick = 0; tick <= 8; tick++) {
  const rpm = tick * 1000;
  const mark = document.createElementNS(svgNamespace, "path");
  mark.setAttribute("d", `M${tickPoint(rpm, 38)}L${tickPoint(rpm, 42)}`);
  mark.setAttribute("class", "tach-tick");
  const label = document.createElementNS(svgNamespace, "text");
  const [x, y] = tickPoint(rpm, 50);
  label.setAttribute("x", String(x));
  label.setAttribute("y", String(y + 3));
  label.setAttribute("text-anchor", "middle");
  label.textContent = String(tick);
  get("tach-ticks").append(mark, label);
}
for (const band of Object.keys(bands) as Band[]) {
  const group = document.createElementNS(svgNamespace, "g");
  const [low, high] = bands[band];
  group.setAttribute("class", `band-${band}`);
  const name = `${bandNames[band]} ${low.toLocaleString("ja-JP")}–${high.toLocaleString("ja-JP")}`;
  const title = document.createElementNS(svgNamespace, "title");
  title.textContent = `${name} rpm`;
  group.append(title);
  for (const [name, radius] of [["current-ring", 31], ["band", 35], ["target-mark", 44]] as const) {
    const path = document.createElementNS(svgNamespace, "path");
    path.setAttribute("d", arc(low + 20, high - 20, radius));
    path.setAttribute("class", `tach-${name}`);
    group.append(path);
  }
  get("tach-bands").append(group);
  const label = document.createElement("li");
  label.className = `band-${band}`;
  label.textContent = name;
  get("tach-labels").append(label);
  tachBands.set(band, { group, label });
}

function renderTach(rpm: number) {
  const target = coach()?.band() ?? (mode === "free" && controls.grade > 0 && Math.abs(state.speed) < .025 ? "hill" : undefined);
  let current: Band | undefined;
  for (const [key, { group, label }] of tachBands) {
    const [low, high] = bands[key];
    const inBand = rpm >= low && rpm < high;
    if (inBand) current = key;
    for (const node of [group, label]) {
      node.classList.toggle("current", inBand);
      node.classList.toggle("target", key === target);
    }
  }
  const currentLabel = get("tach-current");
  currentLabel.hidden = !current;
  if (current) {
    currentLabel.className = `band-${current}`;
    text(currentLabel, `現在 ${bandNames[current]}`);
  }
  const targetLabel = get("tach-target");
  targetLabel.hidden = !target;
  if (target) text(targetLabel, `目標 ${bandNames[target]}`);
  needle?.setAttribute("transform", `rotate(${tachAngle(rpm)} 63 60)`);
}

function render() {
  const rpm = state.engineSpeed / RPM_TO_RAD_PER_SECOND;
  text(get("rpm"), String(Math.round(rpm)));
  text(get("cockpit-speed"), (Math.abs(state.speed) < 0.05 / 3.6 ? 0 : state.speed * 3.6).toFixed(1));
  text(get("distance"), distance.toFixed(1));
  text(get("energy"), (heat / 1000).toFixed(1));
  const drivingForce = state.wheelTorque / parameters.vehicle.tireRadius;
  text(get("wheel-force"), `駆動力 ${Math.round(drivingForce)} N`);
  const hillHeld = controls.grade > 0 && controls.handbrake > 0 && Math.abs(state.speed) < .025 && state.engineMode === "running";
  const gravity = hillForce({ state, input: controls, distance });
  const hillCue = get("hill-release");
  const canRelease = hillHeld && drivingForce - gravity > hillReadySurplus && suspension > .13;
  hillCue.hidden = !hillHeld;
  hillCue.classList.toggle("ready", canRelease);
  if (hillHeld) text(hillCue, canRelease ? "車体が沈みました · 解除できます" : `坂の重力 ${Math.round(gravity)} N`);
  text(get("gear-value"), state.gear === 0 ? "N" : String(state.gear));
  status.dataset.mode = state.clutchMode;
  text(status, { disconnected: "切断", locked: "同期", slipping: "滑り" }[state.clutchMode]);
  status.hidden = state.engineMode === "stalled";
  const stopped = state.engineMode === "stalled";
  get("stall").hidden = !stopped;
  text(get("stall"), stallReason ? "エンスト" : "エンジン停止");
  const checks = startConditions({ ...controls, gear: state.gear });
  const starting = stopped && allowed("starter");
  starter.hidden = !starting;
  const ready = state.gear === controls.gear && checks.neutral && checks.clutch && checks.stoppedByBrake;
  starter.setAttribute("aria-disabled", String(!ready));
  get("start-checks").hidden = !starting;
  text(get("start-gear"), checks.neutral ? "✓ N" : `ギア ${state.gear} → N`);
  const actual = Number(pedals.clutch.getAttribute("aria-valuenow"));
  const target = Math.round(startClutchMinimum * 100);
  text(get("start-clutch"), checks.clutch ? `✓ クラッチ ${actual}%` : `クラッチ ${actual}% / 必要 ${target}%`);
  text(get("start-brake"), checks.stoppedByBrake ? "✓ ブレーキで保持" : "ブレーキ OFF → ON（足または手）");
  get("shifter").classList.toggle("start-missing", starting && !checks.neutral);
  pedals.clutch.classList.toggle("start-missing", starting && !checks.clutch);
  pedals.brake.classList.toggle("start-missing", starting && !checks.stoppedByBrake);
  handbrake.classList.toggle("start-missing", starting && !checks.stoppedByBrake);
  get("stall-continue").hidden = !stalledPause;
  get("stall-restart").hidden = !stopped || !stallReason ||
    (mode !== "free" && !(mode === "lesson" && lesson.inHandoff()));
  inset.classList.toggle("heat-warning", heatWarning.active);
  get("heat-warning").hidden = !heatWarning.active;
  get("simulation-paused").hidden = !stalledPause && !(mode === "lesson" && !lesson.armed());
  renderTach(rpm);

  const clearance = 10 + 60 * Math.max(0, (controls.clutch - parameters.clutch.bitePedal) /
    (1 - parameters.clutch.bitePedal));
  const positions = [160 - clearance, 160, 160 + clearance];
  for (const [index, plate] of plates.entries()) {
    const angle = reducedMotion.matches ? 0 : index === 1 ? inputAngle : engineAngle;
    plate?.setAttribute("transform", `translate(${positions[index]} 52) scale(.37 1) rotate(${angle})`);
  }
  const warmth = Math.min(1, heat / clutchWarningHeat);
  const ramp = warmth < 0.5 ? [[54, 135, 194], [223, 133, 40]] : [[223, 133, 40], [187, 44, 40]];
  const blend = warmth < 0.5 ? warmth * 2 : (warmth - 0.5) * 2;
  const color = ramp[0].map((start, channel) => Math.round(start + (ramp[1][channel] - start) * blend));
  inset.style.setProperty("--disc-color", `rgb(${color.join(", ")})`);
  shifter.render();
  const view = { distance, grade: appliedGrade, suspension: reducedMotion.matches ? 0 : suspension };
  const now = performance.now();
  cockpit?.({ ...view, rpm, speed: state.speed, time: now, gear: state.gear, pedals: controls,
    running: !stopped, stalled: stopped, reducedMotion: reducedMotion.matches,
    stallPulse: stopped && stallReason ? Math.max(0, (pulseUntil - now) / 300) : 0,
  });
  if (!fallbackCanvas.hidden) roadFallback(view);

  if (audio) {
    const now = audio.context.currentTime;
    const pulse = performance.now() < pulseUntil;
    if (pulse && (state.engineMode === "stalled" || pitchOffset === 60)) return;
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
    remainder -= FIXED_DT;
    if ((mode === "lesson" && !lesson.armed()) || stalledPause) {
      heat = nextClutchHeat(heat, 0, FIXED_DT);
      heatWarning = nextHeatWarning(heatWarning, heat, 0, FIXED_DT);
      continue;
    }
    const demonstration = mode === "lesson" ? lesson.beforeTick() : undefined;
    if (demonstration) updateControls(demonstration);
    const before = state;
    state = step(state, { ...controls, starter: starterQueued || (demonstration?.starter ?? false) });
    starterQueued = false;
    if (state.gearRejected) {
      updateControls({ gear: state.gear });
      text(message, "ギア鳴り：クラッチを切ってからギアを入れてください");
      feedback("gear");
    }
    const stalled = before.engineMode !== "stalled" && state.engineMode === "stalled";
    if (stalled) {
      feedback("stall");
      stallReason = diagnoseStall({ state, input: controls, distance, rollback, suspension });
      if (mode === "free") stalledPause = true;
      if (mode === "free" || (mode === "lesson" && lesson.inHandoff())) text(message, stallReason);
    }
    if (before.engineMode === "stalled" && state.engineMode === "running") { stallReason = ""; text(message, ""); }
    const slipEnergy = state.slipEnergy - before.slipEnergy;
    heat = nextClutchHeat(heat, slipEnergy, FIXED_DT);
    heatWarning = nextHeatWarning(heatWarning, heat, slipEnergy, FIXED_DT);
    engineAngle = (engineAngle + state.engineSpeed * FIXED_DT * 8) % 360;
    inputAngle = (inputAngle + (state.transmissionSpeed ?? 0) * FIXED_DT * 8) % 360;
    const displacement = (before.speed + state.speed) / 2 * FIXED_DT;
    distance += displacement;
    rollback += Math.max(0, -displacement);
    const gradeError = controls.grade - appliedGrade;
    appliedGrade = Math.abs(gradeError) < .0001 ? controls.grade :
      appliedGrade + gradeError * 6 * FIXED_DT;
    const sample = { state, input: controls, distance, heat };
    const heldUphill = controls.grade > 0 && Math.abs(state.speed) < .025 &&
      (controls.handbrake > 0 || controls.brake > 0);
    const target = heldUphill ? Math.min(1, Math.max(0, hillSurplus(sample)) / 950) :
      Math.max(-.18, Math.min(.30, (state.speed - before.speed) / FIXED_DT * .10));
    const suspensionError = target - suspension;
    suspension = Math.abs(suspensionError) < .001 ? target :
      suspension + suspensionError * 7 * FIXED_DT;
    if (mode === "guide") guide.afterTick({ ...sample, rollback, suspension }, stalled);
    if (mode === "lesson") lesson.afterTick(sample, stalled);
  }
  render();
  requestAnimationFrame(frame);
}

const pedalInput = bindPedals(pedals, () => controls, (update, deliberate = true) => {
  const names = Object.keys(update) as Control[];
  if (deliberate) for (const id of names) coach()?.touch(id);
  updateControls(update);
}, assistEnabled, allowed);
function renderAssist() {
  const enabled = assistEnabled();
  assist.setAttribute("aria-pressed", String(enabled));
  text(assist, enabled ? "保持 オン" : "保持 オフ");
  if (!enabled) pedalInput.releaseUnheld();
}
bindTap(assist, () => {
  if (mode === "guide") guideAssist = !guideAssist;
  if (mode === "lesson") lessonAssist = !lessonAssist;
  if (mode === "free") holdAssist = !holdAssist;
  renderAssist();
});
function toggleParking() {
  if (!allowed("handbrake")) return;
  coach()?.touch("handbrake");
  updateControls({ handbrake: Number(controls.handbrake === 0) });
}
bindTap(handbrake, toggleParking);
grade.addEventListener("click", () => updateControls({ grade: controls.grade >= .10 ? 0 : controls.grade + .05 }));
function requestStart() {
  if (!allowed("starter") || state.engineMode !== "stalled") return;
  if (!canStart({ ...controls, gear: state.gear }) || controls.gear !== state.gear) {
    const help = controls.clutch < startClutchMinimum ?
      "クラッチを奥まで踏んで安全を確保しましょう。" : "Nとブレーキの保持を確認してください。";
    if (mode === "guide") guide.hint(help);
    else text(message, help);
    return;
  }
  coach()?.touch("starter");
  starterQueued = true;
  stalledPause = false;
}
bindTap(starter, requestStart, true);
get("stall-continue").addEventListener("click", () => {
  stalledPause = false;
  text(message, "");
});
function restore(frame: Frame, retainPedals = false) {
  pedalInput.reset();
  shifter.cancel();
  state = frame.state;
  distance = frame.distance;
  rollback = 0;
  appliedGrade = frame.input.grade;
  engineAngle = inputAngle = remainder = pulseUntil = suspension = 0;
  heat = frame.heat ?? 0;
  heatWarning = { elapsed: 0, active: false };
  starterQueued = stalledPause = false;
  stallReason = "";
  updateControls({ ...frame.input, ...(retainPedals ? {} : { clutch: 0, brake: 0, throttle: 0 }), starter: false });
  text(message, "");
}
get("reset").addEventListener("click", () => {
  const current = coach();
  if (current) current.reset();
  else restore(scenario({ stopped: true, grade: controls.grade }));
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
  if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || cockpitRoot.inert ||
      (event.target instanceof Element && event.target.closest("select, input, textarea"))) return;
  if (event.code === "KeyI") { requestStart(); event.preventDefault(); }
  if (event.code === "KeyH") { toggleParking(); event.preventDefault(); }
  if (/^[0-5]$/.test(event.key) && event.target !== get("shifter")) requestGear(Number(event.key) as Gear);
});
function interruptInput() {
  const held = pedalInput.reset();
  shifter.cancel();
  if (!assistEnabled()) {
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
function setMode(next: Mode) {
  const previousGrade = controls.grade;
  mode = next;
  get(next === "guide" ? "guide-start" : "instrument-start").append(starter, get("start-checks"));
  guide.setActive(false);
  lesson.setActive(false);
  if (mode === "guide") guide.setActive(true);
  if (mode === "lesson") lesson.setActive(true);
  if (mode === "free") restore(scenario({ stopped: true, grade: previousGrade }));
  get("grade").inert = mode !== "free";
  text(get("free-drive"), mode === "free" ? "チュートリアル" : "自由練習");
  renderAssist();
}
lesson = setupLessons(restore, () => setMode("free"), assistEnabled);
guide = setupGuide(restore, () => setMode("free"));
for (const name of ["guide", "lesson"] as const) {
  const toggle = get(`${name}-toggle`);
  const details = get(`${name}-details`);
  bindTap(toggle, () => {
    details.hidden = !details.hidden;
    toggle.setAttribute("aria-expanded", String(!details.hidden));
    text(toggle, details.hidden ? "詳細を開く" : "折りたたむ");
  });
}
bindTap(get("free-drive"), () => setMode(mode === "free" ? "guide" : "free"));
bindTap(get("open-lessons"), () => setMode("lesson"));
bindTap(get("return-guide"), () => setMode("guide"));
setMode("guide");
render();
setupFullscreen(cockpitRoot, interruptInput);
requestAnimationFrame(frame);
void import("./cockpit").then(({ createCockpit }) => {
  cockpit = createCockpit(road3d, setRoadAvailability, (amount, failed) => {
    modelProgress.hidden = Boolean(failed) || amount === 1;
    if (!modelProgress.hidden) {
      text(modelProgress, amount === null ? "3D車両を読み込み中" : `3D車両を読み込み中 ${Math.floor(amount * 100)}%`);
    }
  }, viewOptions);
}).catch(() => {
  modelProgress.hidden = true;
  setRoadAvailability(false);
});
