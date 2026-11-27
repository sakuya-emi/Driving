const steps = [
  { id: "clutch", title: "クラッチを切る", detail: "下へスワイプして、踏み量を100%にします。上へ戻すとクラッチがつながります。" },
  { id: "gear-control", title: "1速に入れる", detail: "Nからノブを左上の「1」までドラッグして離します。" },
  { id: "throttle", title: "アクセルを少し踏む", detail: "下へスワイプして少し踏みます。指を離すとアクセルが戻ります。" },
  { id: "handbrake", title: "ハンドブレーキを解除する", detail: "タップで切り替えます。発進前に解除し、坂では解除するタイミングを試せます。" },
  { id: "clutch", title: "半クラッチで発進を試す", detail: "上へゆっくりスワイプ。色が変わる帯で、回転数と車速がどう変わるか見てみましょう。停止には中央のブレーキを使います。" },
];

export function setupTutorial(onVisibilityChange: () => void) {
  const shade = document.querySelector<HTMLElement>("#tutorial-shade")!;
  const guide = document.querySelector<HTMLElement>("#tutorial")!;
  const next = document.querySelector<HTMLButtonElement>("#tutorial-next")!;
  const open = document.querySelector<HTMLButtonElement>("#tutorial-open")!;
  const key = "clutch-lab-launch-guide-v1";
  const controls = [...document.querySelectorAll<HTMLElement>(".tools button, .pedal, #shifter, #handbrake, #starter, #car-credit")];
  let active = false;
  let index = 0;

  function spotlight() {
    if (!active) return;
    const target = document.getElementById(steps[index].id)!;
    const { left, top, right, bottom } = target.getBoundingClientRect();
    const [x, y, r, b] = [left - 3, top - 3, right + 3, bottom + 3].map(v => `${v}px`);
    shade.style.clipPath = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${x} ${y}, ${r} ${y}, ${r} ${b}, ${x} ${b}, ${x} ${y})`;
    for (const control of controls) control.inert = control !== target && !target.contains(control);
  }
  function update() {
    const { title, detail } = steps[index];
    document.querySelector("#tutorial-count")!.textContent = `操作ガイド ${index + 1} / ${steps.length}`;
    document.querySelector("#tutorial-title")!.textContent = title;
    document.querySelector("#tutorial-text")!.textContent = detail;
    next.textContent = index === steps.length - 1 ? "自由に試す" : "次へ";
    spotlight();
    next.focus({ preventScroll: true });
  }
  function start() {
    index = 0;
    active = true;
    shade.hidden = guide.hidden = false;
    onVisibilityChange();
    update();
  }
  function close() {
    active = false;
    shade.hidden = guide.hidden = true;
    onVisibilityChange();
    for (const control of controls) control.inert = false;
    try { localStorage.setItem(key, "seen"); } catch { /* Storage can be disabled. */ }
    open.focus({ preventScroll: true });
  }
  open.addEventListener("click", start);
  next.addEventListener("click", () => {
    if (index === steps.length - 1) close();
    else { index++; update(); }
  });
  document.querySelector("#tutorial-skip")!.addEventListener("click", close);
  window.addEventListener("resize", spotlight);
  document.addEventListener("keydown", event => {
    if (active && event.key === "Escape") close();
  });
  try { if (localStorage.getItem(key) === "seen") return; } catch { /* First visit without storage. */ }
  start();
}
