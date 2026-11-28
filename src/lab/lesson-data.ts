import { initialState, parameters as p, RPM_TO_RAD_PER_SECOND } from "../physics";
import type { DriverInput, Gear, SimulationState } from "../physics";

export type Control = "shifter" | "clutch" | "throttle" | "brake" | "starter" | "handbrake";
export type Band = "idle" | "launch" | "hill" | "shift" | "red";
export const bands: Record<Band, [number, number]> = {
  idle: [650, 950], launch: [1500, 2000], hill: [2000, 2500], shift: [2500, 3000], red: [p.engine.redlineRpm, 8000],
};
export type Frame = { state: SimulationState; input: DriverInput; distance: number; heat?: number };
export interface Checkpoint {
  title: string;
  explain: string;
  controls: Control[];
  band?: Band;
  done: (frame: Frame) => boolean;
  demo: (initial: Frame, seconds: number) => Partial<DriverInput>;
  hold?: number;
  allowStall?: boolean;
  prepare?: () => Frame;
}
export interface Lesson {
  title: string;
  seed: () => Frame;
  checks: Checkpoint[];
  sequence?: () => Frame;
  prefix?: Checkpoint[];
}

export const rpm = (frame: Frame) => frame.state.engineSpeed / RPM_TO_RAD_PER_SECOND;
export const hillReadySurplus = 220;
export function hillForce(frame: Frame) {
  return p.vehicle.mass * p.vehicle.gravity * Math.sin(Math.atan(frame.input.grade));
}
export function hillSurplus(frame: Frame) {
  return frame.state.wheelTorque / p.vehicle.tireRadius - hillForce(frame);
}

export function scenario({ gear = 0, speed = 0, stopped = false, parking = 1, grade = 0 }: {
  gear?: Gear; speed?: number; stopped?: boolean; parking?: number; grade?: number;
} = {}): Frame {
  const spinning = gear !== 0 && speed > 0 ? speed * p.drivetrain.ratios[gear] *
    p.drivetrain.finalDrive / p.vehicle.tireRadius / RPM_TO_RAD_PER_SECOND : p.engine.idleRpm;
  return {
    state: initialState({ gear, speed, rpm: stopped ? 0 : spinning }),
    input: { gear, throttle: 0, clutch: 0, brake: 0, handbrake: parking, grade, starter: false },
    distance: 0,
  };
}

const neutral: Checkpoint = {
  title: "シフトをNへ", explain: "変速機をニュートラルにすると、エンジンの力が車輪に伝わらなくなります。",
  controls: ["shifter"], done: f => f.state.gear === 0, demo: () => ({ gear: 0 }),
};
const pressClutch: Checkpoint = {
  title: "クラッチを奥まで踏む", explain: "押圧板が離れ、エンジンと変速機の摩擦のつながりが切れます。",
  controls: ["clutch"], done: f => f.input.clutch === 1,
  demo: (_, t) => ({ clutch: Math.min(1, t / .8) }),
};
const start: Checkpoint = {
  title: "Nのままクラッチとブレーキを踏み、始動",
  explain: "クラッチを一番奥まで踏み、ブレーキで車を保持します。スターターがエンジンを回し、燃焼が始まります。",
  controls: ["shifter", "clutch", "brake", "starter"], band: "idle",
  done: f => f.state.engineMode === "running",
  demo: (_, t) => ({ gear: 0, throttle: 0, clutch: 1, brake: .5, starter: t > .55 }),
};
const releaseClutch: Checkpoint = {
  title: "ゆっくりクラッチを戻す", explain: "押圧板がディスクを押し、摩擦で力を伝える準備ができます。Nでは車輪に力は伝わりません。",
  controls: ["clutch"], done: f => f.input.clutch === 0,
  demo: (_, t) => ({ clutch: Math.max(0, 1 - t / 1.15) }),
};
function rev(band: "launch" | "hill" | "shift" = "launch", controls: Control[] = ["throttle"]): Checkpoint {
  const [low, high] = bands[band];
  return {
    title: `${low.toLocaleString("ja-JP")}〜${high.toLocaleString("ja-JP")} rpmへ`,
    explain: "アクセルを踏むと吸い込む空気が増え、エンジンが回転を上げて力を出す準備をします。",
    controls, band, done: f => rpm(f) >= low && rpm(f) <= high,
    demo: (_, t) => ({ throttle: (band === "hill" ? .43 : band === "shift" ? .52 : .34) * Math.min(1, t / .7) }),
  };
}
const returnIdle: Checkpoint = {
  title: "アクセルを戻してアイドルへ", explain: "吸気量が減ると回転が落ち、アイドル制御が約800 rpmを保ちます。",
  controls: ["throttle"], band: "idle", done: f => f.input.throttle === 0 && rpm(f) < 950,
  demo: (f, t) => ({ throttle: Math.max(0, f.input.throttle * (1 - t / .6)) }),
};
function selectGear(gear: Gear): Checkpoint {
  return {
    title: `クラッチを切って${gear}速へ`, controls: ["clutch", "shifter", "throttle"], done: f => f.state.gear === gear,
    explain: "クラッチを切ると変速機への力が抜け、シンクロが回転をそろえます。低いギアほど車輪に大きな力を伝えます。",
    demo: (_, t) => ({ clutch: Math.min(1, t * 2), throttle: 0, brake: 0, ...(t > .55 ? { gear } : {}) }),
  };
}
const releaseParking: Checkpoint = {
  title: "ハンドブレーキを解除", explain: "ハンドブレーキは車輪を機械的に保持します。平地で周囲の安全を確認して解除します。",
  controls: ["handbrake", "throttle", "clutch"], done: f => f.input.handbrake === 0,
  demo: (_, t) => ({ handbrake: t < .4 ? 1 : 0 }),
};
const bite: Checkpoint = {
  title: "半クラッチ帯で滑りを観察", explain: "回転差がある円盤がすべりながら力を伝えます。摩擦で熱が生まれ、回転数も少し落ちます。",
  controls: ["clutch", "throttle"], band: "launch",
  done: f => f.state.clutchMode === "slipping" && f.input.clutch >= .50 && f.input.clutch < .68 && f.state.clutchTorque > 0,
  demo: (_, t) => ({ throttle: .39, clutch: Math.max(.57, 1 - .45 * t) }),
};
const creep: Checkpoint = {
  title: "保持を外し、半クラッチで動き出す",
  explain: "ハンドブレーキを解除すると、滑りながら伝わる力で車が前に動きます。",
  controls: ["handbrake", "clutch", "throttle"], band: "launch",
  done: f => f.input.handbrake === 0 && f.state.clutchMode === "slipping" && f.state.speed >= 1 / 3.6,
  demo: () => ({ handbrake: 0, clutch: .57, throttle: .39 }),
};
const observeSlip: Checkpoint = {
  title: "半クラッチのまま数メートル進む",
  explain: "滑りながら力を渡す間も車は進みます。回転差と蓄熱を見比べましょう。",
  controls: ["clutch", "throttle"], band: "launch",
  done: f => f.state.clutchMode === "slipping" && f.state.speed * 3.6 >= 5 && f.distance >= 4,
  demo: () => ({ throttle: .44, clutch: .55 }),
};
const launch: Checkpoint = {
  title: "半クラッチからゆっくりつなぐ", explain: "車輪が回り始めると両軸の回転差が縮みます。同期したらクラッチから指を離します。",
  controls: ["clutch", "throttle"], band: "launch",
  done: f => f.state.speed > 1.3 && f.state.clutchMode === "locked" && f.input.clutch === 0,
  demo: (f, t) => ({ throttle: .48, clutch: t < 1.3 ?
    Math.max(.55, f.input.clutch - .68 * t) : Math.max(0, .55 * (1 - (t - 1.3) / 2)) }),
};
const rolling = () => scenario({ gear: 1, speed: 3.2, parking: 0 });
const stallStop: Checkpoint = {
  title: "クラッチを切らずブレーキ（エンストを体験）", explain: "ブレーキの摩擦は車を減速させます。クラッチがつながっていると、車輪がエンジンの回転まで引き下ろします。",
  controls: ["brake"], allowStall: true, done: f => f.state.engineMode === "stalled",
  demo: (_, t) => ({ clutch: 0, throttle: 0, brake: Math.min(.55, t * 2.5) }),
};
const safeStop: Checkpoint = {
  title: "クラッチを切ったまま停止", explain: "クラッチで駆動を切り、ブレーキの摩擦で車の運動エネルギーを熱に変えます。",
  controls: ["clutch", "brake"], prepare: rolling,
  done: f => f.input.clutch === 1 && f.input.brake > 0 && f.state.speed === 0 && f.state.engineMode === "running",
  demo: (_, t) => ({ clutch: Math.min(1, t * 4), brake: t > .3 ? .55 : 0 }),
};
const reengage: Checkpoint = {
  title: "アクセルを合わせてつなぐ", explain: "同じ車速でも段を変えると入力軸の回転数が変わり、回転差が小さいほど滑らかにつながります。",
  controls: ["throttle", "clutch"], band: "shift",
  done: f => f.state.clutchMode === "locked" && f.input.clutch === 0 && f.state.speed > 1,
  demo: (_, t) => ({ throttle: .51, clutch: Math.max(0, 1 - t / 1.7) }),
};
const shiftSeed = () => scenario({ gear: 1, speed: 5.9, parking: 0 });
const speedUpInSecond: Checkpoint = {
  title: "2速で回転を上げて次の変速に備える",
  explain: "2速でシフトアップの回転帯まで加速すると、3速に変えた後も回転を保てます。",
  controls: ["throttle"], band: "shift",
  done: f => f.state.gear === 2 && f.state.clutchMode === "locked" && rpm(f) >= bands.shift[0],
  demo: () => ({ throttle: .72 }),
};
const cruiseInThird: Checkpoint = {
  title: "3速で巡航する",
  explain: "3速で両軸が同期すると、低い段より少ない回転数で走れます。",
  controls: ["throttle", "clutch"], hold: 2,
  done: f => f.state.gear === 3 && f.state.clutchMode === "locked" && f.state.speed > 1,
  demo: () => ({ throttle: .43 }),
};
const hillSeed = () => scenario({ grade: .10 });
const hillBite: Checkpoint = {
  title: "保持したまま、車体が沈むところまで戻す", explain: "駆動力が坂の重力に勝ち始めると後ろが少し沈みます。これがハンドブレーキを解除する合図です。",
  controls: ["clutch", "throttle"], band: "hill",
  done: f => f.input.handbrake > 0 && f.state.speed === 0 && hillSurplus(f) > hillReadySurplus,
  demo: (f, t) => ({ throttle: .62, clutch: Math.max(.49, f.input.clutch - .37 * t) }),
};
const releaseOnHill: Checkpoint = {
  title: "沈みを感じたら解除し、坂を登る", explain: "保持を外して前に動いたら、クラッチをつなぎ切ります。同期するとクラッチの蓄熱が下がり始めます。",
  controls: ["handbrake", "clutch", "throttle"], band: "hill",
  done: f => f.input.handbrake === 0 && f.state.speed > 0 && f.distance >= 8 && f.state.clutchMode === "locked",
  demo: (_, t) => ({ handbrake: 0, throttle: t < .8 ? .62 : .65, clutch: Math.max(0, .49 - Math.max(0, t - .45) * .24) }),
};

const off = () => scenario({ stopped: true });
export const lessons: Lesson[] = [
  { title: "エンジン始動", seed: () => scenario({ gear: 1, stopped: true }), checks: [neutral, pressClutch, start] },
  { title: "アクセル", seed: () => scenario(), sequence: off, prefix: [pressClutch, start], checks: [rev(), returnIdle] },
  { title: "クラッチ", seed: () => scenario(), sequence: off, prefix: [pressClutch, start], checks: [pressClutch, releaseClutch] },
  { title: "半クラッチ", seed: () => scenario(), sequence: off, prefix: [pressClutch, start], checks: [selectGear(1), rev("launch", ["throttle", "clutch"]), bite, creep, observeSlip] },
  { title: "平地発進", seed: () => scenario(), sequence: off, prefix: [pressClutch, start], checks: [selectGear(1), rev("launch", ["throttle", "clutch"]), releaseParking, launch] },
  { title: "停止", seed: rolling, sequence: () => scenario(), prefix: [selectGear(1), rev("launch", ["throttle", "clutch"]), releaseParking, launch], checks: [stallStop, safeStop] },
  { title: "変速", seed: shiftSeed, checks: [selectGear(2), reengage, speedUpInSecond, selectGear(3), reengage, cruiseInThird] },
  { title: "坂道発進", seed: hillSeed, sequence: () => scenario({ stopped: true, grade: .10 }), prefix: [pressClutch, start], checks: [selectGear(1), rev("hill", ["throttle", "clutch"]), hillBite, releaseOnHill] },
];
