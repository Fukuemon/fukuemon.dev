# 配信環境を dev と prod の 2 つ、ブランチを develop と main の 2 つにする

## 決定

- 配信環境を `dev`（開発・検証）と `prod`（本番）の 2 つ、ブランチを `develop`（`dev` 向け）と `main`（`prod` 向け）の 2 つにする。
- `develop` での check の成功時に `dev` 環境の Worker を、`main` での check の成功時に `prod` 環境の Worker を原則として初回も含めて自動で deploy する。
- 例外として、`fukuemon-dev-runtime-images` と `fukuemon-dev-preview` は初回だけ `main` へのマージの前にローカル環境から deploy し、2 回目からは自動で deploy する。
- Worker 名とカスタムドメインを環境ごとに分け、どちらの環境も `workers_dev` と `preview_urls` を無効にする。
- 再デプロイは、対象のブランチからの `workflow_dispatch` で行う。
- `dev` 環境は執筆アプリ（`dev-admin.fukuemon.dev`）を除き Cloudflare Access を使わず、認証なしで公開して `noindex` を付ける。
- 本番へは、`develop` で確認した変更を `develop` から `main` への pull request で反映する。
- 例外として、記事だけの変更は `main` から切った `article/<contentId>` ブランチから `main` への pull request で直接反映できる。
- 記事だけの変更かは `article-gate`（`.github/workflows/article-gate.yml`）が確認し、詳しい条件は [デプロイ・apply 条件とシークレット](../../context/operations/deploy.md#deployment-conditions) に置く。
- `main` の変更は、`sync/` で始まるブランチから `develop` への pull request で、マージコミットを作る形でマージする。

## 理由（Why）

- 本番へ反映する前に、Cloudflare Workers の実環境を別の端末やブラウザから確認できるようにするため。
- 開発と本番のブランチと deploy 先を分け、未確認の変更が直接本番へ反映されるリスクを下げるため。
- 記事だけを `main` へ直接反映する場合も、`article-gate` で機能のコードや下書き、`main` に無い書き方や教材の混入を防ぎ、`develop` との食い違いを止めるため。
- `main` の check 成功時にプレイグラウンドの配信が同時に始まるので、2 つのカスタムドメインをマージ前に用意し、本番の Node の実行環境が起動しない時間を無くすため。

## 検討した代替案

- **不採用案**: プレビュー用の Worker を置かず `develop` の check の成功で本番へ deploy する旧案は、本番の前に実機で確認できないため退ける（旧 `deploy-on-check-success.md` から置換）。
- **不採用案**: プレビューを本番の Worker の `preview_urls` で公開する案は、URL を無効にする方針と合わず、Worker ごとの無効化の方法がそろわないため採用しない。
- **不採用案**: `main` の記事の変更を squash で `develop` へマージする案は、次に `develop` を `main` へ反映するときに同じ変更が競合するため採用しない。
- **不採用案**: `runtime-images` と `preview` の初回も `main` へのマージ後の自動 deploy に任せる案は、カスタムドメインの作成が終わるまで本番の Node の実行環境が起動しないため採用しない。
- **受け入れた制約**: Worker、カスタムドメイン、Terraform の定義と、deploy workflow の環境ごとの分岐を保守する手間が増える。
- **受け入れた制約**: 執筆アプリを除き、URL を知っている人は `dev` 環境を開ける。
- **受け入れた制約**: `main` へ直接反映した記事の変更を、`sync/` ブランチから `develop` への pull request でマージする手順が増える。
- **受け入れた制約**: `prod` 環境の `fukuemon-dev-runtime-images` と `fukuemon-dev-preview` は、初回だけローカル環境から deploy する手間がかかる。

## 見直す条件

- 2 環境の保守の負担が本番の前の確認の利益を上回ったとき、またはプレビュー配信の仕組みが URL を無効にする方針と両立する形に変わったときは、環境の構成を見直す。

## 関連

- [デプロイ・apply 条件とシークレット](../../context/operations/deploy.md)
- [secrets-and-credentials](secrets-and-credentials.md)
- [subdomains-and-workers](subdomains-and-workers.md)
- [admin-app-auth-and-permissions](admin-app-auth-and-permissions.md)
- [.github/workflows/deploy.yml](../../.github/workflows/deploy.yml)
- [.github/workflows/article-gate.yml](../../.github/workflows/article-gate.yml)
- [scripts/article-gate.mts](../../scripts/article-gate.mts)
- [apps/web/wrangler.jsonc](../../apps/web/wrangler.jsonc)
