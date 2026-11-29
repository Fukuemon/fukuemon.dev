# Contributing

変更をマージするまでの手順を書く。
基盤の apply、ドキュメントサイトとカタログの公開、Storybook の起動、トークンの生成は、それぞれのディレクトリの `README.md` にある。
README の一覧は [ディレクトリごとの手順](#ディレクトリごとの手順) にある。

## Prerequisites

必要なツールは mise、pnpm、python3 である。
Node.js、uv、apm、similarity-ts、OpenPencil の CLI は `mise.toml` にバージョンが書いてあり、`mise install` が入れる。
pnpm のバージョンは `package.json` の `packageManager` にある。
python3 は、lefthook の `protected-branch` のフックが使う。

## Setup

```sh
mise install
pnpm install
```

`pnpm install` は、`prepare` で lefthook の Git のフックを入れる。

スキルとフックは apm で配置し、Git で追跡しない。clone した後の最初のセッションで、セッションの開始のフックが配置する。手で配置するときは次を実行する。

```sh
apm install --frozen
```

`apm install` の後に配置先を `.gitignore` に足す post-install は、マシンごとに 1 度信頼させる。

```sh
apm lifecycle trust
```

## Editing Documents

文章の規則は textlint で、変更の経緯が書かれていないかとリンク切れは docs のスクリプトで確認する。指摘された語は言い換え、`--fix` は使わない。

```sh
pnpm exec textlint <直した Markdown>
node .claude/hooks/docs/hooks/check-history.mjs
node .claude/hooks/docs/hooks/check-links.mjs --exclude apps/web/src/content/
```

- リンクのチェックは、原稿を対象にしない。原稿はサイト内の URL でリンクするためである。
- 画面仕様書（`docs/screens/`）は、画面の文言を「」で引くので、「」の中を点検から外す設定で見る。

  ```sh
  pnpm exec textlint --config .textlintrc.screens.json --ignore-path .textlintignore.screens <直した画面仕様書の Markdown>
  ```

- 既存の文書には textlint の指摘が残っている。直した文書だけに掛け、CI も pull request で変えた Markdown だけを見る。

画面仕様書（`docs/screens/`）を直したら、規約の点検と、`.fig` から生成したモックの確認を流す。手順はスキル write-screen-spec にある。

```sh
node .claude/skills/write-screen-spec/scripts/check-screens.mjs docs/screens/<画面のディレクトリ>
node .claude/skills/write-screen-spec/scripts/generate-mocks.mjs --check
```

- 点検には、画面のディレクトリを渡す。引数を省くと E2E のテストの testid をモックと照らし、画面仕様書の無い画面の testid が違反になる。
- CI は、`generate-mocks.mjs --check` だけを流す。

`verified_commit` の後に実装が変わった文書は、`node .claude/hooks/docs/hooks/list-drift.mjs` で一覧する。実装と読み比べてから `verified_commit` を進める。

## Commits

コミットと push の前に、lefthook が次を実行する。設定は `lefthook.yml` にある。

- 保護するブランチへの直接のコミットと push を止める。
- ステージしたファイルに Oxfmt を掛け、整形した結果をステージし直す。
  - Oxfmt の設定は `.oxfmtrc.jsonc` にある。
- ステージした Markdown に textlint を掛ける。
- commit-msg のフックで、`ticket-number` が issue 番号をメッセージに足す。
  - ブランチの名前が `feature/<issue 番号>` で、1 行目に `#<issue 番号>` がないときに、1 行目の末尾へ足す。
- commit-msg のフックで、commitlint がメッセージの形式を確認する。規則は `commitlint.config.mjs` にある。

- 変更の分け方とメッセージの書き方は、スキル write-commit に従う。

## Branches and Releases

ブランチは、`develop` と作業用のブランチにする。

- `develop` は GitHub のデフォルトのブランチである。
- 作業用のブランチは `develop` から切る。名前は `<種別>/<内容>` にする。
  - 例: `fix/pnpm-run-args`、`docs/fix-doc-facts`、`chore/add-agent-playbooks`
- `develop` へは pull request を通してマージし、直接はコミットしない。
  - lefthook のフックが、`develop` への直接のコミットと push を止める。
- `develop` にマージしたときに本番へ配信するかは、[context/operations.md](context/operations.md#deployment-conditions) の条件で決まる。
- バージョンとタグは付けない。

作業用のブランチは、pull request を通して `develop` にマージする。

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

- 作業は issue から始める。pull request は 1 つの issue に対応させる。
  - issue は、issue テンプレートの要求、調査、不具合と、設計、実装、検証、文書の 4 つのタスクから選ぶ。
  - 要求と調査は、テンプレートの「種別」で、`context/project.yml` の `process.presets` の種別を 1 つ選ぶ。種別で、行うプロセスとレビューの範囲が決まる。要求は、子のタスクの種類も決まる。
- 種類のラベルは、テンプレートが付ける。

  | 種類         | ラベル              |
  | ------------ | ------------------- |
  | 要求         | `type:requirements` |
  | 調査         | `type:research`     |
  | 不具合       | `type:bug`          |
  | 設計のタスク | `type:design`       |
  | 実装のタスク | `type:impl`         |
  | 検証のタスク | `type:verify`       |
  | 文書のタスク | `type:docs`         |

- 題と本文の書き方は、スキル write-issue-pr に従う。
- 人の承認は、issue と pull request に、承認のコメントか pull request の承認の機能で残す。コメントの形と書く場面は、スキル write-issue-pr に従う。1 人で作業するプロダクトなので、役割を決めずに、作業を依頼した人が承認する。

## ディレクトリごとの手順

ディレクトリの中のコードを直す手順と、そのディレクトリのものを配信する手順は、ディレクトリの `README.md` にある。

- [infra/README.md](infra/README.md): Terraform で Cloudflare の基盤を作る手順と、apply の手順
- [apps/docs-site/README.md](apps/docs-site/README.md): ドキュメントサイトとカタログのビルドと、初めて公開する手順
- [packages/ui/README.md](packages/ui/README.md): Storybook の起動、デザインシステムのチェック、トークンの生成

配信してよい条件と、credential の置き場は、[context/operations.md](context/operations.md) にある。
