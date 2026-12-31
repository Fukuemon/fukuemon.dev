# AI のエージェントの、コマンド、SQL、Go を実行する操作とファイルを書く操作は、確認なしで実行する

## 決定

- 次の操作は確認を表示せずに実行する。
  - コマンドを実行する操作
  - `DROP` と `DELETE` を含む SQL を実行する操作
  - Go とテストを実行する操作
  - ファイルを書く操作

## 理由（Why）

- コマンドは Node の実行環境内で動き、`play.fukuemon.dev` に保存した図とスライドにはアクセスできないため。
- Go は別の origin の sandbox 内で動き、ページの `localStorage` と IndexedDB にはアクセスできないため。
- DB は訪問者のブラウザ内だけにあり、SQL ペインの操作で初期状態に戻せるため。

## 捨てた案とトレードオフ

- **不採用案**: SQL に `SELECT` 以外の文があるときに確認を表示する案は、CTE 内の `DELETE` や関数呼び出しでの書き込みを見分けにくいため採用しない。
- **不採用案**: Go とテストを実行するたびに確認を表示する案は、エージェントが 1 回実行するたびに利用者がボタンを押すことになるため採用しない。
- **受け入れた制約**: エージェントの `DROP` と `DELETE` で訪問者が保存したテーブルと行が確認なしに削除され、初期状態に戻す操作で戻るのは初期データだけになる。

## 見直す条件

- Go の隔離を外すときは、Go とテストを実行する操作に確認を表示するかを決め直す。
- コマンドを実行する環境が保存した図とスライドにアクセスできるようになったときは、コマンドを実行する操作に確認を表示するかを決め直す。

## 関連

- [AI からの操作の Design Doc](../design/features/ai-operations/DesignDoc.md)
- [ai-operations-permission](ai-operations-permission.md)
- [go-sandbox-origin](go-sandbox-origin.md)
- [shared-pglite](shared-pglite.md)
- [playground-origin-boundary](playground-origin-boundary.md)
