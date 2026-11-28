# Phase 0 物理パラメータ一覧

定義は [parameters.ts](../src/physics/parameters.ts) に集約。代表値は特定車種への当てはめではなく、このモデルが想定するコンパクトMT車の目安。教育用の仮定は実測未校正。依頼値には Phase 0 の明示された要求・目安を示す。

| 分類 | 定数 | 値 | 根拠 |
| --- | --- | --- | --- |
| 依頼値 | `FIXED_DT` | 1/240 s | 描画と独立した固定刻み |
| 単位換算 | `RPM_TO_RAD_PER_SECOND` | 2π/60 | 1回転は2π rad、1分は60秒 |
| 教育用の仮定 | `engine.inertia` | 0.20 kg·m² | クランクとフライホイールをまとめた慣性 |
| 依頼値 | `engine.idleRpm` | 800 rpm | アイドル目標 |
| 教育用の仮定 | `engine.idleGain` | 1.8 Nm/(rad/s) | 回転不足への比例補正 |
| 教育用の仮定 | `engine.idleTorqueLimit` | 34 Nm | 過負荷をアイドルだけで支えないよう上限化 |
| 教育用の仮定 | `engine.idleThrottleFade` | 0.20 | 開度20%で補正終了 |
| 依頼値 | `engine.stallEnterRpm` | 500 rpm | 低回転判定の入口 |
| 教育用の仮定 | `engine.stallRecoverRpm` | 550 rpm | 50 rpm のヒステリシスで閾値付近のタイマー反復を抑える |
| 依頼値 | `engine.stallDelay` | 0.3 s | 低回転判定の継続時間 |
| 教育用の仮定 | `engine.fullThrottle` | 下表 | 1.5 L 自然吸気相当で最大150 Nmという依頼値に合わせた合成曲線 |
| 教育用の仮定 | `engine.lossConstant` | 9 Nm | 閉スロットル損失の定数項 |
| 教育用の仮定 | `engine.lossSlope` | 0.055 Nm/(rad/s) | 閉スロットル損失の回転依存 |
| 教育用の仮定 | `engine.overrunLossAtIdle` | 0.35 | 同期・アクセル全戻しのとき、800 rpm以下で従来のエンジン損失の35%。低速で変速を始める余裕を作る |
| 教育用の仮定 | `engine.overrunFullLossRpm` | 3,000 rpm | 800〜3,000 rpmの間で従来の損失に線形復帰。アクセル0〜20%でも補正を線形で解除 |
| 教育用の仮定 | `clutch.staticFriction` | 0.34 | 乾式クラッチの静止摩擦として仮置き |
| 教育用の仮定 | `clutch.dynamicFriction` | 0.28 | 静止容量を下回る条件を満たす |
| 実車の代表値 | `clutch.effectiveRadius` | 0.09 m | 乗用車用摩擦面の代表的な有効半径 |
| 実車の代表値 | `clutch.frictionFaces` | 2 | 単板クラッチの表裏 |
| 教育用の仮定 | `clutch.maxClampForce` | 5000 N | 全押圧時の静止容量306 Nm、動摩擦容量252 Nm |
| 教育用の仮定 | `clutch.bitePedal` | 0.70 | 踏量70%未満で接触を開始 |
| 教育用の仮定 | `clutch.fullClampPedal` | 0.15 | 踏量15%以下で全押圧 |
| 教育用の仮定 | `clutch.clampExponent` | 2 | 二乗曲線で初期接触付近を穏やかにする |
| 数値計算上の仮定 | `clutch.syncTolerance` | 10⁻⁸ rad/s | 浮動小数点の同期判定許容差 |
| 実車の代表値 | `drivetrain.ratios` | 3.55 / 1.95 / 1.28 / 0.97 / 0.77 | 一般的な5速MTの1〜5速に相当 |
| 実車の代表値 | `drivetrain.finalDrive` | 4.10 | 終減速比 |
| 実車の代表値 | `drivetrain.efficiency` | 0.88 | 依頼の0.85〜0.90の範囲内 |
| 教育用の仮定 | `drivetrain.inputInertia` | 0.015 kg·m² | クラッチ下流の変速機入力軸換算慣性 |
| 教育用の仮定 | `drivetrain.wheelInertia` | 3.6 kg·m² | 車輪回転速度で表した全車輪相当慣性 |
| 実車の代表値 | `vehicle.mass` | 1200 kg | 小型乗用車の質量 |
| 実車の代表値 | `vehicle.tireRadius` | 0.30 m | タイヤの有効転がり半径 |
| 実車の代表値 | `vehicle.dragArea` | 0.65 m² | 乗用車の Cd と前面投影面積の積 |
| 実車の代表値 | `vehicle.rollingCoefficient` | 0.012 | 舗装路の乗用車用タイヤの目安 |
| 教育用の仮定 | `vehicle.footBrakeForce` | 9000 N | フットブレーキ最大容量 |
| 教育用の仮定 | `vehicle.handBrakeForce` | 2800 N | 10%上りで半クラッチ時も保持できる容量 |
| 出典のある値 | `vehicle.airDensity` | 1.225 kg/m³ | ISO 2533 標準大気の海面密度 |
| 出典のある値 | `vehicle.gravity` | 9.80665 m/s² | BIPM SI Brochure の標準重力加速度 |

| 全開時の rpm | 0 | 500 | 800 | 1500 | 2500 | 3500 | 4500 | 5500 | 6500 | 7000 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 正味トルク [Nm] | 0 | 38 | 63 | 97 | 124 | 140 | 150 | 143 | 122 | 0 |

7000 rpm を超えると全開時の正味トルクを末端値の0 Nmへ固定する。回転リミッターの実機制御は扱わない。


v5の教育用の仮定：レッドライン6,800 rpm、開度と無負荷回転数の指数1.7、空気量によるトルク制限勾配0.018 Nm/rpmと全開側加算0.09 Nm/rpm、変速押圧上限5%。発熱警告は累積10 kJから表示する。温度の実測値には換算していない。
