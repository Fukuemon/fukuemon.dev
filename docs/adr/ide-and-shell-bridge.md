# IDE のファイルとシェルの同期は Node の実行環境の作業ディレクトリを正とし、Node の実行環境とシェルの間は HTTP の要求だけを中継する

## 決定

- IDE のファイルは Node の実行環境の作業ディレクトリを正とし、変わったファイルだけを両方の向きに写し、両方で変わったときは Node の実行環境の内容を採り、`node_modules` とドットで始まるパスは写さない。
- Node の実行環境とシェルの間で中継するのは HTTP の要求だけにし、vite の HMR の WebSocket は対象にしない。
- ゲストで IDE のファイルを watch することは対象にしない。

## 理由（Why）

- Node と npm の実行は Node の実行環境で行い、IDE のファイルはその作業ディレクトリに置く。
- HTTP の要求だけの中継は、WebContainers での試作で両方の向きが通った。
- ゲストの inotify は、ホスト側の変更で発火しない。

## 捨てた案とトレードオフ

- **不採用案:** Node の実行環境からシェルへも生の TCP を中継して WebSocket を通す案は、WebContainers での試作で `http.get` が失敗し、原因が分かっていないので採らない。
- **不採用案:** Node の実行環境からシェルへの中継を作らない案は、Node の実行環境の中のコードからゲストのサーバーを呼べないので採らない。
- **不採用案:** シェルのペインと Node の実行環境を単一の VM に統合して中継を無くす案は、OS のイメージを共有しないので採らない。
  - シェルのイメージは Go と curl を含み、Node の OS のイメージと中身が違うため、イメージのファイルを分ける。
- **受け入れた制約:** vite の HMR の WebSocket はシェルとの間で通らない。

## 見直す条件

- Node の実行環境からシェルへの生の TCP の中継が動くようになったときは、WebSocket を対象にしない判断を決め直す。
- ゲストの inotify がホスト側の変更で発火するようになったときは、ゲストで watch しない判断を決め直す。

## 関連

- [プレイグラウンドのコードの実行環境の Design Doc](../design/features/playground-code/DesignDoc.md)
- [実行環境のつなぎの Design Doc](../../packages/runtime-bridge/DesignDoc.md)
- [runtime-packages-and-bridge](runtime-packages-and-bridge.md)
- [shell-pane-with-unkernel](shell-pane-with-unkernel.md)
