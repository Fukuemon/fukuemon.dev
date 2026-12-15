---
type: feature-design
title: ドキュメントサイト（apps/docs-site）
description: 設計の文書、カタログ、画面仕様書の 3 ペインビューアーを 1 つのサイトに並べて docs.fukuemon.dev から配信するアプリの目的、範囲、ビルドから配信までの流れ、Zensical と配信の制約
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

ドキュメントサイトは、設計の文書（PRD、Design Doc、ADR）、`packages/ui` のカタログ、画面仕様書の 3 ペインビューアーを 1 つのサイトに並べる。  
並べたサイトを `docs.fukuemon.dev` から配信する。  
運営者が、設計の文書とカタログを、ビルドしたサイトとして読めるようにするためである（[PRD の Goals](../../docs/PRD.md#goals)）。  
サイトは誰でも開ける。  
ADR: [ドキュメントサイトを Zensical でビルドし、カタログをサブパスに並べて、custom domain だけで配信する](adr/zensical-with-catalog.md)

画面一覧・遷移フロー・Desktop/Mobile 切替を俯瞰する `/screens/` の独立ビューアーと、Story 上で要素単位の仕様を確認できる `/catalog/` の仕様パネル（公開版は閲覧専用、手元のみ編集できる）で役割を分ける。

全体の構成は [全体の Design Doc](../../docs/design/DesignDoc.md#components) にある。  
ビルドと初めて公開する手順は [README](README.md) にある。

## Scope

持つもの。

- `docs/` の写しを作ってリンクを書き換え、Zensical でビルドし、Storybook の出力と 3 ペインビューアーを並べて 1 つの出力にする手順
- 出力を配信する Worker の設定（`wrangler.jsonc`）とレスポンスヘッダ（`public/_headers`）
- Worker を custom domain だけで開けることを確認するスクリプト（`scripts/check-closed-urls.sh`）

持たないもの。

- 載せる文書の中身。`docs/` と、`docs/design/` と `docs/adr/` のシンボリックリンクが指す Design Doc、デザインシステムの文書、単位の ADR が持つ。
- カタログの中身。[デザインシステム（packages/ui）の Design Doc](../../packages/ui/DesignDoc.md) が持つ。
- 3 ペインビューアーの中身と描き方。`docs/screens/` の画面仕様書と、スキル write-screen-spec の `build-screen-spec.mts` が持つ。
- custom domain の `docs.<zone>`。[基盤の Design Doc](../../infra/DesignDoc.md) が持つ。

## Structure and Flow

次の図は、ビルドの入力から配信までの流れを示す。

```mermaid
flowchart LR
    docs["docs/ と<br/>docs/design/ と docs/adr/ のシンボリックリンク"]
    source["scripts/build-docs-source.mjs<br/>.docs-source/"]
    zensical["Zensical<br/>（zensical.toml）"]
    storybook["packages/ui の Storybook"]
    viewer["build-screen-spec.mts<br/>（スキル write-screen-spec）"]
    build["scripts/build-docs-site.mts<br/>（agent-harness.json の docs_site）"]
    dist["apps/docs-site/dist/<br/>ルートに文書、catalog/ にカタログ、<br/>screens/ に 3 ペインビューアー"]
    worker["Worker fukuemon-dev-docs<br/>docs.fukuemon.dev"]
    docs -->|"Markdown"| source
    source -->|"リンクを書き換えた写し"| zensical
    docs -->|"docs/screens/ の画面仕様書"| viewer
    zensical -->|"site/"| build
    storybook -->|"storybook-static/"| build
    viewer -->|".screens-viewer/"| build
    build -->|"並べた出力"| dist
    dist -->|"deploy-docs workflow"| worker
```

`scripts/build-docs-source.mjs` は、シンボリックリンクをたどって `docs/` を `.docs-source/` に写し、写した Markdown の相対リンクを書き換える。  
サイトに載せた文書へのリンクは、載せた位置からの相対パスに、載せていないファイルへのリンクは、develop の GitHub の URL にする。  
Zensical は `.docs-source/` をビルドする。  
`build-screen-spec.mts` は、画面仕様書から 3 ペインビューアーの `index.html` を生成し、`apps/docs-site/.screens-viewer/` に出力する。  
スナップショットの画像は、同じディレクトリの `snapshots/` にコピーする。  
`scripts/build-docs-site.mts` は、Zensical が出力した `site/` をルートに、Storybook の出力を `catalog/` に、3 ペインビューアーを `screens/` に並べる。  
`screens/` には、Zensical の画面仕様書のページとビューアーが並ぶ。  
ファイル名が衝突すると、組み立ては失敗する。  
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
  - ADR: [ドキュメントサイトを Zensical でビルドし、カタログをサブパスに並べて、custom domain だけで配信する](adr/zensical-with-catalog.md)
- 検索の結果に載せない。全てのパスに noindex を返す。
  - PRD の読み手は運営者で、draft の文書を検索に出さないためである。
- 返すレスポンスヘッダと、その理由は [context/operations/headers.md](../../context/operations/headers.md) にある。
- 依存の向きは [context/codebase.md の Dependency Rules](../../context/codebase.md#dependency-rules) にある。
- パッケージ docs-site からコピーした 3 本のスクリプトは整形しない。整形すると、パッケージを更新するときの差分を読めない。
  - 対象は `scripts/build-docs-site.mts`、`scripts/read-docs-site-config.mts`、`scripts/check-docs-site-protection.mts` である。
  - `scripts/build-docs-site.mts` の `copyParts` が呼ぶ `mergeCopy` は、配布元と異なり、既存のディレクトリ内をたどってエントリごとにコピーする。  
    Linux の `cpSync` は、既存のディレクトリをコピー先にすると、ファイル名が衝突しなくても EEXIST で失敗する。  
    Zensical が出力した `screens/` に 3 ペインビューアーを並べるため、この違いがある。

## Open Questions

なし
