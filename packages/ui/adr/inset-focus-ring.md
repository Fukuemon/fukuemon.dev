# コードを動かす画面の詰めたペイン、木の行の中の名前の欄、SplitPane の仕切りで、フォーカスの輪を要素の内側に引く

## 決定

- テーマ変数に `focus-ring-inset`（`outline-offset: -2px`）と `focus-ring-frame`（外側の `::after` に輪を描く）を足し、`FOCUS-ONE` の例外とする。
- 適用先は `compact` の `TreeView` と `Tabs`、`FileTree` の名前の欄、`PaneTabs`、`FileDrawer` に限る。
- `HttpExchangeList` と `ConsoleEntryList` の行、`SplitPane` の仕切り、`TerminalKeyBar` にも内側の輪を適用する。
- `FileTree` の名前の欄では欄自身に `focus-ring-inset` を引き、欄を描く親の行には輪を引かず、名前の誤りは欄の下の印と `aria-invalid` で示す。
- ペイン全体を占めるスクロール領域では、`focus-ring-frame` やエディタ包みの `::after` で内側の輪を描き、コンソールの行領域自体は Tab 順に入れず行だけに輪を引く。

## 理由（Why）

- 隙間のない 24px の行やペイン境界では、外へ広がる `focus-ring` が上下の行へ掛かり、スクロール領域の端で左右が切れる。
- `FileTree` の名前の欄では外側の行に輪を引くと欄の枠と二重に見えるため、欄自身の 1px 枠に重ねて 1 重の輪にする必要がある。
- スクロール領域自身に内側の輪を引くと中の行や帯の背景で上塗りされて欠けるため、外側の要素の `::after` に描く必要がある。

## 捨てた案とトレードオフ

- **不採用案:** スクロール領域や行の間に 4px の余白を足して外側の輪のままにする案は、行間が広がり高密度なペイン構成を保てないため採らない。
- **不採用案:** コンソール領域にも `focus-ring-frame` を付けて領域と行の両方をフォーカス可能にする案は、Tab 操作で同じ一覧に 2 回止まるため採らない。
- **受け入れた制約:** フォーカスのユーティリティが 3 つになり、コードを動かす画面の外で使わないようコードレビューと一覧確認で防ぐ必要がある。

## 見直す条件

- コードを動かす画面で高密度なペインや隙間ない行配置を見直し、外側の `focus-ring` 用の余白を確保できる構成へ変えるときに見直す。

## 関連

- [デザインシステム（packages/ui）](../DesignDoc.md#フォーカスの表示)
- [fukuemon.dev のデザインシステム](../DESIGN.md#画面を作るときの原則)
- [トークン](../design/tokens.md#レイアウト区切り重なり動き)
- [sumi-focus-ring](sumi-focus-ring.md)
- [dense-text-and-targets](../../../apps/playground/adr/dense-text-and-targets.md)
- [flush-panes](../../../apps/playground/adr/flush-panes.md)
