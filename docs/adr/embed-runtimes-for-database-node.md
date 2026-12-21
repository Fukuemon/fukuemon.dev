# 記事の iframe の runtimes に埋め込みの設定の tool を写し、DB を使う Node のプロジェクトには sql を足す

## 決定

- `apps/web` は、記事の iframe の URL を `/code/?runtimes=<runtimes>&project=<埋め込みの ID>` で組む。
- `<runtimes>` には埋め込みの設定の `tool` を写し、`tool` が `node` で `database` が `true` のプロジェクトでは `node,sql` にする。

## 理由（Why）

- 画面が `runtimes` で選んだペインだけを出す規則を変えずに済むため。
- DB を使う Node の記事で、読者が Node のコードと同じ DB を SQL のペインで読めるようにするため。

## 捨てた案とトレードオフ

- **不採用案:** `tool` を写し、画面が DB を使う Node のプロジェクトで SQL のペインを足す案は、`runtimes` で出すペインを選ぶ規則に例外ができるので採らない。
- **不採用案:** `tool` を写し、記事の SQL のタブのセクションを消す案は、読者が Node のコードと同じ DB を SQL で読む手順を失うので採らない。
- **受け入れた制約:** 埋め込みの設定から `runtimes` を組む規則が、`tool` を写すだけでなくなる。
- **受け入れた制約:** 埋め込みの設定に `runtimes` に影響するキーを足すときは、この規則にも足す。

## 見直す条件

- 画面が `runtimes` で選んだペインだけを出す規則が変わったときは、`runtimes` の組み方を決め直す。

## 関連

- [プレイグラウンドの Design Doc](../../apps/playground/DesignDoc.md)
- [プレイグラウンドのコードの実行環境の Design Doc](../design/features/playground-code/DesignDoc.md)
- [apps/web/src/features/playground-catalog/project.adapter.ts](../../apps/web/src/features/playground-catalog/project.adapter.ts)
- [playground-projects-as-json](playground-projects-as-json.md)
- [shared-pglite](shared-pglite.md)
