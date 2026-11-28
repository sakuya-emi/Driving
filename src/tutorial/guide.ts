import { FIXED_DT } from "../physics";
import { bindTap } from "../lab/tap";
import type { Band, Control, Frame } from "../lab/lesson-data";
import { diagnoseStall, tutorialSteps } from "./steps";
import type { TutorialFrame } from "./steps";

export function setupGuide(restore: (frame: Frame, retainPedals: boolean) => void, leave: () => void) {
  const panel = document.getElementById("guide")!;
  const title = document.getElementById("guide-title")!;
  const detail = document.getElementById("guide-text")!;
  const mechanics = document.getElementById("guide-mechanics")!;
  const progress = document.getElementById("guide-progress")!;
  const goal = document.getElementById("guide-goal")!;
  const list = document.getElementById("guide-list")!;
  const hint = document.getElementById("guide-hint")!;
  const retry = document.getElementById("guide-retry")!;
  const finish = document.getElementById("guide-finish")!;
  const action = document.getElementById("guide-action")!;
  let active = false;
  let stepIndex = 0;
  let checkIndex = 0;
  let held = 0;
  let touched = false;
  let confirmed = false;
  let awaitingNext = false;
  let failure = false;
  let stalled = false;
  let completed = false;
  let caution = "";
  let checkpoint: Frame;
  let lastCheck: TutorialFrame | undefined;
  let latest: TutorialFrame | undefined;
  const step = () => tutorialSteps[stepIndex];
  const check = () => step().checks[checkIndex];
  const allow = (control: Control) => !active || completed ||
    (!failure && !awaitingNext && (check()?.controls ?? step().controls).includes(control));

  function paint() {
    panel.hidden = !active;
    if (!active) {
      document.querySelector(".pedal-practice")?.classList.remove("pedal-practice");
      return;
    }
    for (const id of ["shifter", "handbrake", "clutch", "brake", "throttle", "starter"] as const) {
      const node = document.getElementById(id)!;
      node.inert = !allow(id);
      node.classList.toggle("lesson-locked", node.inert);
      node.classList.toggle("lesson-target", !completed && (check()?.controls?.includes(id) ?? false));
      node.classList.toggle("pedal-practice", step().practice === id);
      if (step().practice === id) node.dataset.slide = checkIndex === 0 ? "down" : "up";
    }
    const inside = latest ?? { ...checkpoint, rollback: 0, suspension: 0 };
    mechanics.textContent = step().behind(inside);
    progress.textContent = step().number === 0 ? "導入" : `ステップ ${step().number} / 6`;
    title.textContent = completed ? "チュートリアル完了" : step().title;
    goal.textContent = completed ? "そのまま運転できます" : failure ? caution :
      awaitingNext ? step().next!.result : check().label;
    detail.textContent = completed ? "発進、停止、変速、坂道発進を一通り体験しました。" : step().guide;
    list.replaceChildren(...step().checks.map((item, index) => {
      const li = document.createElement("li");
      li.textContent = item.label;
      li.dataset.done = String(index < checkIndex);
      if (index === checkIndex) li.setAttribute("aria-current", "step");
      return li;
    }));
    retry.hidden = completed || stepIndex === 0;
    finish.hidden = !completed;
    action.textContent = awaitingNext ? step().next!.button : check()?.confirm ?? "";
    action.hidden = !action.textContent || failure || completed;
    hint.textContent = caution;
    document.getElementById("guide-restart")!.hidden = !stalled;
  }

  function begin(index: number, carried?: Frame) {
    stepIndex = index;
    checkIndex = 0;
    held = 0;
    confirmed = touched = awaitingNext = false;
    failure = completed = stalled = false;
    lastCheck = latest = undefined;
    checkpoint = carried ?? step().initial();
    caution = "";
    if (!carried) restore(checkpoint, true);
    paint();
  }
  function next(frame: TutorialFrame) {
    const index = stepIndex + 1;
    if (index === tutorialSteps.length) { completed = true; caution = ""; paint(); return; }
    begin(index, tutorialSteps[index].keepPrevious ? frame : undefined);
  }
  bindTap(retry, () => {
    begin(stepIndex, checkpoint);
    restore(checkpoint, true);
  });
  bindTap(action, () => {
    if (awaitingNext && latest) next(latest);
    else confirmed = true;
  });
  bindTap(finish, leave);

  return {
    reset: () => begin(0),
    setActive(on: boolean) {
      active = on;
      if (on) begin(0);
      else paint();
    },
    allow,
    touch(control: Control) {
      if (active && allow(control) && check()?.input === control) touched = true;
    },
    band: (): Band | undefined => active && !completed && !failure ? check()?.band ?? step().band : undefined,
    hint(text: string) { if (active) { caution = text; hint.textContent = text; } },
    afterTick(frame: TutorialFrame, justStalled: boolean) {
      if (!active || failure || completed || awaitingNext) return;
      latest = frame;
      const explanation = step().behind(frame);
      if (mechanics.textContent !== explanation) mechanics.textContent = explanation;
      const item = check();
      const issue = justStalled && !item.expectsStall ?
        (step().stall ?? diagnoseStall(frame)) : step().failure?.(frame);
      if (issue) { failure = true; stalled = justStalled; caution = issue; paint(); return; }
      const ready = (!item.confirm || confirmed) && (!item.input || touched);
      held = ready && item.met(frame, lastCheck) ? held + FIXED_DT : 0;
      if (held + 1e-10 < (item.duration ?? FIXED_DT)) return;
      lastCheck = frame;
      checkIndex++;
      held = 0;
      confirmed = touched = false;
      caution = "";
      if (checkIndex < step().checks.length) paint();
      else if (step().next) { awaitingNext = true; paint(); }
      else next(frame);
    },
  };
}
