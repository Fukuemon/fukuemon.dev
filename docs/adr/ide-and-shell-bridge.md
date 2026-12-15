# IDE のファイルとシェルの同期は WebContainers の fs を正とし、WebContainers とシェルの間は HTTP の要求だけを中継する

## 決定

- IDE のファイルは WebContainers の fs を正とし、変わったファイルだけを両方の向きに写し、両方で変わったときは WebContainers の内容を採り、`node_modules` とドットで始まるパスは写さない。
- WebContainers とシェルの間で中継するのは HTTP の要求だけにし、vite の HMR の WebSocket は対象にしない。
- ゲストで IDE のファイルを watch することは対象にしない。

## 理由（Why）

- Node と npm の実行は WebContainers で行い、IDE のファイルは WebContainers の fs に置く。
- HTTP の要求だけの中継は、試作で両方の向きが通った。
- ゲストの inotify は、ホスト側の変更で発火しない。

## 捨てた案とトレードオフ

- **不採用案:** WebContainers からシェルへも生の TCP を中継して WebSocket を通す案は、試作で WebContainers の中の `http.get` が失敗し、原因が分かっていないので採らない。
- **不採用案:** WebContainers からシェルへの中継を作らない案は、WebContainers の中のコードからゲストのサーバーを呼べないので採らない。
- **不採用案:** unkernel などの 1 つの実行環境に置き換えて中継を無くす案は、起動の時間と配る量が増え、今の実行環境と記事の埋め込みの移行が大きいので採らない。
- **受け入れた制約:** vite の HMR の WebSocket はシェルとの間で通らない。

## 見直す条件

- WebContainers からシェルへの生の TCP の中継が動くようになったときは、WebSocket を対象にしない判断を決め直す。
- ゲストの inotify がホスト側の変更で発火するようになったときは、ゲストで watch しない判断を決め直す。

## 関連

- [プレイグラウンドのコードの実行環境の Design Doc](../design/features/playground-code/DesignDoc.md)
- [実行環境のつなぎの Design Doc](../../packages/runtime-bridge/DesignDoc.md)
- [runtime-packages-and-bridge](runtime-packages-and-bridge.md)
- [shell-pane-with-unkernel](shell-pane-with-unkernel.md)
