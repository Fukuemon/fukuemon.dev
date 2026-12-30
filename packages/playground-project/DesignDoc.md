---
type: feature-design
title: プレイグラウンドのプロジェクト
description: 記事のプロジェクト JSON と playground.json、記事と枠のメッセージの schema、埋め込み ID とパス規則を持つパッケージの目的、範囲、構成、制約
status: draft
governs:
  - packages/playground-project/
verified_commit: unverified
---

# プレイグラウンドのプロジェクト

## Purpose

1 つの埋め込みが持つ初期ファイルの一式と設定を、プロジェクトと呼ぶ。  
このパッケージは、プロジェクトの形と記事・枠間のメッセージの型、バージョン、検証を 1 つの schema にそろえる。  
`apps/web` と `apps/playground` の両方が同じ schema を使う。

- ルートの ADR: [記事の埋め込みの初期ファイルと設定を apps/web のビルドが JSON にし、プレイグラウンドが埋め込みの ID で読む](../../docs/adr/playground-projects-as-json.md)
- ルートの ADR: [記事のバーと埋め込み枠で送信元を確認し、postMessage でペインを切り替える](../../docs/adr/article-bar-controls-embed-frame.md)

## Scope

持つもの。

- プロジェクトの JSON の型と schema
- 運営者が書く `playground.json` の型と schema
- 記事のバーと埋め込み枠で受け渡すメッセージの型、バージョン、検証の schema
- 埋め込みの ID と埋め込みの名前の形式
- `files` のキーに書けるパスの規則（`isSafeFilePath`）

持たないもの。

- JSON を出力するビルド。`apps/web` が持つ。
- JSON の取得、読めないときの表示、デフォルトのプロジェクト。[プレイグラウンドの Design Doc の「プロジェクト」](../../apps/playground/DesignDoc.md#プロジェクト)が持つ。
- メッセージの送受信と送信元（origin と window）の確認。`apps/web` と `apps/playground` がそれぞれ持つ。
- 原稿の置き場と書き方。[context/conventions.md](../../context/conventions.md) が持つ。

## Structure and Flow

- 埋め込みの ID は、記事の `contentId` と、記事の中の埋め込みの名前の組（`<contentId>/<埋め込みの名前>`）である。どちらの部分も、英小文字、数字、ハイフンだけで書く。
- 運営者は、プロジェクトのディレクトリに `playground.json` と初期ファイルを置く。
- `apps/web` のビルドは、`playground.json` をこの schema で検証し、初期ファイルを足した JSON を `/playground-projects/<contentId>/<埋め込みの名前>.json` に出力する。
- `apps/playground` の `project/` は、読んだ JSON を同じ schema で検証する。

JSON は、次の値を持つ。

| キー         | 中身                                                                              | 使うツール    |
| ------------ | --------------------------------------------------------------------------------- | ------------- |
| `tool`       | ツールの種類。`node`、`sql`、`go` のどれか                                        | 全て          |
| `version`    | 初期ファイルの中身から求めたハッシュ                                              | 全て          |
| `files`      | ファイルのパスと中身                                                              | 全て          |
| `open`       | 最初に開くファイルのパス。`files` のどれかのパスにする                            | 全て          |
| `start`      | 起動のコマンドの一覧                                                              | `node`        |
| `database`   | `true` のときに、ページが PGlite を持ち、実行環境が DB の中継のプロセスを起動する | `node`        |
| `initialSql` | 初期データの SQL                                                                  | `node`、`sql` |

- `start` は、`{ command, args, name }` の配列である。読む側は、1 つの要素を 1 回のプロセスの起動に渡し、コマンドの文字列を引数に分けない。
- `playground.json` は、JSON から `version` と `files` を除いた形である。`initialSql` には SQL のファイルのパスを書き、ビルドが中身に置き換える。
- 記事のバーと埋め込み枠の `postMessage` メッセージの型、バージョン（`MESSAGE_VERSION = 1`）、検証の schema を `src/messages.ts` に置く。両アプリが送信元の origin と window を確認した後に、`parseArticleMessage` と `parseFrameMessage` で検証する。
  - ペインの ID（`paneIdSchema`）は `editor`、`preview`、`log`、`terminal`、`sql` である。
  - 記事から枠（`articleMessageSchema`）は `connect`、`show-pane`、`place-actions`、`place-close`、`set-typing`、`set-window-height` を持つ。  
    ほかに `save`、`run`、`set-theme`、`prepare-switch` を持つ。  
    `connect` は `controlsPanes`、`show-pane` は `pane` と `focus`、`place-actions` は `inFrame` と `request` を持つ。  
    `place-close` は `inFrame`、`set-typing` は `typing` と `hideFileTabs`、`set-window-height` は `low` を持つ。  
    `set-theme` は `theme`、`prepare-switch` は `requestId` を持つ。
  - 枠から記事（`frameMessageSchema`）は `ready`（`project`、`panes`）、`state`、`install-state`、`actions-placed` を持つ。  
    ほかに `close-placed`、`close-pane`、`expand`、`switch-result` を持つ。  
    `state` は `project`、`pane`、`boot`、`running`、`canRun`、`save` を持つ。  
    `install-state` は `project` と `installing` を持つ。  
    `install-state` を `state` と別の種類にするのは、知らないキーを持つメッセージを前のバージョンの記事が全て捨てるためである。  
    `actions-placed` は `project` と `request` を持つ。  
    `close-placed` と `close-pane` は `project` を持つ。  
    `switch-result` は `requestId` と `result`（`ready`、`confirm`（`reason` 付き）、`blocked`）を持つ。

## Constraints

- schema は、`files` のキーのうち、`/` で区切った部分に空、`.`、`..`、`__proto__` があるものと、`\` か NUL を含むものを拒否する。作業ディレクトリの外と、オブジェクトの prototype を指すキーを、実行環境とエディタに渡さないためである。
- `isSafeFilePath` は、訪問者のファイルを保存するときと、実行環境を起動し直すときにも使う。規則を変えると、保存したレコードの読み込みも変わる。
- React、`@fukuemon/ui`、実行環境の package に依存しない。依存は zod だけである。

## Open Questions

なし
