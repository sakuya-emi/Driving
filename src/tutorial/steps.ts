import { hillSurplus, rpm, scenario } from "../lab/lesson-data";
import type { Band, Control, Frame } from "../lab/lesson-data";
import { startClutchMinimum } from "../physics/model";

export type TutorialFrame = Frame & { rollback: number; suspension: number };
interface Check {
  label: string;
  met: (f: TutorialFrame) => boolean;
  duration?: number;
}
export interface TutorialStep {
  title: string;
  guide: string;
  initial: () => Frame;
  keepPrevious?: boolean;
  controls: Control[];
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

export const tutorialSteps: TutorialStep[] = [
  {
    title: "エンジンをかけてみよう",
    guide: "クラッチを奥まで踏み、ギアがNであることを確認してから始動します。",
    initial: () => scenario({ stopped: true }),
    controls: ["clutch", "shifter", "starter", "brake", "handbrake"],
    band: "idle",
    checks: [clutch, { label: "Nを確認", met: f => f.state.gear === 0 },
      { label: "始動して約800 rpmで1秒", met: f => f.state.engineMode === "running" && Math.abs(rpm(f) - 800) <= 80, duration: 1 }],
  },
  {
    title: "クラッチだけで進んでみよう",
    guide: "アクセルを使わずに半クラッチで待ち、5 km/hに届いたらゆっくりつなぎ切ります。",
    initial: () => scenario(),
    keepPrevious: true,
    controls: ["clutch", "shifter", "handbrake", "brake"],
    checks: [clutch, first, parking,
      { label: "滑りながら車を動かす", met: f => f.input.throttle <= .1 && f.state.clutchMode === "slipping" && f.state.speed > .035 },
      { label: "アクセル10%以下・同期して5 km/h", met: f => f.input.throttle <= .1 && connected(f, 5, 1) }],
    stall: "クラッチを戻すのが速すぎて、タイヤの負荷に負けました。半クラッチで2秒ほど待ってみましょう。",
  },
  {
    title: "エンストさせずに止まってみよう",
    guide: "ブレーキで減速し、止まる直前にクラッチを奥まで踏んで、エンジンと車輪を切り離します。",
    initial: () => scenario({ gear: 1, speed: 1.55, parking: 0 }),
    keepPrevious: true,
    controls: ["brake", "clutch"],
    checks: [{ label: "ブレーキで減速", met: f => f.input.brake > 0 },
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
    checks: [{ label: "1速・15 km/h以上", met: f => f.state.gear === 1 && kmh(f) >= 14.9 },
      { label: "アクセルを戻す", met: f => f.input.throttle <= .03 }, clutch,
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
    checks: [first,
      { label: "保持したまま2,000〜2,500 rpm", met: f => f.input.handbrake > 0 && rpm(f) >= 2000 && rpm(f) <= 2500 },
      { label: "駆動力を作り、車体が沈む", met: f => f.input.handbrake > 0 && f.state.speed === 0 &&
        hillSurplus(f) > 220 && f.suspension > .13 },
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
