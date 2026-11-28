import { FIXED_DT } from "../physics";
import type { DriverInput } from "../physics";
import { bindTap } from "./tap";
import { lessons } from "./lesson-data";
import type { Band, Checkpoint, Control, Frame } from "./lesson-data";

const terms = [
  "スターター：始動時だけエンジンを回す電動モーター。",
  "アイドル：アクセルを踏まずにエンジンが回っている状態。",
  "押圧板：ディスクを押して摩擦でつなぐ部品。",
  "滑り：円盤が異なる速さで回りながら力を伝える状態。",
  "同期：エンジン側と変速機側の回転がそろった状態。",
  "エンスト：回転が落ち、燃焼を続けられずエンジンが止まること。",
  "シンクロ：変速機内で、噛み合う部品の回転をそろえる仕組み。",
  "ピッチ：車体の前後方向への傾き。",
];
const stages = ["見る", "一緒にやる", "一人でやる", "つなげる"];
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const targets: Control[] = ["shifter", "clutch", "throttle", "brake", "starter", "handbrake"];

export function setupLessons(restore: (frame: Frame, retainPedals: boolean) => void, onMode: () => void, holdsPedals: () => boolean) {
  const panel = $("lesson");
  const select = $<HTMLSelectElement>("lesson-select");
  const action = $<HTMLButtonElement>("lesson-action");
  const title = $("lesson-title");
  const explain = $("lesson-text");
  const progress = $("lesson-progress");

  let active = false;
  let stage = 0;
  let index = 0;
  let checkpoint: Frame;
  let activeChecks: Checkpoint[];
  let elapsed = 0;
  let armed = false;
  let waiting: "ready" | "done" | "retry" | "stall" | "timeout" | null = "ready";
  let lastClutch: number | undefined;
  let accumulated = 0;
  let hintUntil = 0;
  let finished = false;

  const lesson = () => lessons[Number(select.value)];
  const current = () => activeChecks[index];
  const handoff = () => stage === 0 && waiting === "done";
  function allowed(id: Control) {
    if (!active || handoff()) return true;
    if (stage === 0 || waiting || finished) return false;
    return stage !== 1 || current().controls.includes(id);
  }
  function paint() {
    panel.hidden = !active;
    for (const id of targets) {
      const node = $(id);
      node.inert = !allowed(id);
      node.classList.toggle("lesson-locked", node.inert);
      node.classList.toggle("lesson-target", active && stage === 1 && allowed(id));
    }
    $("grade").inert = active;
    if (!active) return;
    const item = current();
    $("lesson-restart").hidden = waiting !== "stall" && waiting !== "retry";
    $("lesson-term").textContent = terms[Number(select.value)];
    progress.textContent = `${Number(select.value) + 1} / ${lessons.length} · ${stages[stage]} · ${index + 1} / ${activeChecks.length}`;
    title.textContent = handoff() ? "お手本クリア" : waiting === "timeout" ? "お手本を再試行" : finished ? "レッスン完了" : waiting === "stall" || waiting === "retry" ? "エンストの理由" : item.title;
    const seed = (stage === 3 ? lesson().sequence?.() : undefined) ?? lesson().seed();
    $("lesson-context").textContent = seed.state.engineMode === "running" ?
      "このレッスンはエンジン始動済みから始まります。" : "";
    explain.textContent = handoff() ? "お手本はここまで。今の車の状態から、自分で続きを操作できます。" : waiting === "timeout" ? "目標に届かなかったため、この操作を再生し直します。" : finished ? "操作と車の反応を確認できました。" : waiting === "stall" || waiting === "retry" ?
      "つながったクラッチ越しに車輪がエンジンを引き下ろし、燃焼を続けられる回転を下回りました。" : item.explain;
    action.hidden = !waiting && !finished;
    action.textContent = finished ? (Number(select.value) + 1 < lessons.length ? "次のレッスン" : "自由練習へ") :
      waiting === "ready" ? "お手本を再生" : waiting === "done" ? (stage === 2 ? "つなげる" : stages[stage + 1]) :
        (waiting === "retry" || waiting === "timeout") ? "この操作をやり直す" : waiting === "stall" ? "次へ" :
        stage === 0 ? "お手本を再生中" : "操作で進む";
  }
  function prepare(frame: Frame, replace: boolean) {
    checkpoint = current().prepare?.() ?? frame;
    if (replace || current().prepare) restore(checkpoint, stage === 0 || holdsPedals());
    elapsed = 0;
    accumulated = 0;
    lastClutch = undefined;
    armed = stage === 0 || replace || Boolean(current().prepare);
    hintUntil = 0;
    $("lesson-hint").textContent = "";
    paint();
  }
  function startStage(next: number) {
    stage = next;
    index = 0;
    finished = false;
    const item = lesson();
    activeChecks = next === 3 ? [...(item.prefix ?? []), ...item.checks] : item.checks;
    waiting = next === 0 ? "ready" : null;
    prepare((next === 3 ? item.sequence?.() : undefined) ?? item.seed(), true);
  }
  function advance(frame: Frame) {
    if (index + 1 < activeChecks.length) {
      index++;
      // A continuous sequence keeps ticking if an input is already held.
      const continued = armed && !current().prepare;
      prepare(frame, false);
      armed ||= continued;
    } else {
      waiting = "done";
      finished = stage === 3;
      paint();
    }
  }

  select.replaceChildren(...lessons.map((item, i) => new Option(`${i + 1}. ${item.title}`, String(i))));
  select.addEventListener("change", () => startStage(0));
  bindTap(action, () => {
    if (finished) {
      const next = Number(select.value) + 1;
      if (next < lessons.length) { select.value = String(next); startStage(0); }
      else onMode();
    } else if (waiting === "ready") {
      waiting = null;
      paint();
    } else if (waiting === "done") {
      startStage(stage + 1);
    } else if (waiting === "retry" || waiting === "timeout") {
      waiting = null;
      prepare(checkpoint, true);
    } else if (waiting === "stall") {
      waiting = null;
      advance(checkpoint);
    }
  });
  return {
    inHandoff: handoff,
    reset: () => startStage(0),
    setActive(on: boolean) {
      active = on;
      if (on) startStage(0);
      else paint();
    },
    armed: () => !active || handoff() || (!waiting && armed),
    allow: allowed,
    band: (): Band | undefined => active ? current().band : undefined,
    touch(id: Control) {
      if (active && allowed(id)) armed = true;
    },
    beforeTick(): Partial<DriverInput> | undefined {
      if (active && stage === 0 && !waiting) return current().demo(checkpoint, elapsed);
    },
    afterTick(frame: Frame, stalled: boolean) {
      if (!active || waiting || !armed) return;
      elapsed += FIXED_DT;
      const item = current();
      if (stage === 1 && lastClutch !== undefined && item.controls.includes("clutch") &&
          lastClutch - frame.input.clutch > 0.025) hintUntil = elapsed + 1;
      lastClutch = frame.input.clutch;
      $("lesson-hint").textContent = elapsed < hintUntil ? "クラッチはゆっくり戻しましょう。" : "";
      if (stalled) {
        waiting = item.allowStall ? "stall" : "retry";
        paint();
        return;
      }
      if (!item.done(frame)) accumulated = 0;
      else accumulated += FIXED_DT;
      const required = item.hold ?? (stage === 0 ? .18 : .05);
      if (accumulated >= required) advance(frame);
      else if (stage === 0 && elapsed > 15) { waiting = "timeout"; paint(); }
    },
  };
}
