# Contributing

変更をマージするまでの手順をまとめる。  
基盤の apply、ドキュメントサイトとカタログの公開、Storybook の起動、トークンの生成は、それぞれのディレクトリの `README.md` にある。  
README の一覧は [ディレクトリごとの手順](#ディレクトリごとの手順) にある。

## Prerequisites

必要なツールは mise、pnpm、python3。  
Node.js、Go、uv、apm、similarity-ts のバージョンは `mise.toml` に記載しており、`mise install` でインストールする。  
pnpm のバージョンは `package.json` の `packageManager` にある。  
python3 は lefthook の `protected-branch` フックが使う。

## Setup

```sh
mise install
pnpm install
```

`pnpm install` は `prepare` で lefthook の Git フックをインストールする。

スキルとフックは apm で配置し、Git で追跡しない。  
clone 後の最初のセッションで、セッション開始フックが配置する。  
手動で配置するときは次を実行する。

```sh
apm install --frozen
```

`apm install` の後に配置先を `.gitignore` へ追加する post-install は、マシンごとに 1 度信頼させる。

```sh
apm lifecycle trust
```

## Editing Documents

文章の規則は textlint で、変更の経緯が書かれていないかとリンク切れは docs のスクリプトで確認する。  
指摘された語は言い換え、`--fix` は使わない。

```sh
pnpm exec textlint <直した Markdown>
node .claude/hooks/docs/hooks/check-history.mts
node .claude/hooks/docs/hooks/check-links.mts --exclude apps/web/src/content/
```

- プロジェクトの用語と見出しの語が指摘されたときは、言い換えずに `.textlintrc.json` の `allows` に追加するかをメンテナーと決める。
  - 記事の語を追加するときは `.textlintrc.json` と `.textlintrc.articles.json` の両方に追加し、画面仕様書の語を追加するときは `.textlintrc.screens.json` にも追加する。
- `check-links.mts` はリポジトリ内の相対リンクとアンカーだけをオフライン点検する。原稿はサイト内の URL でリンクするため、`--exclude apps/web/src/content/` で対象から外す。
- 画面仕様書（`docs/screens/`）は画面の文言を「」で引用するため、「」の中を点検から外す設定で確認する。

  ```sh
  pnpm exec textlint --config .textlintrc.screens.json --ignore-path .textlintignore.screens <直した画面仕様書の Markdown>
  ```

- 記事（`apps/web/src/content/articles/`、`article-elements/` を除く）は本文を `ですます` 調で検査する設定で確認する。

  ```sh
  pnpm exec textlint --config .textlintrc.articles.json --ignore-path .textlintignore.articles <直した記事の Markdown>
  ```

  - ルートの設定に渡すと、何も検査せずに成功する。

- 既存の文書には textlint の指摘が残っている。修正した文書だけに実行し、CI も pull request で変更した Markdown だけを対象にする。

画面仕様書（`docs/screens/`）を修正したら、規約の点検とスナップショット区画の確認を実行する。  
レイアウトや遷移を確認するときは、3 ペイン HTML ビューアーも生成する。  
手順はスキル write-screen-spec にある。

```sh
pnpm run check:screens [docs/screens/<機能のディレクトリ>]
pnpm run check:screens:snapshots
pnpm run check:screens:elements
pnpm run build:screens
```

- `check:screens` は `check-screens.mts` を実行する。対象の画面仕様書だけを点検するときは、ファイルまたはディレクトリを渡す。
- `check:screens:snapshots` は `generate-screen-snapshots.mts --check` を実行する。
- `check:screens:elements` は構成要素の表がコードの目印から生成した結果と同じかを確認する。
  - 違うときは `pnpm run build:screens:elements` で生成し直す。
- `build:screens` は `build-screen-spec.mts --no-open` を実行し、3 ペイン HTML ビューアーと `flow.md` を出力する。
  - 出力先を指定するときは、`--` を付けず `pnpm run build:screens --out <出力ディレクトリ>` の形で渡す。pnpm は `--` を取り除かず渡すため、`--` を挟むとエラーになる。
- スクリプトの本体は `.agents/skills/write-screen-spec/scripts/` にある。
- 規約とテンプレートの差分は、`node .agents/skills/write-screen-spec/scripts/copy-screen-templates.mts --diff` で確認する。

Web の画面と共通レイアウトの構成要素の表は、コードの目印から生成する。  
表を手動で修正しない。

- 構成要素には `data-element` に名前を付け、押す要素には `data-kind="操作"`、入力する要素には `data-kind="入力"` を付ける。
- 繰り返す要素には `data-repeat` に要素 ID の形を書く。
  - 例: `article-list-row-{contentId}`
- 要素に目印を直接書けないときは、部品の引数で渡す。
- 未実装の要素と、ビルドした HTML に出ない要素は、`apps/web/e2e/screens/unbuilt-elements.ts` に理由と表での場所を書く。
- 要素を削除するときと名前を変更するときは、画面仕様書の表から元の行を削除してから生成し直す。
- 要素を追加または削除したら、`pnpm run capture:screens` で番号付きの画像を撮り直し、表と一緒にコミットする。
- rehype プラグインを修正したら、`rm -f apps/web/node_modules/.astro/data-store.json` と `pnpm run build:screens:elements` を順に実行する。
  - ローカル環境に Astro のコンテンツキャッシュが残っていると、rehype プラグインの変更がビルドに反映されない。

プレイグラウンドの画面にも同じ目印を付ける。  
撮影の手順は [プレイグラウンドの画面仕様の撮影](context/testing/e2e.md#プレイグラウンドの画面仕様の撮影) にある。  
撮影の後に `node apps/playground/e2e/screens/check-elements.mts` で表を目印と照合する。  
食い違いを修正する方法は次のとおり。

- 表の要素が目印にも一覧にもないときは、コードの目印を戻すか、`apps/playground/e2e/screens/unrendered-elements.ts` に理由と表での場所を書く。
- 一覧の要素が画面に表示されたときは、一覧から削除する。
- `data-element` が無いと出たときは、その状態を描画するコードに同じ名前の目印を戻す。
- 撮る画面の一覧の誤りが出たときは、`apps/playground/e2e/screens/captured-states.ts` を `docs/screens/playground/` の画面仕様書にそろえる。

画面かダイアログが丸ごと未実装のときは、先に状態ごとの Story を書いて目印を付け、表と画像を Story から作る。  
実装したら同じ名前の目印を本番のコードに付け、表と画像をコードと実物の画面に切り替える。  
実装済みの画面に追加する未実装の要素は、撮影のコードの隣の一覧に書く。

`verified_commit` の後に実装が変わった文書は、`node .claude/hooks/docs/hooks/list-drift.mts` で一覧表示する。  
実装と読み比べてから `verified_commit` を進める。

## Commits

コミットと push の前に、lefthook が次を実行する。  
設定は `lefthook.yml` にある。

- 保護するブランチへの直接のコミットと push を止める。
- ステージしたファイルに Oxfmt を実行し、整形した結果をステージし直す。
  - Oxfmt の設定は `.oxfmtrc.jsonc` にある。
- ステージした Markdown に textlint を実行する。
- commit-msg フックで、`ticket-number` が Issue 番号をメッセージに追加する。
  - ブランチ名が `feature/<Issue の番号>` で、1 行目に `#<Issue の番号>` がないときに、1 行目の末尾へ追加する。
- commit-msg フックで、commitlint がメッセージの形式を確認する。規則は `commitlint.config.mjs` にある。

変更の分け方とメッセージの書き方は、スキル write-commit に従う。

## CI

GitHub Actions で次の主なワークフローを実行する。

- `Check`（`.github/workflows/check.yml`）: `pnpm run check` の項目を `scripts/check-items.mjs` のジョブに分けて並列に実行する。
  - 庭の E2E（`test:garden`）は `scripts/check-items.mjs` の `shards` に従って複数の runner に分けて実行する。
  - `pnpm run infra:check` と `.github/workflows/check.yml` の `node --test` も別ジョブで実行し、結果をまとめるジョブが全体の合否を判定する。
  - `pnpm run check` に項目を追加するときは、`package.json` の `check` ではなく `scripts/check-items.mjs` の `items` に追加する。
  - pull request では、`commitlint`、`check-weakened-verification`、`check-comment-openings` も実行する。
- `Docs`（`.github/workflows/docs.yml`）: 変更した Markdown の textlint、`check-history.mts`、`check-links.mts`、`list-drift.mts` を実行する。
  - 画面仕様書の点検、構成要素の表の確認、`check:unit-adr-links`、ドキュメントサイトのビルド確認も行う。
- `E2E`（`.github/workflows/e2e.yml`）: pull request でサイト、カタログ、プレイグラウンドの E2E テストを別のジョブに分けて並列に実行する。
  - 変更が `scripts/e2e-scope.mjs` の `UNRELATED` に当たる文書だけの pull request では E2E テストを実行せず、結果をまとめるジョブは成功になる。
- `article-gate`（`.github/workflows/article-gate.yml`）: `main` と `develop` への pull request で、記事だけの変更か、および `main` の変更の取り込みを確認する。
  - 詳しい条件は [デプロイ・apply 条件](context/operations/deploy.md#deployment-conditions) にある。
- `Spec residue check`（`.github/workflows/spec-residue.yml`）: `develop` への `push` 時と毎週月曜に実行する。
  - `check-specs-residue.sh` で完了済み Issue に残った spec を点検する。
- `issue-tree`（`.github/workflows/issue-tree.yml`）: 毎週月曜と手動実行で、`check-issue-tree.mts --check-specs` を実行する。
  - Issue ツリー構造と spec 残存を総合点検する。
- `Spec closeout`（`.github/workflows/spec-closeout.yml`）: 閉じた Issue に残った spec を削除する pull request を自動で作成する。
- `Deploy` 系（`deploy.yml`・`deploy-playground.yml`・`deploy-docs.yml`・`deploy-runtime-images.yml`・`deploy-preview.yml`）: 各アプリを配信する。
  - `develop`（`dev` 環境）か `main`（`prod` 環境）で `Check` が成功したときの `workflow_run` と、手動実行で起動する。
  - 配信の条件は [デプロイ・apply 条件](context/operations/deploy.md#deployment-conditions) にある。
- `Terraform Apply`（`.github/workflows/apply.yml`）: `workflow_dispatch` の手動実行だけで起動し、基盤の plan と apply を行う。

## Branches and Releases

ブランチは `develop`（`dev` 向け）、`main`（`prod` 向け）、作業用ブランチにする。  
`prod` へ出すときは、`dev` で確認済みの `develop` から `main` へ pull request を作ってマージする。  
`main` へは直接 push しない。

- `develop` は GitHub のデフォルトブランチ。
- 作業用ブランチは `develop` から切る。名前は `<種別>/<内容>` にする。
  - 例: `fix/pnpm-run-args`、`docs/fix-doc-facts`、`chore/add-agent-playbooks`
- プロトタイプのブランチは `prototype/<Issue の番号>` にする。
  - `develop` にも `main` にも要求ブランチにもマージしない。
  - 残すときは、別の `feature/<番号>` に cherry-pick する。
  - 捨てるときは、結果を Issue のコメントに書いて Issue を閉じ、ブランチを削除する。
- `develop` へは pull request を通してマージし、直接はコミットしない。
  - lefthook のフックが `develop` への直接のコミットと push を止める。
- `develop` にマージして `Check` が成功すると、`dev` へ配信する。条件は [context/operations/deploy.md](context/operations/deploy.md#deployment-conditions) にある。
- バージョンとタグは付けない。

マージしたブランチは、GitHub の `delete_branch_on_merge` の設定で自動的に削除される。

記事だけの変更は、次の手順で `main` へ直接出せる。  
詳しい条件は [デプロイ・apply 条件](context/operations/deploy.md#deployment-conditions) にある。

1. `main` から `article/<contentId>` のブランチを切る。
2. 記事、記事の画像、教材のファイルだけを変更する。
3. `main` への pull request を出し、検査が通ったらマージする。
4. `main` の変更を、`sync/` で始まるブランチから `develop` への pull request で、squash にせずマージコミットを作る形でマージする。

新しい要求は、要求ブランチと統合 PR で進められる。  
進行中の要求 #461 と #462 は、これまでのブランチの運用のまま進める。

```mermaid
%%{init: {"gitGraph": {"mainBranchName": "develop"}}}%%
gitGraph
    commit id: "develop"
    branch "fix/pnpm-run-args"
    checkout "fix/pnpm-run-args"
    commit id: "fix-1"
    checkout develop
    branch "docs/fix-doc-facts"
    checkout "docs/fix-doc-facts"
    commit id: "docs-1"
    checkout develop
    merge "fix/pnpm-run-args" id: "PR をマージ 1"
    merge "docs/fix-doc-facts" id: "PR をマージ 2"
```

## Issues and Pull Requests

- 作業は Issue から始める。pull request は 1 つの Issue に対応させる。
  - 例外として、`article/<contentId>` のブランチから `main` への記事だけの pull request は、Issue なしで出せる。
  - Issue は、Issue テンプレートの要求、調査、不具合と、設計、プロトタイプ、実装、検証、ドキュメントの 5 つのタスクから選ぶ。
  - 要求と調査は、テンプレートの「種別」で、`agent-harness.json` の `workflow.presets` の種別を 1 つ選ぶ。種別によって、子タスクの種類と承認ポイントが決まる。
- 種類のラベルは、テンプレートが付ける。

  | 種類                 | ラベル              |
  | -------------------- | ------------------- |
  | 要求                 | `type:requirements` |
  | 調査                 | `type:research`     |
  | 不具合               | `type:bug`          |
  | 設計のタスク         | `type:design`       |
  | プロトタイプのタスク | `type:prototype`    |
  | 実装のタスク         | `type:impl`         |
  | 検証のタスク         | `type:verify`       |
  | ドキュメントのタスク | `type:docs`         |

- タイトルの接頭辞は、テンプレートが付ける。
  - 接頭辞は、`【要求】`、`【調査/検討】`、`【設計】`、`【プロトタイプ】`、`【実装】`、`【ドキュメント】`、`【検証】`、`【不具合】` の 8 種類。
  - 既存の Issue のタイトルは変えない。新しい Issue から使う。

- タイトルと本文の書き方は、スキル write-issue-pr に従う。
- 人の承認は、Issue と pull request に、承認のコメントか pull request の承認機能で残す。コメントの形と書く場面は、スキル write-issue-pr に従う。1 人で作業するプロダクトなので、役割を決めずに、作業を依頼した人が承認する。

### レビューの指摘の採否

レビューの指摘は、重要度と、直さない場合の影響で採否を決める。  
重要度の意味は次のとおり。

- `must`: マージを止める指摘
- `imo`: 直すべき点や、改善の提案
- `nits`: 命名や体裁
- `ask`: 意図の確認

マージ前に直すものは次のとおり。

- `must` の指摘
- `imo` の指摘のうち、不具合、契約違反、検証の不足、文書と実態のずれを具体的に示せるもの
- 重要度によらず、再現できる不具合、公開する文書の誤り、実行できないコマンド、完了の条件を誤って通すテスト
- 既存の必須の規約に反するもの

それ以外の扱いは次のとおり。

- `ask` の指摘は、先に意図を確認し、回答をもとに直すかを決める。
- 根拠が誤っている指摘、対応済みの指摘、意味の変わらない言い換えは、理由を記して不採用にする。
- 効果があっても今回の範囲を超え、現状で安全にマージできる改善は、別の Issue で扱う。
- どの条件にも当たらない指摘は、直すかを任意とし、直さないときは理由を記して不採用にする。

マージ前に直すものはまとめて確認し、表記だけのために再レビューを足さない。  
動作や契約が変わった箇所は再レビューする。

採否は pull request のコメントに記録する。

- 1 行目は「指摘の採否」にする。
- 指摘ごとに `- <重要度>: 採用|不採用 <要約>` の 1 行を書く。
- 不採用の行には、理由を書く。
- 別の Issue へ引き継ぐ指摘は `- <重要度>: 採用 <要約> #<番号> へ引き継ぎ` と書き、今回の修正と区別する。完了の条件は引き継ぎ先の Issue に書く。
- 再レビューや CI を足したときは、理由を同じコメントに書く。

## ディレクトリごとの手順

各ディレクトリのコードを修正する手順と配信する手順は、それぞれの `README.md` にある。

- [infra/README.md](infra/README.md): Terraform で Cloudflare の基盤を作る手順と、apply の手順
- [apps/docs-site/README.md](apps/docs-site/README.md): ドキュメントサイトとカタログのビルドと、初めて公開する手順
- [packages/ui/README.md](packages/ui/README.md): Storybook の起動、デザインシステムのチェック、トークンの生成

配信してよい条件と、credential の置き場は、[context/operations/deploy.md](context/operations/deploy.md) にある。
