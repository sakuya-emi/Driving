# クラッチラボ

クラッチラボは、MT車の発進・半クラッチ・エンストなどを、操作手順とその結果をつなぐ因果モデルで学ぶための教材です。

## Phase 0 の開発

Node.js 20.19 以降の 20 系、または 22.12 以降を使用します。検証環境は Node.js 24.22.3 です。

```sh
npm ci
npm run typecheck
npm test
```

```text
src/physics/
  index.ts              公開 API
  types.ts              操作入力と状態の型
  parameters.ts         物理パラメータと単位換算
  model.ts              トルクと抵抗の計算
  simulation.ts         固定刻み積分と状態遷移
  simulation.test.ts    走行シナリオと境界条件
docs/
  phase-0-requirements.md  元の依頼の仕様とプロジェクト文脈
  phase-0-design.md        方程式、符号規約、近似
  physics-parameters.md   全パラメータと根拠
  ChatGPT.md              Codex の作業記録
```

TypeScript、Vite、Vitest の依存関係はロックファイルで固定しています。ブラウザーのエントリーポイントと静的ビルドは画面実装の段階で追加します。描画からは `initialState()` で初期化し、必要な固定刻みの回数だけ `step(state, input)` を呼びます。
