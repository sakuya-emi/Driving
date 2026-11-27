# クラッチラボ

MT車の発進・半クラッチ・エンストを試し、駆動系がどう反応するか学ぶための教材です。

[GitHub Pages でクラッチラボを開く](https://sakuya-emi.github.io/Driving/)

## 使い方

最初のタップで全画面と横向き固定を試みます。対応していない場合はスマートフォンを手動で横にします。

- レッスンは「見る → 一緒にやる → 一人でやる → つなげる」の4段階です。始動、アクセル、クラッチ、半クラッチ、平地発進、停止、変速、坂道発進を選べます。
- 左のHパターンで変速し、ハンドブレーキはタップで切り替えます。始動には **N＋クラッチ100%＋フットブレーキ** が必要です。
- ペダルは下へ踏み、上へ戻します。指を離すとばねで戻ります。自由練習の **保持** をオンにすると、指を離しても踏み量を保てます。
- 自由練習では勾配を0%・5%・10%に切り替えられます。リセットしても勾配は保持します。

回転数の色帯と車両の反応は学習用モデルの目安です。教習の予習・復習にお使いください。

## ローカル開発

Node.js 20.19 以降の 20 系、または 22.12 以降を使用します。GitHub Actions は Node.js 24 を使用します。

```sh
npm ci
npm run dev
npm run typecheck
npm test
npm run build
```

- `src/lab/` に指操作、シフトゲート、ガイド付きレッスン、Three.js の運転席ビュー、SVG のクラッチ断面があります。外部3D素材は [ASSETS.md](ASSETS.md) に記録しています。
- `src/physics/` は画面と独立した物理コアです。`initialState()` で初期化し、1/240秒ごとに `step(state, input)` を呼びます。
- `docs/` には [依頼内容](docs/phase-0-requirements.md)、[物理設計](docs/phase-0-design.md)、[パラメータ一覧](docs/physics-parameters.md)、[作業記録](docs/ChatGPT.md) があります。

## GitHub Pages への自動デプロイ

リポジトリの **Settings → Pages → Build and deployment → Source** には **GitHub Actions** を選択します。`main` への push、または Actions の **Deploy GitHub Pages** を `main` で手動実行すると、型検査・テスト・Vite ビルドの成功後に `dist/` が公開されます。プルリクエストでは検証とビルドを実行します。
