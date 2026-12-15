# ドキュメントサイトを Zensical でビルドし、カタログをサブパスに並べて、custom domain だけで配信する

## 決定

- `docs/` を Zensical でビルドし、`packages/ui` の Storybook をサブパスの `catalog/` に並べた 1 つの出力にする。
- 並べた出力は `apps/docs-site` の Worker から `docs.fukuemon.dev` の custom domain だけで配信し、`workers_dev` と `preview_urls` を無効にする。
- 全てのパスに `X-Robots-Tag: noindex` を返し、検索エンジンにインデックスさせない。

## 理由（Why）

- buddy とパッケージ docs-site と設定、手順、スキルを共有でき、カタログを配信する Worker と deploy の workflow を 1 つに減らせる。
- Zensical とパッケージ docs-site の構成をそのまま使うと、Terraform の custom domain の設定を変えずに配信できる。
- PRD の読み手は運営者であり、draft の設計文書を検索結果に出さない必要がある。

## 捨てた案とトレードオフ

- **不採用案:** カタログを `design.fukuemon.dev` の別の Worker に置く案は、パッケージ docs-site の組み立てを使えず、deploy の workflow を 2 つ保つので採らない。
- **不採用案:** Astro の Starlight でビルドする案は、buddy と違う仕組みを保守し、同じリポジトリに Astro のビルドの方法が 2 つ並ぶので採らない。
- **受け入れた制約:** Python と uv の依存が加わり、`/catalog/*` と `/screens/:screen/mocks/*` にだけ `frame-ancestors 'self'` のレスポンスヘッダを書き分ける。

## 見直す条件

- ドキュメントサイトとカタログを別の時期や別のアクセス制限で配信したくなったとき。

## 関連

- [ドキュメントサイト（apps/docs-site）](../DesignDoc.md)
- [fukuemon.dev PRD](../../../docs/PRD.md)
- [レスポンスヘッダ](../../../context/operations/headers.md)
- [docs-and-symlinks](../../../docs/adr/docs-and-symlinks.md)
- [subdomains-and-workers](../../../docs/adr/subdomains-and-workers.md)
- 出典: [buddy](https://github.com/Fukuemon/buddy)
