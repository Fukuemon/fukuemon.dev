# 配信に Cloudflare Workers Static Assets を使い、Pages を使わない

## 決定

- サイト、プレイグラウンド、ドキュメントサイトを、Cloudflare Workers Static Assets で配信する。
- Cloudflare Pages を使わない。

## 理由（Why）

- Pages は、`wrangler pages deploy` が project を作らず、非対話の deploy では初回に失敗する。
- Terraform の Pages の project の設定が secret と binding を持ち、Wrangler の secret の投入と衝突する。
- `wrangler deploy` は Worker を作るので、運営者が手で事前に作る手順が要らない。

## 捨てた案とトレードオフ

- **不採用案:** Cloudflare Pages は、ハンドラを足すときに Pages Functions という別の仕組みを経ることになるので採らない。
- **受け入れた制約:** Workers の custom domain は Worker があることを前提にするので、初回は Wrangler の deploy を Terraform の apply より先に行う。

## 見直す条件

- Pages が非対話の deploy で project を作れ、secret と binding を Terraform の設定と分けて持てるようになったとき。

## 関連

- [基盤](../../infra/DesignDoc.md)
- [基盤と運用](../../context/operations.md)
- [terraform-wrangler-boundary](terraform-wrangler-boundary.md)
- [subdomains-and-workers](subdomains-and-workers.md)
- 出典: [Cloudflare: Migrate from Pages to Workers](https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/)
