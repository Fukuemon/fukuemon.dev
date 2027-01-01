---
type: feature-design
title: プレイグラウンドのプロジェクト
description: 記事のプロジェクト JSON と playground.json、記事と埋め込み枠のメッセージの schema、埋め込み ID とパス規則を持つパッケージの目的、範囲、構成、制約
status: draft
governs:
  - packages/playground-project/
verified_commit: unverified
---

# プレイグラウンドのプロジェクト

## Purpose

1 つの埋め込みが持つ初期ファイルの一式と設定を、プロジェクトと呼ぶ。  
このパッケージは、プロジェクトの形式と、記事ページ・埋め込み枠間のメッセージの型、バージョン、検証を 1 つの schema にそろえる。  
`apps/web` と `apps/playground` の両方が同じ schema を使う。

- ルートの ADR: [playground-projects-as-json](../../docs/adr/playground-projects-as-json.md)
- ルートの ADR: [article-bar-controls-embed-frame](../../docs/adr/article-bar-controls-embed-frame.md)

## Scope

対象。

- プロジェクト JSON の型と schema
- 運営者が書く `playground.json` の型と schema
- 記事のバーと埋め込み枠の間で受け渡すメッセージの型、バージョン、検証 schema
- 埋め込み ID と埋め込み名の形式
- `files` のキーに指定できるパスの規則（`isSafeFilePath`）

対象外。

- JSON を出力するビルド。`apps/web` で扱う。
- JSON の取得、読み込めないときの表示、デフォルトのプロジェクト。[プレイグラウンドの Design Doc の「プロジェクト」](../../apps/playground/DesignDoc.md#プロジェクト)にある。
- メッセージの送受信と送信元（origin と window）の確認。`apps/web` と `apps/playground` でそれぞれ扱う。
- 原稿の配置先と書き方。[context/conventions.md](../../context/conventions.md) にある。

## Structure and Flow

### プロジェクト JSON と playground.json

- 埋め込み ID は、記事の `contentId` と記事内の埋め込み名の組（`<contentId>/<埋め込みの名前>`）で構成する。どちらの部分も英小文字、数字、ハイフンだけで書く。
- 運営者は、プロジェクトのディレクトリに `playground.json` と初期ファイルを置く。
- `apps/web` のビルドは `playground.json` をこの schema で検証し、初期ファイルを追加した JSON を `/playground-projects/<contentId>/<埋め込みの名前>.json` に出力する。
- `apps/playground` の `project/` は、読み込んだ JSON を同じ schema で検証する。

プロジェクト JSON は次のキーを持つ。

| キー         | 内容                                                                            | 使うツール    |
| ------------ | ------------------------------------------------------------------------------- | ------------- |
| `tool`       | ツールの種類。`node`、`sql`、`go` のどれか                                      | 全て          |
| `version`    | 初期ファイルの中身から求めたハッシュ                                            | 全て          |
| `files`      | ファイルのパスと中身                                                            | 全て          |
| `open`       | 最初に開くファイルのパス。`files` のどれかのパスにする                          | 全て          |
| `start`      | 起動コマンドの一覧                                                              | `node`        |
| `database`   | `true` のときに、ページが PGlite を持ち、実行環境が DB の中継プロセスを起動する | `node`        |
| `initialSql` | 初期データの SQL                                                                | `node`、`sql` |

- `start` は `{ command, args, name }` の配列。読み込む側は 1 要素を 1 回のプロセス起動に渡し、コマンド文字列を引数に分割しない。
- `playground.json` はプロジェクト JSON から `version` と `files` を除いた形式。`initialSql` には SQL ファイルのパスを書き、ビルドが中身に置き換える。

### 記事と埋め込み枠のメッセージ

記事のバーと埋め込み枠の `postMessage` メッセージの型、バージョン（`MESSAGE_VERSION = 1`）、検証 schema は `src/messages.ts` に置く。  
両アプリは送信元の origin と window を確認した後に、`parseArticleMessage` と `parseFrameMessage` で検証し、対応していない種類のメッセージは破棄する。

- ペイン ID（`paneIdSchema`）は `editor`、`preview`、`log`、`terminal`、`sql`。
- 記事ページから埋め込み枠へ送るメッセージ（`articleMessageSchema`）は次のとおり。
  - `connect`: `controlsPanes` を持つ。
  - `show-pane`: `pane` と `focus` を持つ。
  - `place-actions`: `inFrame` と `request` を持つ。
  - `place-close`: `inFrame` を持つ。
  - `set-bottom-room`: `height`（0 以上の px。記事の下のバーが枠の下端を覆う高さで、0 は覆わない）を持つ。
  - `set-typing`: `typing` と `hideFileTabs` を持つ。
  - `set-window-height`: `low` を持つ。
  - `save`
  - `run`
  - `set-theme`: `theme` を持つ。
  - `prepare-switch`: `requestId` を持つ。
- 埋め込み枠から記事ページへ送るメッセージ（`frameMessageSchema`）は次のとおり。
  - `ready`: `project`、`panes` を持つ。
  - `state`: `project`、`pane`、`boot`、`running`、`canRun`、`save` を持つ。
  - `install-state`: `project` と `installing` を持つ。対応していないキーを持つメッセージを前のバージョンの記事ページが全て破棄するため、`state` とは別の種類にする。
  - `actions-placed`: `project` と `request` を持つ。
  - `bottom-room-placed`: `project` を持つ。
  - `close-placed`: `project` を持つ。
  - `close-pane`: `project` を持つ。
  - `expand`
  - `switch-result`: `requestId` と `result`（`ready`、`confirm`（`reason` 付き）、`blocked`）を持つ。

## Constraints

- schema は `files` のキーのうち、`/` で区切った部分に空、`.`、`..`、`__proto__` があるものと、`\` か NUL を含むものを拒否する。作業ディレクトリの外や、オブジェクトの prototype を指すキーを実行環境とエディタに渡さないため。
- `isSafeFilePath` は訪問者のファイルを保存するときと、実行環境を再起動するときにも使う。規則を変えると、保存したレコードの読み込みも変わる。
- React、`@fukuemon/ui`、実行環境の package に依存しない。依存するのは zod だけ。
