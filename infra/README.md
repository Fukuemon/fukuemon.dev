# infra

Cloudflare の基盤を Terraform で作成・変更する手順。  
構成は [infra/DesignDoc.md](DesignDoc.md) に、管轄は [context/operations.md](../context/operations.md) に、apply の条件と credential の置き場は [context/operations/deploy.md](../context/operations/deploy.md) にある。  
判断の理由は [ルートの ADR（terraform-wrangler-boundary）](../docs/adr/terraform-wrangler-boundary.md) にある。

## Prerequisites

- Terraform 1.11 以上。  
  `backend "s3"` の `use_lockfile` を使うため。
- apply 用の API token。  
  権限は [context/operations/deploy.md](../context/operations/deploy.md#secrets) の token の権限の表に従う。
- R2 の S3 互換 access key。  
  発行元の決まりは [context/operations/deploy.md](../context/operations/deploy.md#secrets) にある。  
  secret access key は作成直後にしか表示されない。
  - 通常の API Tokens 画面で作成した token では、`SignatureDoesNotMatch` の 403 になる。
  - 発行時に表示される 3 つの値のうち、`Access Key ID` と `Secret Access Key` を使い、`Token value` は使わない。

手順 1 の変数の値は `infra/bootstrap/terraform.tfvars` に置く。  
`.gitignore` が `*.tfvars` を無視するため commit されない。  
手順 2 と手順 3 の値は GitHub に登録する。

## 初めて基盤を作る

`cloudflare_workers_custom_domain` は Worker の存在を前提とする。  
**次の 1 から 3 の順を誤ると 3 が失敗する**。

### 1. state 用と実行環境のイメージ用の R2 バケットを作る

初回に 1 回だけ、ローカル環境で実行する。  
イメージのバケットも、ここで 2 つ作る。  
`r2_runtime_images.tf` は `apps/runtime-images` の Worker がバインドする `prod` と `dev` の 2 つを定義する。  
`apps/runtime-images` の Worker の deploy（手順 2）は、バケットが無いと失敗する見込み。  
動作は未確認。  
state を失ったときの戻し方は [context/operations.md](../context/operations.md#rollback) にある。

構築済みの環境では、ローカル環境の bootstrap の state で `pnpm run infra:bootstrap:apply` を再実行する。  
plan の差分が、`infra/bootstrap/` にあって未作成のバケットの追加だけであり、変更と削除が 0 件であることを確認してから適用する。  
ローカル環境に state が無いときは、apply の前に `infra/bootstrap/` に定義があって既に作成済みのバケット全てを取り込む。  
対象は state 用の `cloudflare_r2_bucket.state` とイメージの 2 つのバケット。  
イメージのバケットは `cloudflare_r2_bucket.runtime_images` と `cloudflare_r2_bucket.dev_runtime_images`。  
取り込みには、下の `pnpm run infra:bootstrap:init` の後に `terraform -chdir=infra/bootstrap import` を使う。  
ID は `<account_id>/<bucket_name>/<jurisdiction>` の形で渡す。  
`infra/bootstrap/` のバケットは `jurisdiction` を指定していないため、`<jurisdiction>` は `default` にする。  
この形で取り込めることは未確認。  
作成済みのバケットが plan の追加に出たときは、適用せずにそのバケットも取り込む。

リポジトリのルートから root script で実行する。

```sh
export CLOUDFLARE_API_TOKEN=<bootstrap 用の token>
pnpm run infra:bootstrap:init
pnpm run infra:bootstrap:apply
```

`terraform.tfvars` に書く値は次のとおり。

```hcl
account_id        = "<Cloudflare の account ID>"
state_bucket_name = "<バケット名>"
```

イメージの 2 つのバケットの名前は、いずれも `vars.tf` の `default` を使う。  
`apps/runtime-images/wrangler.jsonc` の `bucket_name` は、`r2_runtime_images.tf` が参照する 2 つの変数と一致させる。  
`pnpm run check:worker-name` が `runtime_images_bucket_name` と `dev_runtime_images_bucket_name` との一致を確認する。

### 2. Worker を作る

`wrangler deploy` が Worker script と静的アセットを作る。  
事前に Worker を手動で作成する必要はない。

deploy workflow を起動する前に、Cloudflare への配信に使う次の値を GitHub の repository secret に登録する。

| 名前                    | 登録するもの                              |
| ----------------------- | ----------------------------------------- |
| `CLOUDFLARE_API_TOKEN`  | deploy 用の API token                     |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare の account ID。手順 3 でも使う |

deploy 用の API token の権限は [context/operations/deploy.md](../context/operations/deploy.md#secrets) の token の権限の表に従う。  
**Deploy Docs** は、このほかに repository secret の `RELEASE_APP_CLIENT_ID` と `RELEASE_APP_PRIVATE_KEY` を使う。

手順 3 の前に、`infra/cloudflare/workers_domain.tf` の custom domain が指す全ての Worker を作る。  
Worker がまだ無いときは、Actions から次の workflow を `workflow_dispatch` で起動する。  
`develop` から起動すると `dev` の Worker を、`main` から起動すると `prod` の Worker を作る。

| アプリ             | workflow                  | 起動するブランチ    |
| ------------------ | ------------------------- | ------------------- |
| サイト             | **Deploy**                | `develop` と `main` |
| プレイグラウンド   | **Deploy Playground**     | `develop` と `main` |
| ドキュメントサイト | **Deploy Docs**           | `develop` と `main` |
| 実行環境のイメージ | **Deploy Runtime Images** | `develop`           |
| プレビュー         | **Deploy Preview**        | `develop`           |

実行環境のイメージとプレビューの `prod` の custom domain は `workers_domain.tf` に定義が無いため、この 2 つの `prod` の Worker は手順 3 には要らない。  
ただし、この 2 つの `prod` の custom domain ができるまで、本番のプレイグラウンドの Node の実行環境は起動しない。  
作り方は [context/operations/deploy.md](../context/operations/deploy.md#本番の-runtime-images-と-preview-の初回作成) にある。  
何も無い状態から、この手順で全ての Worker を作れることは未確認。

deploy workflow は、`develop`（`dev` 環境）か `main`（`prod` 環境）の check が成功したときと、各ブランチからの手動起動のときに実行する。  
`dev` 環境の `X-Robots-Tag: noindex` は deploy workflow が `dist/_headers` に付与する。  
そのため、`dev` はローカル環境から `deploy:dev` を実行せず deploy workflow で配信する。  
`prod` をローカル環境から配信する場合は次のとおり。  
`predeploy` が本番向けにビルドするため、事前の `run build` は要らない。

```sh
pnpm --filter @fukuemon/web run deploy
```

`apps/runtime-images` の Worker は `r2_runtime_images.tf` のバケットをバインドするため、手順 1 でバケットを作った後に deploy する。  
カタログを並べるドキュメントサイトの Worker も、手順 3 の前に作る。  
作り方は [apps/docs-site/README.md](../apps/docs-site/README.md#初めて公開する) にある。

### 3. zone を取り込み、custom domain を作る

`infra/cloudflare/` の apply は、ローカル環境では行わず、Terraform Apply workflow（`.github/workflows/apply.yml`）で行う。  
何も無い状態から、この workflow で作れることは未確認。  
`zone.tf` の `import` ブロックが zone を state へ取り込むため、手動で `terraform import` を実行しない。  
ネームサーバは既に Cloudflare を向いているため、レジストラ側の設定は要らない。

`infra` environment に、承認が必要な protection rules を設定してあることを前提とする。  
GitHub に登録する値は次のとおり。

| 名前                      | 保存先                          | 登録するもの                                     |
| ------------------------- | ------------------------------- | ------------------------------------------------ |
| `CLOUDFLARE_ACCOUNT_ID`   | repository secret               | Cloudflare の account ID                         |
| `CLOUDFLARE_ZONE_ID`      | repository secret               | zone ID。Cloudflare の Overview 画面の右側にある |
| `TF_CLOUDFLARE_API_TOKEN` | `infra` environment の secret   | apply 用の API token                             |
| `R2_ACCESS_KEY_ID`        | `infra` environment の secret   | R2 の S3 互換 access key の `Access Key ID`      |
| `R2_SECRET_ACCESS_KEY`    | `infra` environment の secret   | R2 の S3 互換 access key の `Secret Access Key`  |
| `R2_STATE_BUCKET`         | `infra` environment の secret   | 手順 1 で作った state 用のバケットの名前         |
| `ZONE_NAME`               | `infra` environment の variable | zone のドメイン名                                |

token の権限と保存先の決まりは [context/operations/deploy.md](../context/operations/deploy.md#secrets) にある。  
backend の値の渡し方の理由は [infra/DesignDoc.md の Constraints](DesignDoc.md#constraints) にある。

値の登録が済んだら、[CI から apply する](#ci-から-apply-する) の手順で `mode` を `plan` にして起動する。  
plan が出力する zone の差分を [context/operations/deploy.md](../context/operations/deploy.md#deployment-conditions) の条件と照合する。  
custom domain の差分は、`infra/cloudflare/workers_domain.tf` の全ての custom domain の追加だけであることを確認する。  
どちらかに合わない差分か、ほかの差分が出たら apply しない。  
確認したら、`mode` を `apply` にして起動し直す。

ドキュメントサイトを初めて公開する手順は [apps/docs-site/README.md](../apps/docs-site/README.md#初めて公開する) にある。

## プレビューの Worker を足す

`preview.<zone>` と `dev-preview.<zone>` の custom domain は、それぞれの Worker を作成した後に作る。  
`infra/cloudflare/workers_domain.tf` が定義する custom domain の指す Worker が無い間は、`infra/cloudflare/` を apply しない。  
`preview.<zone>` は `infra/cloudflare/workers_domain.tf` に定義が無い。

実際の Cloudflare で、`dev` の Worker の配信と `dev-preview.fukuemon.dev` の作成は確認済み。  
`https://dev-preview.fukuemon.dev/__relay/5173` は 200 を返す。  
`prod` の Worker の初回の配信と `preview.fukuemon.dev` の作成は、まだ行っていない。  
`https://preview.fukuemon.dev/__relay/5173` が 200 を返すことは未確認。  
`prod` の `fukuemon-dev-preview` は、初回だけ `main` へのマージの前にローカル環境からビルドして配信する。  
`fukuemon-dev-runtime-images` と合わせて custom domain の作成と確認まで済ませてから、`develop` から `main` へマージする。  
詳しい手順は [context/operations/deploy.md](../context/operations/deploy.md#本番の-runtime-images-と-preview-の初回作成) にある。

## CI から apply する

1. Actions の **Terraform Apply** を、`mode` を `plan` にして `workflow_dispatch` で起動する。
2. `infra` environment の承認を通し、plan の結果を確認する。
3. 差分が [context/operations/deploy.md](../context/operations/deploy.md#deployment-conditions) の条件を満たせば、`mode` を `apply` にして起動し直し、もう一度承認を通す。
