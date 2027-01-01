---
type: context
title: 基盤と運用
description: dev と prod の 2 環境、Terraform と Wrangler の管轄、観測点、戻し方と下位文書へのポインタ
status: stable
governs:
  - infra/
  - apps/web/wrangler.jsonc
  - apps/playground/wrangler.jsonc
  - apps/docs-site/wrangler.jsonc
  - apps/runtime-images/wrangler.jsonc
  - apps/preview/wrangler.jsonc
verified_commit: e7ff1200
---

# 基盤と運用

基盤の構成と deploy・apply の流れは [docs/guide/infrastructure.md](../docs/guide/infrastructure.md) にある。  
Terraform の設計と制約は [infra/DesignDoc.md](../infra/DesignDoc.md) に、基盤の作成手順と apply 手順は [infra/README.md](../infra/README.md) にある。  
レスポンスヘッダとデプロイ・シークレットの詳細は、次の下位文書に分ける。

- [レスポンスヘッダ](operations/headers.md): 各 Worker の `_headers`・`_redirects`、COOP/COEP/CORP・CSP、Mermaid と `glightbox` の `unpkg.com` 方針
- [デプロイ・apply 条件とシークレット](operations/deploy.md): deploy・apply 条件、`check-infra.sh`、`deploy-docs.yml` の保護確認差分、credential 権限

## Environments

環境は `dev`（開発・検証、`develop` 向け）と `prod`（本番、`main` 向け）の 2 つにする。

- ADR: [two-environments-dev-and-prod](../docs/adr/two-environments-dev-and-prod.md)

環境構成の制約は次のとおり。

- Cloudflare のアカウントは 1 つ、zone は 1 つ、Terraform の state は 1 つにする。
- `workers_dev` と `preview_urls` は両環境で閉じ、URL の公開先は custom domain に限る。
- 環境をディレクトリで分けない（`envs/staging/` のような構成を採用しない）。
  - 出典: [Cloudflare Terraform Best Practices](https://developers.cloudflare.com/terraform/advanced-topics/best-practices/)

### Terraform と Wrangler の管轄

基盤の設定は Terraform が、アプリの deploy と runtime の設定は Wrangler が管理する。  
1 つのリソースを両方から管理しない。  
管轄は次の表で決め、リソースが増減したら表を更新する。

- ADR: [terraform-wrangler-boundary](../docs/adr/terraform-wrangler-boundary.md)

| リソース                                                                   | 管轄                                                                                                                                                                                                      | 使うか          |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Zone、DNS レコード、TLS                                                    | Terraform                                                                                                                                                                                                 | 使う            |
| Workers custom domain（`cloudflare_workers_custom_domain`）                | Terraform                                                                                                                                                                                                 | 使う            |
| Terraform の state 用の R2 バケット                                        | Terraform（`infra/bootstrap/`）                                                                                                                                                                           | 使う            |
| workers.dev とバージョンごとの URL の公開（`workers_dev`、`preview_urls`） | Wrangler（`wrangler.jsonc`）。サイトとプレイグラウンドと実行環境のイメージとプレビューは `check:closed-workers-dev` が、ドキュメントサイトは `check:closed-urls` が確認する                               | 使う            |
| Worker script と静的アセット                                               | Wrangler                                                                                                                                                                                                  | 使う            |
| deployment                                                                 | Wrangler                                                                                                                                                                                                  | 使う            |
| レスポンスヘッダ（`_headers`）                                             | Wrangler（配信物の一部）                                                                                                                                                                                  | 使う            |
| runtime secret                                                             | Wrangler                                                                                                                                                                                                  | 該当なし        |
| binding（D1、KV、R2）                                                      | Wrangler（`wrangler.jsonc`）。R2 のバインディングは `apps/runtime-images` の Worker が `r2_runtime_images.tf` のバケットに使う                                                                            | 使う（R2 のみ） |
| D1、KV、R2 のデータ本体                                                    | Terraform。R2 のバケットは `infra/bootstrap/` で作る（`apps/runtime-images` の Worker がバインドする `r2_runtime_images.tf` の 2 つと state のバケット）。バケットの中身は Terraform も deploy も扱わない | 使う（R2 のみ） |

管轄が決まらない新しいリソースは、次の順に判定する。

1. データを保持するなら、Terraform にする。消えると戻せないリソースを、deploy のたびに動く workflow から切り離す。
2. deploy のたびに変わるなら、Wrangler にする。
3. 変更が本番の可用性かドメインへの到達に影響するなら、Terraform にする。
4. どれにも当たらなければ、Terraform にする。変更の履歴とレビューを残せる。

- `cloudflare_workers_script` で静的アセットを配信しない。deploy が Terraform を経由することになり、apply の権限が日常の CI へ渡ってしまうため。
- Terraform が作成したリソースの識別子を Wrangler へ渡す方法は次のとおり。
  - R2 のバケット名は、`infra/bootstrap/vars.tf` の `runtime_images_bucket_name` と `dev_runtime_images_bucket_name` の `default` を正とする。
  - `apps/runtime-images/wrangler.jsonc` の `bucket_name`（トップレベルが prod、`env.dev` が dev）は、その `default` と同じ値を書く。
  - `scripts/check-worker-name.sh`（`pnpm run check:worker-name`）が、2 つの値の一致と、dev が `-dev` で終わること、prod と dev が重複しないことを確認する。
  - D1 の database id など、名前以外の識別子を渡すときは、このセクションに方法を追加してから使う。

## Deployment Conditions

deploy workflow と Terraform apply の条件、シークレット、`scripts/check-infra.sh` の位置付けは [デプロイ・apply 条件とシークレット](operations/deploy.md#deployment-conditions) にある。

## Health and Monitoring

- アクセス解析が必要なときは Cloudflare Web Analytics を使い、自前のログ収集エンドポイントを作らない。
- 外部監視サービスは使わない。
  - 動的な API を追加するときは、外部監視サービスを導入するかを見直す。

正常かどうかは、次の観測点で判断する。

- `fukuemon.dev`、`play.fukuemon.dev`、`docs.fukuemon.dev` が HTTP 200 を返す。
- 3 つのサイトの主なページが表示される。
- 直近の deploy workflow が成功している。
  - `deploy.yml`、`deploy-playground.yml`、`deploy-docs.yml`、`deploy-runtime-images.yml`、`deploy-preview.yml`

## Rollback

- Terraform の state を失ったときは、失った state に応じて次のとおりに戻す。
  - provider の `cloudflare_r2_bucket` に versioning の引数がないため、state バケットのバージョニングは設定しない。
  - `infra/bootstrap/` の state は、ローカル環境で `terraform import` で戻す。手順は [infra/README.md](../infra/README.md) の手順 1 にある。
  - `infra/cloudflare/` の state は、ローカル環境からつながず、Terraform Apply workflow（`.github/workflows/apply.yml`）で戻す。

`infra/cloudflare/` の state は、次の順で戻す。  
この手順は実際には試していない。

1. `infra/cloudflare/workers_domain.tf` の全ての custom domain の `import` ブロックを一時的に足す pull request を作り、`develop` へマージする。
   - zone の `import` ブロックは `zone.tf` に既にあるため、足さない。
   - `import` ブロックの ID は `<account_id>/<domain_id>` の形で書く。
   - `domain_id` は data source（`cloudflare_workers_custom_domains`）で引き、ID の値をコードに書かない。  
     data source を `import` ブロックから参照できるかは未確認。
2. [CI から apply する](../infra/README.md#ci-から-apply-する) の手順で取り込む。
   - apply の前に、plan が zone と全ての custom domain の取り込みだけで、追加と削除が 0 件であることを確認する。
   - 変更は、account ID を sensitive として扱う差分だけなら apply してよい。
   - それ以外の差分があれば apply しない。
3. 取り込みが済んだら、一時的に足した `import` ブロックを消す。

Worker の deploy は次の 2 段階で戻す。

1. 緊急時は、対象のアプリのディレクトリでローカル環境から `wrangler rollback` を実行する。
   - 対象は `apps/web`、`apps/playground`、`apps/docs-site`、`apps/runtime-images`、`apps/preview`。
   - `dev` 環境を戻すときは `--env dev` を付ける（`wrangler deployments list --env dev` と `wrangler rollback --env dev`）。
   - 認証は長期トークンを置かず、都度 `wrangler login` でログインし、作業直後に `wrangler logout` する（`operations/deploy.md#secrets`）。
   - 実行前に `wrangler deployments list` で戻し先のバージョンを確認する。
   - 実行後は対象のアプリごとに次を確認する。
     - `apps/web`、`apps/playground`、`apps/docs-site` は HTTP 200 と主な表示を確認する。
     - `apps/runtime-images` は `/` が Worker の 404（`Vary: Origin` 付き、本文なし）を返すことを確認する。
     - `apps/preview` は `/__relay/5173` が HTTP 200 を返すことを確認する。
2. 恒久対応として、原因のコミットを `git revert` で取り消し、対象のブランチから deploy workflow で配信し直す。
   - `git revert` の前に `main` または `develop` で Check が成功すると、再配信で切り戻した状態が上書きされる。

状態を変える変更（データベースの移行、アセットの削除など）は、後方互換を保つ 2 段階の移行で行い、適用の前にバックアップを取る。
