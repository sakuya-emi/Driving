import { hillSurplus, rpm, scenario } from "../lab/lesson-data";
import type { Band, Control, Frame } from "../lab/lesson-data";
import { startClutchMinimum } from "../physics/model";

export type TutorialFrame = Frame & { rollback: number; suspension: number };
interface Check {
  label: string;
  met: (f: TutorialFrame) => boolean;
  duration?: number;
  pauseAfter?: Control;
}
export interface TutorialStep {
  title: string;
  guide: string;
  initial: () => Frame;
  keepPrevious?: boolean;
  controls: Control[];
  practice?: "clutch" | "brake" | "throttle";
  behind: (frame: TutorialFrame) => string;
  band?: Band;
  checks: Check[];
  failure?: (f: TutorialFrame) => string | undefined;
  hint?: (f: TutorialFrame, check: number) => string | undefined;
  stall?: string;
}

export const hillDistance = 8;
export const rollbackTolerance = .20;
const kmh = (f: TutorialFrame) => f.state.speed * 3.6;
const full = (f: TutorialFrame) => f.input.clutch >= startClutchMinimum;
const connected = (f: TutorialFrame, speed: number, gear: number) =>
  f.state.engineMode === "running" && f.state.clutchMode === "locked" && f.input.clutch === 0 &&
  f.state.gear === gear && kmh(f) >= speed;
const first: Check = { label: "1速に入れる", met: f => f.state.gear === 1 };
const parking: Check = { label: "ハンドブレーキを解除", met: f => f.input.handbrake === 0 };
const clutch: Check = { label: "クラッチを奥まで踏む", met: full };

const pedalPractice: TutorialStep[] = ([
  ["clutch", "クラッチ", "ペダルを踏むと押圧板が離れ、エンジンと車輪のつながりが切れます。"],
  ["brake", "ブレーキ", "ペダルの踏み量で、車輪を押さえる力を調整します。"],
  ["throttle", "アクセル", "走行中は踏み量に応じてエンジンに入る空気が増えます。今は停止中なので回転は上がりません。"],
] as const).map(([pedal, name, explanation]) => ({
  title: `${name}のスライドを試す`,
  guide: "ペダルの上で指を下へ滑らせて踏み、上へ滑らせて戻します。",
  initial: () => scenario({ stopped: true }),
  controls: [pedal],
  practice: pedal,
  behind: f => f.input[pedal] > 0 ? explanation : `${name}は戻っています。矢印に沿って下へスライドしてみましょう。`,
  checks: [
    { label: `下へスライドして${name}を65〜90%`, met: f => f.input[pedal] >= .65 && f.input[pedal] <= .90, duration: .16 },
    { label: "上へスライドして0%に戻す", met: f => f.input[pedal] === 0 },
  ],
}));

export const tutorialSteps: TutorialStep[] = [
  ...pedalPractice,
  {
    title: "エンジンをかけてみよう",
    guide: "クラッチを奥まで踏み、Nを確認します。「保持 オン」なら指を離し、その指で「始動」を押せます。",
    initial: () => scenario({ stopped: true }),
    controls: ["clutch", "shifter", "starter", "brake", "handbrake"],
    band: "idle",
    behind: f => f.state.engineMode === "running" ?
      "スターターがエンジンを回し、燃焼が始まりました。アイドル制御が回転を保ちます。" :
      "クラッチを切るとエンジンは車輪の負荷から離れます。Nではエンジンの力は車輪に伝わりません。",
    checks: [clutch, { label: "Nを確認", met: f => f.state.gear === 0 },
      { label: "始動して約800 rpmで1秒", met: f => f.state.engineMode === "running" && Math.abs(rpm(f) - 800) <= 80, duration: 1 }],
  },
  {
    title: "クラッチだけで進んでみよう",
    guide: "アクセルを使わずに半クラッチで待ち、5 km/hに近づいたらゆっくりつなぎ切ります。保持中は指を離しても踏み量が残ります。",
    initial: () => scenario(),
    keepPrevious: true,
    controls: ["clutch", "shifter", "handbrake", "brake"],
    behind: f => f.state.clutchMode === "locked" ?
      "両軸の回転がそろい、クラッチが同期しました。" : f.state.clutchMode === "slipping" ?
      "円盤は滑りながら力を伝えます。車輪の負荷で回転が落ち、摩擦で蓄熱します。" :
      "クラッチを切ると、フライホイールとディスクの間に隙間ができ、車輪への力が抜けます。",
    checks: [clutch, first, parking,
      { label: "滑りながら車を動かす", met: f => f.input.throttle <= .1 && f.state.clutchMode === "slipping" && f.state.speed > .035 },
      { label: "半クラッチで5 km/hに達する", met: f => kmh(f) >= 5, pauseAfter: "clutch" },
      { label: "アクセル10%以下・同期して5 km/h", met: f => f.input.throttle <= .1 && connected(f, 5, 1) }],
    stall: "クラッチを戻すのが速すぎて、タイヤの負荷に負けました。半クラッチで2秒ほど待ってみましょう。",
  },
  {
    title: "エンストさせずに止まってみよう",
    guide: "ブレーキで減速し、止まる直前にクラッチを奥まで踏んで、エンジンと車輪を切り離します。",
    initial: () => scenario({ gear: 1, speed: 1.55, parking: 0 }),
    keepPrevious: true,
    controls: ["brake", "clutch"],
    behind: f => f.state.clutchMode === "disconnected" ?
      "クラッチで駆動を切ったので、車輪だけを止めてもエンジンはアイドルを保てます。" :
      "ブレーキは車輪を減速させます。つながったままだとエンジンまで引っ張られます。",
    checks: [{ label: "ブレーキで減速", met: f => f.input.brake > 0, pauseAfter: "clutch" },
      { label: "10 km/h以下でクラッチを切る", met: f => kmh(f) <= 10 && full(f) },
      { label: "エンジンをかけたまま停車", met: f => f.state.speed === 0 && f.state.engineMode === "running" }],
    hint: (f, check) => check === 0 && full(f) ?
      "クラッチを先に切るとエンジンブレーキが効きません。次はブレーキを先に踏みましょう。" : undefined,
    stall: "車輪が止まると、つながったままのエンジンも止まります。停止する前にクラッチを切りましょう。",
  },
  {
    title: "アクセルを足してスムーズに発進",
    guide: "1速で1,200〜2,000 rpmを目安に、半クラッチからつなぎ切り、15 km/hまで加速します。",
    initial: () => scenario(),
    controls: ["shifter", "clutch", "throttle", "handbrake", "brake"],
    band: "launch",
    behind: f => f.state.clutchMode === "slipping" ?
      "半クラッチは回転差を残しながら車輪に力を渡し、発進時の負荷を和らげます。" :
      "アクセルを踏むと回転が上がります。同期後は回転と車速がギア比に応じて変わります。",
    checks: [first, { label: "アクセルで1,200〜2,000 rpm", met: f => f.input.throttle > .05 && rpm(f) >= 1200 && rpm(f) <= 2000 },
      parking, { label: "半クラッチで動き出す", met: f => f.state.clutchMode === "slipping" && f.state.speed > .05 },
      { label: "クラッチをつなぎ切って15 km/h", met: f => connected(f, 15, 1) }],
  },
  {
    title: "2速へギアチェンジ",
    guide: "1速で15〜20 km/h。アクセルを戻し、クラッチを踏んで2速へ。つなぎ直して25 km/hまで加速します。",
    initial: () => scenario({ gear: 1, speed: 15 / 3.6, parking: 0 }),
    keepPrevious: true,
    controls: ["shifter", "clutch", "throttle", "brake"],
    band: "shift",
    behind: f => f.state.gear === 2 ?
      "同じ車速でも2速は1速よりエンジン回転が低くなります。円盤の回転差が縮むと同期します。" :
      "クラッチを切ると変速機にかかる力が抜け、シンクロが変速時の軸の回転をそろえます。",
    checks: [{ label: "1速・15 km/h以上", met: f => f.state.gear === 1 && kmh(f) >= 14.9 },
      { label: "アクセルを戻す", met: f => f.input.throttle <= .03, pauseAfter: "clutch" }, clutch,
      { label: "2速に入れる", met: f => f.state.gear === 2 },
      { label: "つなぎ直して25 km/h", met: f => connected(f, 25, 2) }],
    hint: (f, check) => check < 4 && full(f) && f.input.throttle > .12 ?
      "クラッチを切る前にアクセルを戻すと、空ぶかしを防げます。" : undefined,
  },
  {
    title: "坂道発進",
    guide: "保持したまま2,000〜2,500 rpmへ。半クラッチで車体が沈んだら解除し、8 m先まで登ります。",
    initial: () => scenario({ grade: .10 }),
    controls: ["shifter", "clutch", "throttle", "handbrake", "brake"],
    band: "hill",
    behind: f => f.input.handbrake > 0 && hillSurplus(f) > 220 ?
      "駆動力が坂の負荷を超えると後ろが沈みます。ハンドブレーキを解除する合図です。" :
      "坂では重力が車を後ろへ引きます。ハンドブレーキで保持し、半クラッチで上る力を作ります。",
    checks: [first,
      { label: "保持したまま2,000〜2,500 rpm", met: f => f.input.handbrake > 0 && rpm(f) >= 2000 && rpm(f) <= 2500 },
      { label: "駆動力を作り、車体が沈む", met: f => f.input.handbrake > 0 && f.state.speed === 0 &&
        hillSurplus(f) > 220 && f.suspension > .13, pauseAfter: "handbrake" },
      { label: "解除して、後退20 cm以内で8 m登る", met: f => f.input.handbrake === 0 &&
        f.state.engineMode === "running" && f.distance >= hillDistance && f.rollback <= rollbackTolerance }],
    failure: f => f.rollback > rollbackTolerance ? "先に解除すると後退します。車体が沈んでから解除しましょう。" : undefined,
  },
];

export function diagnoseStall(f: TutorialFrame): string {
  if (f.input.brake > 0 && f.input.clutch < startClutchMinimum)
    return "クラッチがつながったままブレーキで減速し、車輪がエンジンの回転を引き下ろしました。";
  if (f.input.grade > 0)
    return "坂の負荷に対して駆動力が足りず、クラッチ越しにエンジンの回転が落ちました。";
  return "クラッチをつないだときの車輪の負荷で回転が落ち、エンジンが燃焼を続けられなくなりました。";
}
