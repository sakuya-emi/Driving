# クラッチラボ

MT車の発進・半クラッチ・エンストを試し、駆動系がどう反応するか学ぶための教材です。

[GitHub Pages でクラッチラボを開く](https://sakuya-emi.github.io/Driving/)

## 使い方

スマートフォンを横にすると、運転席の一画面で自由に発進を試せます。初回は操作箇所を照らすガイドが表示されます。いつでも右上の **操作ガイド** で開き直せます。

- **左手**でシフトレバーをドラッグします。1速はNから左上です。ハンドブレーキはタップで切り替わります。
- **右手**でアクセルとクラッチを上下にスワイプします。下で踏み、上で戻します。各ペダルは指を離すとばねで戻ります。指を離しても踏み量を保ちたいときは、右上の **保持** をオンにできます。操作ガイドの表示中は保持が解除されます。
- 右上の **平地** をタップすると勾配10%へ切り替わります。エンストしたらクラッチを切るかNに戻し、回転計の上の **エンジン再始動** を押します。
- キーボードでは、各ペダルにフォーカスして矢印キーを使えます。Home / End で踏み量を両端に合わせられます。シフトレバーにフォーカスして数字の0〜5でも変速できます。

車両の数値と合成音は学習用のモデルです。教習の予習・復習にお使いください。

## ローカル開発

Node.js 20.19 以降の 20 系、または 22.12 以降を使用します。GitHub Actions は Node.js 24 を使用します。

```sh
npm ci
npm run dev
npm run typecheck
npm test
npm run build
```

- `src/lab/` に指操作、シフトゲート、初回ガイド、Three.js の運転席ビュー、SVG のクラッチ断面があります。外部3D素材は [ASSETS.md](ASSETS.md) に記録しています。
- `src/physics/` は画面と独立した物理コアです。`initialState()` で初期化し、1/240秒ごとに `step(state, input)` を呼びます。
- `docs/` には [依頼内容](docs/phase-0-requirements.md)、[物理設計](docs/phase-0-design.md)、[パラメータ一覧](docs/physics-parameters.md)、[作業記録](docs/ChatGPT.md) があります。

## GitHub Pages への自動デプロイ

リポジトリの **Settings → Pages → Build and deployment → Source** には **GitHub Actions** を選択します。`main` への push、または Actions の **Deploy GitHub Pages** を `main` で手動実行すると、型検査・テスト・Vite ビルドの成功後に `dist/` が公開されます。プルリクエストでは検証とビルドを実行します。
