---
type: feature-design
title: ドキュメントサイト（apps/docs-site）
description: 設計の文書とカタログを 1 つのサイトに並べて docs.fukuemon.dev から配信するアプリの目的、範囲、ビルドから配信までの流れ、Zensical と配信の制約
status: stable
governs:
  - apps/docs-site/
  - zensical.toml
  - scripts/build-docs-site.mjs
verified_commit: unverified
---

# ドキュメントサイト（apps/docs-site）

## Purpose

ドキュメントサイトは、設計の文書（PRD、Design Doc、ADR）と、`packages/ui` の Storybook のカタログを 1 つのサイトに並べ、`docs.fukuemon.dev` から配信する。  
運営者とエージェントが、リポジトリを開かずに設計とカタログを読めるようにするためである。  
ADR-0087: [ドキュメントサイトを Zensical でビルドし、カタログをサブパスに並べて、custom domain だけで配信する](../../docs/adr/0087-docs-site-with-catalog.md)

全体の構成は [全体の Design Doc](../../docs/design/DesignDoc.md#components) にある。  
ビルドと初めて公開する手順は [README](README.md) にある。

## Scope

持つもの。

- Zensical で `docs/` をビルドし、Storybook の出力と並べて 1 つの出力にする手順
- 出力を配信する Worker の設定（`wrangler.jsonc`）とレスポンスヘッダ（`public/_headers`）
- Worker を custom domain だけで開けることを確認するスクリプト（`scripts/check-closed-urls.sh`）

持たないもの。

- 載せる文書の中身。`docs/` と、`docs/design/` のシンボリックリンクが指す Design Doc とデザインシステムの文書が持つ。
- カタログの中身。[デザインシステム（packages/ui）の Design Doc](../../packages/ui/DesignDoc.md) が持つ。
- custom domain の `docs.<zone>`。[基盤の Design Doc](../../infra/DesignDoc.md) が持つ。

## Structure and Flow

次の図は、ビルドの入力から配信までの流れを示す。

```mermaid
flowchart LR
    docs["docs/ と<br/>docs/design/ のシンボリックリンク"]
    zensical["Zensical<br/>（zensical.toml）"]
    storybook["packages/ui の Storybook"]
    build["scripts/build-docs-site.mjs<br/>（context/project.yml の docs_site）"]
    dist["apps/docs-site/dist/<br/>ルートに文書、catalog/ にカタログ"]
    worker["Worker fukuemon-dev-docs<br/>docs.fukuemon.dev"]
    docs --> zensical --> build
    storybook --> build
    build --> dist
    dist -->|"deploy-docs workflow"| worker
```

`scripts/build-docs-site.mjs` は、Zensical の出力の `site/` をルートに、Storybook の出力を `catalog/` に並べる。  
並べ方は `context/project.yml` の `docs_site` にある。  
deploy-docs workflow は、develop で check が通ったときに出力を配信する。

## Constraints

- `zensical.toml` はリポジトリのルートに置く。Zensical は、設定ファイルのディレクトリの外にある `docs_dir` を読まない。
- `pyproject.toml` と `uv.lock` もルートに置く。uv は、`zensical.toml` と同じディレクトリで依存を解決する。
- Zensical は `docs/` の外のファイルを読まない。
  - `docs/` の外に置く文書は、`docs/design/` にシンボリックリンクを置き、`zensical.toml` の `watch` と `docs/.nav.yml` に足す。
  - トークンの CSS は、`docs/stylesheets/tokens.gen.css` のシンボリックリンクで読む。
- `context/` はサイトに載せない。`context/` とコードへのリンクは、サイトの中で解決できず、ビルドの警告になる。終了コードは 0 である。
- テーマの配色は、OS の配色の設定に合わせて替える。トークンの CSS が、OS の設定で暗い値に替わるためである。
- ビルドは、トークンの CSS を出力の同じパスにコピーする。画面仕様書のモックが、トークンの CSS をリポジトリのルートからのパスで読むためである。
- Worker は custom domain だけで開く。`workers_dev` と `preview_urls` を `false` にし、`route` と `routes` を書かない。`pnpm run check:closed-urls` が、この設定と noindex を確認する。
  - ADR-0087: [custom domain だけで配信する](../../docs/adr/0087-docs-site-with-catalog.md#2-custom-domain-だけで配信する)
- `public/_headers` は、画面仕様書のモックとカタログだけに、同じ origin からの埋め込みを許す。
- このアプリは、workspace のどの package にも依存しない。

## Open Questions

なし
