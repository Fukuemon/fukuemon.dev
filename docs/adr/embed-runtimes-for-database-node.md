# 記事の iframe の runtimes に埋め込みの設定の tool を写し、DB を使う Node のプロジェクトには sql を足す

## 決定

- `apps/web` は記事の iframe の URL を `/code/?runtimes=<runtimes>&project=<埋め込みの ID>` の形式で組み立てる。
- `<runtimes>` には埋め込み設定の `tool` の値をそのまま指定し、`tool` が `node` かつ `database` が `true` のプロジェクトでは `node,sql` にする。

## 理由（Why）

- 画面が `runtimes` で選んだペインだけを表示する規則を変えずに済むため。
- DB を使う Node の記事で、読者が Node のコードと同じ DB を SQL ペインで読めるようにするため。

## 捨てた案とトレードオフ

- **不採用案**: `tool` をそのまま指定し、画面側が DB を使う Node のプロジェクトで SQL ペインを追加する案は、`runtimes` で表示するペインを選ぶ規則に例外ができるため採用しない。
- **不採用案**: `tool` をそのまま指定し、記事の SQL タブのセクションを削除する案は、読者が Node のコードと同じ DB を SQL で読む手順を失うため採用しない。
- **受け入れた制約**: 埋め込み設定から `runtimes` を組み立てる規則が、`tool` をそのまま指定するだけでなくなる。
- **受け入れた制約**: 埋め込み設定に `runtimes` に影響するキーを追加するときは、この規則にも追加する。

## 見直す条件

- 画面が `runtimes` で選んだペインだけを表示する規則が変わったときは、`runtimes` の組み立て方を決め直す。

## 関連

- [プレイグラウンドの Design Doc](../../apps/playground/DesignDoc.md)
- [プレイグラウンドのコードの実行環境の Design Doc](../design/features/playground-code/DesignDoc.md)
- [apps/web/src/features/playground-catalog/project.adapter.ts](../../apps/web/src/features/playground-catalog/project.adapter.ts)
- [playground-projects-as-json](playground-projects-as-json.md)
- [shared-pglite](shared-pglite.md)
