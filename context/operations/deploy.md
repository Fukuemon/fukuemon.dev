---
type: context
title: デプロイ・apply 条件とシークレット
description: deploy と apply の条件、deploy-docs.yml の保護確認差分、check-infra.sh、credential の 2 系統と権限
status: stable
governs:
  - .github/workflows/deploy.yml
  - .github/workflows/deploy-playground.yml
  - .github/workflows/deploy-docs.yml
  - .github/workflows/deploy-runtime-images.yml
  - .github/workflows/deploy-preview.yml
  - .github/workflows/apply.yml
  - .github/workflows/article-gate.yml
  - scripts/article-gate.mts
  - scripts/check-article-gate.mts
  - scripts/check-infra.sh
  - infra/cloudflare/vars.tf
verified_commit: 356ef733
---

# デプロイ・apply 条件とシークレット

基盤と運用の全体方針は [基盤と運用](../operations.md) にある。

## Deployment Conditions

- 配信環境は `dev` と `prod` の 2 つで、ブランチは `develop`（`dev` 向け）と `main`（`prod` 向け）の 2 つである。
  - ADR: [配信環境を dev と prod の 2 つ、ブランチを develop と main の 2 つにする](../../docs/adr/two-environments-dev-and-prod.md)
  - `develop` への push で Check workflow が成功すると、5 つの deploy workflow が、`dev` の Worker を配信する。
    - 5 つは `deploy.yml`・`deploy-playground.yml`・`deploy-docs.yml`・`deploy-runtime-images.yml`・`deploy-preview.yml` である。
  - プレビューは、`dev` の Worker `fukuemon-dev-preview-dev` の配信と `dev-preview.<zone>` の作成が済んでいる。`https://dev-preview.<zone>/__relay/5173` が 200 を返すことを確認済みである。
    - `prod` の Worker `fukuemon-dev-preview` の初回の配信と `preview.<zone>` の作成は、まだ行っていない。`https://preview.<zone>/__relay/5173` が 200 を返すことは未確認である。手順は [infra/README.md](../../infra/README.md#プレビューの-worker-を足す) にある。
    - custom domain の定義が指す Worker が無いと作成に失敗するため、その Worker が無い間は、ほかの変更のためであっても apply しない。
      `infra/cloudflare/workers_domain.tf` には本番の `runtime-images.<zone>`、`preview.<zone>`、`shell.<zone>` の定義が無い。
      実行環境のイメージとプレビューについて plan に含まれるのは、`dev` の custom domain（`dev-shell.<zone>`、`dev-runtime-images.<zone>`、`dev-preview.<zone>`）だけである。
  - `dev` の配信は `deploy:dev`（`wrangler deploy --env dev`）を使う。
  - `main` への push で Check workflow が成功すると、5 つの deploy workflow が、`prod` の Worker を配信する。
  - `workflow_run` は既定ブランチ（`develop`）の workflow 定義で動き、checkout 対象だけが `main` の `head_sha` になる。`main` からの `workflow_dispatch` は `main` の定義で動く。
  - `prod` の配信は `deploy`（`wrangler deploy`）を使う。
  - `prod` へ出すときは、`dev` で確認済みの `develop` から `main` へ pull request を作って取り込む。
    - `main` はブランチ保護で pull request を必須にしている。承認は 0 件で足り、必須チェックは `check`・`docs`・`e2e` である。`main` へは直接 push しない。
    - 例外として、記事だけの変更は `main` から切った `article/<contentId>` のブランチから `main` への pull request で直接出せる。
      - `article/<contentId>` のブランチから `main` への記事だけの pull request は、Issue なしで出せる。
    - `main` と `develop` への pull request は、`article-gate`（`.github/workflows/article-gate.yml`・`scripts/article-gate.mts`）が次を確認する。
      - `main` への pull request は、このリポジトリの `develop` か `article/` で始まるブランチから出す。
        - ほかのブランチと fork のブランチからの pull request は失敗する。
      - `develop` から `main` への pull request では、`main` にだけある未マージの変更が無いことを確認する。
        - 未マージの変更があるときは、`sync/` で始まるブランチから `develop` への pull request で、マージコミットを作る形でマージする。
      - `article/` から `main` への pull request では、次を確認する。
        - 変更するファイルが、次の場所にある通常のファイルだけであること。
          - シンボリックリンクはどの場所でも不可とする。
          - 実行権限が付いた通常のファイルは許す。
            - サイトの表示と配信に実行権限を使う処理が無いため。
          - `apps/web/src/content/articles/`（`playground/` の下を除く）の `.md` ファイルと、png・jpg・jpeg・webp・avif・gif の画像（`.mdx` の記事と svg の画像は不可）。
            - 画像の拡張子は小文字だけとする。
            - 画像の中身の先頭のバイトが拡張子の形式と合わなければ失敗する。
          - `apps/web/src/content/articles/` の直下かシリーズの 1 階層の下にある `playground/<名前>/` の教材のファイル（拡張子の制限なし）。
            - `<名前>` は英小文字か数字で始め、英小文字・数字・ハイフンだけを使う。
            - `apps/web/src/content/articles/` にある `playground/` の下は、直下かシリーズの 1 階層の下にある `playground/<名前>/` のファイルだけを許す。
          - `materials/articles/` の教材のファイル（拡張子の制限なし）。
        - 変更した Markdown（`playground/` の下を除く）のコードフェンスの言語が、次の一覧か言語なしであること。
          - `ts tsx js jsx json sh bash sql go html css yaml toml md diff text mermaid playground`
          - `diff` のコードフェンスは、meta の `lang` に指定した言語もこの一覧にあること。
        - 変更した記事とシリーズの本文（`playground/` の下を除く）に HTML を直接書いていないこと。
          - コードの中の HTML と、コメントだけの HTML は通す。
          - frontmatter の値は対象にしない。
        - 全ての記事が埋め込む教材の `playground.json` が存在すること。
        - 変更した記事の `playground` の埋め込みが、サイトが表示できる場所にあること。
          - 脚注の中の埋め込みは失敗する。
        - 記事とシリーズの本文（`playground/` の下を除く）が相対パスで参照する画像が実在し、形式が png・jpeg・webp・avif・gif であること。
          - 変更した本文は、相対パスの画像の参照を全て確認する。
          - 変更していない本文は、参照先のファイルをその pull request が変更または削除したときに、その参照だけを確認する。
          - 変更した本文にある `data:` の svg の画像は失敗する。
        - 変更した記事（シリーズの `index.md` と `playground/` の下を除く）の `status` が `published` か `archived` であること。
        - 変更した記事または教材が関わる、`published` な記事の Node の教材のイメージが `https://runtime-images.fukuemon.dev` にあること。
          - 本番のイメージの ID の前半が、教材の `package-lock.json` の SHA-256 の先頭 8 桁と一致すること。
          - イメージが無いときと一致しないときは、先にイメージを配置する。
          - `package-lock.json` 以外の教材のファイルの違いは比べない。
      - `develop` への pull request が `apps/web/src/content/articles/` または `materials/articles/` を変えるとき、`main` の未マージの変更と重なるファイルがあれば失敗する。
      - `article/` から `main` への pull request と `develop` への pull request の確認では、pull request をマージした結果とマージ先の差分を見る。
        - 確認するコミットがマージコミットでなければ失敗する。
      - 確認のスクリプトは `main` の `scripts/check-article-gate.mts` を使う。
        - `main` にスクリプトが入るまでは、`develop` 向けの pull request と、このリポジトリの `develop` から `main` への pull request は確認を飛ばして成功し、`article/` を含むそのほかは失敗する。
    - 本番の `runtime-images.<zone>` と `preview.<zone>` の custom domain は、`infra/cloudflare/workers_domain.tf` に定義が無い。
      昇格で `deploy-runtime-images.yml` が `prod` の Worker `fukuemon-dev-runtime-images` を配信した後に、初回だけ次の順で `runtime-images.<zone>` を作る。
      `preview.<zone>` も、`deploy-preview.yml` が `fukuemon-dev-preview` を配信した後に同じ順で作る。
      1. `infra/cloudflare/workers_domain.tf` に custom domain の定義を足し、`develop` へマージする。
      2. `develop` ブランチから Terraform Apply workflow（`.github/workflows/apply.yml`）を `mode=plan` で起動する。
      3. plan が、配信済みの Worker の custom domain の作成だけであることを確認する。
         ほかの差分があれば、`mode=apply` を起動せずに止める。
      4. `mode=apply` で起動し直し、`https://runtime-images.fukuemon.dev/` が Worker の 404（`Vary: Origin` 付き、本文なし）を返すことを確認する。
         `/` は配信対象外のパスなので、404 が正常である。
  - 初回の `dev` 配信と `main` 昇格の `prod` 配信も、各ブランチへの push 後の Check 成功で自動実行される。失敗したときの出し直しは、対象のブランチから各 deploy workflow を `workflow_dispatch` で手で起動する。
  - `dev` の Worker 名とホスト名は次のとおり。Worker 名は `wrangler.jsonc` の `env.dev.name` と `vars.tf` で一致させる。

    | アプリ             | prod の Worker                | prod のホスト名                     | dev の Worker                     | dev のホスト名              |
    | ------------------ | ----------------------------- | ----------------------------------- | --------------------------------- | --------------------------- |
    | サイト             | `fukuemon-dev`                | `<zone>`                            | `fukuemon-dev-dev`                | `dev.<zone>`                |
    | プレイグラウンド   | `fukuemon-dev-play`           | `play.<zone>`                       | `fukuemon-dev-play-dev`           | `dev-play.<zone>`           |
    | ドキュメントサイト | `fukuemon-dev-docs`           | `docs.<zone>`                       | `fukuemon-dev-docs-dev`           | `dev-docs.<zone>`           |
    | 実行環境のイメージ | `fukuemon-dev-runtime-images` | `runtime-images.<zone>`（定義なし） | `fukuemon-dev-runtime-images-dev` | `dev-runtime-images.<zone>` |
    | プレビュー         | `fukuemon-dev-preview`        | `preview.<zone>`（定義なし）        | `fukuemon-dev-preview-dev`        | `dev-preview.<zone>`        |

  - `dev` のホスト名は 1 階層のサブドメインにする。無料の SSL ユニバーサル証明書は `*.<zone>` の 1 階層だけを覆うため、`dev.play.<zone>` は使えない。
  - `dev` の公開範囲は、認証なしの公開に `noindex` を付けた形である。Cloudflare Access は使わない。
    - サイトとプレイグラウンドの `dev` の deploy workflow は、`dist/_headers` の `/*` ブロックに `X-Robots-Tag: noindex` を足す。
    - `prod` の deploy workflow は、出力に `X-Robots-Tag` が無いことを確認する。
    - ドキュメントサイトは、`public/_headers` が両環境に `noindex` を返す。
  - `dev` の Worker 名は、初回の `dev` の deploy の前なら変えられる。deploy の後に変えると、Worker が別に増える。
  - `workers_domain.tf` が定義するサイトの本番以外の 8 つの custom domain は、初回の deploy で Worker ができてから Terraform で apply する。
    - 対象は次の 8 つ。
      - `dev.<zone>`・`dev-play.<zone>`・`dev-docs.<zone>`・`play.<zone>`・`docs.<zone>`
      - `dev-shell.<zone>`・`dev-runtime-images.<zone>`・`dev-preview.<zone>`
    - `dev` では、古い Worker `fukuemon-dev-shell-dev`（`dev-shell.<zone>`）が動いているが、プレイグラウンドは `dev-runtime-images.<zone>` を読む。
      新しい Worker `fukuemon-dev-runtime-images-dev`（`dev-runtime-images.<zone>`）も並び、CI が配信するのは新しい Worker だけである。
  - `apps/runtime-images` の Worker は R2 のバケットをバインドする。
    バケットは `infra/bootstrap/r2_runtime_images.tf` が作る。
    - バケットは、初回の deploy の前に、手元で `infra/bootstrap/` を apply して作る（[infra/README.md](../../infra/README.md) の手順 1）。apply workflow の token に R2 の権限を与えないので、`infra/cloudflare/` には置かない。
    - `deploy` と `deploy:dev` は `--experimental-provision=false` を付け、Wrangler にバケットを自動で作らせない。`scripts/check-closed-workers-dev.sh` が、この引数のままであることを確認する。
    - `--experimental-provision` は隠しの実験のフラグである。wrangler を更新するときは、`wrangler deploy --dry-run --experimental-provision=false` が通ることを確認する。未知のフラグは wrangler が拒否するので、消えていれば失敗する。消えていたら、deploy で R2 のバケットが作られないかを確認し直す。
    - バケットは `prod` が `fukuemon-dev-runtime-images`、`dev` が `fukuemon-dev-runtime-images-dev` である。
    - バケット名は、`apps/runtime-images/wrangler.jsonc` の `bucket_name` と `infra/bootstrap/vars.tf` の `default` で一致させる。
      `pnpm run check:worker-name` が確認する。
    - 古い Worker が使うバケット（`fukuemon-dev-shell-images` と `fukuemon-dev-shell-images-dev`）は `r2_shell_images.tf` が作る。
    - バケットの中身（`/images/` の下のファイル）のアップロードは、Terraform も deploy workflow も扱わない。
    - 教材のイメージを R2 に置いた後と、本番へ昇格する前に、配信元が起点 JSON を返すことを手で確認する。ネットワークに依存するので、`pnpm run check` には入れない。
      - `dev` は `pnpm run check:unkernel-manifests https://dev-runtime-images.fukuemon.dev --include-drafts` を実行する。
      - `prod` は `pnpm run check:unkernel-manifests https://runtime-images.fukuemon.dev` を実行する。  
        `draft` の記事は本番に出ないので、確認しない。
        - `prod` の確認は、初回は `runtime-images.<zone>` を apply で作った後に行い、2 回目からは昇格の前に行う。
      - 教材の一覧は、[scripts/unkernel-materials.mts](../../scripts/unkernel-materials.mts) がサンプルと記事の原稿から計算する。
    - 許可する play の origin は、`wrangler.jsonc` の `vars.ALLOWED_ORIGIN` が持つ。
    - `prod` は `https://play.fukuemon.dev`、`dev` は `https://dev-play.fukuemon.dev` である。
    - 実際の Cloudflare で確認済みなのは、2 環境の R2 バケットの作成、`dev` の初回の配信、`dev-runtime-images.<zone>` への到達である。
    - `prod` の初回の配信と `runtime-images.<zone>` の作成は、まだ行っていない。  
      `prod` の R2 バケットにイメージを置いた後の疎通は未確認である。  
      確認項目は [apps/runtime-images/README.md](../../apps/runtime-images/README.md) にある。
  - 環境ごとの origin は、ビルド時の環境変数で切り替える。未指定のビルドは `prod` の origin（`https://fukuemon.dev`・`https://play.fukuemon.dev`）になる。
    - `deploy.yml` は、`dev` のビルドだけ次の 2 つを渡す。
      - `PUBLIC_SITE_ORIGIN=https://dev.fukuemon.dev`
      - `PUBLIC_PLAYGROUND_ORIGIN=https://dev-play.fukuemon.dev`
    - `deploy-playground.yml` は、`dev` のビルドだけ `VITE_DEPLOY_TARGET=dev` と次の 3 つを渡す。
      - `VITE_SITE_ORIGIN=https://dev.fukuemon.dev`
      - `VITE_RUNTIME_IMAGES_ORIGIN=https://dev-runtime-images.fukuemon.dev`
      - `VITE_PREVIEW_ORIGIN=https://dev-preview.fukuemon.dev`
    - 両 workflow は、ビルドの後、配信の前に `dist/` を検査する。
      - `prod` は、`dev.fukuemon.dev` と `dev-play.fukuemon.dev` が 0 件であることを確認する。
        プレイグラウンドでは、`dev-runtime-images.fukuemon.dev` と `dev-preview.fukuemon.dev` も 0 件であることを確認する。
      - `dev` は、`_headers`・`_redirects`・ビルドの出力に `dev` の origin が入り、`prod` の origin が残っていないことを確認する。
    - 切り替わる 9 か所と仕組みは [レスポンスヘッダ](headers.md#環境ごとの-origin) にある。

- 記事が 0 本のとき、記事一覧は準備中の文を出し、RSS は item の無いチャンネルを返す。
- カタログはドキュメントサイトの `catalog/` に並べ、`deploy-docs.yml` で一括配信する。カタログだけを出す workflow は無い。
  - apps/docs-site の ADR: [ドキュメントサイトを Zensical でビルドし、カタログをサブパスに並べて、custom domain だけで配信する](../../apps/docs-site/adr/zensical-with-catalog.md)
  - 初めて公開する手順は [apps/docs-site/README.md](../../apps/docs-site/README.md#初めて公開する) にある。
- `workflow_dispatch` で起動した deploy workflow は Check workflow の結果を条件にしないため、配信の直前に URL 閉鎖検査を実行する。
  - `deploy.yml`・`deploy-playground.yml`・`deploy-runtime-images.yml`・`deploy-preview.yml` は `pnpm run check:closed-workers-dev` を実行する。
  - `deploy-docs.yml` はビルド後に `pnpm --filter @fukuemon/docs-site run check:closed-urls dist/_headers` を実行する。
  - `check:closed-workers-dev` と `check:closed-urls` は、`env.dev` の `workers_dev` と `preview_urls` が `false` であることも確認する。
  - 同じ 2 つの検査は、`deploy` と `deploy:dev` に引数を足していないことも確認する。
- `dev` の `wrangler deploy --dry-run` は、5 アプリの `check:deploy:dev` で実行する。ルートの `check:deploy` には、まだ含めていない。
- `.github/workflows/deploy-docs.yml` は、配布テンプレートにある Access 保護確認ステップ（`scripts/check-docs-site-protection.mts`）を省いている。
  - `docs.fukuemon.dev` と `dev-docs.fukuemon.dev` は認証なしで一般公開するサイトであるため（[apps/docs-site/README.md](../../apps/docs-site/README.md#3-公開の範囲を確認する)）。
  - 将来 Cloudflare Access を導入するときは、`deploy-docs.yml` へ `scripts/check-docs-site-protection.mts` の実行ステップを戻す。
- `infra/` の書式と構文の検査は `pnpm run infra:check`（`scripts/check-infra.sh`）で行う。
  - `terraform fmt -check` と `init -backend=false`・`validate` を credential なしで実行する。CI の `Check` ワークフローが毎回実行する。
- Terraform の apply は、運用者が `.github/workflows/apply.yml` を `workflow_dispatch` で手で起動したときだけ行う。
  - 起動には `infra` environment の protection rules の承認が要る。
  - 差分は `mode=plan` で起動して確認し、納得してから `mode=apply` で起動し直す。
  - plan と apply は 1 つの job に置き、plan file を artifact に上げない。public リポジトリの artifact から account ID と zone ID が漏れるため。
  - zone の plan に `account.id` を sensitive として扱う差分だけが出るなら想定どおりとして apply してよい。`name` や `type` など実体が変わる差分が出たら `zone.tf` を実設定に合わせて直す。
  - 初めて基盤を作るときは [infra/README.md](../../infra/README.md#初めて基盤を作る) の順に進める。

## Secrets

credential は deploy workflow 用と apply workflow 用の 2 系統に分け、`CODEOWNERS` を置かない。

- ADR: [runtime の secret を Terraform の state に載せず、credential を deploy と apply の 2 系統に分ける](../../docs/adr/secrets-and-credentials.md)

apply 用の credential は `infra` environment だけに置く。  
deploy workflow は environment を指定しないので、apply 用の credential に届かない。

| 名前                      | 置き場                          | 使う場面                                                                                                                                   |
| ------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `CLOUDFLARE_API_TOKEN`    | repository secret               | deploy workflow、deploy-playground workflow、deploy-docs workflow、deploy-runtime-images workflow、deploy-preview workflow                 |
| `CLOUDFLARE_ACCOUNT_ID`   | repository secret               | deploy workflow、deploy-playground workflow、deploy-docs workflow、deploy-runtime-images workflow、deploy-preview workflow、apply workflow |
| `TF_CLOUDFLARE_API_TOKEN` | `infra` environment の secret   | apply workflow                                                                                                                             |
| `R2_ACCESS_KEY_ID`        | `infra` environment の secret   | apply workflow の state backend                                                                                                            |
| `R2_SECRET_ACCESS_KEY`    | `infra` environment の secret   | apply workflow の state backend                                                                                                            |
| `R2_STATE_BUCKET`         | `infra` environment の secret   | apply workflow の state backend                                                                                                            |
| `CLOUDFLARE_ZONE_ID`      | repository secret               | apply workflow（zone の import）                                                                                                           |
| `ZONE_NAME`               | `infra` environment の variable | apply workflow                                                                                                                             |

token の権限は、スコープ、権限グループ、アクセスレベルの 3 段で指定する。

| token                     | 使う場面                                                                                                                   | 権限                                                 |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`    | deploy workflow、deploy-playground workflow、deploy-docs workflow、deploy-runtime-images workflow、deploy-preview workflow | Account / Workers Scripts / Edit                     |
| `TF_CLOUDFLARE_API_TOKEN` | apply workflow                                                                                                             | Account / Workers Scripts / Edit、Zone / Zone / Edit |
| bootstrap 用（手元だけ）  | `infra/bootstrap/` の apply                                                                                                | Account / Workers R2 Storage / Edit                  |
| R2 の S3 互換キー         | state backend                                                                                                              | Object Read & Write（state バケット限定）            |

- apply workflow の token に R2 の権限を与えない。CI は state backend へ S3 互換キーで接続する。bootstrap 用の token も CI へ渡さない。
  - シェルのイメージのバケットは、state のバケットと同じく bootstrap 用の token で作る。
- deploy 用 token に、Zone の権限と `Account Settings / Read` は要らない。custom domain は Terraform の管轄であり、deploy の 5 workflow は custom domain を触らない。
- DNS の権限は要らない。
  - custom domain が作るレコードは `Workers Scripts` の権限の配下にある。
    - 本番: サイトの apex、プレイグラウンドの `play`、ドキュメントサイトの `docs`
    - `dev`: `dev`、`dev-play`、`dev-docs`、`dev-shell`、`dev-runtime-images`、`dev-preview`
- `Zone / Zone / Edit` の Zone Resources は対象の zone だけに限る。
- R2 の S3 互換キーは R2 の画面から発行したものだけを使う。エラー詳細と使う値は [infra/README.md](../../infra/README.md#prerequisites) にある。
- GitHub Actions から使う token に Client IP Address Filtering を掛けない。runner の IP は多数の CIDR に散らばり、GitHub 側で変わるため。
  - 手元から使う bootstrap 用の token は固定 IP 回線なら絞ってよいが、動的 IP なら掛けない。IPv6 対応と件数上限は手元用 token 作成時に確認する。

secret を Terraform の state に載せない。

- runtime secret の値は `wrangler secret put` で入れ、日常の deploy workflow からは入れない。Terraform は secret の名前だけを変数として扱い、値を扱わない。
- 認証情報（R2 の access key など）は Terraform の外で発行し、GitHub Actions の secret に登録する。
- 手元で `wrangler rollback` を実行するときは、長期の API トークンを置かずに都度 `wrangler login` で対話ログインし、作業後に `wrangler logout` する。
  - 実行前後の確認手順は [Rollback](../operations.md#rollback) にある。
- Terraform の変数 `account_id` と `zone_id` には `sensitive = true` を付ける。付けないと public リポジトリの Actions ログに実値が出る。

文書とコミットにはシークレット・認証情報・トークンの実値、個人 PC の絶対パス（`$(ghq root)` 等で動的解決する）、Cloudflare の account ID と zone ID の実値を書かない。  
private リポジトリ由来の値のうち、`apm.lock.yaml` の agent-harness コミット SHA・配置スキルパス・ファイルハッシュは、スキルの本文を含まないため書いてよい。
