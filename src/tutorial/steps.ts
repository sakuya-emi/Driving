import { hillReadySurplus, hillSurplus, rpm, scenario } from "../lab/lesson-data";
import type { Band, Control, Frame } from "../lab/lesson-data";
import { startClutchMinimum } from "../physics/model";

export type TutorialFrame = Frame & { rollback: number; suspension: number };
interface Check {
  label: string;
  met: (frame: TutorialFrame, previous?: TutorialFrame) => boolean;
  duration?: number;
  controls?: Control[];
  band?: Band;
  input?: Control;
  confirm?: string;
  expectsStall?: boolean;
}
export interface TutorialStep {
  number: number;
  title: string;
  guide: string;
  initial: () => Frame;
  keepPrevious?: boolean;
  controls: Control[];
  practice?: "clutch" | "brake" | "throttle";
  behind: (frame: TutorialFrame) => string;
  band?: Band;
  checks: Check[];
  failure?: (frame: TutorialFrame) => string | undefined;
  stall?: string;
  next?: { button: string; result: string };
}

export const hillDistance = 8;
export const rollbackTolerance = .20;
export const shiftStartSpeed = 22;
export const shiftGoalSpeed = 25;
const kmh = (f: TutorialFrame) => f.state.speed * 3.6;
const full = (f: TutorialFrame) => f.input.clutch >= startClutchMinimum;
const connected = (f: TutorialFrame, speed: number, gear: number) =>
  f.state.engineMode === "running" && f.state.clutchMode === "locked" && f.input.clutch === 0 &&
  f.state.gear === gear && kmh(f) >= speed;
const parked = () => scenario({ stopped: true });
const cut = () => {
  const frame = scenario();
  return { ...frame, input: { ...frame.input, clutch: 1 } };
};
const first: Check = { label: "クラッチを切ったまま1速へ", met: f => f.state.gear === 1, controls: ["clutch", "shifter"] };
const parking: Check = { label: "ハンドブレーキを解除", met: f => f.input.handbrake === 0 };
const clutch: Check = { label: "クラッチを奥まで踏む", met: full, controls: ["clutch"] };
const parkingOn: Check = {
  label: "ハンドブレーキがONか確認", confirm: "ハンドブレーキONを確認",
  met: f => f.input.handbrake > 0, controls: [],
};

const pedalPractice: TutorialStep[] = ([
  ["clutch", "クラッチ", "ペダルを踏むと押圧板が離れ、エンジンと車輪のつながりが切れます。"],
  ["brake", "ブレーキ", "踏み量に応じて車輪を押さえる力が変わります。"],
  ["throttle", "アクセル", "エンジンがかかっていると回転が上がります。いまは停止中です。"],
] as const).map(([pedal, name, explanation]) => ({
  number: 0,
  title: `${name}のスライド練習`,
  guide: "下へスライドして踏み、上へスライドして戻します。",
  initial: parked,
  controls: [pedal],
  practice: pedal,
  behind: f => f.input[pedal] > 0 ? explanation : `${name}が戻っています。`,
  checks: [
    { label: "下へスライドして65〜90%", met: f => f.input[pedal] >= .65 && f.input[pedal] <= .90, duration: .16, input: pedal },
    { label: "上へスライドして0%に戻す", met: f => f.input[pedal] === 0, input: pedal },
  ],
}));

export const tutorialSteps: TutorialStep[] = [
  {
    number: 0,
    title: "MT車の仕組みを体験しよう",
    guide: "ペダルを練習してから、始動・発進・変速・坂道発進に進みます。",
    initial: parked, controls: [],
    behind: () => "クラッチはエンジンと車輪のつながりを調整します。操作と断面図を見比べましょう。",
    checks: [{ label: "ペダルの操作を練習する", confirm: "練習を始める", met: () => true }],
  },
  ...pedalPractice,
  {
    number: 1,
    title: "エンジンをかけよう",
    guide: "ブレーキから順に安全を確認して始動します。",
    initial: parked, controls: ["clutch", "starter", "brake"], band: "idle",
    behind: f => f.state.engineMode === "running" ?
      "燃焼が始まり、アイドル制御が約800 rpmを保ちます。" :
      "Nと切断したクラッチで、始動時の力が車輪に伝わりません。",
    checks: [
      { label: "フットブレーキを踏む", met: f => f.input.brake > 0, controls: ["brake"], input: "brake" },
      parkingOn,
      { label: "ギアがNか確認", confirm: "Nを確認", met: f => f.state.gear === 0, controls: [] },
      { ...clutch, controls: ["clutch", "starter", "brake"] },
      { label: "始動して約800 rpmで1秒", met: f => f.state.engineMode === "running" && Math.abs(rpm(f) - 800) <= 80, duration: 1 },
    ],
  },
  {
    number: 2,
    title: "クラッチを切って変速を試そう",
    guide: "クラッチを踏んだまま、好きな2つのギアを選びます。",
    initial: scenario, controls: ["clutch", "shifter"],
    behind: f => f.input.clutch >= startClutchMinimum ?
      "押圧板が離れ、ディスクに力が伝わりません。停車したままギアを変えられます。" :
      "クラッチを踏むと、断面図のプレートが離れます。",
    checks: [
      clutch,
      { label: "クラッチを切ったまま好きなギアへ", met: f => full(f) && f.state.gear !== 0 },
      { label: "クラッチを切ったまま別のギアへ", met: (f, last) => full(f) && f.state.gear !== 0 && f.state.gear !== last?.state.gear },
      { label: "Nに戻す", met: f => f.state.gear === 0 },
    ],
  },
  {
    number: 3,
    title: "あえてエンストさせよう",
    guide: "ハンドブレーキで停車したまま、1速でクラッチを素早く戻します。",
    initial: cut, controls: ["clutch", "shifter"],
    behind: f => f.state.engineMode === "stalled" ?
      "車輪は停止中。円盤を急につなぐと、その負荷でフライホイールの回転も落ち、燃焼が止まります。" :
      "ハンドブレーキで車輪は止まっています。回っているフライホイールに車輪をつなぐとどうなるでしょう。",
    checks: [first, { label: "クラッチを素早く戻し、回転が止まるのを観察", met: f => f.state.engineMode === "stalled", expectsStall: true, controls: ["clutch"] }],
    next: { button: "理由を確認して次へ", result: "車輪の負荷でエンジンが止まりました" },
  },
  {
    number: 4,
    title: "ゆっくり離して進もう",
    guide: "半クラッチで進み、5 km/h付近でゆっくりつなぎます。",
    initial: scenario, controls: ["clutch", "shifter", "handbrake"],
    behind: f => f.state.clutchMode === "locked" ? "両軸の回転がそろい、同期しました。" :
      f.state.clutchMode === "slipping" ? "ディスクが滑りながら車輪に力を渡し、回転差が縮まります。" :
      "クラッチを切ると、フライホイールとディスクの間に隙間ができます。",
    checks: [clutch, first, parking,
      { label: "半クラッチで動き出す", met: f => f.state.clutchMode === "slipping" && f.state.speed > .035 },
      { label: "半クラッチで5 km/h付近まで待つ", met: f => kmh(f) >= 5 },
      { label: "ゆっくり戻し、同期して5 km/h", met: f => connected(f, 5, 1) }],
    stall: "クラッチを戻すのが速すぎました。半クラッチで回転差が縮むまで待ちましょう。",
  },
  {
    number: 4,
    title: "エンストさせずに止まろう",
    guide: "実車ではブレーキで減速し、徐行になったらクラッチ。ここでは徐行から練習します。",
    initial: () => scenario({ gear: 1, speed: 1.55, parking: 0 }),
    keepPrevious: true,
    controls: ["brake", "clutch"],
    behind: f => f.state.clutchMode === "disconnected" ?
      "駆動を切ると車輪だけを止められ、エンジンは回り続けます。" :
      "つながったまま車輪を止めると、エンジンの回転も落ちます。",
    checks: [{ ...clutch, label: "徐行中なので先にクラッチを切る" },
      { label: "クラッチを切ったままブレーキで停車", met: f => full(f) && f.input.brake > 0 && f.state.speed === 0 }],
    stall: "車輪と一緒にエンジンも止まりました。徐行になったらクラッチを切ってください。",
    next: { button: "停止を確認して次へ", result: "0.0 km/h・エンジンは回転中" },
  },
  {
    number: 4,
    title: "アクセルを足して発進しよう",
    guide: "1,500〜2,000 rpmを目安に半クラッチで動き出し、15 km/hまで加速します。",
    initial: scenario, controls: ["shifter", "clutch", "throttle", "handbrake"], band: "launch",
    behind: f => f.state.clutchMode === "slipping" ?
      "半クラッチは回転差を残しながら力を渡し、急な負荷を和らげます。" :
      "アクセルで回転を上げて、車輪を動かす力を用意します。",
    checks: [clutch, first,
      { label: "クラッチを切ったまま1,500〜2,000 rpmへ", met: f => full(f) && rpm(f) >= 1500 && rpm(f) <= 2000, controls: ["clutch", "throttle"] },
      { ...parking, controls: ["handbrake", "throttle"] },
      { label: "半クラッチで動き出す", met: f => f.state.clutchMode === "slipping" && f.state.speed > .05 },
      { label: "半クラッチで5 km/h付近まで進む", met: f => kmh(f) >= 5 },
      { label: "クラッチをつなぎ切って15 km/h", met: f => connected(f, 15, 1) }],
  },
  {
    number: 5,
    title: "2速へギアチェンジ",
    guide: `1速・${shiftStartSpeed} km/hから練習。クラッチを切って2速へ入れ、${shiftGoalSpeed} km/hまで加速します。`,
    initial: () => scenario({ gear: 1, speed: shiftStartSpeed / 3.6, parking: 0 }),
    controls: ["shifter", "clutch", "throttle", "brake"],
    behind: f => f.state.gear === 2 ?
      "同じ車速でも2速は回転が低くなります。つなぎ直すと両軸の回転がそろいます。" :
      "クラッチを切るとエンジンブレーキが抜け、車は惰性で進みます。",
    checks: [
      { label: "アクセル0%でクラッチを奥まで踏む", met: f => f.input.throttle <= .03 && full(f), controls: ["clutch"], band: "shift" },
      { label: "クラッチを切ったまま2速へ", met: f => full(f) && f.state.gear === 2, controls: ["clutch", "shifter"] },
      { label: `アクセルを足してつなぎ、${shiftGoalSpeed} km/hへ`, met: f => connected(f, shiftGoalSpeed, 2) },
    ],
  },
  {
    number: 6,
    title: "坂道発進",
    guide: "ハンドブレーキで保持し、車体が沈む合図を確かめてから解除します。",
    initial: () => scenario({ grade: .10 }),
    controls: ["shifter", "clutch", "throttle", "handbrake", "brake"], band: "hill",
    behind: f => f.input.handbrake > 0 && hillSurplus(f) > hillReadySurplus ?
      "駆動力が坂の抵抗を超え、後ろが沈みます。ハンドブレーキを解除できます。" :
      "重力は車を後ろへ引きます。半クラッチで坂を上る駆動力を作ります。",
    checks: [
      parkingOn,
      { label: "アクセルで2,000〜2,500 rpmへ", met: f => f.input.handbrake > 0 && rpm(f) >= 2000 && rpm(f) <= 2500, controls: ["throttle"] },
      { ...clutch, controls: ["clutch", "throttle"] }, first,
      { label: "半クラッチで沈むところを探す", met: f => f.input.handbrake > 0 && f.state.speed === 0 &&
        hillSurplus(f) > hillReadySurplus && f.suspension > .13, controls: ["clutch", "throttle"] },
      { label: "沈んだらハンドブレーキを解除", met: f => f.input.handbrake === 0 },
      { label: "半クラッチを保ち、5 km/hまで進む", met: f => kmh(f) >= 5, controls: ["throttle", "brake", "handbrake"] },
      { label: "クラッチをつなぎ切り、8 m登る", met: f => f.input.handbrake === 0 &&
        connected(f, 0, 1) && f.distance >= hillDistance && f.rollback <= rollbackTolerance },
    ],
    failure: f => f.rollback > rollbackTolerance ? "車が後退しました。沈みの合図を待ち、解除後は半クラッチで上る力を保ちましょう。" : undefined,
  },
];

export function diagnoseStall(f: TutorialFrame): string {
  if (f.input.brake > 0 && f.input.clutch < startClutchMinimum)
    return "クラッチがつながったままブレーキで減速し、車輪がエンジンの回転を引き下ろしました。";
  if (f.input.grade > 0)
    return "坂の負荷に対して駆動力が足りず、クラッチ越しにエンジンの回転が落ちました。";
  return "クラッチをつないだときの車輪の負荷で回転が落ち、エンジンが燃焼を続けられなくなりました。";
}
