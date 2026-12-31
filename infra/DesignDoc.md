---
type: feature-design
title: 基盤
description: Cloudflare の基盤を Terraform で持つ単位の目的、範囲、bootstrap と本体の分け方、deploy と apply の流れ、state backend の制約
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
- シェルのイメージを置く R2 バケット

全体の構成は [Design Doc](../docs/design/DesignDoc.md#components) にある。

`infra/` をアプリから分けるのは、どこからも import されず、アプリの deploy と別の credential と承認で apply するため。

- ルートの ADR: [基盤の設定を Terraform が、アプリの deploy と runtime の設定を Wrangler が管理し、1 つのリソースを両方から管理しない](../docs/adr/terraform-wrangler-boundary.md)

## Scope

持つもの。

- `infra/bootstrap/` と `infra/cloudflare/` の分け方
- R2 の state backend の設定
- deploy と apply の流れ

持たないもの。

- Worker の script と静的アセットの deploy。Wrangler が持つ。
- Terraform と Wrangler の管轄。[context/operations.md](../context/operations.md) が持つ。
- deploy と apply の条件と credential の置き場。[context/operations/deploy.md](../context/operations/deploy.md) が持つ。
- ローカル環境で apply する手順。[infra/README.md](README.md) が持つ。
- `.tf` のファイル名とディレクトリの規則。[context/codebase/placement.md](../context/codebase/placement.md#infra) が持つ。

## Structure and Flow

次の図は、Worker の deploy と、運用者が手動で起動する apply が、別の credential で分かれていることを示す。

```mermaid
flowchart TD
    check["develop か main の check の成功（初回も含む）"] --> deploy["deploy の workflow（5 つの Worker）"]
    dispatch["出し直しの手動の起動"] --> deploy
    deploy -->|"deploy 用の token"| wd["wrangler deploy（develop は dev、main は prod）"]
    wd --> workers["Worker script と静的なアセット"]
    manual["運用者が手動で起動（plan、次に apply）"] --> env["environment の承認"]
    env -->|"apply 用の token"| tf["terraform plan と apply"]
    tf --> base["zone と custom domain"]
    tf -->|"state"| r2["R2 のバケット"]
    boot["運用者のローカル環境で 1 回"] -->|"bootstrap"| r2
    deploy -. "触らない" .-x base
```

### bootstrap と本体

`infra/bootstrap/` は state を置く R2 バケットとイメージのバケット（`r2_shell_images.tf` と `r2_runtime_images.tf`）を作る。  
`infra/bootstrap/` の state は運用者のローカル環境に置いて commit しない。  
`infra/cloudflare/` は zone と custom domain を管理し、state を bootstrap が作ったバケットに置く。  
apply の token に R2 の権限を与えないため、バケットは `infra/cloudflare/` に置かない。  
イメージの 4 つのバケット（`r2_runtime_images.tf` の 2 つと `r2_shell_images.tf` の 2 つ）の中身は、Terraform で管理しない。  
CI は `infra:check` で、fmt の確認、backend なしの init、validate だけを実行する。

### deploy と apply

deploy の workflow は、environment の承認を挟まず、変更を止める手段を pull request のレビューと自動テストに頼る。  
deploy の workflow は Worker ごとに 1 本、合わせて 5 本あり、手動でも起動できる。  
`develop` の check の成功で `dev` 環境へ、`main` の check の成功で `prod` 環境へ配信する。  
`dev` と `prod` の custom domain は、同じ state の同じ Terraform で管理する。  
apply の workflow は、plan と apply を分けて手動で起動し、environment の承認を挟む。

## Constraints

- `infra/bootstrap/` を CI から apply しない。state をローカル環境に置く前提が成り立たなくなる。
- zone は Terraform で作らず、Cloudflare Registrar が作った zone を `import` で取り込み、`prevent_destroy` を付ける。
- custom domain の Terraform リソースが、サイト、`play`、`docs` のレコードを管理する。
  - `dev` 環境の `dev`、`dev-play`、`dev-docs`、`dev-shell`、`dev-runtime-images`、`dev-preview` のレコードも同じリソースが管理するため、DNS レコードを書かない。
- `dev` 環境のホスト名は 1 階層のサブドメインにする。無料の SSL ユニバーサル証明書は `*.<zone>` の 1 階層だけを対象とするため。
- R2 は S3 と互換だが AWS ではないため、`s3` backend の STS、IAM、リージョン、チェックサムの確認を無効にする。
- バケット名と endpoint は account ID を含むため、commit しない。`-backend-config` と `AWS_ENDPOINT_URL_S3` で渡す。
- state の key に scope を含める。後から兄弟の state を追加するときに、既存の state の名前を変えずに済む。
- deploy 用の token は Workers Scripts の権限を持ち、custom domain の apex レコードも操作しうる。deploy の workflow がそれを操作しないのは、`wrangler deploy` の振る舞いによる。
- `develop` には branch protection を掛けていないため、pull request を通すのは慣行であり、仕組みでは強制しない。
  - サイト、プレイグラウンド、ドキュメントサイトの Worker はハンドラを持たないため、誤った変更が及ぶ範囲は静的アセットの誤配信に限られる。
  - シェルのイメージの Worker はハンドラを持ち、R2 バケットの読み取りだけを行う。
  - プレビューの Worker はハンドラを持ち、静的アセットの読み取りだけを行う。
- Wrangler の設定ファイルは `wrangler.jsonc` にする。一部の新しい機能は JSON 形式でしか使えないため。
- 5 つの Worker の `prod` と `dev` の名前は、`wrangler.jsonc`（トップレベルと `env.dev`）と `vars.tf` で一致させる。`pnpm run check:worker-name` が確認する。
- 実行環境のイメージのバケット名は、`apps/runtime-images/wrangler.jsonc` の `bucket_name` と `infra/bootstrap/vars.tf` の `default` で一致させる。  
  `pnpm run check:worker-name` が `runtime_images_bucket_name` と `dev_runtime_images_bucket_name` との一致を確認する。
- イメージの 4 つのバケット（`r2_runtime_images.tf` と `r2_shell_images.tf`）には `prevent_destroy` を付け、`location` を変数で明示する。

## Open Questions

なし
