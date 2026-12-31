---
type: guide
title: インフラの構成
description: Cloudflare 上の 5 つの Worker と R2 バケットの構成、本番（prod）と開発（dev）の違い、ホスト名を分けた理由、Wrangler と Terraform によるリソースの管理方法
---

# インフラの構成

配信は全て Cloudflare で行う。  
アプリ 1 つに Worker 1 つとホスト名 1 つを割り当てており、アプリは 5 つある。

- ADR: [subdomains-and-workers](../adr/subdomains-and-workers.md)
- ADR: [cloudflare-workers-static-assets](../adr/cloudflare-workers-static-assets.md)

アプリの役割とビルドの構成は [fukuemon.dev Design Doc の Architecture](../design/DesignDoc.md#architecture) に、ホスト名ごとの公開範囲は [ホスト名](../design/DesignDoc.md#ホスト名) にある。

## インフラ構成

### 本番（prod）

次の図は、本番（prod）のホスト名、Worker、静的アセットと R2 バケットの構成を示す。

![本番（prod）のインフラ構成。配信中の 3 つの Worker と、未配信の 2 つの Worker と R2 バケット](diagrams/infra-prod.drawio.svg)

本番で応答するのは、記事のサイト（`fukuemon.dev`）、`play`（`play.fukuemon.dev`）、`docs`（`docs.fukuemon.dev`）の 3 つ。  
本番の `play` では、unkernel に替わる前のバージョンが動いている。

`runtime-images` と `preview` は本番に未配信である。  
custom domain の定義はまだ無い。  
`runtime-images` の本番の R2 バケット（`fukuemon-dev-runtime-images`）は作成済みだが、中身は未確認。  
本番の初回配信と custom domain 作成の手順は [デプロイ・apply 条件とシークレット](../../context/operations/deploy.md#本番の-runtime-images-と-preview-の初回作成) にある。

### 開発（dev）

次の図は、開発（dev）のホスト名、Worker、静的アセットと R2 バケットの構成を示す。

![開発（dev）のインフラ構成。配信済みの 5 つの Worker と R2 バケット](diagrams/infra-dev.drawio.svg)

開発環境では 5 つのアプリとも配信済みである。

| 違い                                  | dev                                                                | prod                                        |
| ------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------- |
| 配信元のブランチ                      | `develop`                                                          | `main`                                      |
| ホスト名                              | `dev.` か `dev-` で始まる                                          | 付けない                                    |
| Worker とイメージの R2 バケットの名前 | prod の名前の末尾に `-dev` を付ける（サイトは `fukuemon-dev-dev`） | そのまま（サイトは `fukuemon-dev`）         |
| 検索結果                              | 載せない（`noindex`。`runtime-images` の応答には付いていない）     | 記事は載せる（`docs` は両環境で `noindex`） |

- ADR: [two-environments-dev-and-prod](../adr/two-environments-dev-and-prod.md)

Worker 名とホスト名の一覧、配信の条件、昇格と `article-gate` の規則は [デプロイ・apply 条件とシークレット](../../context/operations/deploy.md#deployment-conditions) にある。  
観測点は [基盤と運用](../../context/operations.md#health-and-monitoring) に、戻し方は [Rollback](../../context/operations.md#rollback) にある。

### ホスト名を分けた理由

`play` は訪問者のコードを別の origin で動かすために分けた。  
別の origin に置くと、訪問者のコードは記事のサイトのデータに届かない。

- ADR: [playground-origin-boundary](../adr/playground-origin-boundary.md)
- ADR: [subdomains-and-workers](../adr/subdomains-and-workers.md)

`preview` は、教材のアプリの画面がエディタの画面と保存したファイルを操作できないようにするために分けた。

- packages/node-runtime の ADR: [preview-on-sibling-origin](../../packages/node-runtime/adr/preview-on-sibling-origin.md)

`runtime-images` は実行環境のイメージが大きく、Workers 静的アセットの 1 ファイル 25 MiB の上限を超えるために分けた。  
イメージを R2 バケットに置き、Range リクエストで一部だけを取得できる形で返す。

- ADR: [shell-pane-with-unkernel](../adr/shell-pane-with-unkernel.md)

`docs` は記事のサイトとは別にビルドし、別に配信するために分けた。

- ADR: [subdomains-and-workers](../adr/subdomains-and-workers.md)

## リソースの管理方法

次の図は、Wrangler によるアプリの配信、Terraform による zone と custom domain の変更、R2 バケットの作成の流れを示す。

![リソースの管理方法。Wrangler の配信、infra/cloudflare/ の変更、infra/bootstrap/ の R2 バケット作成](diagrams/ownership.drawio.svg)

Worker と静的アセットは、`develop`（`dev` 向け）か `main`（`prod` 向け）の Check が成功すると、自動で配信される。  
初回の配信の扱いは [デプロイ・apply 条件とシークレット](../../context/operations/deploy.md#deployment-conditions) にある。  
deploy の workflow は Worker ごとに 1 本、合わせて 5 本あり、手動でも起動できる。  
deploy の workflow は environment の承認を挟まず、変更を止める手段を pull request のレビューと自動テストに頼る。  
deploy の workflow は zone と custom domain を触らない。

custom domain の追加と、zone と custom domain の変更は、運営者が `develop` ブランチから Terraform Apply の workflow を手動で起動して行う。  
zone は Terraform で作らず、Cloudflare Registrar が作ったものを取り込んで管理する。  
`plan` と `apply` を別々に起動し、両方で `infra` environment の承認を挟む。  
apply は Terraform の state を R2 バケットに置く。

R2 バケット（state 用 1 つと実行環境のイメージ用 2 つ）は、初回とバケットを追加するときに運営者がローカル環境で `infra/bootstrap/` を apply して作る。  
`infra/bootstrap/` の state もローカル環境に置く。  
R2 バケットへの実行環境のイメージのアップロードは、Terraform も deploy の workflow も行わない。

deploy 用の token と apply 用の token は別に分けている。  
Worker の script を Terraform で管理すると deploy のたびに Terraform の実行が必要になり、日常の CI に apply の権限が必要になる。  
日常の CI に apply の権限が必要になるのを避けるため、Wrangler と Terraform に分けている。

- ADR: [terraform-wrangler-boundary](../adr/terraform-wrangler-boundary.md)
- ADR: [secrets-and-credentials](../adr/secrets-and-credentials.md)

管轄の表、判定の順、R2 バケット名の渡し方は [基盤と運用](../../context/operations.md#terraform-と-wrangler-の管轄) に、token とシークレットの一覧は [デプロイ・apply 条件とシークレット](../../context/operations/deploy.md#secrets) にある。  
ローカル環境と CI で apply する手順は [infra/README.md](../../infra/README.md) に、Terraform の構成と state backend の制約は [基盤の Design Doc](../../infra/DesignDoc.md) にある。
