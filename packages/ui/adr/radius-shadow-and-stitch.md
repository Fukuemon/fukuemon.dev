# 操作できる要素と重なる面の角を 4px で丸め、浮く操作の面と引き上がる面には透過ガラスと専用の角丸と影を例外として使う

## 決定

- 操作できる要素と通常の重なる面の角を `--app-radius-control`（4px）で丸め、罫で示す要素や区切る面（`Tabs` のタブ、メニュー項目、`Notice`、`Table` など）は丸めない。
  - 例外として、幅 48rem 未満の狭い配置のファイルのタブ（`EditorFrame`）で選んだタブは、上の 2 つの角を `--app-radius-control-compact`（6px）で丸める。
  - 例外として、幅 48rem 未満の狭い配置の「保存」ボタンと「差分」ボタンは、`--app-radius-pill` の丸い形にする。
  - 例外として、幅 48rem 未満の `FileDrawer` は、右の 2 つの角を `--app-radius-sheet-mobile`（26px）で丸める。
- `Button`（S と M）、通常の `boxed` の `TextField`、ボタングループ（`band`）には、枠線の 3px 内側に `stitch` で 1px の破線を背景画像として引く。
- 背景を塗った要素と押せないボタンのステッチには `stitch-current` で文字色の 70% を使い、ハイコントラスト時は破線を描かない。
- 通常の重なる面（`Dialog`、`ActionMenu`、候補の一覧、コードのコピーの吹き出し）には `--app-shadow-raised`（ぼかさず右下へ 4px ずらした影）を付け、ボタンと入力欄には付けない。
  - 例外として、内容の上に浮かべる件数のボタン（`NoticeCountButton` の `isFloating`）には `--app-shadow-raised` を付ける。
- 例外として、`Toast` は角丸を 24px とし、ぼかした影と内側の 1px の輪郭を含む `--app-shadow-toast` を使う。
  - 本文があるときは、角丸を 18px とする。
- 例外として、「お知らせ」の面（`NoticePanel`）は角丸を 18px とし、`--app-shadow-floating` を使う。
- 例外として、浮く操作の面と引き上がる面には透過ガラス（`--app-color-surface-glass`、ぼかし `--app-blur-glass` の `8px`、彩度強調なし）を使う。
- 浮く操作の面と引き上がる面には、内縁の `--app-shadow-glass-inset` と、外影および 1px の輪郭を含む `--app-shadow-floating` を組にして付ける。
- 浮く操作の面の角丸は、カプセル形のバーとボタンを `--app-radius-pill`（高さの半分）、浮くメニューを `--app-radius-menu`（20px）とする。
- 引き上がる面の外側の角丸は、スマホの上端を `--app-radius-sheet-mobile`（26px）、PC を `--app-radius-sheet`（18px）とする。
- 透過ガラスと不透明フォールバックの切り替えは、`GlassSurface` と `glassSurfaceClassName` の 1 か所に集約する。対象は `backdrop-filter` 非対応、`prefers-reduced-transparency: reduce`、`prefers-contrast: more` の 3 条件と `forced-colors: active` である。

## 理由（Why）

- 角を丸めることと刺し子風のステッチによって尖った箱の印象を和らげつつ、罫線で区切る版面の規律を保てる。
- 通常の重なる面ではぼかさない影でライトとダーク双方の重なりを示しつつ、浮く操作の面や引き上がる面では透過ガラスと輪郭付きの影で本文との前後関係を明確にできる。
- 透過ガラスのフォールバックを共通の面のコンポーネントとクラス関数に閉じ込めることで、各画面に 3 条件のメディアクエリが重複するのを防げる。
- `outline` と疑似要素は `data-focus-ring`、`ink-press`、押せる範囲の拡張が使うため、干渉を避けて背景画像でステッチを描く。

## 捨てた案とトレードオフ

- **不採用案:** 角丸と影を使わず動きもそのままにする案は、筆の動きがタブと検索の欄にしか残らないため採らない。
- **不採用案:** 角を 6px で丸めて実線のままにする案は、丸い箱が並ぶ印象になり罫で区切る版面から離れるため採らない。
- **不採用案:** 全ての重なる面（`Dialog` や `ActionMenu` を含む）にぼかした影と透過ガラスを広げる案は、罫線の版面との統一感を損ない影響も広がるため採らない。
- **不採用案:** 透過ガラスに `saturate()` の彩度強調を加える案は、後ろのコードや図の色が強く滲み文字の読みやすさを下げるため採らない。
- **受け入れた制約:** ステッチを引く要素には別の背景画像を重ねられず、`stitch`、`stitch-current`、`band` の CSS を保守する必要がある。
- **受け入れた制約:** 透過ガラス上の文字は不透明フォールバックの `check:contrast` に加え、黒背景と白背景の合成コントラストをテストで継続確認する必要がある。

## 見直す条件

- サイト全体のデザイン方針を変え、罫線の版面から角丸や影を基調とするコンポーネント設計へ移行するときに見直す。
- 既存の `Dialog` や `ActionMenu` などの重なる面も透過ガラスへ統一する判断が生じたときに見直す。
- ハイコントラスト以外の環境で、ボタンや入力欄に別の背景画像を使う要件が生じたときに見直す。

## 関連

- [デザインシステム（packages/ui）](../DesignDoc.md#書体色影コンポーネントの形)
- [fukuemon.dev のデザインシステム](../DESIGN.md#元にしたデザインシステムとの関係)
- [トークン](../design/tokens.md#レイアウト区切り重なり動き)
- [コンポーネントとパターン](../design/components.md#glasssurface)
- [brush-line-motion](brush-line-motion.md)
- [flush-panes](../../../apps/playground/adr/flush-panes.md)
