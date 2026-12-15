# 本番の Worker を develop の check の成功で deploy し、プレビューの Worker を置かない

## 決定

- `develop` への push で check の workflow が通ったときに、全ての Worker を deploy する。
- 出し直しは、運営者が deploy の workflow を `workflow_dispatch` で `develop` から手で起動する。
- プレビューの Worker を置かず、開発中のサイトは手元のビルドと E2E で確認する。
- どの Worker も `workers_dev` と `preview_urls` を閉じ、custom domain だけで公開する。

## 理由（Why）

- Worker を減らし、全ての Worker の deploy の契機と公開する URL をそろえる。
- 通常の deploy の workflow は、push を起点に自動で動き、deploy の範囲の token だけを持つ。

## 捨てた案とトレードオフ

- **不採用案:** プレビューの Worker を置いて本番の deploy を手で起動したときだけにする案は、Worker と workflow を保ち続けることになり、プレビュー URL を知る人は誰でも開けるので採らない。
- **不採用案:** プレビューを本番の Worker のバージョンごとの URL で公開する案は、`preview_urls` を開くことになり、ほかの Worker と閉じ方がそろわないので採らない。
- **受け入れた制約:** `develop` の check が通ると、確認を挟まずに本番へ出る。
- **受け入れた制約:** 開発中のサイトを、別の端末から開く URL がない。

## 見直す条件

- 本番に出る前に、別の端末やほかの人がサイトを確認する必要が生じたとき。

## 関連

- [デプロイ・apply 条件とシークレット](../../context/operations/deploy.md)
- [secrets-and-credentials](secrets-and-credentials.md)
- [.github/workflows/deploy.yml](../../.github/workflows/deploy.yml)
- [apps/web/wrangler.jsonc](../../apps/web/wrangler.jsonc)
