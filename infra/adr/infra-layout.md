# infra/ をリポジトリのルートの直下に置き、modules/ と環境ごとのディレクトリを作らない

## 決定

- Terraform のコードは `packages/` に入れず、リポジトリのルート直下の `infra/` に置く。
- `infra/` の下に `modules/` を作らず、同じ構成が 2 か所以上に実在するまでモジュール化しない。
- 環境をディレクトリで分けず、本番の 1 環境だけを持って staging を作らない。
- `infra/bootstrap/` で state 用の R2 バケットを管理し、`infra/cloudflare/` で zone と custom domain を管理する。

## 理由（Why）

- `infra/` は他のどのパッケージからも import されず、アプリの deploy とは別の credential と承認で apply する。
- 対象は 1 アカウント、1 zone、1 サイトのみで、`modules/` へ切り出す重複がまだ存在しない。
- 本番以外の環境を持たないため、環境別のディレクトリや変数ファイルを維持する手間を省ける。

## 捨てた案とトレードオフ

- **不採用案**: `packages/` 配下へ置く案は、どこからも import されない基盤定義をアプリと同じ依存関係に混ぜることになるため採用しない。
- **不採用案**: 当初から `modules/` や環境別ディレクトリを作る案は、1 環境しかない状態でファイル階層と記述だけが増えるため採用しない。
- **受け入れた制約**: 複数アカウントや staging 環境を増やすときは、state の分割とディレクトリ構成を作り直す作業が必要になる。

## 見直す条件

- staging 環境を追加するとき、複数アカウントへ拡張するとき、または同じ Terraform 構成の 2 か所目が生じたとき。

## 関連

- [基盤](../DesignDoc.md)
- [基盤と運用](../../context/operations.md)
- [配置規則と URL 規約](../../context/codebase/placement.md#infra)
- [terraform-wrangler-boundary](../../docs/adr/terraform-wrangler-boundary.md)
- 出典: [Cloudflare Terraform Best Practices](https://developers.cloudflare.com/terraform/advanced-topics/best-practices/)
