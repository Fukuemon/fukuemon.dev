---
type: context
title: 記事と .astro の規約
description: .astro ファイルの命名と script 制約、Oxfmt 非対応ファイルの方針、記事原稿と埋め込みの書き方
status: stable
governs:
  - apps/web/src/content/
  - apps/web/src/
  - lefthook.yml
  - .oxfmtrc.jsonc
  - .textlintrc.articles.json
  - .textlintignore.articles
verified_commit: 3179802f
---

# 記事と .astro の規約

コードと文書の全体方針は [コードと文書の規約](../conventions.md) にある。

## .astro の命名と制約

- コンポーネントとレイアウト（`apps/web/src/shared/`、`features/`、`layouts/`）の `.astro` ファイルは PascalCase にする。例は `SiteHeader.astro`、`SiteLayout.astro`、`ArticleRow.astro`。
- ページ（`apps/web/src/pages/`）の `.astro` ファイルは URL パスに対応する小文字、`index.astro`、または動的ルート（`[...slug].astro`、`[series].astro`）にする。
- `.astro` の `<script>` は 1 ファイルに 1 つだけにする。
  - knip は最初の `<script>` しか読まず、2 つ目の import を追跡しない。
  - `type="application/json"` のようなデータ要素を追加するときは、module の `<script>` より後ろに書く。

## Oxfmt 非対応ファイルの方針

- Oxfmt は `.astro` を扱わないため、pre-commit と `pnpm run format` の整形対象に含めない。
  - `lefthook.yml` の `format` コマンドには、`ignorePatterns` などで対象ファイルが 0 件になっても失敗しないよう `--no-error-on-unmatched-pattern` を付けている。
- `.astro` 用に別のフォーマッターを追加しない。フロントマター・テンプレート・CSS のインデント（半角スペース 2 つ）とセミコロンは、周辺の `.ts`・`.tsx` の Oxfmt 出力に合わせて手動でそろえる。

## 記事の本文

記事の本文は `apps/web/src/content/articles/` に置く。  
コンテンツの用語と frontmatter の不変条件は [domain.md](../domain.md) と [domain/content.md](../domain/content.md) にある。  
記事を 1 本追加するときに触るファイルは Markdown の 1 枚だけにし、新しいシリーズを作るときだけ `index.md` を、実行環境を埋め込むときだけプロジェクトのディレクトリを追加する。

### 文体とファイル配置

公開する記事の手順の指示は、本文では `〜します` や `〜を確認します`、箇条書きでは `〜する` や `〜を確認する` と書き、`〜してください` と書かない。

- 公開する記事の本文は `ですます` 調で書き、frontmatter の `description` は `である` 調で書く。
  - 本文では文の途中の「であるため」「であり、」も検査で失敗するため、「なので」「で、」のように書く。
  - 検査は本文の「である」の形だけを検出するため、「だ」と動詞の終止形で終わる文はレビューで確認する。
  - 箇条書きと表のセルは体言止めか終止形で書く。
  - 箇条書きと見出しは `である` 調で検査し、`ですます` 調を書くと失敗する。
  - 表のセルと frontmatter の `description` は文体の検査の対象外。
  - 公開する記事に埋め込む教材のプロジェクト（`playground/`）の中の Markdown も `ですます` 調で書き、記事用の textlint 設定で検査する。
- サンプル記事の `article-elements/` は `である` 調で書き、ルートの textlint 設定で検査する。
  - 手順の指示は `〜する` や `〜を確認する` と書き、`〜してください` と書かない。
- リポジトリの文書（context、PRD、Design Doc、ADR など）は `である` 調で書く。
- サイトの UI の文言（ボタン、状態の表示、空の状態の案内）は `ですます` 調で書く。
- シリーズに入れる記事は `articles/<series>/` に、シリーズに入れない記事は `articles/` 直下に置く。ディレクトリは 1 階層までにする。
  - 実行環境のプロジェクトを置く `playground/` はシリーズとして扱わず、階層に数えない。
- `articles/article-elements/` は E2E と画面の確認に使うサンプル記事のディレクトリで、本番には出ない。
  - 本番に出す記事は `articles/article-elements/` に置かない。
  - 本番に出る記事からサンプル記事へのリンクと `related` を書かない。  
    本番向けのビルドか、痕跡の確認が失敗する。
  - 本番の記事の本文かシリーズの名前が `article-elements` を含むときも、痕跡の確認が失敗する。
- シリーズ内の記事は frontmatter に `order` を書き、シリーズ外の記事は `order` を書かない。
- frontmatter に `format` を書くときは `page` だけを書く。

### 実行環境の埋め込み

- 実行環境は、言語を `playground` にしたコードフェンスに埋め込み名を 1 行で書く。

  ````md
  ```playground
  node-server
  ```
  ````

- セクションで使うコードは、そのセクションの直前に `playground` のコードフェンスで指定する。次の `playground` のコードフェンスか記事の末尾まで、同じコードを使う。
- 段階ごとにコードを変えるときは、段階ごとに別の埋め込み名を付ける。
  - apps/web の ADR: [section-code-from-preceding-embed](../../apps/web/adr/section-code-from-preceding-embed.md)
- プロジェクトは記事の Markdown と同じディレクトリの `playground/<埋め込みの名前>/` に置き、`playground.json` と初期ファイルを置く。`playground.json` と初期ファイルの形は [プレイグラウンドのプロジェクトの Design Doc](../../packages/playground-project/DesignDoc.md) にある。
- プロジェクト配下の全ファイルが公開 JSON に含まれる。ドットで始まるファイルやディレクトリ（`.env` など）を置くとビルドが失敗する。初期ファイルは UTF-8 の文字列にする。
- 埋め込み名は英小文字・数字・ハイフンで書き、1 本の記事内で重複させない。
- Node から DB に接続する記事は `playground.json` に `"database": true` と初期 SQL のパス（`initialSql`）を書き、`package.json` の依存に `pg` を書く。
- DB に接続するコードは `new Pool()` か `new Pool({ connectionString: process.env.DATABASE_URL })` で書く。
  - 実行環境は TCP で待ち受けず、環境変数（`PGHOST`、`PGUSER`、`PGDATABASE`、`DATABASE_URL`）で接続先を渡すため、`host: "localhost"` と `port: 5432` では接続できない。
  - ADR: [shared-pglite](../../docs/adr/shared-pglite.md)
- Node 実行環境を埋め込む記事には別 origin の画像と埋め込み（`img`、`iframe`、`video` など）を置かず、SQL と Go のツールも置かない。
  - `COEP: require-corp` を返すためブラウザが読み込まず、置くとビルドが失敗する。
  - ADR: [cross-origin-isolation-scope](../../docs/adr/cross-origin-isolation-scope.md)

### 図・コード・段落

- 図は `mermaid` のコードフェンスで書き、`style` や `classDef` で色を指定しない（暗い背景で読めなくなるため）。
  - ビルド時に Pele が SVG に変換するため、Pele 非対応の記法を書くとビルドが失敗する。
  - 図の中に外部画像（`img`）を描かない。図の中のリンク（`click`）は使ってよい。
  - apps/web の ADR: [mermaid-with-pele](../../apps/web/adr/mermaid-with-pele.md)
- コードは言語名を付けたコードフェンスで書き、ファイル名を表示するときは `title="<ファイルの名前>"` を付ける。
- 段落は 1 文を 1 行に書く。
  - 行末が和文の約物（`。`、`、` など）のときと、改行の前後がどちらも和文のときは、ビルド時に `apps/web/src/shared/rehype/rehype-ja-linebreak.ts` が改行を削除する。
  - 約物で終わらない行の和文と欧文の間の改行は空白として残る。

書いた記事は `pnpm --filter @fukuemon/web dev` で確認する。
