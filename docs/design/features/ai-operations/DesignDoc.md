---
type: feature-design
title: AI からの操作
description: AI のエージェントに公開する操作の名前と入力と結果、許可のスイッチ、確認の画面、操作の記録の欄、localStorage のキーと期限、登録から実行までの流れ
status: draft
---

# AI からの操作

## Purpose

AI からの操作は、利用者が接続した AI エージェントに、プレイグラウンドのツールの操作を公開する機能である。  
利用者はツールページのスイッチで操作を許可し、エージェントが行った操作を操作記録の欄で見る。

アプリの構成とツールページは [プレイグラウンドの Design Doc](../../../../apps/playground/DesignDoc.md) にある。  
方式と、許可・確認の形は次の ADR で決めている。

- ADR: [ai-operations-with-webmcp](../../../adr/ai-operations-with-webmcp.md)
- ADR: [ai-operations-permission](../../../adr/ai-operations-permission.md)

## Scope

対象は次のとおり。

- 23 個の操作の名前、入力、結果の形式
- 許可スイッチの位置と文言、状態の保存
- 確認画面の構成と、確認を待つ間の動作
- 操作記録の欄の位置と、1 行に表示する内容
- `localStorage` のキーと値、期限の扱い
- 登録、許可、確認、記録の処理の流れと、コードの配置先
- ツールページの、スイッチと操作記録の欄の位置、タイトル、ディレクトリ名

対象外は次のとおり。

- 操作が呼ぶツール内の処理。ツールごとの Design Doc にある。
- ツールページのヘッダと、ペインの並べ方。ツールごとの Design Doc にある。この文書は、スイッチと操作記録の欄を置く位置だけを決める。
- `Switch` と `Checkbox` の見た目とキーボード操作。[packages/ui/DESIGN.md](../../../../packages/ui/DESIGN.md) にある。
- 図とスライドを保存するデータの形式。キャンバスの Design Doc にある。
- アプリ側からモデルを呼び出す共通の層（LLM Proxy 経由と直接の連携、プロバイダーを切り替えるインターフェース、特定の配信事業者の機能に依存しない、React に依存しない）。`packages/llm-client/`（`@fukuemon/llm-client`）で扱う。

## Structure and Flow

この機能は全体が未実装である。

### 操作を公開するページ

操作を公開するツールは、Node の実行環境、SQL だけを動かすツール、Go を動かすツール、スライドエディタ、Excalidraw ツール、draw.io ツールの 6 つである。  
この文書では、6 つを `node`、`sql`、`go`、`slides`、`excalidraw`、`drawio` と呼ぶ。

- 操作を登録するのは、トップレベルで開いたページだけである。
  - ADR: [ai-operations-permission](../../../adr/ai-operations-permission.md)
  - 埋め込みかどうかは、`shared/ai-operations/` の React の外のモジュールが `window.self !== window.top` で判定する。判定はこの 1 か所に置く。
  - 埋め込みのときは、保存してあるスイッチの状態を読まず、スクリプトの読み込みと登録を行わない。ページはヘッダを表示しないため、スイッチも表示されない。
  - 記事に埋め込む iframe には `allow="tools"` を付けない。
- Node の実行環境が DB を使うプロジェクトで持つ DB には、SQL の操作を公開しない。エージェントは `node_write_file` と `node_run_command` で `pg` を使うコードを書いて実行する。

### ディレクトリ

モデルの呼び出しの層と、外部のエージェントに操作を公開する層を分ける。  
モデルの呼び出しの層は `packages/llm-client/`（`@fukuemon/llm-client`）に置く。  
操作を公開する共通の仕組みは、当面 `apps/playground/src/shared/ai-operations/` に置く。  
操作定義はツールのディレクトリに、ツールごとに 1 つのファイルで置く。  
許可画面（スイッチと確認画面）と操作記録の欄も `apps/playground/src/shared/ai-operations/` に一緒に置き、役割ごとにファイルを分ける。  
`shared/` の例外の理由は [配置規則と URL 規約](../../../../context/codebase/placement.md#appsplayground) にある。

| 配置先                                               | 責務                                                                                                                                                                                                                                    |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/llm-client/`（`@fukuemon/llm-client`）     | アプリ側からモデルを呼び出す共通の層。LLM Proxy 経由と直接の連携の両対応、プロバイダーを切り替えるインターフェースを持ち、特定の配信事業者の機能にも React にも依存しない                                                               |
| `apps/playground/src/shared/ai-operations/`          | 外部のエージェントへ操作を公開する共通の仕組み。スイッチの状態と `localStorage`、polyfill と relay のスクリプトの読み込み、登録と解除、入力の検証、ファイルの 4 操作の schema・相対パス検証・上限、確認の順番と時間の上限、記録の store |
| `apps/playground/src/shared/ai-operations/` の React | スイッチ、確認画面、操作記録の欄のコンポーネント（役割ごとにファイルを分けて配置する）                                                                                                                                                  |
| `apps/playground/src/features/<ツール>/`             | そのツールの操作定義（名前、説明、入力の schema、注釈、確認前の検証、確認に出す内容、`execute`）                                                                                                                                        |
| `@fukuemon/ui`                                       | `Switch`、`Checkbox`、`Dialog`、`Disclosure`、`StatusBadge`、`Notice`、`Button`                                                                                                                                                         |

- ツールのディレクトリが `shared/ai-operations/` を import する。`shared/ai-operations/` はツールのディレクトリを import しない。
- `shared/ai-operations/` は、実行環境の package と `infrastructure/persistence/`、`infrastructure/project/` を import しない。
- ツールのディレクトリの React の外のモジュールが、モジュールの初期化で操作定義の一覧とツール名を `shared/ai-operations/` に渡す。React コンポーネントは渡さない。
  - Node の実行環境では、起動の Promise を持つ `src/features/ide/session/` のモジュールが渡す。
  - SQL だけを動かすツールでは、入力欄の SQL を持つ `src/features/sql-client/` のモジュールが渡す。
  - Go を動かすツールでは、ファイルを持つ `src/features/go-workspace/` のモジュールが渡す。
  - `shared/ai-operations/` は、定義を受け取ったときに保存してあるスイッチの状態を読み、オンなら登録する。
- `shared/sql/` は `src/features/sql-client/` を import しない。SQL を実行する関数と、実行中かどうかの値を props で受ける。
- `@fukuemon/sql-runtime` の Web Worker で動かす実装は、実行を止める手段を持つ。止めるときは Web Worker を作り直す。
  - 止める手段は Web Worker の実装を作る関数が返す値にだけ持たせ、`SqlDatabase` の型には追加しない。`SqlDatabase` の型は `node-runtime/` の標準入出力の実装と共有しており、その実装は止める手段を使わないため。
- 操作定義のファイルは、状態を持つモジュールを import しない。2 つのファイルが互いを import しないようにするため。
  - 操作定義のファイルは、定義の一覧を返す関数を export する。この関数は、現在の状態を読む関数と、SQL や Go を実行する関数を引数で受け取る。
  - 状態を持つモジュールが定義の一覧を返す関数を呼び、返った一覧を `shared/ai-operations/` に渡す。
- 操作定義の `check` と `execute` は、呼ばれるたびに React の外の値からツールの現在の状態を読む。Context から読まない。
  - Node の実行環境では、起動の Promise を持つモジュールから現在の `NodeRuntime` のインスタンスを読む。実行環境を起動し直した後も新しいインスタンスを使うため。
  - SQL だけを動かすツールでは、入力欄の SQL を持つ `src/features/sql-client/` のモジュールから現在の SQL を読み、同じモジュールの SQL を実行する関数を呼ぶ。
  - Go を動かすツールでは、ファイルを持つ `src/features/go-workspace/` のモジュールから現在のファイルを読む。
- polyfill（`@mcp-b/global`）と、relay に接続するスクリプト（`@mcp-b/webmcp-local-relay` が配るもの）は、`apps/playground` の依存に範囲ではなく 1 つのバージョンで書く。読み込むのは `shared/ai-operations/` だけである。
  - 2 つはツールページのスクリプトと別のファイルにして `play.fukuemon.dev` から配信し、スイッチがオンのときにだけ読み込む。

操作定義は次の型で書く。

```ts
type OperationDefinition<Input> = {
  name: string;
  description: string;
  inputSchema: JsonSchema;
  annotations?: {
    readOnlyHint?: boolean;
    untrustedContentHint?: boolean;
    consequentialHint?: boolean;
  };
  check?: (input: Input) => Promise<OperationFailure | null>;
  confirmation?: (input: Input) => ConfirmationContent;
  execute: (input: Input) => Promise<OperationResult>;
};

type ConfirmationContent = {
  title: string;
  summary: string;
  actionLabel: string;
  detail?: string;
};

type OperationFailure = {
  ok: false;
  error: { code: ErrorCode; message: string };
} & Record<string, unknown>;

type OperationResult = ({ ok: true } & Record<string, unknown>) | OperationFailure;

type ErrorCode =
  | "invalid_input"
  | "not_found"
  | "too_large"
  | "not_ready"
  | "declined"
  | "timeout"
  | "failed";
```

- `check` は schema で表せない検証（パスの範囲、XML として読めるか、対象があるか、ツールが使えるか）を行う。確認画面より前に呼ぶ。利用者が確定ボタンを押した後に、入力の誤りで失敗することを減らすため。
- ページは `confirmation` を持つ操作にだけ確認画面を表示する。
- 説明文（`description`）は日本語で書く。

### 操作の一覧

操作の名前はツール名を接頭辞にする。  
relay を通すと、開いている全てのタブの操作が MCP クライアントの 1 つの一覧に並ぶ。  
名前だけでどのツールの操作かを読み取れるようにするため。

| ツール       | 名前                        | 行うこと                                 | 注釈                           |
| ------------ | --------------------------- | ---------------------------------------- | ------------------------------ |
| `slides`     | `slides_read`               | Markdown の全文、テーマ、枚数を返す      | 読み取りだけ、信頼できない内容 |
| `slides`     | `slides_write`              | Markdown の全文を置き換える              | 無い                           |
| `slides`     | `slides_set_theme`          | テーマを変更する                         | 無い                           |
| `excalidraw` | `excalidraw_read`           | 要素の一覧を返す                         | 読み取りだけ、信頼できない内容 |
| `excalidraw` | `excalidraw_add_elements`   | 図形、文字、図形をつなぐ矢印を追加する   | 無い                           |
| `excalidraw` | `excalidraw_update_element` | 指定した要素の位置、大きさ、色を変更する | 無い                           |
| `excalidraw` | `excalidraw_clear`          | 全ての要素を削除する                     | 重大な操作                     |
| `drawio`     | `drawio_read`               | 図の XML を返す                          | 読み取りだけ、信頼できない内容 |
| `drawio`     | `drawio_add_cells`          | 図に `mxCell` を追加する                 | 無い                           |
| `drawio`     | `drawio_write`              | 図の全体を、渡した XML に置き換える      | 重大な操作                     |
| `node`       | `node_list_files`           | ファイルの一覧を返す                     | 読み取りだけ                   |
| `node`       | `node_read_file`            | ファイルの中身を返す                     | 読み取りだけ、信頼できない内容 |
| `node`       | `node_write_file`           | ファイルを書く                           | 無い                           |
| `node`       | `node_delete_file`          | ファイルを削除する                       | 重大な操作                     |
| `node`       | `node_run_command`          | コマンドを実行し、終了コードと出力を返す | 重大な操作、信頼できない内容   |
| `sql`        | `sql_read_query`            | 入力欄の SQL を返す                      | 読み取りだけ、信頼できない内容 |
| `sql`        | `sql_run_query`             | 渡した SQL を実行し、結果を返す          | 重大な操作、信頼できない内容   |
| `go`         | `go_list_files`             | ファイルの一覧を返す                     | 読み取りだけ                   |
| `go`         | `go_read_file`              | ファイルの中身を返す                     | 読み取りだけ、信頼できない内容 |
| `go`         | `go_write_file`             | ファイルを書く                           | 無い                           |
| `go`         | `go_delete_file`            | ファイルを削除する                       | 重大な操作                     |
| `go`         | `go_run`                    | ファイルを実行し、終了コードと出力を返す | 重大な操作、信頼できない内容   |
| `go`         | `go_test`                   | テストを実行し、終了コードと出力を返す   | 重大な操作、信頼できない内容   |

- 名前は英小文字、数字、`_` だけで書く。
  - polyfill（`@mcp-b/global` 6.2.0）は、`[A-Za-z0-9_.-]` の 1〜128 文字でない名前の登録を拒否する。
  - relay（`@mcp-b/webmcp-local-relay` 6.2.0）は、名前を `[a-zA-Z0-9_]` に直して MCP クライアントに見せる。
- 表の注釈の列では、「読み取りだけ」が `readOnlyHint`、「信頼できない内容」が `untrustedContentHint`、「重大な操作」が `consequentialHint` を指す。
- ページが確認を出す操作は [ai-operations-permission](../../../adr/ai-operations-permission.md) にある。

### 結果の形

操作は、成功でも失敗でも JSON の文字列を返す。  
例外を投げない。

- 成功: `{"ok":true, ...}`。`ok` のほかの項目は操作ごとに決まる。
- 失敗: `{"ok":false,"error":{"code":"<種類>","message":"<理由の文>"}}`。

`code` は次のとおり。

| `code`          | 返すとき                                                                                                           |
| --------------- | ------------------------------------------------------------------------------------------------------------------ |
| `invalid_input` | 入力が schema に合わない。パスが作業ディレクトリの外を指す。XML を読めない。識別子が重複する                       |
| `not_found`     | 指したファイルか要素が無い                                                                                         |
| `too_large`     | 入力か、読むファイルが上限を超える                                                                                 |
| `not_ready`     | 実行環境が起動していない。ツールの読み込みが終わっていない。開いている図かスライドが無い。SQL か Go の実行中である |
| `declined`      | 利用者が確認画面で断った。確認を待つ時間の上限を過ぎた。確認を待つ間にスイッチがオフになった                       |
| `timeout`       | コマンド、SQL、Go の実行が時間の上限までに終わらなかった                                                           |
| `failed`        | そのほかの失敗。SQL の失敗を含む。`check` と `execute` が投げた例外は `shared/ai-operations/` が受けてこの値にする |

### 入力と結果

入力の schema は、操作定義の `inputSchema` に 1 つだけ書く。  
`shared/ai-operations/` が `inputSchema` で入力を検証してから `check` と `execute` を呼ぶ。  
ブラウザの `executeTool` が、schema に合わない値をそのまま渡すため。

入力は次の型に該当する schema にする。  
`?` の付いた項目は省略できる。  
どの入力も、型に無い項目を受け付けない（`additionalProperties` が `false`）。  
型に無い項目があるときは `invalid_input` を返す。  
エージェントが、使われない項目を渡したことに気づけるようにするため。

```ts
type Inputs = {
  slides_read: {};
  slides_write: { markdown: string };
  slides_set_theme: { theme: string };

  excalidraw_read: {};
  excalidraw_add_elements: { elements: NewElement[] };
  excalidraw_update_element: {
    id: string;
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    strokeColor?: string;
    backgroundColor?: string;
  };
  excalidraw_clear: {};

  drawio_read: {};
  drawio_add_cells: { cells: string };
  drawio_write: { xml: string };

  node_list_files: { path?: string };
  node_read_file: { path: string };
  node_write_file: { path: string; contents: string };
  node_delete_file: { path: string };
  node_run_command: { command: string; args?: string[]; timeoutMs?: number };

  sql_read_query: {};
  sql_run_query: { sql: string; timeoutMs?: number };

  go_list_files: { path?: string };
  go_read_file: { path: string };
  go_write_file: { path: string; contents: string };
  go_delete_file: { path: string };
  go_run: { timeoutMs?: number };
  go_test: { timeoutMs?: number };
};

type NewElement = {
  type: "rectangle" | "ellipse" | "diamond" | "text" | "arrow";
  x: number;
  y: number;
  id?: string;
  width?: number;
  height?: number;
  text?: string;
  from?: string;
  to?: string;
};
```

成功時の結果は、`ok` のほかに次の項目を持つ。

| 名前                        | 結果の項目                                        |
| --------------------------- | ------------------------------------------------- |
| `slides_read`               | `document`、`markdown`、`theme`、`slideCount`     |
| `slides_write`              | `slideCount`                                      |
| `slides_set_theme`          | `theme`                                           |
| `excalidraw_read`           | `document`、`elements`                            |
| `excalidraw_add_elements`   | `ids`（追加した要素の識別子の配列）               |
| `excalidraw_update_element` | `id`                                              |
| `excalidraw_clear`          | `count`（削除した要素の数）                       |
| `drawio_read`               | `document`、`xml`                                 |
| `drawio_add_cells`          | `count`（追加した `mxCell` の数）                 |
| `drawio_write`              | 無い                                              |
| `node_list_files`           | `entries`（`{ path, kind }` の配列）、`truncated` |
| `node_read_file`            | `path`、`contents`                                |
| `node_write_file`           | `path`                                            |
| `node_delete_file`          | `path`                                            |
| `node_run_command`          | `exitCode`、`output`、`truncated`                 |
| `sql_read_query`            | `sql`                                             |
| `sql_run_query`             | `results`（文ごとの結果の配列）、`ms`             |
| `go_list_files`             | `entries`（`{ path, kind }` の配列）、`truncated` |
| `go_read_file`              | `path`、`contents`                                |
| `go_write_file`             | `path`                                            |
| `go_delete_file`            | `path`                                            |
| `go_run`                    | `exitCode`、`output`、`truncated`                 |
| `go_test`                   | `exitCode`、`output`、`truncated`                 |

- `document` は、ページで開いている図かスライドの識別子と名前である（`{ id: string, name: string }`）。
- `slides_set_theme` の `theme` に渡せる値は、スライドエディタが持つテーマ名の一覧から `enum` として作る。この文書と操作定義にテーマ名は書かない。
- `excalidraw_read` の `elements` の要素は、`id`、`type`、`x`、`y`、`width`、`height`、`text`、`strokeColor`、`backgroundColor` を持つ。矢印は、つないだ図形の識別子の `from` と `to` も持つ。
- `excalidraw_add_elements` は次のとおり動作する。
  - `elements` は 1 回に 200 個までである。超えるときは `too_large` を返す。
  - 矢印は、`from` と `to` に図形の識別子を渡すと図形をつなぐ。同じ呼び出しで追加する図形の `id` も指せる。
  - `id` が現在の図の要素か、同じ呼び出しのほかの要素と重複するときは `invalid_input` を返す。`from` と `to` が指す図形が無いときは `not_found` を返す。
- `excalidraw_update_element` は、`id` の要素が無いときに `not_found` を返す。
- `strokeColor` と `backgroundColor` は `#` と 6 桁の 16 進の文字列である。`backgroundColor` は `transparent` も受け付ける。
- `drawio_add_cells` は、現在の図にある `id` と同じ `id` の `mxCell` を渡されたときに `invalid_input` を返す。
- `entries` の `kind` は `file` か `directory` である。
- `sql_run_query` の `results` の要素は、`SqlResult` と同じ `fields`、`rows`、`affectedRows`、`totalRows`、`truncated` を持つ。`ms` は実行にかかった時間である。
- `markdown`、`xml`、`cells`、`contents`、`sql_run_query` の `sql` は UTF-8 で 1 MB までである。超えるときは `too_large` を返す。
- 読み取りの結果のうち、大きさの上限を持つのは、ファイルの中身（`contents`）、ファイルの一覧（`entries`）、コマンドと Go の実行の `output`、SQL の結果の `rows` だけである。

### 操作の対象の図とスライド

`slides`、`excalidraw`、`drawio` の操作は、ページで開いている図かスライドだけを対象にする。  
利用者が画面で見ているものと、エージェントが変更するものを同じにするため。

- 操作の入力に、図とスライドの識別子を持たせない。保存してある図とスライドの一覧を返す操作と、開く操作は持たない。
- 開いている図かスライドが無いときは `not_ready` を返す。
- 同じツールを 2 つのタブで開くと、relay は操作名の後ろにタブ ID の短い文字列を付けて両方を MCP クライアントに見せる。エージェントは次でタブを見分ける。
  - 読み取りの結果の `document`。
  - relay が操作の説明の先頭に付けるページタイトル。

### 実行環境の操作

`node` の操作は `NodeRuntime` を使う。

| 名前               | 使うもの                         |
| ------------------ | -------------------------------- |
| `node_list_files`  | `files.tree` の store の現在の値 |
| `node_read_file`   | `files.read`                     |
| `node_write_file`  | `files.write`                    |
| `node_delete_file` | `files.remove`                   |
| `node_run_command` | `processes.start`                |

- 実行環境が起動していないときと起動に失敗したときは、どの操作も `not_ready` を返す。
- パスは作業ディレクトリからの相対パスだけを受け付ける。`..` で外へ出るパスと絶対パスは `invalid_input` を返す。
  - ファイル操作が届く範囲を、ファイルツリーと保存対象にそろえるため。
  - セキュリティの境界にはならない。`node_run_command` は確認なしで作業ディレクトリの外のファイルを読み書きできる。
- `node_list_files` は `path` 配下の全ての階層を返す。`path` を省略すると作業ディレクトリの全体を返す。保存しないファイルの規則の `exclude` に該当するパスは返さない。1,000 件までにし、切り詰めたときは `truncated` を `true` にする。
- `node_read_file` は、1 MB を超えるファイルに `too_large` を、テキストとして読めないファイルに `invalid_input` を、無いファイルに `not_found` を返す。大きさとテキストの規則は、保存しないファイルの規則と同じである。
- `node_write_file` は、ファイルがあれば上書きし、親ディレクトリが無ければ作成する。上書きの前に確認を出さない。
- `node_delete_file` はファイルだけを削除する。ディレクトリを指したときは `invalid_input` を、無いパスを指したときは `not_found` を返す。
- `node_run_command` は次のとおり動作する。
  - `command` と `args` をそのまま `processes.start` に渡す。コマンドの文字列を引数に分ける処理は持たない。
  - プロセス名（`start` の `name`）は `ai: <command>` にする。プロセスは端末ペインにほかのプロセスと同じように表示される。
  - `timeoutMs` は 1,000 から 120,000 までの整数で、デフォルトは 30,000 である。上限までに終わらないときはプロセスを終了させ、`timeout` を返す。このときの結果は `error` のほかに、それまでの `output` と `truncated` を持つ。
  - MCP SDK（`@modelcontextprotocol/sdk` 1.32.2）は、リクエストを待つ時間のデフォルトが 60 秒である。relay を通して呼ぶエージェントは、60 秒を超える `timeoutMs` を渡すと、結果を受け取る前に待つのをやめることがある。説明文にこのことを書く。
  - コマンドが 0 でない終了コードで終了したときは `ok` を `true` にし、`exitCode` にその値を入れる。
  - `output` は、端末の制御文字を除いた出力の、末尾 100,000 文字である。切り詰めたときは `truncated` を `true` にする。

### SQL だけを動かすツールの操作

`sql` の操作は、SQL だけを動かすツールの入力欄の SQL と `SqlDatabase` を使う。  
どちらの操作も入力欄の SQL を書き換えない。  
利用者が書いて保存した SQL がエージェントの操作で消えないようにするため。

- プロジェクトと保存した SQL のどちらかを読み終えていないときは、`sql_read_query` と `sql_run_query` は `not_ready` を返す。
- `sql_read_query` は入力欄の現在の SQL を返す。
- `sql_run_query` は、入力の `sql` を `src/features/sql-client/` のモジュールの SQL を実行する関数に渡す。SQL を実行する関数は、画面の実行ボタンが呼ぶのと同じ `SqlDatabase` の `run` を呼ぶ。
  - 確認を出さない。`DROP` と `DELETE` を含む SQL も確認なしで実行する。DB は訪問者のブラウザの中だけにあり、SQL ペインの操作で初期状態に戻せるため。
  - DB を保存する形と、時間の上限の後に DB を開き直す形は [shared-pglite](../../../adr/shared-pglite.md) が決めた設計である。現在の実装は、`sql` のプロジェクトの DB を保存しない。
  - 結果は操作記録の欄にだけ表示する。SQL 画面の結果の表は変えない。利用者が見ている結果が利用者の操作なしに変わらないようにするため。
  - PGlite を読み込んでいないときは、読み込んでから実行する。失敗を返すと、利用者が先に実行ボタンを押すことになるため。読み込み時間は `timeoutMs` に含めない。読み込めないときは `failed` を返す。読み込みの間に来た呼び出しにも、実行中に来た呼び出しと同じく `not_ready` を返す。
  - 複数の文を渡したときは、`results` に文ごとの結果を入れる。
  - `rows` はエージェントのコンテキストを使い切らないよう、文ごとに先頭の 200 行までにする。`totalRows` に全体の行数を入れ、切り詰めたときは `truncated` を `true` にする。200 行に切り詰める処理は `src/features/sql-client/` の操作定義で扱う。
  - SQL が失敗したときは `failed` を返す。このときの結果は `error` のほかに、Postgres のエラーコードの `sqlState` とエラー位置の `position` を持つ。2 つは `error` の外に置く。どちらも `SqlResponse` の `error` に無いときは持たない。例は `{"ok":false,"error":{"code":"failed","message":"…"},"sqlState":"42P01","position":15}` である。
  - 複数の文のうち 1 つが失敗したときは、全ての文の変更を取り消す。
  - `timeoutMs` は 1,000 から 120,000 までの整数で、デフォルトは 30,000 である。上限までに終わらないときは Web Worker を作り直して `timeout` を返す。作り直した Web Worker は IndexedDB の DB を開き直す。SQL 画面は、AI からの操作で Web Worker を作り直したことを表示する。操作の説明文に、時間の上限を過ぎると Web Worker を作り直すことを書く。60 秒を超える値の扱いは `node_run_command` と同じである。
  - 実行中にもう 1 つの `sql_run_query` が呼ばれたときは、後の呼び出しに `not_ready` を返す。利用者がボタンで実行している間も同じである。エージェントの操作で実行している間は、画面の実行ボタンを実行中の表示にする。
- テーブルとカラムの一覧を返す操作は持たない。エージェントは `sql_run_query` で `information_schema` を読む。

### Go を動かすツールの操作

`go` の操作は、Go を動かすツールのファイルと `GoRunner` を使う。  
ファイルの 4 つの操作の入力と結果は、`node` の同じ名前の操作と同じである。  
ファイルの 4 つの操作の入力の schema、相対パスの検証、書くときの `contents` の 1 MB の上限は `shared/ai-operations/` に置く。  
`src/features/ide/` と `src/features/go-workspace/` の操作定義がこれを使う。  
読むときの、大きさの判定と、テキストとして読めるかの判定、パスが無いことの判定、ディレクトリかどうかの判定は、ツール側（`NodeRuntime` と `src/features/go-workspace/`）に置く。

- `go_list_files`、`go_read_file`、`go_write_file`、`go_delete_file` は、`src/features/go-workspace/` の React の外のモジュールが持つファイルを読み書きする。エディタの表示と IndexedDB への保存は、利用者が書き換えたときと同じように更新される。
- パスは相対パスだけを受け付ける。`..` で外へ出るパスと絶対パスは `invalid_input` を返す。ファイルは UTF-8 で 1 MB までのテキストである。保存しないファイルの規則の `exclude` は使わない。
- Go を動かすツールは、ファイルをディレクトリに分けて持つ。ディレクトリを含むパスは `node` の操作と同じに扱う。
  - `go_list_files` は `path` 配下の全ての階層を返す。1,000 件までにし、切り詰めたときは `truncated` を `true` にする。
  - `go_write_file` は親ディレクトリが無ければ作成する。
  - `go_delete_file` はファイルだけを削除する。ディレクトリを指したときは `invalid_input` を、無いパスを指したときは `not_found` を返す。
  - `src/features/go-workspace/` のモジュールは空のディレクトリも保存する。`go_list_files` は空のディレクトリも `entries` に入れる。
- プロジェクトと保存したファイルのどちらかを読み終えていないときは、`go_` で始まるどの操作も `not_ready` を返す。
- `go_write_file` は、ファイルがあれば上書きし、無ければ作成する。上書きの前に確認を出さない。
- `go_delete_file` は確認を出す。
- `go_run` は `src/features/go-workspace/` のモジュールが持つ現在のファイルを実行する。`go_test` は同じファイルのテストを実行する。画面の実行ボタンとテストボタンと同じ関数を呼ぶ。
  - `go_run` はルートディレクトリ直下にある `main` の package を実行する。`go_test` は全ての package のテストを実行する。
  - 入力でコードを受け取らない。エージェントは先に `go_write_file` で書く。
  - Yaegi の WASM を読み込んでいないときは、読み込んでから実行する。読み込み時間は `timeoutMs` に含めない。読み込めないときは `failed` を返す。読み込みの間に来た呼び出しにも、実行中に来た呼び出しと同じく `not_ready` を返す。
  - 実行を始めたときのファイルのコピーを実行する。実行中に `go_write_file` と `go_delete_file` が呼ばれても、実行しているコードは変わらない。
  - 出力は出力ペインにも表示する。利用者がボタンを押したときと同じ表示にする。
  - `timeoutMs` は 1,000 から 120,000 までの整数で、デフォルトは 30,000 である。上限までに終わらないときは `GoRunner` の実行を止める手段で止めて `timeout` を返す。このときの結果は `error` のほかに、それまでの `output` と `truncated` を持つ。60 秒を超える値の扱いは `node_run_command` と同じである。
  - コンパイルエラーとテストの失敗は `ok` を `true` にし、`exitCode` を 1 にして `output` にエラーを入れる。コードが `os.Exit` を呼んだときは渡した値を `exitCode` にする。panic で終わったときは `exitCode` を 2 にする。`go_test` は出力（`=== RUN`、`--- PASS`、`--- FAIL`）をそのまま返し、テストごとの結果に分けない。
  - `output` は末尾の 100,000 文字である。切り詰めたときは `truncated` を `true` にする。切り詰める処理は `src/features/go-workspace/` の操作定義で扱う。
  - 実行中にもう 1 つの `go_run` か `go_test` が呼ばれたときは、後の呼び出しに `not_ready` を返す。利用者がボタンで実行している間も同じである。エージェントの操作で実行している間は、画面の実行ボタンとテストボタンを実行中の表示にする。
- `go_run` と `go_test` は確認を出さない。
  - ADR: [ai-operations-without-confirmation](../../../adr/ai-operations-without-confirmation.md)
- 確認を出さない前提は、`GoRunner` が Yaegi に渡す symbol を絞り、Yaegi で動かすコードがページの `localStorage` と IndexedDB を読み書きできないことである。
  - Yaegi に渡す symbol を `stdlib.Symbols` だけにすると、Yaegi で動かすコードは `syscall/js`、`syscall`、`unsafe` を import できない。
  - `GoRunner` は Yaegi を Web Worker の中で動かす。
  - Yaegi で動かすコードは `net/http` を import できる。リクエストの扱いは [go-sandbox-origin](../../../adr/go-sandbox-origin.md) が決めている。

### 許可のスイッチ

スイッチはツールページのヘッダの右端に置く。

- コンポーネントは `@fukuemon/ui` の `Switch` を使う。ラベルは「AI からの操作」である。
- スイッチのほかに、オンかオフかを示す文言を画面に追加しない。操作記録の欄は [ai-operations-permission](../../../adr/ai-operations-permission.md) が決めた欄で、状態を示す文言に該当しない。
- デフォルトはオフである。
- オンにすると、polyfill と、relay に接続するスクリプトを読み込み、操作を登録し、操作記録の欄を表示する。
- オフに戻すと、登録を解除し、表示中の確認画面を閉じ、操作記録の欄を隠す。
  - 確認を待っている呼び出しと、順番を待っている呼び出しには `declined` を返す。
  - 実行が始まっている操作は止めない。結果は記録の store に追加する。
  - Node の実行環境で「AI からの操作」のタブを選んでいたときは、端末のタブを表示する。選択状態は書き換えず、描画のときに選択が「AI からの操作」でスイッチがオフなら端末のタブを表示する。期限と、ほかのタブの操作でオフになったときも同じように動作する。
- スクリプトを読み込めないときと登録が拒否されたときは、スイッチをオフに戻し、`Notice`（`danger`、`isAlert`）をスイッチの下に表示する。タイトルは「AI からの操作を始められません」、本文は理由である。保存してあったオンの状態でページを開いたときに失敗したときも同じである。

### 登録から実行まで

次の図は、利用者がスイッチをオンにしてから、エージェントが呼んだ操作の結果が返るまでの流れを示す。

```mermaid
sequenceDiagram
  participant U as 利用者
  participant P as ツールのページ
  participant A as ai-operations
  participant M as document.modelContext
  participant G as AI のエージェント

  U->>P: スイッチをオンにする
  P->>A: 操作の定義の一覧を渡して、有効にする
  A->>A: localStorage に期限を書く
  A->>A: polyfill と relay のスクリプトを読み込む
  loop 操作ごと
    A->>M: registerTool（AbortSignal を渡す）
  end
  G->>M: 操作を呼ぶ
  M->>A: 入力
  A->>A: スイッチの期限を見る
  A->>A: inputSchema で検証する
  A->>P: 操作の定義の check を呼ぶ
  P-->>A: 失敗、または無し
  alt schema に合わない、または check が失敗を返した
    A-->>G: 失敗の JSON の文字列
  else 通った
    opt 確認を出す操作で、「このページでは今後尋ねない」を選んでいない
      A->>U: 確認の画面を出す
      U-->>A: 確定のボタンか、「やめる」を押す
    end
    alt 利用者が断った、または待つ時間の上限を過ぎた
      A-->>G: declined
    else
      A->>P: 操作の定義の execute を呼ぶ
      P-->>A: 結果
      A-->>G: 結果の JSON の文字列
    end
  end
  A->>A: 記録の store に 1 件足す
```

- 登録の解除は `registerTool` に渡した `AbortSignal` で行う。
- スイッチのオンを保存してあるページでは、ツールのモジュールが定義を渡したときに同じ流れで登録する。
- 呼び出しが届いたときにスイッチの期限を過ぎていれば、スイッチをオフにし、`declined` を返す。バックグラウンドのタブではタイマーが遅れることがあるため。
- 記録の store に 1 件追加するのは、結果が決まったときである。失敗と `declined` で終わった呼び出しも追加する。実行中の呼び出しと確認を待っている呼び出しは、欄に表示しない。
- React コンポーネントは、Effect の中でスクリプトの読み込みと登録を行わない。`shared/ai-operations/` の React の外のモジュールが進め、コンポーネントは状態を `useSyncExternalStore` で読む。
- polyfill はブラウザが `document.modelContext` を持つときも読み込む。
  - ADR: [ai-operations-with-webmcp](../../../adr/ai-operations-with-webmcp.md)

### 確認の画面

確認を出す 5 つの操作は、利用者が確定ボタンを押してから実行する。  
確認画面は `@fukuemon/ui` の `Dialog` で構成する。  
`ConfirmDialog` はチェックボックスを置けないため使わない。  
題、本文、ボタンの文、フォーカスは `ConfirmDialog` の規則にそろえる。

- 題（`title`）と確定ボタンの文（`actionLabel`）は、操作ごとに次のとおりにする。

  | 名前               | 題                                   | 確定のボタン |
  | ------------------ | ------------------------------------ | ------------ |
  | `slides_write`     | スライド「<名前>」の全文を置き換える | 置き換える   |
  | `excalidraw_clear` | 図「<名前>」の全ての要素を削除する   | 削除する     |
  | `drawio_write`     | 図「<名前>」の全体を置き換える       | 置き換える   |
  | `node_delete_file` | ファイル「<パス>」を削除する         | 削除する     |
  | `go_delete_file`   | ファイル「<パス>」を削除する         | 削除する     |

- 本文に、AI エージェントが呼んだ操作であること、操作の名前、何が起きるかの文（`summary`）を書く。`excalidraw_clear` の `summary` は削除する要素の数を含む。
- 本文に、元に戻せないことを書く。「元に戻す」でエージェントの操作を戻せるツールでは、本文を、「元に戻す」で戻せるという文に替える。
- 渡された内容の全文（`detail`。`slides_write` の `markdown` と `drawio_write` の `xml`）は、`Disclosure` を開くと読める。
- 本文の下に `Checkbox` の「このページでは今後尋ねない」を置く。デフォルトはチェックなしである。
- ボタンは「やめる」（`secondary`）と確定ボタン（`danger`）の 2 つである。開いたときのフォーカスは「やめる」に当てる。
- 確定ボタンを押すと、実行が終わるまで確定ボタンを読み込み中にし、「やめる」、Esc キー、背景のクリックで閉じない。実行が終わると閉じる。
- 「このページでは今後尋ねない」をチェックして確定ボタンを押すと、そのツールではその後の操作を確認を出さずに実行する。「やめる」を押したときはチェックを保存しない。

確認を待つ間は次のとおり動作する。

- 「やめる」、Esc キー、背景のクリックは `declined` を返す。
- 確認画面が表示されている間に、確認を出す操作がもう 1 つ呼ばれたときは、届いた順に 1 つずつ確認を出す。確認を出さない操作は待たせずに実行する。
- 呼び出しが届いてから 50 秒で `declined` を返す。確認が出ていれば閉じる。順番を待っている間に 50 秒が過ぎた呼び出しは、確認を出さずに `declined` を返す。
  - エージェントが待つのをやめた後に、利用者が確定ボタンを押して操作が実行され、その結果を受け取るエージェントがいない、ということを防ぐため。
  - 50 秒は、MCP SDK がリクエストを待つ時間のデフォルトの 60 秒より短くした値である。
- 確認画面は、ページがバックグラウンドのタブにあるときも開く。

### 操作の記録の欄

操作記録の欄は、スイッチがオンの間だけ表示する。

- Node の実行環境では、下のペインのタブ（端末、コンソール、HTTP の一覧と同じ並び）に「AI からの操作」タブを追加する。
- SQL だけを動かすツール、Go を動かすツール、スライドエディタ、Excalidraw ツール、draw.io ツールでは、ページの下端に開閉できる欄を置く。閉じている間は、タイトルの「AI からの操作」と最後の 1 行だけを表示する。
- 欄の先頭に `Disclosure` の「AI のエージェントのつなぎ方」を置く。relay を起動するときに渡す `--widget-origin <ページの origin>` を書く。本番では `https://play.fukuemon.dev` になる。

1 行は 1 回の呼び出しである。

- 1 行に、時刻（時、分、秒）、操作の名前、引数の要約、結果の `StatusBadge`、結果の要約を表示する。
  - 要約は先頭の 80 文字である。
  - `StatusBadge` は成功（`success`）、失敗（`danger`）、中止（`neutral`）の 3 つで、文字でも状態を表示する。`ok` が `true` の結果は成功、`declined` は中止、ほかの `code` は失敗である。
- 行を開くと引数と結果の全文を読める。それぞれ 10,000 文字までを表示する。
- 新しい行は下に追加する。
- 引数と結果は文字として表示し、HTML として描画しない。JSON の文字列の中の Markdown と XML は、エスケープを解除して表示する。
- 欄は `role="log"` を持つ。

記録は、`shared/ai-operations/` の store がメモリにだけ持つ。

- 200 件までを持ち、超えた古い記録を削除する。
- `localStorage` と IndexedDB に書かない。引数と結果がファイルの中身を含むため。
- ページを再読み込みすると消える。スイッチをオフにしてもページを開いている間は残り、オンに戻すと表示される。

### スイッチと確認の状態の保存

スイッチのオンと「このページでは今後尋ねない」の状態は、ツールごとに `localStorage` の 1 つのキーに保存する。

- キー: `fd-ai-operations:<ツール>`。`<ツール>` は `node`、`sql`、`go`、`slides`、`excalidraw`、`drawio` のどれかである。
- 値: 次の形式の JSON。

```ts
type StoredPermission = {
  v: 1;
  enabledUntil: number;
  skipConfirmUntil: number | null;
};
```

- `enabledUntil` はスイッチをオンにした時刻の 7 日後である。`skipConfirmUntil` は「このページでは今後尋ねない」を選んだ時刻の 7 日後である。どちらもエポックからのミリ秒で持つ。
- ページを開いても期限を延ばさない。
- キーが無いとき、値を JSON として読めないとき、値が型に合わないとき、`enabledUntil` を過ぎているときは、スイッチをオフとして扱い、キーを削除する。
- `skipConfirmUntil` を過ぎているときは確認を出す状態に戻す。
- ページを開いている間に `enabledUntil` が来たときは、その時点でスイッチをオフにし、登録を解除する。
- スイッチをオフにしたときはキーを削除する。「このページでは今後尋ねない」の状態も消えるため、オンに戻すと確認を出す状態から始まる。期限でオフになったときも同じである。
  - 「このページでは今後尋ねない」の状態が続くのは、選んでから 7 日と、スイッチがオフになるまでの短い方である。
- 同じツールを複数のタブで開いているときは、`storage` イベントを受けて、ほかのタブが書いた値（スイッチと「このページでは今後尋ねない」の両方）を自分のタブにも反映する。
- `localStorage` を読み書きできないときは、スイッチはページを開いている間だけ働き、状態を保存しない。

### ツールのページの、スイッチと記録の欄の位置、タイトル、ディレクトリの名前

ツールページはこの機能のために次の位置と名前を持つ。

- ツールページはヘッダの右端にスイッチを置く場所を持つ。
- SQL だけを動かすツール、Go を動かすツール、スライドエディタ、Excalidraw ツール、draw.io ツールのページは、下端に操作記録の欄を置く場所を持つ。
- Node の実行環境のページは、下のペインのタブの並びに `shared/ai-operations/` のコンポーネントを置ける。選択状態の、下のペインのタブの値に「AI からの操作」のタブを持つ。
- ツールページは、タイトル（`<title>`）に開いているものの名前を入れる。図とスライドはその名前である。Node の実行環境、SQL だけを動かすツール、Go を動かすツールは埋め込み ID である。
- ページ URL のディレクトリは `node`、`sql`、`go`、`slides`、`excalidraw`、`drawio` である。`src/features/` の機能のディレクトリは `ide`、`sql-client`、`go-workspace`、`slides`、`excalidraw`、`drawio` である。

### 使うコンポーネント

- `@fukuemon/ui` の `Switch`: 許可スイッチ。
- `@fukuemon/ui` の `Checkbox`: 確認画面の「このページでは今後尋ねない」。
- `@fukuemon/ui` の `Dialog`、`Button`、`Disclosure`、`StatusBadge`、`Notice`: 確認画面と操作記録の欄。

## Constraints

- `fvsa/layer-dependencies` と `no-restricted-imports`: `shared/ai-operations/` から各ツールの feature への import を止める。
  - 対象は `ide`、`sql-client`、`go-workspace`、`slides`、`excalidraw`、`drawio` である。

## Open Questions

### 未実装

- AI からの操作の機能全体が未実装（[Structure and Flow](#structure-and-flow)）。
