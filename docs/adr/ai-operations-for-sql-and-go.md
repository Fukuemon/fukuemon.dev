# AI のエージェントの SQL の操作は入力欄の SQL と結果の表を変えず、Go の操作は今のファイルを実行する

## 決定

- SQL の操作は入力欄の SQL と結果の表を変えず、結果を操作の記録の欄にだけ出す。
- Go の操作は入力でコードを受け取らず、画面の実行とテストのボタンと同じく、Go を動かすツールが持つ今のファイルを実行する。

## 理由（Why）

- 利用者が書いた SQL と見ている結果が、エージェントの操作で変わらないようにするため。
- 画面とエージェントが同じファイルを動かすようにするため。

## 捨てた案とトレードオフ

- **不採用案:** 入力欄の SQL を置き換える操作を足す案は、利用者が書いて保存した SQL を置き換えるので採らない。
- **不採用案:** エージェントが実行した SQL の結果を結果の表にも出す案は、入力欄の SQL と表の結果が合わなくなるので採らない。
- **受け入れた制約:** エージェントが直した SQL は入力欄に入らない。
- **受け入れた制約:** エージェントが実行した SQL は DB の中身を変えるので、利用者が見ている結果の表と DB の中身が合わなくなることがある。

## 見直す条件

- エージェントが直した SQL を入力欄に入れられるようにするときは、入力欄の SQL と結果の表を変えない判断を決め直す。

## 関連

- [AI からの操作の Design Doc](../design/features/ai-operations/DesignDoc.md)
- [ai-operations-with-webmcp](ai-operations-with-webmcp.md)
- [ai-operations-without-confirmation](ai-operations-without-confirmation.md)
- [shared-pglite](shared-pglite.md)
