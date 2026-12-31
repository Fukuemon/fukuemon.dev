# 基盤の設定を Terraform が、アプリの deploy と runtime の設定を Wrangler が管理し、1 つのリソースを両方から管理しない

## 決定

- zone と Workers の custom domain は Terraform が管理する。
- Worker の script、静的アセット、runtime の設定は Wrangler が管理する。
- 1 つのリソースを Terraform と Wrangler の両方から管理しない。

## 理由（Why）

- Worker の script を Terraform で管理すると、deploy のたびに Terraform を実行することになり、日常の CI に apply の権限が必要になる。
- runtime の設定を Terraform の state に含めると、state が機密扱いになる。

## 捨てた案とトレードオフ

- **不採用案**: 全てを Terraform で管理する案（`cloudflare_workers_script` を使う）は、日常の CI に apply の権限が必要になり、state が機密扱いになるため採用しない。
- **不採用案**: 全てを Wrangler と Dashboard で管理する案は、DNS と custom domain をコードで管理できず、変更履歴と再現性を失うため採用しない。
- **受け入れた制約**: 管理ツールが 2 つになり、新しいリソースのたびにどちらの管轄かを決める。
- **受け入れた制約**: Worker の設定は Terraform の差分に出ないため、`wrangler.jsonc` をレビュー対象として扱う。

## 見直す条件

- Terraform で Worker の script を管理しても、apply の権限を日常の CI に渡さずに deploy できるようになったとき。

## 関連

- [基盤](../../infra/DesignDoc.md)
- [デプロイ・apply 条件とシークレット](../../context/operations/deploy.md)
- [cloudflare-workers-static-assets](cloudflare-workers-static-assets.md)
- [secrets-and-credentials](secrets-and-credentials.md)
- [infra/cloudflare/workers_domain.tf](../../infra/cloudflare/workers_domain.tf)
