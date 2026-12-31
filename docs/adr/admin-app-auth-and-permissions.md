# 執筆アプリを admin.fukuemon.dev に置き、Cloudflare Access と Worker の認証のもと GitHub App で専用ブランチの記事と画像だけを書く

## 決定

### 配置と認証

- 執筆アプリは独立した Worker として、本番の `admin.fukuemon.dev` と `dev` 環境の `dev-admin.fukuemon.dev` に配置する。
- 運営者の確認は Cloudflare Access と Worker 側の署名・クレーム検証の二重で行う。
  - 出典: [Validate JWTs](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)
- ログインには 2 段階認証を有効にすることを条件とした Cloudflare アカウントを使い、セッションの有効期限は 24 時間とする。
  - 出典: [Cloudflare as identity provider](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/cloudflare/)
  - 出典: [Session management](https://developers.cloudflare.com/cloudflare-one/access-controls/access-settings/session-management/)
- Zero Trust の初回登録は画面で行い、Access のアプリケーションとポリシーは既存の Terraform で管理する。
  - 出典: [Get started with Cloudflare One](https://developers.cloudflare.com/cloudflare-one/setup/)
  - 出典: [API token permissions](https://developers.cloudflare.com/fundamentals/api/reference/permissions/)

### GitHub App の権限とブランチ保護

- `dev` 環境の `dev-admin.fukuemon.dev` にも Access を設定し、試験用の非公開リポジトリだけにアクセスできる開発用 GitHub App を使う。
  - 公開リポジトリに書き込める鍵は入れない。
- 本番の GitHub への書き込みには、実装時に作成する専用の GitHub App を 1 つだけ使う。
  - 権限は Contents の読み書き、Pull requests の読み書き、Checks の読み取りに限り、Workflows などの権限を与えない。
  - 対象リポジトリは公開リポジトリと下書きリポジトリに限る。
  - 出典: [Choosing permissions for a GitHub App](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/choosing-permissions-for-a-github-app)
  - 出典: [Generating an installation access token for a GitHub App](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app)
- 執筆アプリが公開リポジトリに書き込める操作は、記事の `.md` と SVG を除く画像の追加と更新だけに限る。
  - 記事の削除、改名、教材のコードの編集は PC で行う。
- 公開リポジトリの `main` と `develop` は pull request を必須とし、必須の検査を設定する。  
  ルールセットで `main` とアプリ専用のブランチを除く全ブランチの作成、更新、削除を禁止し、管理者だけを例外にする。
  - 執筆アプリの pull request はアプリ専用のブランチ名で見分け、必須の検査 `article-gate` で確認する。
  - 保護の設定とルールセットは実装時に作成する。
  - 出典: [About rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets)
  - 出典: [About protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)

## 理由（Why）

- Access と Worker の二重で検証すると、Access の設定を誤って外しても署名の無いリクエストを Worker が拒否できる。
- Cloudflare アカウントをログインに使うと、管理するアカウントや追加の OAuth シークレットを増やさずに済む。
- 開発環境に `dev-admin.fukuemon.dev` を Access 付きで配置すると、本番の前にスマートフォンの実機でログインと保存を確認できる。
- GitHub App はオーナー本人と別の主体として動き、発行するインストールトークンは 1 時間で切れるため、ブランチ保護やルールセットの制限を App だけに適用できる。
- ブランチ保護とルールセットで書き込み先をアプリ専用のブランチに限ると、鍵が漏れても公開リポジトリで書き込める範囲を専用のブランチに閉じ込められる。
- `main` へマージするときに必須の検査で記事の `.md` と SVG を除く画像の追加と更新だけを通すと、公開リポジトリの `main` にサイトのコードやワークフローの変更が入るのを防げる。
- 下書き用と公開用の鍵を本番で 1 つにまとめると、同じ Worker に 2 つの鍵を置く複雑さを避け、鍵の停止と再作成を 1 回で終えられる。

## 捨てた案とトレードオフ

- **不採用案**: Access だけで認証する案は設定の誤りで公開状態になるおそれがあり、Worker でログインを自作する案は認証と期限管理の保守が増えるため採用しない。
- **不採用案**: GitHub OAuth はシークレットが増え、メールのワンタイムコードはメールを読める人がログインできて手間も増え、パスキーは初回登録の保護が未確認のため採用しない。
- **不採用案**: セッション期限を 1 週間や 1 か月にする案は、端末を紛失したときに使われる時間が長くなるため採用しない。
- **不採用案**: 開発環境に執筆アプリを配置しない案や認証なしで見本だけ配置する案は、本番の前にログインと保存を実機で確認できないため採用しない。
- **不採用案**: Access の設定をすべて画面で管理する案は変更履歴が残らず、専用の Terraform state と鍵を分ける案は管理の単位が増えるため採用しない。
- **不採用案**: オーナーの個人用トークンを使う案は管理者の例外で保護を回避するおそれがあり、機械用の GitHub アカウントは守るアカウントが増えるため採用しない。
- **不採用案**: 本番の App を下書き用と公開用に分ける案は同じ Worker に置く限り防御の差が小さく、公開を GitHub Actions に分離する案は構成が増えて公開の開始が遅れるため採用しない。
- **不採用案**: 記事の削除や改名を許可する案は誤操作や鍵の漏えいで公開中の記事を失うおそれがあり、教材のコードを許可する案はコードの書き込みを伴うため採用しない。
- **不採用案**: pull request の作成者で見分ける案は専用ブランチ外の変更を止めにくく、手書き記事と同じ規則にまとめる案は記事と教材を同時に出せなくなるため採用しない。
- **不採用案**: `main` だけを保護する案や、専用ブランチへの書き込み制限を付けない案は、鍵が漏れたときにコードや検査の変更へ波及するおそれがあるため採用しない。
- **受け入れた制約**: 24 時間のセッション期限のため、ほぼ毎日ログインする手間がある。
- **受け入れた制約**: 記事の削除と改名は PC から行う必要がある。
- **受け入れた制約**: 開発環境のために試験用の非公開リポジトリと開発用 GitHub App が増え、Terraform の apply 用トークンに Access の権限が増える。
- **受け入れた制約**: ルールセットの導入に伴い、既存の自動 pull request ワークフローとの整合を確認する必要がある。

## 見直す条件

- 運営者が複数名になり、役割ごとの権限分離や別の認証基盤が必要になったとき。
- 執筆アプリから教材のコードや記事の削除を直接扱う要件が生じたとき。

## 関連

- [執筆アプリ（apps/admin）](../../apps/admin/DesignDoc.md)
- [drafts-in-private-repo](drafts-in-private-repo.md)
- [no-reader-identity](no-reader-identity.md)
- [subdomains-and-workers](subdomains-and-workers.md)
- [two-environments-dev-and-prod](two-environments-dev-and-prod.md)
- [terraform-wrangler-boundary](terraform-wrangler-boundary.md)
- [secrets-and-credentials](secrets-and-credentials.md)
