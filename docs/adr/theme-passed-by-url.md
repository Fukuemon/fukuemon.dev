# ライトとダークの値を origin ごとに保存し、別の origin へは URL の theme で渡す

## 決定

- 訪問者が選んだ値（`light`、`dark`、`auto`）は、origin ごとの `localStorage` の `fd-theme` に保存する。
- 別の origin へのリンクと埋め込み枠の URL には、選んだ値を引数 `theme` で付ける。
- まだ選んでいないときは、キーを作らず、URL に `theme` を付けない。
- `theme` の付いた URL で開いた側は、値を検証してから、保存値より先に使って保存する。
- 保存できたら、すぐに URL から `theme` だけを除く。ほかの引数と `#` の後と `history.state` は残し、履歴を増やさない。
- 保存できない端末では URL を変えない。
- `theme` が決めた 3 つの値でないときは、URL を変えずに無視する。
- 保存、検証、適用の処理は `packages/ui` に置き、各アプリが `head` の inline script で描画の前に当てる。

## 理由（Why）

- `fukuemon.dev` と `play.fukuemon.dev` は origin が違うので、`localStorage` を共有できない。
- URL で渡すと、手元、プレビュー、本番のどの環境でも同じ仕組みで動き、最初の描画の前に値が決まる。
- `auto` も保存して渡すと、渡し先に残った古い値を端末の設定へ戻せる。
- URL に `theme` が残ると、値を選び直して読み込み直したときに URL の値へ戻る。

## 捨てた案とトレードオフ

- **不採用案:** 親ドメインの Cookie で共有する案は、手元とプレビューの URL で働かず、配信に不要な Cookie が乗るので採らない。
- **不採用案:** URL の `theme` を残し、選び直したときに書き換える案は、戻る操作で別の履歴の古い値が当たるので採らない。
- **不採用案:** 保存できない端末でも URL から除く案は、読み込み直すと URL の値の色が失われるので採らない。
- **受け入れた制約:** 別々に開いたタブの間では、値はすぐにはそろわない。
- **受け入れた制約:** 保存できない端末では、`theme` の付いた URL で開いた後にメニューで選び直しても、読み込み直すと URL の値に戻る。

## 見直す条件

- サイトとコードの実行環境を同じ origin で配ることになったとき。

## 関連

- [サイト（apps/web）](../../apps/web/DesignDoc.md)
- [デザインシステム（packages/ui）](../../packages/ui/DesignDoc.md)
- [playground-origin-boundary](playground-origin-boundary.md)
