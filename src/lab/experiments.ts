import { FIXED_DT, initialState, parameters, RPM_TO_RAD_PER_SECOND } from "../physics";
import type { DriverInput, Gear, SimulationState } from "../physics";

export const idle: DriverInput = {
  gear: 0, throttle: 0, clutch: 1, brake: 0, handbrake: 0, grade: 0, starter: false,
};

interface Experiment {
  label: string;
  duration: number;
  start: (gear: Gear) => SimulationState;
  controls: (tick: number) => DriverInput;
  takeaway: string;
}

interface Chapter {
  id: string;
  title: string;
  introduction: string;
  watch: string;
  experiments: readonly Experiment[];
}

const first: DriverInput = { ...idle, gear: 1 };

const dump: Experiment = {
  label: "一気につなぐ", duration: 2, start: gear => initialState({ gear }),
  controls: tick => ({ ...first, clutch: tick * FIXED_DT < 0.5 ? 1 : 0 }),
  takeaway: "止まっている車輪を急に回そうとすると、エンジンに負荷がかかります。この実験では低回転が続き、エンストします。",
};

const launch: Experiment = {
  label: "半クラッチで発進", duration: 4, start: gear => initialState({ gear }),
  controls: tick => ({
    ...first, throttle: 0.48,
    clutch: 0.55 * (1 - Math.min(1, Math.max(0, (tick * FIXED_DT - 1.5) / 2))),
  }),
  takeaway: "半クラッチで車輪を先に動かすと、2本の回転数が徐々に近づきます。同期したあと、クラッチの発熱は止まります。",
};

function coast(gear: 1 | 4): Experiment {
  const speed = 10;
  const ratio = parameters.drivetrain.ratios[gear] * parameters.drivetrain.finalDrive;
  return {
    label: `${gear}速でアクセルオフ`, duration: 3,
    start: () => initialState({ gear, speed, rpm: speed * ratio / parameters.vehicle.tireRadius / RPM_TO_RAD_PER_SECOND }),
    controls: () => ({ ...idle, gear, clutch: 0 }),
    takeaway: `36 km/h からアクセルを離すと、車輪トルクが負になります。${gear === 1 ? "4速と比べて車速が速く落ちます。" : "1速と比べて減速が穏やかです。"}`,
  };
}

const hill: DriverInput = { ...first, throttle: 0.85, grade: 0.1 };
const hillLaunch: Experiment = {
  label: "駆動力を作ってから解除", duration: 1.45, start: gear => initialState({ gear }),
  controls: tick => {
    const time = tick * FIXED_DT;
    return { ...hill, clutch: time < 0.5 ? 1 : 0.42, handbrake: time < 0.85 ? 1 : 0 };
  },
  takeaway: "まずハンドブレーキで停止を保ち、半クラッチで駆動力を作ります。解除時に駆動力が坂の抵抗を上回っているので、車は前へ進みます。",
};

export const chapters: readonly Chapter[] = [
  {
    id: "0", title: "直結実験",
    introduction: "空回りしているエンジンを、止まっている駆動系につなぐとどうなるでしょうか。",
    watch: "接続した瞬間から、エンジン回転がどのくらい落ちるか観察しましょう。",
    experiments: [dump],
  },
  {
    id: "1", title: "回転とトルク",
    introduction: "回転数は回る速さ、トルクは軸を回す力の強さです。アクセルでエンジン回転を変えてみましょう。",
    watch: "ニュートラルでは、エンジン回転が上がっても車輪トルクはゼロです。",
    experiments: [{
      label: "空ぶかしとアイドル", duration: 4, start: gear => initialState({ gear }),
      controls: tick => ({ ...idle, throttle: tick * FIXED_DT < 0.8 ? 0.55 : 0 }),
      takeaway: "アクセルを離すと損失で回転が落ち、アイドル制御で約800 rpmへ戻ります。",
    }],
  },
  {
    id: "2", title: "歯車とギア比",
    introduction: "車速が同じでも、ギア比が大きいほど入力軸は速く回ります。1速と4速で減速を比べましょう。",
    watch: "同じ36 km/hから始め、回転数・車輪トルク・減速の違いを比べましょう。",
    experiments: [coast(1), coast(4)],
  },
  {
    id: "3–5", title: "発進とエンスト",
    introduction: "半クラッチで回転差を吸収しながら、止まっている車に力を伝えます。",
    watch: "エンジン側と駆動系側、2本の線がいつ重なるか見てみましょう。",
    experiments: [launch, dump, {
      label: "発進して停止", duration: 5.5, start: gear => initialState({ gear }),
      controls: tick => tick * FIXED_DT < 4 ? launch.controls(tick) : { ...first, brake: 0.75 },
      takeaway: "停止前にクラッチを切ると、車輪が止まってもエンジンはアイドル回転を保ちます。",
    }],
  },
  {
    id: "8", title: "坂道発進",
    introduction: "10%の上り坂では、クラッチを切っている間も重力が車を後ろへ引きます。",
    watch: "ハンドブレーキを解除するタイミングで、車速の符号がどう変わるか比べましょう。",
    experiments: [hillLaunch, {
      label: "解除を早める", duration: 1.1, start: gear => initialState({ gear }),
      controls: tick => ({ ...hill, clutch: 1, handbrake: tick * FIXED_DT < 0.5 ? 1 : 0 }),
      takeaway: "駆動力がない状態で保持を解除すると、重力が抵抗を上回り車は後退します。",
    }],
  },
];
