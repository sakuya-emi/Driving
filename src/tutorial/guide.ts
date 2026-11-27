import { FIXED_DT } from "../physics";
import type { Band, Control, Frame } from "../lab/lesson-data";
import { diagnoseStall, tutorialSteps } from "./steps";
import type { TutorialFrame } from "./steps";

export function setupGuide(restore: (frame: Frame) => void, leave: () => void) {
  const panel = document.getElementById("guide")!;
  const title = document.getElementById("guide-title")!;
  const detail = document.getElementById("guide-text")!;
  const progress = document.getElementById("guide-progress")!;
  const list = document.getElementById("guide-list")!;
  const hint = document.getElementById("guide-hint")!;
  const retry = document.getElementById("guide-retry")!;
  const finish = document.getElementById("guide-finish")!;
  let active = false;
  let stepIndex = 0;
  let checkIndex = 0;
  let held = 0;
  let armed = false;
  let failure = false;
  let stalled = false;
  let completed = false;
  let caution = "";
  let previous: Frame | undefined;
  const step = () => tutorialSteps[stepIndex];
  const allow = (control: Control) => !active || (!completed && !failure && step().controls.includes(control));

  function paint() {
    panel.hidden = !active;
    if (!active) return;
    for (const id of ["shifter", "handbrake", "clutch", "brake", "throttle", "starter"] as const) {
      const node = document.getElementById(id)!;
      node.inert = !allow(id);
      node.classList.toggle("lesson-locked", node.inert);
    }
    progress.textContent = `${stepIndex + 1} / ${tutorialSteps.length}`;
    title.textContent = completed ? "チュートリアル完了" : step().title;
    detail.textContent = completed ? "発進、停止、変速、坂道発進を一通り体験しました。" : step().guide;
    list.replaceChildren(...step().checks.map((check, index) => {
      const li = document.createElement("li");
      li.textContent = check.label;
      li.dataset.done = String(index < checkIndex);
      if (index === checkIndex) li.setAttribute("aria-current", "step");
      return li;
    }));
    retry.hidden = completed;
    finish.hidden = !completed;
    hint.textContent = caution;
    document.getElementById("guide-restart")!.hidden = !stalled;
  }

  function begin(index: number, frame?: Frame) {
    stepIndex = index;
    checkIndex = 0;
    held = 0;
    armed = false;
    failure = completed = stalled = false;
    previous = frame;
    caution = "";
    if (!frame) restore(step().initial());
    paint();
  }
  retry.addEventListener("click", () => {
    const frame = previous;
    begin(stepIndex, frame);
    if (frame) restore(frame);
    else if (!step().keepPrevious && stepIndex > 0) {
      caution = "このステップはエンジン始動済みの状態から再開します。";
      paint();
    }
  });
  finish.addEventListener("click", leave);

  return {
    reset: () => begin(0),
    setActive(on: boolean) {
      active = on;
      if (on) begin(0);
      else paint();
    },
    allow,
    armed: () => !active || (armed && !failure && !completed),
    touch(control: Control) { if (active && allow(control)) armed = true; },
    band: (): Band | undefined => active ? step().band : undefined,
    hint(text: string) { if (active) { caution = text; hint.textContent = text; } },
    afterTick(frame: TutorialFrame, justStalled: boolean) {
      if (!active || failure || completed) return;
      const issue = justStalled ? (step().stall ?? diagnoseStall(frame)) : step().failure?.(frame);
      if (issue) { failure = true; stalled = justStalled; caution = issue; paint(); return; }
      const help = step().hint?.(frame, checkIndex);
      if (help) { caution = help; hint.textContent = help; }
      const check = step().checks[checkIndex];
      held = check.met(frame) ? held + FIXED_DT : 0;
      if (held + 1e-10 < (check.duration ?? FIXED_DT)) return;
      checkIndex++;
      held = 0;
      if (checkIndex < step().checks.length) { paint(); return; }
      const next = stepIndex + 1;
      if (next === tutorialSteps.length) { completed = true; paint(); return; }
      begin(next, tutorialSteps[next].keepPrevious ? frame : undefined);
      if (!tutorialSteps[next].keepPrevious) {
        caution = "エンジン始動済みの状態から、この操作を練習します。";
        paint();
      }
    },
  };
}
