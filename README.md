# クラッチラボ

MT車の発進・半クラッチ・エンストを試し、駆動系がどう反応するか学ぶための教材です。

[GitHub Pages でクラッチラボを開く](https://sakuya-emi.github.io/Driving/)

## 使い方

- **お手本を再生**すると、ペダルやギアの操作を追いながら、エンジンと駆動系の回転数、車速、車輪トルク、クラッチの滑り発熱を観察できます。
- スマートフォンを横にして **操作を開始**。左右のペダルをそれぞれ指で押さえ、下へ動かして踏み、上へ動かして戻します。クラッチの表示はつながり具合で、0% が切断、30〜50% が練習用の半クラッチ帯です。中央のブレーキは押している間だけ働きます。
- クラッチを切るか N を経由して変速できます。エンストしたらクラッチを切るか N に入れ、**エンジン始動**を選びます。PC ではペダルにフォーカスして矢印キー、またはページ上で Q/A（クラッチ）、W/S（ブレーキ）、E/D（アクセル）を使えます。
- 直結、回転とトルク、ギア比、発進・停止とエンスト、10%の坂道発進を試せます。運転席ビューでは車速に応じて景色が流れます。合成音は初期状態でオフです。

車両は教育用のモデルです。実車の校正値や音を再現するものではありません。教習の予習・復習にお使いください。

## ローカル開発

Node.js 20.19 以降の 20 系、または 22.12 以降を使用します。GitHub Actions は Node.js 24 を使用します。

```sh
npm ci
npm run dev
npm run typecheck
npm test
npm run build
```

- `src/lab/` に実験の定義、操作パネル、Three.js の運転席ビュー、SVG のクラッチ断面、Canvas グラフがあります。外部3D素材は [ASSETS.md](ASSETS.md) に記録しています。
- `src/physics/` は画面と独立した物理コアです。`initialState()` で初期化し、1/240秒ごとに `step(state, input)` を呼びます。
- `docs/` には [依頼内容](docs/phase-0-requirements.md)、[物理設計](docs/phase-0-design.md)、[パラメータ一覧](docs/physics-parameters.md)、[作業記録](docs/ChatGPT.md) があります。

## GitHub Pages への自動デプロイ

リポジトリの **Settings → Pages → Build and deployment → Source** には **GitHub Actions** を選択します。`main` への push、または Actions の **Deploy GitHub Pages** を `main` で手動実行すると、型検査・テスト・Vite ビルドの成功後に `dist/` が公開されます。プルリクエストでは検証とビルドを実行します。
