# Node と npm の実行に WebContainers を使い、API を呼ぶコードを 1 つのモジュールに閉じる

## 決定

- ブラウザ内で Node と npm を動かす実行環境として WebContainers（`@webcontainer/api`）を採用する。
- `@webcontainer/api` の import と操作は `packages/node-runtime/src/webcontainer/` に閉じ、Oxlint で他所からの直接参照を禁止する。
- 画面や他パッケージへは `RuntimeBackend` を介したシリアライズ可能なストアと関数のみを公開し、`@webcontainer/api` の型を出さない。

## 理由（Why）

- 比較した 3 方式（WebContainers、Nodebox、almostnode）のうち、Cookie を含む認可コードフローがコード無変更で最後まで通ったのは WebContainers のみである。
- 依存を `src/webcontainer/` に閉じれば、将来ライセンス条件や実行環境を差し替える際も画面側のコードを変えずに済む。

## 捨てた案とトレードオフ

- **不採用案:** almostnode に Cookie・サーバー間通信・プロセス分離を足す案は、3 層の自前実装と保守コストが重いため採らない。
- **不採用案:** Nodebox を採る案は、cross-origin isolation が不要な一方、`Set-Cookie` がブラウザに届かず認可コードフローが止まるため採らない。
- **受け入れた制約:** cross-origin isolation が必須となり、本体を StackBlitz の CDN から読み、Firefox とモバイルの対応が制限される。

## 見直す条件

- StackBlitz が API の提供や無償条件を改定して利用を続けられなくなったときは、代替環境への差し替えを決めるために見直す。
- OSS の代替実行環境で Cookie を含む認可コードフローと複数プロセス分離がそのまま動くようになったときに見直す。

## 関連

- [Node の実行環境](../DesignDoc.md)
- [コードベースの境界と依存規約](../../../context/codebase/boundaries.md)
- [runtime-files-outside-workdir](runtime-files-outside-workdir.md)
- [webcontainers-license](../../../docs/adr/webcontainers-license.md)
- [cross-origin-isolation-scope](../../../docs/adr/cross-origin-isolation-scope.md)
- [runtime-packages-and-bridge](../../../docs/adr/runtime-packages-and-bridge.md)
