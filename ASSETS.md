# 3D素材

- **車体・車内** — Speed Dreams の SC Murasama NSX（1991年式 Acura/Honda NSX ベース）。原版の作者は ViPeR、Jean-Christophe Durieu、Andrew Sumner、Eckhard M. Jäger、W-E-C。原版の同梱文書には音声の著作者として Jean-Philippe Meuret が記載されています。アプリではこの音声を使用していません。 [取得元と原版ファイル](https://github.com/argos-research/speed-dreams/tree/e98535c568ca4d7079327a21129f9edf89e4207f/data/cars/models/sc-murasama-nsx)
- **配布条件** — 原版に指定されている Free Art License に基づき、加工した車両データも同じ条件で配布します。サイトの「3D視点」メニューから著作権表示とライセンス全文を開けます。 [同梱表示](public/murasama-nsx-license.txt) · [Free Art License 1.3](http://artlibre.org/licence/lal/en/)
- **リポジトリ内の加工物** — `src/lab/assets/murasama-nsx.glb` は座標系変換、運転手の除去、ガラス材質の設定、ハンドル軸の設定、動く針で置き換える箇所のテクスチャ修正を行った車体・車内です。 `src/lab/assets/murasama-wheel.webp` は原版のホイール模様を切り出して圧縮したものです。 [変換スクリプト](scripts/import-nsx.py)
- **アプリ側で補った部品** — 車輪の立体形状、ペダル、フットレスト、シフトレバー、ハンドブレーキ、メーター針・警告灯、ミラーの反射面。道路と景色もアプリ側で生成します。車両の見た目と既存の学習用MT物理を分離しており、物理側のエンジン特性、変速比、車重、駆動方式に実車NSXの諸元は使っていません。 [車種別の表示設定](src/lab/vehicle-config.ts) · [学習用物理パラメータ](docs/physics-parameters.md)
