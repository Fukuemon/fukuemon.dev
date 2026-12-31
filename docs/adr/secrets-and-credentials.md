# runtime の secret を Terraform の state に載せず、credential を deploy と apply の 2 系統に分ける

## 決定

- runtime の secret は、手動で起動する特権 workflow か運営者のローカル環境からだけ `wrangler secret put` で投入する。
- Terraform は runtime の secret の値を扱わず、state に含めない。
- check の成功で実行される deploy の workflow は、deploy の範囲の token だけを持つ。
- apply の token は、手動で起動して GitHub の environment の承認を挟む workflow だけが使う。

## 理由（Why）

- state と自動実行の workflow から、権限の大きい値が漏れないようにする。
- 運営者が 1 名でレビューによる職務分離が成り立たないため、apply を手動起動にすることと、通常の CI が apply の credential を持たないことで分ける。

## 捨てた案とトレードオフ

- **不採用案**: infra のコードを別のリポジトリへ分ける案は、書き込む頻度の低い 1 名の運用ではコードが書かれなくなりやすく、apply の権限を分離する目的は credential を分けることで果たせるため採用しない。
- **受け入れた制約**: secret の投入は自動化されず、値を変更するときに手動で操作する。
- **受け入れた制約**: Worker のコード変更は通常の pull request に含まれ、マージで自動的に deploy される。

## 見直す条件

- 運営者が増え、レビューで職務を分けられるようになったとき。

## 関連

- [デプロイ・apply 条件とシークレット](../../context/operations/deploy.md)
- [基盤](../../infra/DesignDoc.md)
- [terraform-wrangler-boundary](terraform-wrangler-boundary.md)
- [two-environments-dev-and-prod](two-environments-dev-and-prod.md)
- [.github/workflows/apply.yml](../../.github/workflows/apply.yml)
