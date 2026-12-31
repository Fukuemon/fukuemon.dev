# 記事の図は、元データ入りの SVG を content/figures/ に置いて画像の記法で指し、ビルドのときにインラインにし、キャンバスには図の名前だけを渡す

## 決定

- 運営者はキャンバスから書き出した元データ入りの SVG を `apps/web/src/content/figures/` に配置し、記事の Markdown から画像記法で参照する。
- ビルド時に SVG を記事へインライン展開し、色をトークンに渡し、`/figures/` にも変更せずに出力する。
- 記事の図から開くキャンバスには、URL ではなく図の名前だけ（`?figure=<名前>`）を渡す。

## 理由（Why）

- 元データ入りの SVG 1 枚だけを配置すれば、ビルドにブラウザが不要で、運営者がキャンバスで開いて描き直せるため。
- インライン展開すると、図の背景と線の色がページのトークンとそろい、JavaScript なしで読めるため。
- 名前だけを渡すと、URL の値で `/figures/` のほかのパスとほかの origin を指定できなくなるため。

## 捨てた案とトレードオフ

- **不採用案**: `<img>` で配置する案は、図の背景色がページのトークンとそろわないため採用しない。
- **不採用案**: 図のファイルを配置してビルドで SVG に変換する案は、draw.io の図をブラウザなしで SVG にする手段を確認しておらず、Excalidraw は Node だけで SVG を生成する形が動かなかったため採用しない。
- **不採用案**: キャンバスが任意の URL の図を読み込む案は、他人が用意した図を URL を開かせるだけで読み込ませられるため採用しない。
- **受け入れた制約**: ビルド時の置き換えは draw.io と Excalidraw が書き出す SVG の形に依存するため、エディタのバージョンが上がったら再確認する。
- **受け入れた制約**: 図の名前を変えると、記事の Markdown と訪問者が保存した「キャンバスで開く」のリンクが古い名前を指す。

## 見直す条件

- 他人が用意した図を読み込む機能を追加するときは、名前だけを渡す判断を決め直す。
- draw.io と Excalidraw の図をブラウザなしで SVG に変換できると確認したときは、配置するファイルの形式を決め直す。

## 関連

- [キャンバスの Design Doc](../design/features/canvas/DesignDoc.md)
- [サイト（apps/web）の Design Doc](../../apps/web/DesignDoc.md)
- [canvas-tools](canvas-tools.md)
- [figures-package](figures-package.md)
- [third-party-assets-in-figures](third-party-assets-in-figures.md)
- [playground-origin-boundary](playground-origin-boundary.md)
