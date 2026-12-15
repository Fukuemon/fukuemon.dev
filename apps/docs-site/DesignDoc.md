---
type: feature-design
title: ドキュメントサイト（apps/docs-site）
description: 設計の文書とカタログを 1 つのサイトに並べて docs.fukuemon.dev から配信するアプリの目的、範囲、ビルドから配信までの流れ、Zensical と配信の制約
status: stable
governs:
  - apps/docs-site/
  - zensical.toml
  - scripts/build-docs-site.mts
  - scripts/read-docs-site-config.mts
  - scripts/check-docs-site-protection.mts
verified_commit: unverified
---

# ドキュメントサイト（apps/docs-site）

## Purpose

ドキュメントサイトは、設計の文書（PRD、Design Doc、ADR）と、`packages/ui` の Storybook のカタログを 1 つのサイトに並べ、`docs.fukuemon.dev` から配信する。  
運営者が、設計の文書とカタログを、ビルドしたサイトとして読めるようにするためである（[PRD の Goals](../../docs/PRD.md#goals)）。  
サイトは誰でも開ける。  
ADR-0001: [ドキュメントサイトを Zensical でビルドし、カタログをサブパスに並べて、custom domain だけで配信する](adr/0001-zensical-with-catalog.md)

全体の構成は [全体の Design Doc](../../docs/design/DesignDoc.md#components) にある。  
ビルドと初めて公開する手順は [README](README.md) にある。

## Scope

持つもの。

- `docs/` の写しを作ってリンクを書き換え、Zensical でビルドし、Storybook の出力と並べて 1 つの出力にする手順
- 出力を配信する Worker の設定（`wrangler.jsonc`）とレスポンスヘッダ（`public/_headers`）
- Worker を custom domain だけで開けることを確認するスクリプト（`scripts/check-closed-urls.sh`）

持たないもの。

- 載せる文書の中身。`docs/` と、`docs/design/` と `docs/adr/` のシンボリックリンクが指す Design Doc、デザインシステムの文書、単位の ADR が持つ。
- カタログの中身。[デザインシステム（packages/ui）の Design Doc](../../packages/ui/DesignDoc.md) が持つ。
- custom domain の `docs.<zone>`。[基盤の Design Doc](../../infra/DesignDoc.md) が持つ。

## Structure and Flow

次の図は、ビルドの入力から配信までの流れを示す。

```mermaid
flowchart LR
    docs["docs/ と<br/>docs/design/ と docs/adr/ のシンボリックリンク"]
    source["scripts/build-docs-source.mjs<br/>.docs-source/"]
    zensical["Zensical<br/>（zensical.toml）"]
    storybook["packages/ui の Storybook"]
    build["scripts/build-docs-site.mts<br/>（agent-harness.json の docs_site）"]
    dist["apps/docs-site/dist/<br/>ルートに文書、catalog/ にカタログ"]
    worker["Worker fukuemon-dev-docs<br/>docs.fukuemon.dev"]
    docs -->|"Markdown"| source
    source -->|"リンクを書き換えた写し"| zensical
    zensical -->|"site/"| build
    storybook -->|"storybook-static/"| build
    build -->|"並べた出力"| dist
    dist -->|"deploy-docs workflow"| worker
```

`scripts/build-docs-source.mjs` は、シンボリックリンクをたどって `docs/` を `.docs-source/` に写し、写した Markdown の相対リンクを書き換える。  
サイトに載せた文書へのリンクは、載せた位置からの相対パスに、載せていないファイルへのリンクは、develop の GitHub の URL にする。  
Zensical は `.docs-source/` をビルドする。  
`scripts/build-docs-site.mts` は、Zensical の出力の `site/` をルートに、Storybook の出力を `catalog/` に並べる。  
並べ方は `agent-harness.json` の `docs_site` にある。  
deploy-docs workflow は、develop で check が通ったときに出力を配信する。

## Constraints

- `zensical.toml` はリポジトリのルートに置く。
  - Zensical は、設定ファイルのディレクトリの外にある `docs_dir` を読まない。
- `pyproject.toml` と `uv.lock` もルートに置く。
  - uv は、`zensical.toml` と同じディレクトリで依存を解決する。
- サイトに載せるのは、`docs/` の下のファイルと、`docs/` の下のシンボリックリンクが指すファイルだけである。
  - `docs/` の外に置く文書は、`docs/design/` にシンボリックリンクを置き、`docs/.nav.yml` に足す。  
    単位の ADR は、`docs/adr/<単位>/` にシンボリックリンクを置き、`docs/adr/.nav.yml` に足す。
- 文書の相対リンクは、GitHub で開けるよう実体のファイルの場所から書き、サイトのための書き方をしない。
  - 書き換えた後に解決できないリンクは、docs workflow の `zensical build --strict` が失敗にする。
- `context/` はサイトに載せない。
- Worker は custom domain だけで開く。
  - `workers_dev` と `preview_urls` を `false` にし、`route` と `routes` を書かない。`pnpm run check:closed-urls` が、この設定と noindex を確認する。
  - ADR-0001: [ドキュメントサイトを Zensical でビルドし、カタログをサブパスに並べて、custom domain だけで配信する](adr/0001-zensical-with-catalog.md)
- 検索の結果に載せない。全てのパスに noindex を返す。
  - PRD の読み手は運営者で、draft の文書を検索に出さないためである。
- 返すレスポンスヘッダと、その理由は [context/operations.md のレスポンスヘッダ](../../context/operations.md#レスポンスヘッダ) にある。
- 依存の向きは [context/codebase.md の Dependency Rules](../../context/codebase.md#dependency-rules) にある。
- パッケージ docs-site からコピーした 3 本のスクリプトは整形しない。整形すると、パッケージを更新するときの差分を読めない。
  - 対象は `scripts/build-docs-site.mts`、`scripts/read-docs-site-config.mts`、`scripts/check-docs-site-protection.mts` である。

## Open Questions

なし
