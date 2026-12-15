---
type: context
title: 基盤と運用
description: 本番だけの環境、Terraform と Wrangler の管轄、観測点、戻し方と下位文書へのポインタ
status: stable
governs:
  - infra/
  - apps/web/wrangler.jsonc
  - apps/playground/wrangler.jsonc
  - apps/docs-site/wrangler.jsonc
verified_commit: 8bf366de
---

# 基盤と運用

基盤の構成と deploy・apply の流れは [infra/DesignDoc.md](../infra/DesignDoc.md) に、基盤の作成手順と apply 手順は [infra/README.md](../infra/README.md) にある。  
レスポンスヘッダとデプロイ・シークレットの詳細は、次の下位文書に分ける。

- [レスポンスヘッダ](operations/headers.md): 各 Worker の `_headers`・`_redirects`、COOP/COEP/CORP・CSP、Mermaid と `glightbox` の `unpkg.com` 方針
- [デプロイ・apply 条件とシークレット](operations/deploy.md): deploy・apply 条件、`check-infra.sh`、`deploy-docs.yml` の保護確認差分、credential 権限

## Environments

環境は本番の 1 つだけで、staging を持たない。

- Cloudflare のアカウントは 1 つ、zone は 1 つにする。
- preview deployment は Wrangler の機能として使ってよいが、Terraform の管轄に入れない。
- 環境をディレクトリで分けない（`envs/staging/` のような構成を採らない）。
  - 出典: [Cloudflare Terraform Best Practices](https://developers.cloudflare.com/terraform/advanced-topics/best-practices/)

### Terraform と Wrangler の管轄

基盤の設定は Terraform が、アプリの deploy と runtime の設定は Wrangler が管理する。  
1 つのリソースを両方から管理しない。  
ADR: [基盤の設定を Terraform が、アプリの deploy と runtime の設定を Wrangler が管理し、1 つのリソースを両方から管理しない](../docs/adr/terraform-wrangler-boundary.md)  
管轄はこの表で決め、リソースが増減したら表を直す。

| リソース                                                                   | 管轄                                                                                                                                        | 使うか   |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| Zone、DNS レコード、TLS                                                    | Terraform                                                                                                                                   | 使う     |
| Workers custom domain（`cloudflare_workers_custom_domain`）                | Terraform                                                                                                                                   | 使う     |
| Terraform の state 用の R2 バケット                                        | Terraform（`infra/bootstrap/`）                                                                                                             | 使う     |
| workers.dev とバージョンごとの URL の公開（`workers_dev`、`preview_urls`） | Wrangler（`wrangler.jsonc`）。サイトとプレイグラウンドは `check:closed-workers-dev` が、ドキュメントサイトは `check:closed-urls` が確認する | 使う     |
| Worker script と静的アセット                                               | Wrangler                                                                                                                                    | 使う     |
| deployment                                                                 | Wrangler                                                                                                                                    | 使う     |
| レスポンスヘッダ（`_headers`）                                             | Wrangler（配信物の一部）                                                                                                                    | 使う     |
| runtime secret                                                             | Wrangler                                                                                                                                    | 該当なし |
| binding（D1、KV、R2）                                                      | Wrangler（`wrangler.jsonc`）                                                                                                                | 該当なし |
| D1、KV、R2 のデータ本体                                                    | Terraform                                                                                                                                   | 該当なし |

管轄が決まらない新しいリソースは、次の順に判定する。

1. データを保持するなら、Terraform にする。消えると戻せないリソースを、deploy のたびに動く workflow から切り離す。
2. deploy のたびに変わるなら、Wrangler にする。
3. 変更が本番の可用性かドメインへの到達に影響するなら、Terraform にする。
4. どれにも当たらなければ、Terraform にする。変更の履歴とレビューを残せる。

- `cloudflare_workers_script` で静的アセットを配らない。deploy が Terraform を経由し、apply の権限が日常の CI へ降りる。
- Terraform が作ったリソースの識別子（R2 のバケット名、D1 の database id など）を Wrangler へ渡す方法は、データを保持するリソースが 2 つ目になる前にこの節に定める。

## Deployment Conditions

deploy workflow と Terraform apply の条件、シークレット、`scripts/check-infra.sh` の位置付けは [デプロイ・apply 条件とシークレット](operations/deploy.md#deployment-conditions) にある。

## Health and Monitoring

- アクセス解析が要るときは Cloudflare Web Analytics を使い、自前のログ収集エンドポイントを作らない。
- 外部監視サービスは使わない。
  - 動的な API を足すときは、外部監視サービスを入れるかを見直す。

正常かどうかは、次の観測点で判断する。

- `fukuemon.dev`、`play.fukuemon.dev`、`docs.fukuemon.dev` が HTTP 200 を返す。
- 3 つのサイトの主なページが表示される。
- 直近の deploy workflow（`deploy.yml`、`deploy-playground.yml`、`deploy-docs.yml`）が成功している。

## Rollback

- Terraform の state を失ったときは `terraform import` で戻す。
  - provider の `cloudflare_r2_bucket` に versioning の引数がないため、state バケットのバージョニングは設定しない。

Worker の deploy は、次の 2 段で戻す。

1. 緊急時は、対象のアプリのディレクトリ（`apps/web`、`apps/playground`、`apps/docs-site`）で `wrangler rollback` を実行し、直前のバージョンへ戻す。
2. 恒久対応として、原因のコミットを `git revert` で取り消し、deploy workflow で配信し直す。
   - `git revert` を入れる前に Check workflow が `develop` で成功すると、deploy workflow が `develop` の内容を配信し直し、`wrangler rollback` で戻した状態が上書きされる。

状態を変える変更（データベースの移行、アセットの削除など）は、後方互換を保つ 2 段の移行で行い、適用の前にバックアップを取る。
