# IDE のファイルとシェルの同期は Node の実行環境の作業ディレクトリを正とし、Node の実行環境とシェルの間は HTTP の要求だけを中継する

## 決定

- IDE のファイルは Node の実行環境の作業ディレクトリを正とし、変更されたファイルだけを双方向にコピーする。
  - 両方で変更されたときは Node の実行環境の内容を採用する。
  - `node_modules` とドットで始まるパスはコピーしない。
- Node の実行環境とシェルの間で中継するのは HTTP リクエストだけにし、vite の HMR の WebSocket は対象にしない。
- ゲストで IDE のファイルを watch することは対象にしない。

## 理由（Why）

- Node と npm の実行は Node の実行環境で行い、IDE のファイルはその作業ディレクトリに置く。
- HTTP リクエストだけの中継は、WebContainers での試作で双方向に通った。
- ゲストの inotify はホスト側の変更で発火しない。

## 捨てた案とトレードオフ

- **不採用案**: Node の実行環境からシェルへも生の TCP を中継して WebSocket を通す案は、WebContainers での試作で `http.get` が失敗し、原因が分かっていないため採用しない。
- **不採用案**: Node の実行環境からシェルへの中継を作らない案は、Node の実行環境内のコードからゲストのサーバーを呼べないため採用しない。
- **不採用案**: シェルペインと Node の実行環境を単一の VM に統合して中継を無くす案は、OS イメージを共有しないため採用しない。
  - シェルのイメージは Go と curl を含み、Node の OS イメージと中身が異なるため、イメージファイルを分ける。
- **受け入れた制約**: vite の HMR の WebSocket はシェルとの間で通らない。

## 見直す条件

- Node の実行環境からシェルへの生の TCP 中継が動作するようになったときは、WebSocket を対象にしない判断を決め直す。
- ゲストの inotify がホスト側の変更で発火するようになったときは、ゲストで watch しない判断を決め直す。

## 関連

- [プレイグラウンドのコードの実行環境の Design Doc](../design/features/playground-code/DesignDoc.md)
- [実行環境のつなぎの Design Doc](../../packages/runtime-bridge/DesignDoc.md)
- [runtime-packages-and-bridge](runtime-packages-and-bridge.md)
- [shell-pane-with-unkernel](shell-pane-with-unkernel.md)
