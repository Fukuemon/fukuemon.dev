# ADR-0087: ドキュメントサイトを Zensical でビルドし、カタログをサブパスに並べて、custom domain だけで配信する

## Status

承認

## Context

設計の文書（PRD、Design Doc、ADR）とカタログを、ビルドしたサイトとして読めるようにする。

- ドキュメントサイトは `docs.fukuemon.dev` に置く。
  - ADR-0031: [サブドメインに分ける規則を決め、1 つのアプリを 1 つの Worker とホスト名に割り当てる](0031-subdomains-and-workers.md)
- ドキュメントサイトとカタログは、誰でも開ける。
  - PRD: [カタログとドキュメントサイト](../PRD.md#カタログとドキュメントサイト)
- 文書の原本は、公開のリポジトリにある。サイトに載る文書は、どれもリポジトリで誰でも読める。
- 文書は `docs/` に集め、機能ごとの Design Doc を `docs/design/` からシンボリックリンクで指す。
  - ADR-0029: [リポジトリの構成を buddy に合わせ、文書を `docs/` に、E2E を `packages/e2e` に置く](0029-repository-layout-like-buddy.md)
- カタログは、`packages/ui` の Storybook である。
  - ADR-0021: [packages/ui に Base と Case の React のコンポーネントを置き、packages/ui の Storybook をカタログにする](0021-ui-components-and-catalog.md)
- 1 つのアプリは、1 つの Worker と 1 つのホスト名に割り当てる。1 つの Worker に、パスで複数のアプリを配置しない。
  - ADR-0031: [サブドメインに分ける規則を決め、1 つのアプリを 1 つの Worker とホスト名に割り当てる](0031-subdomains-and-workers.md)
- 到達に関わる設定は Terraform が、deploy は Wrangler が管理する。管轄を判断できないリソースは、本番の可用性かドメインへの到達に影響するなら Terraform にする。
  - ADR-0005: [Cloudflare Workers Static Assets を採用し、基盤を Terraform、deploy を Wrangler が管理する](0005-workers-terraform-wrangler-boundary.md)
- ほかの Worker は、develop への push で check workflow が成功したときに deploy する。
  - ADR-0084: [本番の Worker を develop の check の成功で deploy し、プレビューの Worker を置かない](0084-deploy-site-on-check-success-without-preview.md)
- サイトの本体は、Starlight を採っていない。
  - ADR-0001: [Starlight を採らず、Astro 単体 + Expressive Code で組む](0001-starlight-as-docs-renderer.md)
- buddy は、Zensical で `docs/` をビルドし、`apps/docs-site/` の Worker から配信している。
  - 出典: [buddy](https://github.com/Fukuemon/buddy)
- Zensical は Python のツールで、uv で実行する。
- agent-harness のパッケージ docs-site（`docs-site-v0.2.2`）は、文書のサイトとカタログのビルドの出力を、1 つの出力のサブパスに並べ、1 つの公開先へ出す。
- パッケージ docs-site のテンプレートは、Cloudflare Access で保護した公開先を前提にする。
- Worker は、`workers_dev` と `preview_urls` を指定しないと、workers.dev の URL とバージョンごとの URL でも開ける。
- Storybook のビルドの出力は、`iframe.html` を自分のページの iframe で読み込む。

## Decision

### 1. ビルドの方法

- Zensical で `docs/` をビルドし、`packages/ui` の Storybook をビルドし、パッケージ docs-site の組み立てのスクリプトで 1 つの出力に並べる。buddy とパッケージ docs-site と、設定と手順を共有するためである。
  - Zensical の出力をサイトのルートに、Storybook の出力を `catalog/` に置く。パッケージのテンプレートと同じ名前である。
  - 並べた出力を、`apps/docs-site/` の Worker（`fukuemon-dev-docs`）から、静的なアセットとして配信する。名前と置き場を変えないので、Terraform の custom domain と変数をそのまま使える。
- 含める文書は、`docs/` の PRD、全体の Design Doc、ADR と、シンボリックリンクで指す機能ごとの Design Doc とデザインシステムの文書にする。`context/` は含めない。
- カタログは、ドキュメントサイトの一部として扱う。ADR-0031 の規則の「アプリ」は、ドキュメントサイトとカタログを合わせた 1 つであり、1 つの Worker に複数のアプリを置かない規則の例外にしない。
  - ドキュメントサイトとカタログは、どちらも develop の check が通ったときに deploy していて、分けて deploy する理由が無い。
- deploy の workflow は、ドキュメントサイトの 1 つにし、カタログの deploy の workflow を持たない。
- develop への push で check が通ったときにデプロイする。ほかの Worker と契機をそろえるためである。

### 2. custom domain だけで配信する

- `docs.<zone>` の custom domain（`cloudflare_workers_custom_domain.docs`）は、Terraform で持つ。ホスト名の作成は、ほかのサブドメインと同じ管轄にそろえる。
- Worker の `workers_dev` と `preview_urls` を `false` にする。
  - 公開先を custom domain だけにするためである。プレイグラウンドの Worker と同じ設定にする。
- パッケージ docs-site の保護の確認は使わない。ドキュメントサイトは誰でも開けるので、保護を掛けない。
- カタログを配信する Worker（`fukuemon-dev-design`）と、`design.<zone>` の custom domain（`cloudflare_workers_custom_domain.catalog`）は持たない。

### 3. レスポンスヘッダ

- ドキュメントサイトの全てのパスに、[context/operations.md のレスポンスヘッダ](../../context/operations.md#レスポンスヘッダ) の `docs.fukuemon.dev` のヘッダを返す。
- `catalog/` の下では、`Content-Security-Policy: frame-ancestors 'none'` の代わりに、`Content-Security-Policy: frame-ancestors 'self'` を返す。
  - `'none'` では、Storybook が自分の `iframe.html` を読み込めなくなる。`'self'` は、同じ origin の埋め込みだけを許し、外の origin からは埋め込ませない。
  - パスごとにヘッダを書き分けるので、ADR-0031 の規則の「アプリごとにヘッダを分ける」の例外になる。プレイグラウンドの Worker と同じ扱いである。

### 4. `design.fukuemon.dev` の URL

- `design.fukuemon.dev` の URL を転送しない。移す順の 3 でカタログの custom domain を消した日から、`design.fukuemon.dev` を開けなくする。
  - 転送の規則か転送のための Worker を、Terraform と deploy で保つ手間を持たないためである。
- 文書、記事、`context/project.yml` に書いたカタログの URL は、`design.fukuemon.dev` を消す前に、`docs.fukuemon.dev/catalog/` に直す。

### 5. 移す順

1. 並べた出力を `docs.fukuemon.dev` に出し、`catalog/` の下でカタログが開けることを確認する。
2. 文書、記事、`context/project.yml` に書いたカタログの URL を、`docs.fukuemon.dev/catalog/` に直す。
3. カタログの custom domain を、Terraform の apply で消す。同じ変更で、変数 `catalog_worker_name` と、`check-worker-name.sh` のカタログの行を消す。
4. deploy-catalog workflow と `packages/ui/wrangler.jsonc` を消す。同じ変更で、`check:deploy` と `check-closed-workers-dev.sh` のカタログの行を消す。
5. カタログの Worker を、運用者が `wrangler delete` で消す。

### 6. パッケージ docs-site を入れたときに変わる点

`zensical.toml` は、次の点が変わる。

- `nav` を `zensical.toml` に書かず、`docs/.nav.yml` で組み、`[project.plugins.awesome-nav]` を足す。最後の `"*"` で、ナビゲーションに書いていない文書も並ぶ。ADR も、テンプレートのとおり、全てをナビゲーションに並べる。
- 表を狭い幅で縦の並びにする CSS とスクリプト、トークンを当てる CSS を足す。トークンの CSS は、`docs/` の下から読める場所に置く。
- `pymdownx.tabbed` を足す。
- ナビゲーションのカタログのリンクを、`catalog/` へのリンクにする。

Zensical の出力は、組み立てのスクリプトが並べるものの 1 つになり、Worker の静的なアセットの置き場は、組み立てのスクリプトの出力になる。

パッケージ docs-site のテンプレートと、このリポジトリの決定は、次の点が違う。

- 保護: テンプレートは Access で保護した公開先を前提にする。このリポジトリは誰でも開けるサイトにし、`workers_dev` を `false` にして、custom domain の外の URL を閉じたことを確認する。
- deploy の契機: テンプレートは、デフォルトのブランチへの push で公開する。このリポジトリは、ほかの Worker と同じく、develop の check が通ったときに公開する。
- 設定と公開のツール: このリポジトリは、テンプレートの設定の形を使わず、`wrangler.jsonc` で設定し、`wrangler deploy` で公開する。`check-closed-urls.sh` と `check:deploy` が、この形を確認するためである。
- トークンの置き場: テンプレートは、デフォルトのブランチだけに限った environment のシークレットから読む。このリポジトリは、ほかの Worker と同じく、リポジトリのシークレットから読む。

## Verification

- 移す順の 1 は、develop の befdaef5 の deploy-docs の成功で確認した（2026-11-29）。
  - run: [deploy-docs](https://github.com/Fukuemon/fukuemon.dev/actions/runs/46256840840)
  - `https://docs.fukuemon.dev/` は 200 を返した。`https://docs.fukuemon.dev/catalog/` は 200 で、Storybook のカタログを返した。
- `catalog/` の下だけ `Content-Security-Policy` の値を替える `_headers` の書き方は、`wrangler dev --local` で使えた（2026-11-29、wrangler 4.127.1）。
  - `/catalog/*` に `! Content-Security-Policy` と `Content-Security-Policy: frame-ancestors 'self'` を書いた。
  - `/catalog/` の下のページは `frame-ancestors 'self'` の 1 つだけを返し、`/` と `/PRD/` は `frame-ancestors 'none'` と `X-Robots-Tag: noindex` を返した。
  - 本番の `/catalog/` は、上の deploy-docs の後に、`Content-Security-Policy: frame-ancestors 'self'` を返した（2026-11-29）。本番の `/` と `/PRD/` のヘッダは未確認である。
- Storybook の出力を `catalog/` の下に置いて開けることは、`wrangler dev --local` で確認した（2026-11-29、Storybook 10.6.3）。
  - Chromium で `/catalog/` を開き、Docs のページと story のページ（`?path=/story/<story の id>`）が、iframe の中に描かれた。
  - 本番で、story のページが iframe の中に描かれるかは未確認である。
- 移す順の 3 は、Terraform の apply の workflow で確認した（2026-11-29）。
  - `mode=plan` の結果は `0 to add, 0 to change, 1 to destroy` だった。消すのは `cloudflare_workers_custom_domain.catalog`（`design.fukuemon.dev`）だけだった。
    - run: [plan](https://github.com/Fukuemon/fukuemon.dev/actions/runs/46257639321)
  - `mode=apply` の結果は `Apply complete! Resources: 0 added, 0 changed, 1 destroyed.` だった。
    - run: [apply](https://github.com/Fukuemon/fukuemon.dev/actions/runs/46257726755)
  - apply の後（2026-11-29T11:33Z ごろ）、`curl` で `design.fukuemon.dev` を開くと `Could not resolve host` で、名前を解決できなかった。`docs.fukuemon.dev/` と `docs.fukuemon.dev/catalog/` は 200 を返した。
  - `design.fukuemon.dev` の証明書が残らないかは未確認である。
- 移す順の 5 は、`wrangler delete --name fukuemon-dev-design` で確認した（2026-11-29）。
  - 消した後、`wrangler deployments list` は `This Worker does not exist on your account`（code 10007）を返した。

## Considered Options

ビルドの方法の選択肢は次のとおり。

| 選択肢                                                                     | 強み                                                                                                  | 弱み                                                                                                                      |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| **採用:** Zensical でビルドし、カタログをサブパスに並べる                  | buddy とパッケージ docs-site と、設定、手順、スキルを共有できる。カタログを配信する Worker が無くなる | Python と uv の依存が増える。カタログのパスにだけ、違うヘッダを返す。`design.fukuemon.dev` の URL が開けなくなる          |
| Zensical でビルドし、カタログを `design.fukuemon.dev` の別の Worker に置く | 今のホスト名と Worker を変えずに済む                                                                  | カタログを並べるパッケージ docs-site の組み立てを使えない。カタログとドキュメントサイトの deploy の workflow を、2 つ保つ |
| Astro の Starlight でビルドする                                            | サイトと同じ Astro で、Python が要らない                                                              | buddy と違う仕組みを保守する。同じリポジトリに、Astro のビルドの方法が 2 つ並ぶ                                           |
| ドキュメントサイトを作らず、GitHub の上で文書を読む                        | 基盤が増えない                                                                                        | Mermaid の図と文書の間のリンクを、1 つのサイトとして辿れない。buddy と手順がそろわない                                    |

配信する URL の選択肢は次のとおり。

| 選択肢                                                         | 強み                                                                                   | 弱み                                                                         |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| **採用:** custom domain だけで配信する                         | 公開先が、Terraform で持つホスト名だけになる。プレイグラウンドの Worker と設定がそろう | custom domain を作るまで、どの URL でも開けない                              |
| workers.dev の URL とバージョンごとの URL でも配信する         | custom domain を作る前から開ける。`wrangler.jsonc` に値を書かずに済む                  | Terraform の管轄の外に公開先が増える。プレイグラウンドの Worker と設定が違う |
| パッケージ docs-site のテンプレートのとおり、Access で保護する | パッケージのテンプレートと保護の確認を、そのまま使える                                 | PRD の「誰でも開ける」に合わない                                             |

`design.fukuemon.dev` の URL の扱いの選択肢は次のとおり。

| 選択肢                                                        | 強み                                                                                     | 弱み                                                                                                                                              |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| **採用:** 転送しない                                          | 転送のための規則、DNS レコード、Worker を持たない。apply 用の token の権限を広げずに済む | 外のページに書いた `design.fukuemon.dev` のリンクと画像が、移した日から開けない                                                                   |
| 決めた日まで、Terraform の転送の規則と DNS レコードで転送する | 転送のための Worker と deploy が要らない。移す間もリンクが開ける                         | 転送の規則と DNS レコードを、決めた日まで Terraform で保つ。apply 用の token に、DNS レコードを作る権限が要る。転送の規則に要る権限は未確認である |
| 転送だけを返す Worker を `design.<zone>` に残す               | ほかの Worker と同じ、静的なアセットの Worker の形で持てる                               | Worker と custom domain と deploy を、転送のためだけに保つ                                                                                        |

## Consequences

### Positive

- 運営者が、設計の文書とカタログを、1 つのサイトから開ける。
- ドキュメントサイトのビルドの方法が、buddy とパッケージ docs-site と同じになる。
- ドキュメントサイトとカタログを開ける URL が、Terraform で持つ `docs.fukuemon.dev` だけになる。
- カタログを配信する Worker、その deploy の workflow、`design.fukuemon.dev` のホスト名が無くなる。

### Negative

- Python と uv が、ドキュメントサイトをビルドするためだけに要る。
- 文書だけを直したときも、Storybook をビルドしてからデプロイする。
- `catalog/` の下とそのほかで、返すヘッダが違う。ヘッダの設定を誤ると、カタログが開けないか、文書が埋め込める。
- 移した日から、`design.fukuemon.dev` の URL は開けなくなる。外のページに書いたカタログのリンクと画像も開けない。
- ナビゲーションに、全ての ADR が並ぶ。
