# 全ページに署名ロゴとカプセル形ナビのヘッダーを置き、40px 超スクロールで透過ガラスの帯を出す

## 決定

- 全てのページに、イントロと同じ署名をロゴにしたヘッダーを置き、「記事」と「プレイグラウンド」を 1 つのカプセル枠（`--app-radius-pill`、1px 罫、薄い紙面）に並べる。
- どの画面幅（320px を含む）でもメニューへ畳まず、各リンクの押せる領域を 44px 以上に保ち、筆の線は使わない。
- 今いるページ（`aria-current="page"` または `"true"`）には、専用のトークンを足さず既存の `--app-color-primary-surface` の薄い地と太字を当てる。
- 下端の 2px 罫線を置かず、`position: sticky; inset-block-start: 0` で画面上端に配置する。
- 縦に 40px を超えてスクロールしたとき、`glassSurfaceClassName({ shape: "bar" })` を共有する 1 枚の透過ガラス帯と下端 1px 罫線を出す。
- JavaScript が無効のときは、1 枚の帯と下端 1px 罫線を常に出す。
- 庭の表示中（`html.stage-on`）は `position: fixed`・透明・イントロ中の非表示を保つ。
- スマホ幅での隠しと PC 幅での固定を切り替える幅の境界は、`tokens.md` の唯一のブレークポイントである `48rem`（768px）とする。
- 幅 `48rem` 未満では下スクロールでヘッダーを隠し、上スクロールまたは 40px 未満に戻ると出し、動きを減らす設定時は隠さず固定する。
- 隠さない条件は `:focus-within` ではなく `:focus-visible` とし、隠れた状態で `:focus-visible` が入ったときは即座に戻す。

## 理由（Why）

- カプセル枠に 2 項目を常時並べることで、狭い画面でもメニューを開く手数を省きつつ、1 回の操作で記事とプレイグラウンドへ移れる。
- 透過ガラスの帯を `glassSurfaceClassName({ shape: "bar" })` に統一することで、3 条件のフォールバックと `forced-colors: active` の対応を 1 か所で保守できる。
- `:focus-within` はタップ後に残ったフォーカスでも反応してヘッダーが出たままになるため、キーボード操作だけを表す `:focus-visible` を条件にする。
- ブレークポイントを `48rem` にそろえることで、サイト全体の狭い画面と広い画面の境界を 1 つに保てる。
- 現在地の薄い地に既存の `--app-color-primary-surface` を使うことで、色トークンを増やさずに `check:contrast` の範囲でコントラストを担保できる。

## 捨てた案とトレードオフ

- **不採用案:** 幅 `48rem` 未満で `<details>` のハンバーガーメニューに畳み、下端 2px 罫線とナビの筆の線を引く案は、2 項目だけのために開閉操作が増え、本文スクロール時の帯とも噛み合わないため採らない。
- **不採用案:** スマホ隠しの境界幅を `900px` にする案は、`tokens.md` が定める単一ブレークポイント `48rem` から外れるため採らない。
- **不採用案:** ヘッダーを隠さない条件に `:focus-within` を使う案は、タッチ操作で残ったフォーカスによりスクロールしても隠れなくなるため採らない。
- **不採用案:** 現在地ナビ専用の薄い地トークンを新設する案は、既存の `primary-surface` と役割が重複するため採らない。
- **受け入れた制約:** 幅 320px で 2 項目を畳まず 44px 以上の当たり判定を保つため、ナビ項目を増やすときは構成の再検討が要る。

## 見直す条件

- 本文検索の欄や 3 つ目以降のナビ項目をヘッダーへ常設する必要が生じたときに見直す。
- 明るさ切り替えの操作をヘッダーへ追加する判断が確定したときに見直す。

## 関連

- [サイト（apps/web）](../DesignDoc.md)
- [fukuemon.dev PRD](../../../docs/PRD.md)
- [sumi-gate-and-garden](sumi-gate-and-garden.md)
- [ink-gate-svg-on-first-visit](ink-gate-svg-on-first-visit.md)
- [packages/ui の radius-shadow-and-stitch](../../../packages/ui/adr/radius-shadow-and-stitch.md)
- [packages/ui のコンポーネントとパターン](../../../packages/ui/design/components.md#glasssurface)
