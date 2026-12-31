---
type: feature-design
title: 基盤
description: Cloudflare の基盤を Terraform で持つ単位の目的、範囲、bootstrap と本体の分け方、state backend の制約
status: stable
governs:
  - infra/
  - apps/web/wrangler.jsonc
  - apps/playground/wrangler.jsonc
  - apps/docs-site/wrangler.jsonc
  - apps/runtime-images/wrangler.jsonc
  - apps/preview/wrangler.jsonc
verified_commit: unverified
---

# 基盤

## Purpose

基盤は、次のリソースを Terraform のコードで管理する。

- Cloudflare の zone
- Workers の custom domain
- Terraform の state を置く R2 バケット
- 実行環境のイメージを置く R2 バケット

全体の構成は [インフラの構成](../docs/guide/infrastructure.md) にある。

`infra/` をアプリから分けるのは、どこからも import されず、アプリの deploy と別の credential と承認で apply するため。

- ルートの ADR: [terraform-wrangler-boundary](../docs/adr/terraform-wrangler-boundary.md)

## Scope

対象。

- `infra/bootstrap/` と `infra/cloudflare/` の分け方
- R2 の state backend の設定

対象外。

- deploy と apply の流れ。[インフラの構成](../docs/guide/infrastructure.md#リソースの管理方法) にある。
- Worker の script と静的アセットの deploy。Wrangler で扱う。
- Terraform と Wrangler の管轄。[context/operations.md](../context/operations.md) にある。
- deploy と apply の条件と credential の置き場。[context/operations/deploy.md](../context/operations/deploy.md) にある。
- ローカル環境で apply する手順。[infra/README.md](README.md) にある。
- `.tf` のファイル名とディレクトリの規則。[context/codebase/placement.md](../context/codebase/placement.md#infra) にある。

## Structure and Flow

アプリの配信と Terraform apply の流れは [インフラの構成](../docs/guide/infrastructure.md#リソースの管理方法) にある。

### bootstrap と本体

`infra/bootstrap/` は state を置く R2 バケットとイメージのバケット（`r2_runtime_images.tf`）を作る。  
`infra/bootstrap/` の state は運営者のローカル環境に置いて commit しない。  
`infra/cloudflare/` は zone と custom domain を管理し、state を bootstrap が作ったバケットに置く。  
`dev` と `prod` の custom domain は、同じ state の同じ Terraform で管理する。  
apply の token に R2 の権限を与えないため、バケットは `infra/cloudflare/` に置かない。  
イメージの 2 つのバケット（`r2_runtime_images.tf`）の中身は、Terraform で管理しない。

## Constraints

- `infra/bootstrap/` を CI から apply しない。state をローカル環境に置く前提が成り立たなくなる。
- zone は Terraform で作らず、Cloudflare Registrar が作った zone を `import` で取り込み、`prevent_destroy` を付ける。
- custom domain の Terraform リソースが、サイト、`play`、`docs` のレコードを管理する。
  - `dev` 環境の `dev`、`dev-play`、`dev-docs`、`dev-runtime-images`、`dev-preview` のレコードも同じリソースが管理するため、DNS レコードを書かない。
- `dev` 環境のホスト名は 1 階層のサブドメインにする。無料の SSL ユニバーサル証明書は `*.<zone>` の 1 階層だけを対象とするため。
- R2 は S3 と互換だが AWS ではないため、`s3` backend の STS、IAM、リージョン、チェックサムの確認を無効にする。
- バケット名と endpoint は account ID を含むため、commit しない。`-backend-config` と `AWS_ENDPOINT_URL_S3` で渡す。
- state の key に scope を含める。後から兄弟の state を追加するときに、既存の state の名前を変えずに済む。
- deploy 用の token は Workers Scripts の権限を持ち、custom domain の apex レコードも操作しうる。deploy の workflow がそれを操作しないのは、`wrangler deploy` の振る舞いによる。
- `develop` には branch protection を掛けていないため、pull request を通すのは慣行であり、仕組みでは強制しない。
  - サイト、プレイグラウンド、ドキュメントサイトの Worker はハンドラを持たないため、誤った変更が及ぶ範囲は静的アセットの誤配信に限られる。
  - 実行環境のイメージの Worker はハンドラを持ち、R2 バケットの読み取りだけを行う。
  - プレビューの Worker はハンドラを持ち、静的アセットの読み取りだけを行う。
- Wrangler の設定ファイルは `wrangler.jsonc` にする。一部の新しい機能は JSON 形式でしか使えないため。
- 5 つの Worker の `prod` と `dev` の名前は、`wrangler.jsonc`（トップレベルと `env.dev`）と `vars.tf` で一致させる。`pnpm run check:worker-name` が確認する。
- 実行環境のイメージのバケット名は、`apps/runtime-images/wrangler.jsonc` の `bucket_name` と `infra/bootstrap/vars.tf` の `default` で一致させる。  
  `pnpm run check:worker-name` が `runtime_images_bucket_name` と `dev_runtime_images_bucket_name` との一致を確認する。
- イメージの 2 つのバケット（`r2_runtime_images.tf`）には `prevent_destroy` を付け、`location` を変数で明示する。
