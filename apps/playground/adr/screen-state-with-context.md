# コードの実行環境の画面の状態を props と Context で渡し、状態管理のライブラリを入れない

## 決定

- コードの実行環境の画面の状態は、実行環境の Context と画面の選択の状態の Context の 2 つと props で渡す。
- ツリーをまたぐ `CustomEvent` と外部の状態管理のライブラリは入れない。
- `Suspense` の境界はペインごとに置き、store は `useSyncExternalStore` で読む。

## 理由（Why）

- 1 つのページが 1 つの React のツリーであるため、props、Context、`useSyncExternalStore` だけで全てのペインへ状態を届けられる。
- `Suspense` の境界をペインごとに分けると、起動を待つ間もほかの領域と画面の枠組みを先に描ける。

## 捨てた案とトレードオフ

- **不採用案:** 状態管理のライブラリを入れる案は、1 つの React のツリーで足りる画面に対して依存と学習の負担を増やすので採らない。
- **不採用案:** ツリーをまたぐ `CustomEvent` で状態を伝える案は、データの流れが型で追いにくくなり、React の描画と同期させる手間が増えるので採らない。
- **受け入れた制約:** 実行環境の起動をやり直すときは、`Suspense` 内のペインを作り直せるよう `key` で境界を切り替える。

## 見直す条件

- 1 つのページを複数の独立した React のツリーに分け、Context で状態を共有できなくなったとき。

## 関連

- [プレイグラウンド](../DesignDoc.md)
- [vite-react-app](vite-react-app.md)
- [react-compiler](react-compiler.md)
