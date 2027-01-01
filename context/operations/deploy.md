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

### 配信環境・ブランチ・Worker 名

配信環境は `dev` と `prod` の 2 つで、ブランチは `develop`（`dev` 向け）と `main`（`prod` 向け）の 2 つ。

- ADR: [two-environments-dev-and-prod](../../docs/adr/two-environments-dev-and-prod.md)

配信の仕組みと条件は次のとおり。

- `develop` への push で Check workflow が成功すると、5 つの deploy workflow が `dev` の Worker を配信する。
  - 5 つは `deploy.yml`・`deploy-playground.yml`・`deploy-docs.yml`・`deploy-runtime-images.yml`・`deploy-preview.yml`。
- `dev` の配信は `deploy:dev`（`wrangler deploy --env dev`）を使う。
- `main` への push で Check workflow が成功すると、5 つの deploy workflow が `prod` の Worker を配信する。
- `prod` の配信は、`deploy.yml` 以外の deploy workflow が `deploy` を使う。
  - `deploy.yml` の `prod` は `predeploy` を通さない。  
    token の無い step でビルドして検査した `apps/web/dist` を、`pnpm --filter @fukuemon/web exec wrangler deploy` でそのまま配信する。
  - サイト（`apps/web`）の `predeploy` は、ローカル環境からの `pnpm --filter @fukuemon/web run deploy` と `pnpm run check:sample-content` だけで動く。
  - `predeploy` は `dist` を消して本番向けにビルドし直し、`dist` にサンプル記事の痕跡が無いことを確認する。  
    確認が失敗すると配信しない。
  - `wrangler deploy` を直接実行すると `predeploy` は動かない。
- `workflow_run` はデフォルトブランチ（`develop`）の workflow 定義で動き、checkout 対象だけが `main` の `head_sha` になる。`main` からの `workflow_dispatch` は `main` の定義で動く。
- 初回の `dev` 配信と、`fukuemon-dev-runtime-images` と `fukuemon-dev-preview` を除く `prod` の初回配信は、各ブランチへの push 後の Check 成功で自動実行される。
  - `fukuemon-dev-runtime-images` と `fukuemon-dev-preview` は、初回だけ `main` へのマージの前にローカル環境から配信する。2 回目からは `main` の Check 成功で自動で配信する。
  - 手順は [本番の runtime-images と preview の初回作成](#本番の-runtime-images-と-preview-の初回作成) にある。
- 失敗したときの再配信は、対象のブランチから各 deploy workflow を `workflow_dispatch` で手動起動する。

`dev` の Worker 名とホスト名は次のとおり。  
Worker 名は `wrangler.jsonc` の `env.dev.name` と `vars.tf` で一致させる。

| アプリ             | prod の Worker                | prod のホスト名                     | dev の Worker                     | dev のホスト名              |
| ------------------ | ----------------------------- | ----------------------------------- | --------------------------------- | --------------------------- |
| サイト             | `fukuemon-dev`                | `<zone>`                            | `fukuemon-dev-dev`                | `dev.<zone>`                |
| プレイグラウンド   | `fukuemon-dev-play`           | `play.<zone>`                       | `fukuemon-dev-play-dev`           | `dev-play.<zone>`           |
| ドキュメントサイト | `fukuemon-dev-docs`           | `docs.<zone>`                       | `fukuemon-dev-docs-dev`           | `dev-docs.<zone>`           |
| 実行環境のイメージ | `fukuemon-dev-runtime-images` | `runtime-images.<zone>`（定義なし） | `fukuemon-dev-runtime-images-dev` | `dev-runtime-images.<zone>` |
| プレビュー         | `fukuemon-dev-preview`        | `preview.<zone>`（定義なし）        | `fukuemon-dev-preview-dev`        | `dev-preview.<zone>`        |

- `dev` のホスト名は 1 階層のサブドメインにする。無料の SSL ユニバーサル証明書は `*.<zone>` の 1 階層だけを覆うため、`dev.play.<zone>` は使えない。
- `dev` の公開範囲は、認証なしの公開に `noindex` を付けた形。Cloudflare Access は使わない。
  - サイトとプレイグラウンドの `dev` の deploy workflow は、`dist/_headers` の `/*` ブロックに `X-Robots-Tag: noindex` を追加する。
  - `prod` の deploy workflow は、出力に `X-Robots-Tag` が無いことを確認する。
  - ドキュメントサイトは、`public/_headers` が両環境に `noindex` を返す。
- `dev` の Worker 名は、初回の `dev` の deploy の前なら変えられる。deploy の後に変えると、Worker が別に増える。
- `workers_domain.tf` が定義するサイトの本番以外の 7 つの custom domain は、初回の deploy で Worker ができてから Terraform で apply する。
  - 対象は次のとおり。
    - `dev.<zone>`・`dev-play.<zone>`・`dev-docs.<zone>`・`play.<zone>`・`docs.<zone>`
    - `dev-runtime-images.<zone>`・`dev-preview.<zone>`
  - `dev` の実行環境のイメージは、CI が `fukuemon-dev-runtime-images-dev`（`dev-runtime-images.<zone>`）を配信する。

### main への昇格と article-gate

`prod` へ出すときは、`dev` で確認済みの `develop` から `main` へ pull request を作ってマージする。

- `main` はブランチ保護で pull request を必須にしている。承認は 0 件で足り、必須チェックは `check`・`docs`・`e2e` である。`main` へは直接 push しない。
- 例外として、記事だけの変更は `main` から切った `article/<contentId>` のブランチから `main` への pull request で直接出せる。
  - `article/<contentId>` のブランチから `main` への記事だけの pull request は、Issue なしで出せる。

`main` と `develop` への pull request は、`article-gate`（`.github/workflows/article-gate.yml`・`scripts/article-gate.mts`）が次を確認する。

- `main` への pull request は、このリポジトリの `develop` か `article/` で始まるブランチから出す。
  - ほかのブランチと fork のブランチからの pull request は失敗する。
- `develop` から `main` への pull request では、`main` にだけある未マージの変更が無いことを確認する。
  - 未マージの変更があるときは、`sync/` で始まるブランチから `develop` への pull request で、マージコミットを作る形でマージする。
- `article/` から `main` への pull request では、次を確認する。
  - 変更するファイルが、次の場所にある通常のファイルだけであること。
    - シンボリックリンクはどの場所でも不可とする。
    - 実行権限が付いた通常のファイルは許す。サイトの表示と配信に実行権限を使う処理が無いため。
    - `apps/web/src/content/articles/`（`playground/` の下を除く）の `.md` ファイルと、png・jpg・jpeg・webp・avif・gif の画像（`.mdx` の記事と svg の画像は不可）。画像の拡張子は小文字だけとし、画像の中身の先頭のバイトが拡張子の形式と合わなければ失敗する。
    - `apps/web/src/content/articles/` の直下かシリーズの 1 階層の下にある `playground/<名前>/` の教材のファイル（拡張子の制限なし）。`<名前>` は英小文字か数字で始め、英小文字・数字・ハイフンだけを使う。`apps/web/src/content/articles/` にある `playground/` の下は、直下かシリーズの 1 階層の下にある `playground/<名前>/` のファイルだけを許す。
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
  - 変更した記事または教材が関わる、サンプル記事でない `published` の記事の Node の教材のイメージが `https://runtime-images.fukuemon.dev` にあること。
    - 本番のイメージの ID の前半が、教材の `package-lock.json` の SHA-256 の先頭 8 桁と一致すること。
    - イメージが無いときと一致しないときは、先にイメージを配置する。
    - `package-lock.json` 以外の教材のファイルの違いは比べない。
- `develop` への pull request が `apps/web/src/content/articles/` または `materials/articles/` を変えるとき、`main` の未マージの変更と重なるファイルがあれば失敗する。
- `article/` から `main` への pull request と `develop` への pull request の確認では、pull request をマージした結果とマージ先の差分を見る。
  - 確認するコミットがマージコミットでなければ失敗する。
- 確認のスクリプトは `main` の `scripts/check-article-gate.mts` を使う。
  - `main` にスクリプトが入るまでは、`develop` 向けの pull request と、このリポジトリの `develop` から `main` への pull request は確認を飛ばして成功し、`article/` を含むそのほかは失敗する。

### 本番の runtime-images と preview の初回作成

- プレビューは、`dev` の Worker `fukuemon-dev-preview-dev` の配信と `dev-preview.<zone>` の作成が済んでいる。`https://dev-preview.<zone>/__relay/5173` が 200 を返すことを確認済みである。
- `prod` の Worker `fukuemon-dev-preview` の初回の配信と `preview.<zone>` の作成は、まだ行っていない。`https://preview.<zone>/__relay/5173` が 200 を返すことは未確認。
- custom domain の定義が指す Worker が無いと作成に失敗するため、その Worker が無い間は、ほかの変更のためであっても apply しない。  
  `infra/cloudflare/workers_domain.tf` には本番の `runtime-images.<zone>` と `preview.<zone>` の定義が無い。  
  実行環境のイメージとプレビューについて plan に含まれるのは、`dev` の custom domain（`dev-runtime-images.<zone>`、`dev-preview.<zone>`）だけ。

`main` の Check が成功すると、プレイグラウンドを含む配信が同時に始まる。  
本番のプレイグラウンドは `runtime-images.<zone>` と `preview.<zone>` を使う。  
`main` へマージした後に作ると、ドメインができるまで本番の Node の実行環境が起動しない。  
そのため、`prod` の `fukuemon-dev-runtime-images` と `fukuemon-dev-preview` は、初回だけ `main` へのマージの前に次の順で作成する。  
2 回目からは、ほかの Worker と同じく `main` の Check の成功で自動で配信する。

1. 本番の R2 バケット（`fukuemon-dev-runtime-images`）へ、`dev` のバケット（`fukuemon-dev-runtime-images-dev`）からサンプル記事だけが使う教材を除いてコピーする。  
   除外の指定は `--exclude '/images/nm/article-elements-*/**'` と `--exclude '/images/node/article-elements-*.json'` にする。  
   コピーの前に、同じ指定と `--dry-run` を付けた `rclone copy` で対象を確認し、`article-elements` が含まれないことを見る。  
   同じ除外の指定を付けて `rclone copy` を実行し、コピー後に同じ指定を付けた `rclone check --download` で一致を確認する。
   - 本番向けのビルドはサンプル記事を出さず、サンプル記事だけが使う教材を開くページが無いため、コピーの対象から除く。
   - 除外の指定を付けたコマンドは、実際の R2 で実行して確認していない。
   - `wrangler r2 object` は、`get` がカーネルの Brotli を展開して保存し、そのまま置き直すと中身が変わるため使わない。
2. 本番へ出すコミットをチェックアウトし、ローカル環境から 2 つの Worker を配信する。`apps/preview` の `deploy` はビルドを行わないため、配信の前にビルドする。

   ```sh
   pnpm install --frozen-lockfile
   pnpm run check:closed-workers-dev
   pnpm run check:worker-name
   pnpm --filter @fukuemon/runtime-images exec wrangler login
   pnpm --filter @fukuemon/runtime-images run deploy
   pnpm --filter @fukuemon/preview run build
   pnpm --filter @fukuemon/preview run deploy
   pnpm --filter @fukuemon/runtime-images exec wrangler logout
   ```

   - コマンドが 1 つでも失敗したら、次のコマンドへ進まない。
   - 2 つの `deploy` に引数を追加しない。出力の Worker 名が `fukuemon-dev-runtime-images` と `fukuemon-dev-preview` であることを確認する。

3. `infra/cloudflare/workers_domain.tf` に `runtime-images.<zone>` と `preview.<zone>` の custom domain の定義を追加し、`develop` へマージする。
4. `develop` ブランチから Terraform Apply workflow（`.github/workflows/apply.yml`）を `mode=plan` で起動し、2 つの custom domain の作成だけであることを確認する。  
   zone の `account.id` を sensitive として扱う差分だけが出る場合は、止めなくてよい。  
   それ以外の差分があれば、`mode=apply` を起動せずに止める。
5. `develop` ブランチから `mode=apply` で起動する。
   - 手順 4 と手順 5 の間に、`infra/` の変更を `develop` へマージしない。  
     `mode=apply` が plan を作り直すため。
6. 次を確認する。
   - `https://runtime-images.fukuemon.dev/` が Worker の 404（`Vary: Origin` 付き、本文なし）を返す。`/` は配信対象外のパスなので、404 が正常である。
   - `https://preview.fukuemon.dev/__relay/5173` が HTTP 200 を返す。
   - `https://preview.fukuemon.dev/` の `/__relay.js`、`/__uk/sw.js`、`/__uk/ws-shim.js` が HTTP 200 を返す。
     - `/__relay/5173` は Worker のコードが返すため、ビルドしたスクリプトの欠けは分からない。
   - `pnpm run check:unkernel-manifests https://runtime-images.fukuemon.dev` が成功する。
     - `main` へ出す `develop` の先頭をチェックアウトして実行する。  
       教材の一覧をチェックアウトした原稿から作るため。
7. `develop` から `main` への pull request をマージする。
8. 本番の配信を確認した後、[インフラの構成](../../docs/guide/infrastructure.md) の文と図（`infra-prod.drawio.svg`、`ownership.drawio.svg`）を、本番の新しい状態に合わせて直す。

### apps/runtime-images の R2 バケットと疎通確認

`apps/runtime-images` の Worker は R2 のバケットをバインドする。  
バケットは `infra/bootstrap/r2_runtime_images.tf` が作る。

- バケットは、初回の deploy の前に、ローカル環境で `infra/bootstrap/` を apply して作る（[infra/README.md](../../infra/README.md) の手順 1）。apply workflow の token に R2 の権限を与えないため、`infra/cloudflare/` には置かない。
- `deploy` と `deploy:dev` は `--experimental-provision=false` を付け、Wrangler にバケットを自動で作らせない。`scripts/check-closed-workers-dev.sh` が、この引数のままであることを確認する。
- `--experimental-provision` は隠しの実験のフラグである。wrangler を更新するときは、`wrangler deploy --dry-run --experimental-provision=false` が通ることを確認する。未知のフラグは wrangler が拒否するため、消えていれば失敗する。消えていたら、deploy で R2 のバケットが作られないかを確認し直す。
- バケットは `prod` が `fukuemon-dev-runtime-images`、`dev` が `fukuemon-dev-runtime-images-dev`。
- バケット名は、`apps/runtime-images/wrangler.jsonc` の `bucket_name` と `infra/bootstrap/vars.tf` の `default` で一致させる。`pnpm run check:worker-name` が確認する。
- バケットの中身（`/images/` の下のファイル）のアップロードは、Terraform も deploy workflow も扱わない。
- 教材のイメージを R2 に置いた後と、本番へ昇格する前に、配信元が起点 JSON を返すことを手動で確認する。ネットワークに依存するため、`pnpm run check` には入れない。
  - `dev` は `pnpm run check:unkernel-manifests https://dev-runtime-images.fukuemon.dev --include-drafts` を実行する。  
    `draft` の記事とサンプル記事の教材も確認する。
  - `prod` は `pnpm run check:unkernel-manifests https://runtime-images.fukuemon.dev` を実行する。  
    `draft` の記事とサンプル記事は本番に出ないため、確認しない。
    - 初回も、`runtime-images.<zone>` を apply で作った後、`main` へのマージの前に確認する。
  - 教材の一覧は、[scripts/unkernel-materials.mts](../../scripts/unkernel-materials.mts) がサンプルと記事の原稿から計算する。
- 許可する play の origin は、`wrangler.jsonc` の `vars.ALLOWED_ORIGIN` が持つ。`prod` は `https://play.fukuemon.dev`、`dev` は `https://dev-play.fukuemon.dev`。
- 実際の Cloudflare で確認済みなのは、2 環境の R2 バケットの作成、`dev` の初回の配信、`dev-runtime-images.<zone>` への到達。
- `prod` の初回の配信と `runtime-images.<zone>` の作成は、まだ行っていない。  
  `prod` の R2 バケットにイメージを置いた後の疎通は未確認。  
  確認項目は [apps/runtime-images/README.md](../../apps/runtime-images/README.md) にある。

### 環境ごとの origin の切り替え

環境ごとの origin は、ビルド時の環境変数で切り替える。  
未指定のビルドは `prod` の origin（`https://fukuemon.dev`・`https://play.fukuemon.dev`）になる。

- `deploy.yml` は、`dev` のビルドだけ次の環境変数を渡す。
  - `PUBLIC_SITE_ORIGIN=https://dev.fukuemon.dev`
  - `PUBLIC_PLAYGROUND_ORIGIN=https://dev-play.fukuemon.dev`
- `deploy.yml` は、`prod` のビルドだけ `SITE_DEPLOY_TARGET=prod` を渡す。
- `deploy-playground.yml` は、`dev` のビルドだけ `VITE_DEPLOY_TARGET=dev` と次の環境変数を渡す。
  - `VITE_SITE_ORIGIN=https://dev.fukuemon.dev`
  - `VITE_RUNTIME_IMAGES_ORIGIN=https://dev-runtime-images.fukuemon.dev`
  - `VITE_PREVIEW_ORIGIN=https://dev-preview.fukuemon.dev`
- 両 workflow は、ビルドの後、配信の前に `dist/` を検査する。
  - `prod` は、`dev.fukuemon.dev` と `dev-play.fukuemon.dev` が 0 件であることを確認する。プレイグラウンドでは、`dev-runtime-images.fukuemon.dev` と `dev-preview.fukuemon.dev` も 0 件であることを確認する。
  - `dev` は、`_headers`・`_redirects`・ビルドの出力に `dev` の origin が入り、`prod` の origin が残っていないことを確認する。
- `deploy.yml` の `prod` は、配信の前に `node scripts/check-sample-content.mts apps/web/dist` で出力にサンプル記事の痕跡が無いことも確認する。
  - `deploy.yml` の `prod` は `predeploy` を通さず、検査した `apps/web/dist` をそのまま配信する。
  - ローカル環境からの `pnpm --filter @fukuemon/web run deploy` と `pnpm run check:sample-content` で動く `predeploy` も、同じ確認をする。  
    `predeploy` は `PUBLIC_SITE_ORIGIN` と `PUBLIC_PLAYGROUND_ORIGIN` に空文字を渡すため、ローカル環境のシェルに値が残っていても本番の origin になる。
- 切り替わる 9 か所と仕組みは [レスポンスヘッダ](headers.md#環境ごとの-origin) にある。

### その他の配信・保護・Terraform apply の条件

- 記事が 0 本のとき、記事一覧は準備中の文を出し、RSS は item の無いチャンネルを返す。
- カタログはドキュメントサイトの `catalog/` に並べ、`deploy-docs.yml` で一括配信する。カタログだけを出す workflow は無い。
  - apps/docs-site の ADR: [zensical-with-catalog](../../apps/docs-site/adr/zensical-with-catalog.md)
  - 初めて公開する手順は [apps/docs-site/README.md](../../apps/docs-site/README.md#初めて公開する) にある。
- `workflow_dispatch` で起動した deploy workflow は Check workflow の結果を条件にしないため、配信の直前に URL 閉鎖検査を実行する。
  - `deploy.yml`・`deploy-playground.yml`・`deploy-runtime-images.yml`・`deploy-preview.yml` は `pnpm run check:closed-workers-dev` を実行する。
  - `deploy-docs.yml` はビルド後に `pnpm --filter @fukuemon/docs-site run check:closed-urls dist/_headers` を実行する。
  - `check:closed-workers-dev` と `check:closed-urls` は、`env.dev` の `workers_dev` と `preview_urls` が `false` であることも確認する。
  - 同じ 2 つの検査は、`deploy` と `deploy:dev` に引数を追加していないことも確認する。
- `dev` の `wrangler deploy --dry-run` は、5 アプリの `check:deploy:dev` で実行する。ルートの `check:deploy` には、まだ含めていない。
- `.github/workflows/deploy-docs.yml` は、配布テンプレートにある Access 保護確認ステップ（`scripts/check-docs-site-protection.mts`）を省いている。
  - `docs.fukuemon.dev` と `dev-docs.fukuemon.dev` は認証なしで一般公開するサイトであるため（[apps/docs-site/README.md](../../apps/docs-site/README.md#3-公開の範囲を確認する)）。
  - 将来 Cloudflare Access を導入するときは、`deploy-docs.yml` へ `scripts/check-docs-site-protection.mts` の実行ステップを戻す。
- `infra/` の書式と構文の検査は `pnpm run infra:check`（`scripts/check-infra.sh`）で行う。
  - `terraform fmt -check` と `init -backend=false`・`validate` を credential なしで実行する。CI の `Check` ワークフローが毎回実行する。
- `infra/bootstrap/` を除き、Terraform の apply は、運用者が `.github/workflows/apply.yml` を `workflow_dispatch` で手動起動したときだけ行う。
  - `infra/bootstrap/` は、運用者がローカル環境で apply する（[infra/README.md](../../infra/README.md) の手順 1）。
  - 起動には `infra` environment の protection rules の承認が必要。
  - 差分は `mode=plan` で起動して確認し、納得してから `mode=apply` で起動し直す。
  - plan と apply は 1 つの job に置き、plan file を artifact に上げない。public リポジトリの artifact から account ID と zone ID が漏れるため。
  - zone の plan に `account.id` を sensitive として扱う差分だけが出るなら想定どおりとして apply してよい。`name` や `type` など実体が変わる差分が出たら `zone.tf` を実設定に合わせて直す。
  - 初めて基盤を作るときは [infra/README.md](../../infra/README.md#初めて基盤を作る) の順に進める。

## Secrets

credential は deploy workflow 用と apply workflow 用の 2 系統に分け、`CODEOWNERS` を置かない。

- ADR: [secrets-and-credentials](../../docs/adr/secrets-and-credentials.md)

apply 用の credential は `infra` environment だけに置く。  
deploy workflow は environment を指定しないため、apply 用の credential に届かない。

| 名前                      | 保存先                          | 使う場面                                                                                                                                   |
| ------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `CLOUDFLARE_API_TOKEN`    | repository secret               | deploy workflow、deploy-playground workflow、deploy-docs workflow、deploy-runtime-images workflow、deploy-preview workflow                 |
| `CLOUDFLARE_ACCOUNT_ID`   | repository secret               | deploy workflow、deploy-playground workflow、deploy-docs workflow、deploy-runtime-images workflow、deploy-preview workflow、apply workflow |
| `TF_CLOUDFLARE_API_TOKEN` | `infra` environment の secret   | apply workflow                                                                                                                             |
| `R2_ACCESS_KEY_ID`        | `infra` environment の secret   | apply workflow の state backend                                                                                                            |
| `R2_SECRET_ACCESS_KEY`    | `infra` environment の secret   | apply workflow の state backend                                                                                                            |
| `R2_STATE_BUCKET`         | `infra` environment の secret   | apply workflow の state backend                                                                                                            |
| `CLOUDFLARE_ZONE_ID`      | repository secret               | apply workflow（zone の import）                                                                                                           |
| `ZONE_NAME`               | `infra` environment の variable | apply workflow                                                                                                                             |

token の権限は、スコープ、権限グループ、アクセスレベルの 3 段階で指定する。

| token                            | 使う場面                                                                                                                   | 権限                                                 |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`           | deploy workflow、deploy-playground workflow、deploy-docs workflow、deploy-runtime-images workflow、deploy-preview workflow | Account / Workers Scripts / Edit                     |
| `TF_CLOUDFLARE_API_TOKEN`        | apply workflow                                                                                                             | Account / Workers Scripts / Edit、Zone / Zone / Edit |
| bootstrap 用（ローカル環境のみ） | `infra/bootstrap/` の apply                                                                                                | Account / Workers R2 Storage / Edit                  |
| R2 の S3 互換キー                | state backend                                                                                                              | Object Read & Write（state バケット限定）            |

- apply workflow の token に R2 の権限を与えない。CI は state backend へ S3 互換キーで接続する。bootstrap 用の token も CI へ渡さない。
  - 実行環境のイメージのバケットは、state のバケットと同じく bootstrap 用の token で作る。
- deploy 用 token に、Zone の権限と `Account Settings / Read` は不要。custom domain は Terraform の管轄であり、deploy の 5 workflow は custom domain を触らない。
- DNS の権限は不要。
  - custom domain が作るレコードは `Workers Scripts` の権限の配下にある。
    - 本番: サイトの apex、プレイグラウンドの `play`、ドキュメントサイトの `docs`
    - `dev`: `dev`、`dev-play`、`dev-docs`、`dev-runtime-images`、`dev-preview`
- `Zone / Zone / Edit` の Zone Resources は対象の zone だけに限る。
- R2 の S3 互換キーは R2 の画面から発行したものだけを使う。エラー詳細と使う値は [infra/README.md](../../infra/README.md#prerequisites) にある。
- GitHub Actions から使う token に Client IP Address Filtering を掛けない。runner の IP は多数の CIDR に散らばり、GitHub 側で変わるため。
  - ローカル環境から使う bootstrap 用の token は固定 IP 回線なら絞ってよいが、動的 IP なら掛けない。IPv6 対応と件数上限はローカル環境用の token 作成時に確認する。

secret を Terraform の state に載せない。

- runtime secret の値は `wrangler secret put` で入れ、日常の deploy workflow からは入れない。Terraform は secret の名前だけを変数として扱い、値を扱わない。
- 認証情報（R2 の access key など）は Terraform の外で発行し、GitHub Actions の secret に登録する。
- ローカル環境で `wrangler rollback` を実行するときは、長期の API トークンを置かずに都度 `wrangler login` で対話ログインし、作業後に `wrangler logout` する。
  - 実行前後の確認手順は [Rollback](../operations.md#rollback) にある。
- Terraform の変数 `account_id` と `zone_id` には `sensitive = true` を付ける。付けないと public リポジトリの Actions ログに実値が出る。

文書とコミットにはシークレット・認証情報・トークンの実値、個人 PC の絶対パス（`$(ghq root)` 等で動的解決する）、Cloudflare の account ID と zone ID の実値を書かない。  
private リポジトリ由来の値のうち、`apm.lock.yaml` の agent-harness コミット SHA・配置スキルパス・ファイルハッシュは、スキルの本文を含まないため書いてよい。
