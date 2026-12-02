# ADR-0089: 記事の iframe の `runtimes` に埋め込みの設定の `tool` を写し、DB を使う Node のプロジェクトには `sql` を足す

## Status

承認

## Context

記事の iframe が開くコードの実行環境の画面の `runtimes` を、埋め込みの設定からどう組むかを決める必要がある。

- コードの実行環境の画面は、`runtimes` で、出すペインと、ページを開いたときに起動する実行環境を選ぶ。画面は、選んだ実行環境が使うペインだけを出す。
  - ADR-0046: [プレイグラウンドを Vite の React のアプリにし、コードを動かすツールを `/code/` の 1 つの画面にまとめ、使う実行環境を search params で選ぶ](0046-playground-code-screen-and-urls.md)
- 記事の埋め込みの設定は、`tool` と、Node のプロジェクトでは DB を使うかの `database` を持つ。`apps/web` のビルドが、記事の iframe の URL を組む。
  - ADR-0049: [記事の埋め込みの初期ファイルと設定を、`apps/web` のビルドが JSON にし、ツールのページが埋め込みの ID で読む](0049-playground-projects-from-articles.md)
- DB を使う Node のプロジェクトでは、ページの 1 つの PGlite を、Node のコードと SQL のペインで共有する。
  - ADR-0053: [DB の記事は PGlite を使い、ページの 1 つの PGlite を SQL のペイン、Go、Node のコードで共有して IndexedDB に保存する](0053-pglite-database-in-playground.md)
- 公開中の記事 `article-elements/playground-node-db` は、Node のコードで足した行を SQL のタブで読む手順を、読者に案内している。

## Decision

記事の iframe の URL は、`apps/web` が `/code/?runtimes=<runtimes>&project=<埋め込みの ID>` で組む。
`<runtimes>` には埋め込みの設定の `tool` を写し、`tool` が `node` で `database` が `true` のプロジェクトでは `node,sql` にする。
DB を使う Node の記事で、読者が Node のコードと同じ DB を SQL のペインで読めるようにするためである。

- `sql` のプロジェクトは `sql`、DB を使わない `node` のプロジェクトは `node` にする。
- 画面は、`runtimes` で選んだものとプロジェクトが動かせるものの重なりのペインを出す規則のままにする（[プレイグラウンドの Design Doc の「アプリとパス」](../../apps/playground/DesignDoc.md#アプリとパス)）。埋め込みの設定を画面が読んで、SQL のペインを足すことはしない。

## Considered Options

| 選択肢                                                                   | 強み                                                            | 弱み                                                                                     |
| ------------------------------------------------------------------------ | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| **採用:** DB を使う Node のプロジェクトには `runtimes` に `sql` を足す   | 画面の規則（`runtimes` で選んだペインだけを出す）を変えずに済む | 埋め込みの設定から `runtimes` を組む規則が、`tool` を写すだけでなくなる                  |
| `tool` を写し、画面が DB を使う Node のプロジェクトで SQL のペインを足す | 記事の iframe の URL の組み方が、`tool` を写すだけのまま保てる  | `sql` を選ばなくても SQL のペインが出て、`runtimes` で出すペインを選ぶ規則に例外ができる |
| `tool` を写し、記事の SQL のタブの節を消す                               | 規則が今のまま保てる                                            | 読者が、Node のコードと同じ DB を SQL で読む手順を失う                                   |

## Consequences

### Positive

- DB を使う Node の記事の埋め込みで、Node のペインと SQL のペインが並ぶ。

### Negative

- 埋め込みの設定に、`runtimes` に影響するキーを足すときは、この規則に足す必要がある。
