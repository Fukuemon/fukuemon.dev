# 配信環境を dev と prod の 2 つ、ブランチを develop と main の 2 つにする

## 決定

- 配信環境を `dev`（開発・検証）と `prod`（本番）の 2 つ、ブランチを `develop`（`dev` 向け）と `main`（`prod` 向け）の 2 つにする。
- `develop` での check の成功時に `dev` 環境の Worker を、`main` での check の成功時に `prod` 環境の Worker を deploy する。
- Worker の名前とカスタムドメインを環境ごとに分け、どちらの環境も `workers_dev` と `preview_urls` を閉じる。
- 初回の deploy と出し直しは、対象のブランチからの `workflow_dispatch` で行う。
- workflow、Worker、Terraform の 2 環境化が終わるまでは、現行の `develop` から本番へ deploy する構成を暫定で保つ。

## 理由（Why）

- 本番へ出す前に、Cloudflare Workers の実環境を別の端末やブラウザから確認できるようにするため。
- 開発と本番のブランチと deploy 先を分け、未確認の変更が直接本番へ出るリスクを下げるため。

## 捨てた案とトレードオフ

- **不採用案:** プレビュー用の Worker を置かず `develop` の check の成功で本番へ deploy する旧案は、本番の前に実機で確認できないので退ける（旧 `deploy-on-check-success.md` から置換）。
- **不採用案:** プレビューを本番の Worker の `preview_urls` で公開する案は、URL を閉じる方針と合わず、Worker ごとの閉じ方がそろわないので採らない。
- **受け入れた制約:** Worker、カスタムドメイン、Terraform の定義と、deploy workflow の環境ごとの分岐を保守する手間が増える。
- **受け入れた制約:** `dev` 環境の公開範囲（`noindex` やアクセス制限の要否）は、`dev` 環境の Worker と Terraform を導入する PR で決めて適用する。

## 見直す条件

- 2 環境の保守の負担が本番の前の確認の利益を上回ったとき、またはプレビュー配信の仕組みが閉じる方針と両立する形に変わったときは、環境の構成を見直す。

## 関連

- [デプロイ・apply 条件とシークレット](../../context/operations/deploy.md)
- [secrets-and-credentials](secrets-and-credentials.md)
- [subdomains-and-workers](subdomains-and-workers.md)
- [.github/workflows/deploy.yml](../../.github/workflows/deploy.yml)
- [apps/web/wrangler.jsonc](../../apps/web/wrangler.jsonc)
