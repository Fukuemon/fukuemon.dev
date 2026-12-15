# AI のエージェントの、コマンド、SQL、Go を実行する操作とファイルを書く操作は、確認なしで実行する

## 決定

- コマンドを実行する操作、`DROP` と `DELETE` を含む SQL を実行する操作、Go とテストを実行する操作、ファイルを書く操作は、確認を出さずに実行する。

## 理由（Why）

- コマンドは WebContainers の中で動き、`play.fukuemon.dev` に保存した図とスライドに届かない。
- Go は別の origin の sandbox の中で動き、ページの `localStorage` と IndexedDB に届かない。
- DB は訪問者のブラウザの中だけにあり、SQL のペインの操作で初期の状態に戻せる。

## 捨てた案とトレードオフ

- **不採用案:** SQL に `SELECT` のほかの文があるときに確認を出す案は、CTE の中の `DELETE` や関数の呼び出しでの書き込みを見分けにくいので採らない。
- **不採用案:** Go とテストを実行するたびに確認を出す案は、エージェントが 1 回実行するたびに利用者がボタンを押すことになるので採らない。
- **受け入れた制約:** エージェントの `DROP` と `DELETE` で、訪問者が保存したテーブルと行が確認なしに消え、初期の状態に戻す操作で戻るのは初期データだけである。

## 見直す条件

- Go の隔離を外すときは、Go とテストを実行する操作に確認を出すかを決め直す。
- コマンドを動かす実行環境が、保存した図とスライドに届くようになったときは、コマンドを実行する操作に確認を出すかを決め直す。

## 関連

- [AI からの操作の Design Doc](../design/features/ai-operations/DesignDoc.md)
- [ai-operations-permission](ai-operations-permission.md)
- [go-sandbox-origin](go-sandbox-origin.md)
- [shared-pglite](shared-pglite.md)
- [playground-origin-boundary](playground-origin-boundary.md)
