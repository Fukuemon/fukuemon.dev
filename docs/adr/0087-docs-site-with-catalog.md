# ADR-0087: ドキュメントサイトを Zensical でビルドし、カタログをサブパスに並べて、custom domain だけで配信する

## Status

提案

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
- agent-harness のパッケージ docs-site は、文書のサイトとカタログのビルドの出力を、組み立てのスクリプト `build-docs-site.mjs` で 1 つの出力のサブパスに並べ、1 つの公開先へ出す。並べるものは、`context/project.yml` の `docs_site.parts` に書く。
  - 出典: [agent-harness の docs-site の Design Doc](https://github.com/Fukuemon/agent-harness/blob/91b17c34923c896e57ff67fb895c743f612c1711/packages/docs-site/DesignDoc.md)
- パッケージ docs-site のテンプレートは、Cloudflare Access で保護した公開先を前提にし、公開のたびに保護を確認する。
- Worker は、`workers_dev` と `preview_urls` を指定しないと、workers.dev の URL とバージョンごとの URL でも開ける。
- Storybook のビルドの出力は、`iframe.html` を自分のページの iframe で読み込む。

## Decision

### 1. ビルドの方法

- Zensical で `docs/` をビルドし、`packages/ui` の Storybook をビルドし、パッケージ docs-site の組み立てのスクリプトで 1 つの出力に並べる。buddy とパッケージ docs-site と、設定と手順を共有するためである。
  - Zensical の出力をサイトのルートに、Storybook の出力を `catalog/` に置く。パッケージのテンプレートと同じ名前である。
  - 並べた出力を、`apps/docs-site/` の Worker（`fukuemon-dev-docs`）から、静的なアセットとして配信する。名前と置き場を変えないので、Terraform の custom domain と変数をそのまま使える。
- 含める文書は、`docs/` の PRD、全体の Design Doc、ADR と、シンボリックリンクで指す機能ごとの Design Doc とデザインシステムの文書にする。`context/` は含めない。
- カタログは、ドキュメントサイトの一部として扱う。ADR-0031 の規則の「アプリ」は、ドキュメントサイトとカタログを合わせた 1 つであり、規則の例外にしない。
  - ドキュメントサイトとカタログは、どちらも develop の check が通ったときに deploy していて、分けて deploy する理由が無い。
- deploy の workflow は、ドキュメントサイトの 1 つにし、カタログの deploy の workflow を持たない。
- develop への push で check が通ったときにデプロイする。ほかの Worker と契機をそろえるためである。

### 2. custom domain だけで配信する

- `docs.<zone>` の custom domain（`cloudflare_workers_custom_domain.docs`）は、Terraform で持つ。ホスト名の作成は、ほかのサブドメインと同じ管轄にそろえる。
- Worker の `workers_dev` と `preview_urls` を `false` にする。
  - 公開先を custom domain だけにするためである。プレイグラウンドの Worker と同じ設定にする。
- パッケージ docs-site の保護の確認は使わない。ドキュメントサイトは誰でも開けるので、保護を掛けない。
- カタログを配信する Worker（`fukuemon-dev-design`）は持たない。`design.<zone>` のホスト名は、転送の終わりの日まで、転送のためだけに残す。

### 3. レスポンスヘッダ

- ドキュメントサイトの全てのパスに、[context/operations.md のレスポンスヘッダ](../../context/operations.md#レスポンスヘッダ) の `docs.fukuemon.dev` のヘッダを返す。
- `catalog/` の下では、`Content-Security-Policy: frame-ancestors 'none'` の代わりに、`Content-Security-Policy: frame-ancestors 'self'` を返す。
  - `'none'` では、Storybook が自分の `iframe.html` を読み込めなくなる。`'self'` は、同じ origin の埋め込みだけを許し、外の origin からは埋め込ませない。

### 4. `design.fukuemon.dev` の URL の転送

- `design.fukuemon.dev` の URL を、終わりの日まで、`docs.fukuemon.dev/catalog/` の同じパスへ、クエリを保って転送する。記事と文書と外のページに書いたカタログのリンクと、記事が画像として読むカタログのファイルを、移す間も開けるまま残すためである。
- 転送は、Cloudflare の転送の規則と、proxied の DNS レコードで行い、どちらも Terraform で持つ。転送には終わりの日があるので、転送のための Worker を残さない。
- 終わりの日の後は、転送の規則と DNS レコードを Terraform から消し、`design.fukuemon.dev` を開けなくする。
- 終わりの日は、承認の条件で決める。

### 5. 移す順

1. 並べた出力を `docs.fukuemon.dev` に出し、`catalog/` の下でカタログが開けることを確認する。
2. カタログの custom domain を消し、転送の規則と DNS レコードを作る変更を、Terraform の 1 回の apply で行う。転送が無く `design.fukuemon.dev` が開けない時間を作らないためである。
3. 文書、記事、`context/project.yml` の `design_system.catalog_url` に書いたカタログの URL を、`docs.fukuemon.dev/catalog/` に直す。
4. deploy-catalog workflow と `packages/ui/wrangler.jsonc` を消す。
5. カタログの Worker を、運用者が `wrangler delete` で消す。
6. 終わりの日の後に、転送の規則と DNS レコードを Terraform から消す。

### 6. パッケージ docs-site を入れたときに変わる点

`zensical.toml` は、次の点が変わる。

- `nav` を `zensical.toml` に書かず、`docs/.nav.yml` で組み、`[project.plugins.awesome-nav]` を足す。最後の `"*"` で、ナビゲーションに書いていない文書も並ぶ。ADR も、テンプレートのとおり、全てをナビゲーションに並べる。
- 表を狭い幅で縦の並びにする `tables.css` と `table-labels.js`、トークンを当てる CSS を足す。トークンの CSS は、`docs/` の下から読める場所に置く。
- `pymdownx.tabbed` を足す。
- ナビゲーションのカタログのリンクを、カタログのサブパスへのリンクにする。

Zensical の出力は `docs_site.parts` の 1 つになり、Worker の静的なアセットの置き場は、組み立てのスクリプトの出力になる。

パッケージ docs-site の規約と、このリポジトリの決定は、次の点が違う。

- 保護: パッケージは Access で保護した公開先を前提にし、`workersDev` を `true` にする。このリポジトリは誰でも開けるサイトにし、`workers_dev` を `false` にして、custom domain の外の URL を閉じたことを確認する。
- deploy の契機: パッケージは、デフォルトのブランチへの push で公開する。このリポジトリは、ほかの Worker と同じく、develop の check が通ったときに公開する。
- 設定と公開のツール: パッケージは `cloudflare.config.ts` で設定し、`cf deploy` で公開する。このリポジトリは `wrangler.jsonc` で設定し、`wrangler deploy` で公開する。`check-closed-urls.sh` と `check:deploy` が、この形を確認するためである。
- トークンの置き場: パッケージは、デフォルトのブランチだけに限った environment のシークレットから読む。このリポジトリは、ほかの Worker と同じく、リポジトリのシークレットから読む。

## 承認の条件

運営者が、`design.fukuemon.dev` の転送の終わりの日を決める。決めた日を Decision の 4 に書いてから、承認にする。

## Verification

- カタログの custom domain の削除と、同じホスト名の DNS レコードの作成が、1 回の apply で通るかは未確認である。
- `catalog/` の下だけ `Content-Security-Policy` の値を替える `_headers` の書き方が、Workers の静的なアセットで使えるかは未確認である。
- Storybook の出力を `catalog/` の下に置いて開けるかは未確認である。移す順の 1 で確認する。

## Considered Options

ビルドの方法の選択肢は次のとおり。

| 選択肢                                                                     | 強み                                                                                                  | 弱み                                                                                                                      |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| **採用:** Zensical でビルドし、カタログをサブパスに並べる                  | buddy とパッケージ docs-site と、設定、手順、スキルを共有できる。カタログを配信する Worker が無くなる | Python と uv の依存が増える。カタログのパスにだけ、違うヘッダを返す。カタログの古い URL を転送する                        |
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

| 選択肢                                                                    | 強み                                                                            | 弱み                                                                     |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| **採用:** 終わりの日まで、Terraform の転送の規則と DNS レコードで転送する | 転送のための Worker と deploy が要らない。到達の設定が Terraform の管轄にそろう | 転送の規則と DNS レコードを、終わりの日まで Terraform で保つ             |
| 転送だけを返す Worker を `design.<zone>` に残す                           | ほかの Worker と同じ、静的なアセットの Worker の形で持てる                      | Worker と custom domain と deploy を、転送のためだけに保つ               |
| 転送しない                                                                | 何も残さない                                                                    | 記事と外のページに書いたカタログのリンクと画像が、移した直後から開けない |

## Consequences

### Positive

- 運営者が、設計の文書とカタログを、1 つのサイトから開ける。
- ドキュメントサイトのビルドの方法が、buddy とパッケージ docs-site と同じになる。
- ドキュメントサイトとカタログの中身を配信する URL が、Terraform で持つ `docs.fukuemon.dev` だけになる。
- カタログを配信する Worker と、その deploy の workflow が無くなる。

### Negative

- Python と uv が、ドキュメントサイトをビルドするためだけに要る。
- 文書だけを直したときも、Storybook をビルドしてからデプロイする。
- `catalog/` の下とそのほかで、返すヘッダが違う。ヘッダの設定を誤ると、カタログが開けないか、文書が埋め込める。
- 終わりの日まで、`design.fukuemon.dev` の転送の規則と DNS レコードを Terraform で保つ。終わりの日の後は、古いカタログの URL が開けなくなる。
