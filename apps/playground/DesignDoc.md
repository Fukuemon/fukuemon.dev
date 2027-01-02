---
type: feature-design
title: プレイグラウンド
description: apps/playground の目的、範囲、パスと runtimes、ディレクトリと import の向き、React ツリーと状態の置き場、プロジェクトの読み込み、保存、起動から実行までの流れ、制約
status: draft
governs:
  - apps/playground/
verified_commit: unverified
---

# プレイグラウンド

## Purpose

プレイグラウンドは、訪問者がブラウザ上でコードと SQL を動かすツールを `play.fukuemon.dev` で提供するアプリである。  
使う実行環境は search params の `runtimes` で選ぶ。  
記事はツールのページを iframe で埋め込み、訪問者は同じページをトップレベルでも開ける。

全体の構成とホスト名は [fukuemon.dev Design Doc](../../docs/design/DesignDoc.md) に、実行環境の構成と起動・プレビュー・保存の流れは [プレイグラウンドの仕組み](../../docs/guide/playground.md) にある。  
実行環境ごとの処理は、次の package で扱う。

- [@fukuemon/node-runtime](../../packages/node-runtime/DesignDoc.md): unkernel で動く Node と記録の store
- [@fukuemon/sql-runtime](../../packages/sql-runtime/DesignDoc.md): Web Worker の PGlite
- [@fukuemon/runtime-bridge](../../packages/runtime-bridge/DesignDoc.md): 実行環境を登録するインターフェースと、Node のコードと PGlite の接続
- [@fukuemon/playground-project](../../packages/playground-project/DesignDoc.md): プロジェクトの JSON と、記事の埋め込み枠で受け渡すメッセージの型と schema

## Scope

対象は次のとおり。

- アプリのパス、ディレクトリと import の向き
- ツールのページの React ツリーと状態の置き場
- プロジェクトの読み込みと、読めないときの表示
- 訪問者のファイルの保存
- 起動から実行までの流れと、動かせないブラウザでの表示

対象外は次のとおり。

- 実行環境ごとの型、store、記録の形。上の 4 つの package で扱う。
- AI エージェントからの操作の名前、許可、確認、記録。[AI からの操作の Design Doc](../../docs/design/features/ai-operations/DesignDoc.md) にある。
- キャンバスとスライドのエディタの内部構成。ディレクトリを並べる位置だけを書く。
- 画面の配置と見た目。[画面仕様書](../../docs/screens/playground/playground-code.md)と [packages/ui/DESIGN.md](../../packages/ui/DESIGN.md) にある。

## Structure and Flow

### アプリとパス

`apps/playground` は Vite の React アプリである。  
HTML のエントリーポイントは `code/index.html` と `licenses/index.html` の 2 つで、それぞれが 1 つの React ツリーになる。  
ADR: [code-screen-and-runtimes](adr/code-screen-and-runtimes.md)

| パス         | 内容                                                    |
| ------------ | ------------------------------------------------------- |
| `/code/`     | コードの実行環境。cross-origin isolation のヘッダを返す |
| `/licenses/` | 配布するイメージの部品のライセンスとソースの場所        |
| `/`          | `https://fukuemon.dev/playground` へリダイレクトする    |

- `/node/`、`/sql/`、`/go/` のパスは置かず、`/code/` へ転送しない。
- 開くプロジェクトはクエリの `project` で指定する（`/code/?runtimes=node&project=<埋め込みの ID>`）。  
  無いときは、Node の実行環境を起動するなら Node の、ほかは SQL のデフォルトのプロジェクトを開く。
- `runtimes` は `node`、`go`、`sql`、`shell` をカンマで並べる。  
  無いときと、対応していない値だけのときは 4 つを選んだものとする。  
  Go のサーバーのプレビューのため、`go` を選んだときは Node の実行環境も起動する（Go のペインは未実装）。  
  `shell` だけのときは `node` と `sql` を選んだものとする。
- PGlite は、`sql` を選んでいなくても、Node か Go（未実装）のコードが DB に接続したときに読み込む。
  - ADR: [pglite-load-timing](adr/pglite-load-timing.md)
- 表示するペインは、`runtimes` で選んだものと、プロジェクトが動かせるものの共通部分にする。

`runtimes` の選択と表示するペインの対応は次のとおり。  
Go と Alpine のシェルのペインは未実装。

| 出すもの                            | 出す条件                             |
| ----------------------------------- | ------------------------------------ |
| ファイルの一覧、エディタ            | `node` か `go`（未実装）を選んだとき |
| プレビュー、実行、ログ、ターミナル  | `node` か `go`（未実装）を選んだとき |
| コンソール、ネットワーク            | `node` か `go`（未実装）を選んだとき |
| SQL のパネル、ER 図、テーブルの一覧 | `sql` を選んだとき                   |
| Alpine のシェル（未実装）           | `shell` を選んだとき                 |

- `project` が無いときは search params の `sample` のサンプルを開く。
  - 値と表示名: `react-vite`（React（Vite））、`react-hono`（React と Hono）、`hono`（Hono）、`node-http`（Node の HTTP サーバー）、`postgresql`（PostgreSQL）
  - `sample` も無いときは、`runtimes` で Node の実行環境を起動するなら `node-http` を、ほかは `postgresql` を開く。
- `sample` と `project` の両方があるときは、`project` のプロジェクトを開く。
- 埋め込みかどうかは `window.self !== window.top` で判定する。
  - ADR: [same-url-for-embed-and-top-level](adr/same-url-for-embed-and-top-level.md)
- 記事のバーと接続していないときのペインの配置（`wide`、`narrow`、`short`）は、`shared/layout/` の `useLayoutMode` がページの幅と高さで決める。
  - ADR: [narrow-layout](adr/narrow-layout.md)
- エントリーポイントは、読み込みの初めに `@fukuemon/ui/ios-viewport` の `limitIosInputZoom` を呼ぶ。
  - ルートの ADR: [no-input-zoom-on-ios](../../docs/adr/no-input-zoom-on-ios.md)
- `code` と `licenses` の画面は、`@fukuemon/ui/color-theme` の `themeScript()` を `head` に埋め込み、最初の描画の前に実行する。
  - `vite.config.ts` の `colorThemeScript` が `head` の末尾に置く。先頭に置くと `meta charset` が先頭の 1,024 バイトより後ろへ押し出される。
  - 明るさのボタンのメニューは `@fukuemon/ui` の `ThemeMenu` で、「…」の項目は `useThemeItems` で扱う。  
    `shared/theme/ThemeButton.tsx` は `data-testid` を渡し、帯での大きさ（44×44px）を指定する。
  - サイトへのリンクの `theme` パラメータは `useThemeChoice.ts` が付ける。
  - 選んだ明るさは `localStorage` の `fd-theme` に保存する。  
    `light` と `dark` は `html` の `data-theme` に当てる。  
    ハイコントラストの設定（`forced-colors: active`）では `data-theme` を付けない。
  - エディタの色は CSS トークンで決まる。  
    ログとターミナルは `features/ide/terminal/color-scheme.adapter.ts` が `html` の `data-theme`（無ければ OS の設定）で配色を決める。
  - ルートの ADR: [theme-passed-by-url](../../docs/adr/theme-passed-by-url.md)
- React Compiler を導入し、`memo`、`useMemo`、`useCallback` は計測して遅いと分かったときだけ書く。
  - ADR: [react-compiler](adr/react-compiler.md)

画面の挙動は [playground-code](../../docs/screens/playground/playground-code.md) と [playground-licenses](../../docs/screens/playground/playground-licenses.md) にある。

### 記事との通信

記事と埋め込み枠は別々に配信するため、両方で使う [@fukuemon/playground-project](../../packages/playground-project/DesignDoc.md) に、メッセージの型、バージョン、データを検証する schema を置く。  
埋め込みの ID やプロジェクトの JSON と同じく、両アプリが zod だけで検証できる。  
送受信と送信元の確認は各アプリ（プレイグラウンド側は `infrastructure/article-link/`）が行い、実行環境どうしを接続する `@fukuemon/runtime-bridge` は経由しない。

- ルートの ADR: [article-bar-controls-embed-frame](../../docs/adr/article-bar-controls-embed-frame.md)

接続するのは URL に `project` がある埋め込み枠だけとする。  
埋め込み枠は `event.origin` が記事の origin と、`event.source` が親の window と一致することを確認する。  
送信元、バージョン、データの形のどれかが違うメッセージは破棄する。  
記事も[埋め込み枠の送信元を確認する](../web/DesignDoc.md#記事と埋め込み枠)。

- ペインの ID は `editor`、`preview`、`log`、`terminal`、`sql` とする。
- 記事から埋め込み枠へ送るメッセージと持つ値は次のとおり。
  - `connect`: `controlsPanes`
  - `show-pane`: `pane`、`focus`
  - `place-actions`: `inFrame`、`request`
  - `place-close`: `inFrame`
  - `set-bottom-room`: `height`
  - `set-typing`: `typing`、`hideFileTabs`
  - `set-window-height`: `low`
  - `save`
  - `run`
  - `set-theme`: `theme`
  - `prepare-switch`: `requestId`
- 埋め込み枠から記事へ送るメッセージと持つ値は次のとおり。
  - `ready`: `project`、`panes`
  - `state`: `project`、`pane`、`boot`、`running`、`canRun`、`save`
  - `install-state`: `project`、`installing`
  - `actions-placed`: `project`、`request`
  - `bottom-room-placed`: `project`
  - `close-placed`: `project`
  - `close-pane`: `project`
  - `expand`
  - `switch-result`: `requestId`、`result`（`ready`、`confirm`（`reason` 付き）、`blocked`）
- `install-state` は、`installing` が最後に知らせた値から変わったときに送る。
  - `ready` の直後の値は `false` とみなし、`npm install` の途中のときだけ送り直す。
  - SQL だけの教材は `install-state` を送らない。
- 画面を開く前に届いた `connect` は保持する。  
  `save`、`run`、`prepare-switch` は、受ける登録が無い間は破棄する。
- `expand` は、エディタの `.cm-scroller` を押すか `.cm-content` に入力したときに、`ready` を送った後だけ送る。
- `prepare-switch` は確定待ちを確定し、実行せずに保存して判定する。  
  確定で DB の確認ダイアログを出したときは `blocked`、戻せなかったときと判定が失敗したときは `confirm` を返す。
- `controlsPanes: true` の埋め込み枠は、`place-actions` の `inFrame` が真のとき、描いた後に同じ `request` で `actions-placed` を返す。  
  幅 48rem 未満では、`place-actions` を受ける前は状態の行を残し、`inFrame` の値によらず `place-actions` を受けると状態の行を表示しない。
- `show-pane` で指定したペインを表示し、要求があればフォーカスを移す。  
  `save` は手動保存、`run` は「実行」と同じ処理を呼ぶ。
- 記事ページは、接続した埋め込み枠へ値が変わったときと入力中に `ready` を受けたときに `set-typing`（`typing`、`hideFileTabs`）を送る。  
  埋め込み枠は `connect` を受けると入力中でない状態に戻す。
- `MESSAGE_VERSION` は 1 のままとし、`set-typing` に対応していない埋め込み枠は破棄して従来のまま操作できる。  
  入力中に埋め込み枠が隠す要素は [playground-code](../../docs/screens/playground/playground-code.md) にある。  
  `hideFileTabs` は、キーボードを除く前の高さが 500px 未満のときの入力中に真になる。
- 記事ページは、接続の後とウィンドウの高さが 500px の境界を越えたときに、記事の幅にかかわらず `set-window-height`（`low`）を送る。  
  埋め込み枠は `infrastructure/article-link/article-connection.ts` で受け、`shared/layout/article-window.ts` の `lowArticleWindowStore` に保存する。  
  `MESSAGE_VERSION` は 1 のままとし、`set-window-height` に対応していない埋め込み枠はこのメッセージだけを破棄する。
- `controlsPanes: true` の埋め込み枠は、`set-bottom-room`（`height`）を受けると覆う高さを `--app-pane-tabs-bar-room` に書き、`bottom-room-placed` を返す。  
  `height` が 0 のときは `--app-pane-tabs-bar-room` を外す。  
  `MESSAGE_VERSION` は 1 のままとし、`set-bottom-room` に対応していない埋め込み枠はこのメッセージだけを破棄する。

接続した埋め込み枠の画面の挙動は [playground-code](../../docs/screens/playground/playground-code.md) にある。

### ディレクトリ

`apps/playground/src/` は `fvsa` の層（[層と置き場](../../context/conventions/code-layers.md)）で分ける。  
`app/main.tsx` は `app/CodePage.tsx` を、`app/licenses-main.tsx` は `app/LicensesPage.tsx` を描画する。  
`CodePage.tsx` は `open.ts` で URL からセッションを開き、2 つの機能の画面と読み込み失敗の表示（`LoadError.tsx`）を切り替える。  
2 つの機能のページのヘッダが共有する部品は `shared/page-header/` に置く。  
共通のヘッダー、ページのヘッダー（`PageHeader.tsx`）、帯の左端の移動と「…」のサイト項目（`SiteRow.tsx`）、一覧へ戻る矢印、帯のクラスが当たる。  
「実行」、「保存」、保存の状態、教材の名前、キーの一覧、「…」のメニュー（保存の状態のヘルプを含む）、サンプルを切り替えるメニューも置く。  
実装の種類ごとのディレクトリ（`components/`、`hooks/`、`utils/`）は作らない。

```text
apps/playground/
  code/index.html      コードの実行環境のエントリーポイント
  licenses/index.html  ライセンスのページのエントリーポイント
  src/
    app/               組み立ての場所。起動、runtimes の読み取りと画面の切り替え、読み込みの失敗の表示、ページの地と題
    features/
      ide/             Node の実行環境の画面
        layout/        広い配置と狭い配置、下のタブ、ペインの枠の組み立て
        controls/      ツールバー、通知、起動し直し、状態の行
        devtools/      HTTP とコンソール
        editor/        コードのエディタ、パンくず、ファイルとの同期
        files/         ファイルのツリーと操作
        preview/       プレビュー、起動の段階と失敗の案内、ポート
        sql/           SQL と ER 図のペイン、SQL の表示の切り替え
        terminal/      ログとターミナルの表示、ターミナルのキーと色
        state/         2 つ以上のディレクトリが読む Context、選択、ツリー、言語、エディタの状態
        session/       セッション
          launch/      起動、起動し直し、install、ターミナルの接続
          save/        保存、下書き、読み戻し
      sql-client/      SQL のパネルだけの画面と、その状態
      licenses/        ライセンスのページ。起点の JSON の検証と取得、ライセンスとソースのリンクの表示
    infrastructure/
      article-link/    記事との postMessage 通信、接続とペイン要求の状態、操作の登録、切り替えの判定、埋め込み枠の状態を計算するフック（useArticleFrame）、埋め込み枠の中にフォーカスを保つフック（useArticleFrameFocus）
      database/        DB の書き換えと未確定のトランザクションの監視
      project/         埋め込みの ID、プロジェクトの JSON の読み込み
      persistence/     訪問者のファイルの保存、保存するレコードの型、IndexedDB から読んだ値の検証
    domain/
      database/        DB を書き換えたかの判定と印のロジック
      project/         デフォルトのプロジェクト、ヘッダに出すプロジェクトの名前と保存の状態の文、サンプルを切り替える前に確かめるかの判定、unkernel のイメージを引く教材の ID、保存しないファイルの規則、保存の上限、保存と起動し直しで読む範囲、起動するファイルに足りない package-lock.json を足す規則
      locks/           node-http、react-hono、react-vite に同梱する package-lock.json（hono は materials/samples/hono/）
      runtime/         実行環境の選択の判定のうち、I/O を持たない計算
      samples/         サンプルごとのファイルの定義と、サンプルの一覧、URL、検索、保存の範囲の判定（samples.ts）
    shared/
      code-editor/     CodeMirror 6 の拡張の組み立てと、エディタの状態の保持
      key-bar/         コードと SQL の入力欄のキーの列（KeyBar）、出し方の判定（useKeyBarTarget）、実行の受け渡し（key-bar-store）
      layout/          配置の判定（useLayoutMode）、入力中の状態（typing.ts、standalone-typing.adapter.ts）、狭い配置のフォーカスの移り先、タブとドロワーの印、アイコン
      lib/             このビルドが使う origin（SITE_ORIGIN、RUNTIME_IMAGES_ORIGIN、PREVIEW_ORIGIN）、行の差分（line-diff.logic.ts）、手動保存、別のタブの保存の知らせとダイアログの文（other-tab.ts）、ショートカット
      notices/         下端の状態の行の枠（StatusBarFrame）、通知の面（NoticeSurfaces）、残す変更を選ぶダイアログ（OtherTabDialog.tsx）、フォーカスの戻し先、手動保存と遅延確定 Toast のフック
      page-header/     共通のヘッダー、ページのヘッダー（PageHeader）、帯の左端の移動と「…」のサイト項目（SiteRow）、戻る矢印、帯、「実行」、「保存」、保存の状態、教材の名前、キーの一覧、「…」のメニュー（保存の状態のヘルプを含む）、サンプルのメニュー、確認のダイアログの testid
      sql/             SQL の入力欄、実行の行、結果の欄、狭い配置のタブ、結果の表、実行計画のツリー。実行の状態とタブの選択はフックが持つ
      store/           2 つの機能が使う store の作成（createStore）、store を React で読むフック（useStore）、遅延確定の状態（pending-reset）
      theme/           明るさの切り替えボタン（ThemeButton）とリンクへの theme パラメータ付与（useThemeChoice）
```

- 機能は互いに import せず、並べるのは `app/` だけとする。
- `features/licenses/` は `@fukuemon/node-runtime` を import せず、起点の JSON を自分で検証する。
- `@fukuemon/node-runtime/unkernel` を import するのは `features/ide/session/launch/runtime-backend.adapter.ts` だけである。
- 2 つの機能が使う store の作成（`createStore`）と、store を読むフック（`useStore`）は `shared/store/` に置く。
- `shared/page-header/` は `infrastructure/` と `domain/samples/` の値を import しない。  
  サンプルの一覧と URL（`SAMPLE_OPTIONS`）は、2 つの機能が `domain/samples/` から読んで props で渡す。
- キャンバスとスライドのエディタは `src/` の同じ階層に並べる。  
  内部の依存の向きは [キャンバスの Design Doc](../../docs/design/features/canvas/DesignDoc.md#ディレクトリ) と [スライドの Design Doc](../../docs/design/features/slides/DesignDoc.md#ディレクトリと依存) にある。
- `shared/code-editor/` は 2 つの機能、スライドのエディタ、`shared/sql/` が共有し、`documents/` を import しない。
- `shared/layout/` は React、`@fukuemon/ui`、および同じ `shared/` のモジュールだけを import する。
- 実行環境の処理は実行環境ごとの 3 つの package に、実行環境の間のブリッジは `@fukuemon/runtime-bridge` に置き、4 つの package は型、store、関数だけを持つ。  
  React のコンポーネントと、store を React で読む処理は `apps/playground` に置く。
  - ルートの ADR: [runtime-packages-and-bridge](../../docs/adr/runtime-packages-and-bridge.md)

次の図は、`src/` の各層と package の間で許可する import の向きを示す。  
矢印がない組み合わせでは import しない。

```mermaid
flowchart TB
  app["app/"]
  node["features/ide"]
  sql["features/sql-client"]
  licenses["features/licenses"]
  infrastructure["infrastructure/article-link、database、project、persistence"]
  domain["domain/database、project、runtime、samples"]
  shared["shared/code-editor、key-bar、layout、lib、notices、page-header、sql、store、theme"]
  runtime["@fukuemon/node-runtime"]
  database["@fukuemon/sql-runtime"]
  bridge["@fukuemon/runtime-bridge"]
  ui["@fukuemon/ui"]
  pp["@fukuemon/playground-project"]

  app --> node
  app --> sql
  app --> licenses
  licenses --> domain
  licenses --> shared
  licenses --> ui
  app --> infrastructure
  app --> domain
  app --> shared
  app --> database
  app --> ui
  node --> infrastructure
  node --> domain
  node --> shared
  sql --> infrastructure
  sql --> domain
  sql --> shared
  infrastructure --> domain
  infrastructure --> shared
  node --> runtime
  node --> bridge
  node --> database
  sql --> bridge
  sql --> database
  shared --> database
  shared --> ui
  node --> ui
  node --> pp
  sql --> ui
  bridge --> runtime
  bridge --> database
  infrastructure --> pp
  infrastructure --> database
  domain --> pp
  domain --> runtime
```

- 型だけを import する組み合わせは次のとおり。
  - `shared/sql/` から `@fukuemon/sql-runtime`
  - `infrastructure/persistence/` から `infrastructure/project/`
- `domain/` は `@fukuemon/node-runtime` から型と純粋な関数だけを import する。
- `app/` と機能は `@fukuemon/sql-runtime/worker` の `createBrowserDatabase` を値として import する。
- 訪問者のファイルの保存と `@fukuemon/node-runtime` を接続する処理は `features/ide/session/` で扱う。  
  `shared/sql/` は `infrastructure/persistence/` を import せず、入力欄の値を props で受け取る。
- `apps/playground` の `package.json` には `unkernel` を依存として書かない。

### React のツリーと状態

- Context は `src/features/ide/state/` に 3 つ置く。`<Context>` を provider として書き、`use(Context)` で読む。
  - 実行環境のインスタンスを起動の Promise で渡す Context。開いたプロジェクトと、DB を使うプロジェクトの PGlite も一緒に渡す。記事の埋め込み枠では起動前からファイルを編集できるよう、エディタはこの Promise の完了を待たない。
  - 画面の選択の状態を渡す Context。状態は `NodeLayout` が `useReducer` で持つ。
  - エディタの状態を渡す Context。`useEditorStatus.ts` の `EditorStatusContext` で、provider は `NodeLayout`（`features/ide/layout/NodeLayout.container.tsx`）に置く。`EditorStatusStore` が、ステータスバーに表示する開いているファイルの情報と開いた直後のフォーカスを持つ。
  - ADR: [screen-state-with-context](adr/screen-state-with-context.md)
- ペインのコンポーネントが実行環境を読み、`@fukuemon/ui` の Case と `shared/sql/` に素の値の props を渡す。  
  Case と `shared/sql/` は `NodeRuntime` の型を import しない。
- store は `useSyncExternalStore` で読む。Effect の中で `setState` を呼んで記録をコピーしない。
- `use` に渡す Promise は、React の外のモジュールが URL の search ごとに 1 つ作って持つ。  
  プロジェクトの JSON の Promise は `src/infrastructure/project/` が、起動の Promise は `src/features/ide/session/` が持つ。
- `Suspense` の境界はペインごとに置き、fallback は同じ Case に `state` の `pending` を渡したものにする。
- タブで切り替えるペインは `Activity` で包み、隠している間の記録は store が持つ。  
  ログは `CommandLog` の store から行を描画する。  
  xterm.js を使うターミナルは `Activity` で隠すと破棄されるため、ターミナルのタブに戻したときに作り直し、出力を書き直す。
- 実行中かどうかは、Node の実行環境では `useTransition` で、SQL のパネルだけの画面では `src/features/sql-client/` のモジュールの store で持つ。
- 読み込み直しを見分ける印は、`src/features/ide/session/launch/` の React に依存しないモジュールが、Node の実行環境を起動するときに 1 度だけ読み、`pagehide` と `pageshow` で書く。  
  iOS と iPadOS かは `@fukuemon/ui` の `isAppleTouchDevice` で見分ける。
  - sessionStorage の印はタブごとにあり、タブを閉じると消える。同じ画面をほかのタブで開いても、印は分かれる。
  - 印のキーは、訪問者のファイルの保存のキー（`workspaceKey`）ごとに分ける。記事の埋め込み枠で教材を切り替えても、別の教材の印を読んだり消したりしないため。
  - sessionStorage の取得か書き込みが例外を投げたときは、読み込み直しと判定せず、例外を起動と入力の処理に伝えない。
  - 印が残っていたかと、保存したファイルが残っていたかは、起動の Promise と同じモジュールの store に置き、ページのヘッダが読んで `Toast` として表示する。
  - 判定は単体テストで確認し、次の場面を含める。
    - 同じタブの記事で別の教材を順に開く。先の教材の印で、後の教材に知らせを出さない。
    - 同じタブの記事で別の教材へ切り替えて片方だけを読み込み直す。他方の教材の印で知らせを出さず、他方の印を消さない。
    - sessionStorage の取得と書き込みをそれぞれ失敗させる。知らせを出さず、起動を続ける。
    - IndexedDB を読めないときは、印の失敗と別の場面として、「残っていませんでした」の本文を表示する。
  - ADR: [memory-reload-notice](adr/memory-reload-notice.md)
- `features/ide/session/session.adapter.ts` は、シェルの出力のパッケージ取得の失敗を store で持つ。  
  回数を `terminalFetchFailures` に、種類を `terminalFetchFailureKind` に置き、ページのヘッダが回数が 0 より大きく種類がある間に、種類に応じた Toast を表示する。
  - `launch/fetch-failure.logic.ts` が、区切って届くシェルの出力から制御文字を除いて失敗を検出する。  
    `npm error code ECONNREFUSED` または `npm error syscall spawn git` は registry にないもの（`source`）として返す。  
    `npm error code` の `E429`、`E500`、`E502`、`E503`、`E504`、`ECONNRESET` は registry に届かないもの（`registry`）として返す。  
    検出のたびに `launch/log-terminal.adapter.ts` が `launch/runtime-launch.adapter.ts` を通じて `terminalFetchFailureKind` を更新し、`terminalFetchFailures` を増やす。
  - `terminalFetchFailures` は、「実行」、「実行環境を再起動」、「初期の状態に戻す」で 0 に戻る。
  - Toast の置き場は `ToastViewport` が [知らせの出し分け](../../packages/ui/design/components.md#知らせの出し分け)の規則で決め、ターミナルの入力の行は `NoticeSurfaces`（`shared/notices/NoticeSurfaces.tsx`）が避ける矩形として渡す。
- CodeMirror 6 の拡張の組み立ては `src/shared/code-editor/` の 1 か所に置く。  
  長い行を折り返す条件は `wrap-query.ts`（幅 48rem 未満かつ `pointer: coarse`）に置き、CSS だけで切り替える。  
  消えた行の左端の「−」の高さは、`line-diff-parts.ts` の `alignRemovedSigns` が描画の後に消えた行の高さを測って合わせる。  
  入力欄の高さが変わったときと作り直してフォーカスを戻したときの縦のスクロールは、`keep-cursor-visible.ts`（`scrollCursorLine`）で扱う。  
  折り返しているときは行の全体でなくカーソルの段に合わせ、2 回まで測り直して送る。
- キーの列は、表示している間、書き込む先の入力欄が見えるかを `ResizeObserver` と `checkVisibility()` で判定し直す（`shared/key-bar/useKeyBarTarget.ts`）。  
  見えない入力欄をキーで書き換えない処理は `shared/key-bar/KeyBar.tsx` で扱う。
  - フォーカスを面の全体（`[data-pane]:not([hidden])`）へ移す処理は `shared/layout/focus-shown-pane.ts` で扱う。
  - フォーカスをエディタの領域の全体（`[data-testid="playground-code-editor-area"] section`）へ移す処理は `shared/layout/focus-editor-area.ts` で扱う。
  - `shared/layout/focus-editor-area.ts` の `focusEditorArea` は移すときに `tabindex="-1"` と `data-focus-ring="inset"` を付け、フォーカスが外れたら両方を消す。  
    内側の輪は `:focus-visible` のときだけ表示される。
  - 配置の切り替えで列の「実行」が入力欄の監視より先に外れても、入力欄が見えなくなっていれば `shared/key-bar/useKeyBarTarget.ts` は列にフォーカスがある状態を保ち、移し先へフォーカスを移す。
  - `shared/key-bar/useKeyBarTarget.ts` は、主ボタンか指で押している間、入力欄とキーの列の外へのフォーカス移動を反映せずキーの列を残す。  
    `watchPress` が `document` のキャプチャ段階で監視するため、タブに限らずページの中のどこを押しても残す。  
    `click` は `mouseup` の後に届くため、`setTimeout` で次の task に送ってから今のフォーカスで判定し直し、入力欄にもキーの列にも無ければ消す。  
    `mouseup` は主ボタンのときだけ押している状態を終える。  
    右クリックのメニュー（`contextmenu`）、要素のドラッグ（`dragend`）、`pointercancel`、`window` の `blur` でも押している状態を終える。  
    枠の外で離して `mouseup` が届かないときを含め、主ボタンが離れた状態の `pointermove` でも押している状態を終える。
  - `watchFocus` は `keepsWhileInactive`（単独の画面は `true`、記事の埋め込み枠は `false`）で非アクティブ時の判定を分ける。  
    記事の埋め込み枠では、離した時点または非アクティブになった時点で `document.hasFocus()` が偽なら、入力欄を押していてもキーの列を消す。  
    記事の埋め込み枠へ `window` の `focus` で戻ったときは、その時点のフォーカスで判定し直す。  
    単独の画面では、押している間に非アクティブになると `window` の `blur` で押している状態を終え、`document.activeElement` で判定し直す。  
    その時点のフォーカスが入力欄かキーの列にあれば残し、ほかの要素にあれば消す。
- 「保存」と「実行」が記事のバーへ移るときのフォーカスの移し替えは `shared/layout/useFocusPaneWhenActionsLeave.ts` で扱う。
- 上の帯の高さにはタッチ端末だけの値を持たない。
  - 単独の PC の帯の左端（「サイト内ナビゲーション」）は `shared/page-header/SiteRow.tsx` で扱う。
  - 「実行」の丸い形は `Button` の `shape="pill"`（`shared/page-header/RunButton.tsx`）、高さは `shared/page-header/RunButton.module.css` で指定する。
  - 帯の「?」、ライセンスのリンク、下のパネル右端の「実行環境を再起動」は置かない。
- 通知はヘッダに表示せず、件数のボタンに集める。  
  状態の行は `shared/notices/StatusBarFrame.tsx`、浮かぶ件数のボタンは `shared/notices/FloatingNoticeButton.tsx` が描画する。
  - 下端に操作の行（`data-toast-avoid="bottom"`）があれば、浮かぶボタンはその行の上に配置する（`shared/notices/useFloatAboveRows.ts`、`float-offset.logic.ts`）。
  - 保存の状態の読み上げは `shared/page-header/SaveButton.tsx` で、通知が消えた後のフォーカスの戻し先は `shared/notices/return-focus.ts` で扱う。
  - packages/ui の ADR: [floating-toast-and-anchored-notice](../../packages/ui/adr/floating-toast-and-anchored-notice.md)
- 広い配置の SQL だけの画面は、`SqlOnlyView`（`features/sql-client/SqlOnlyView.container.tsx`）が `CodeMain` の中で画面の高さに収める。  
  左のテーブルの一覧は `TableList` が描画する。
  - `SqlConsole`（`shared/sql/SqlConsole.tsx`）は `mode === "wide"` で縦の `SplitPane` を使う。
  - `SqlPanels`（`features/sql-client/SqlPanels.view.tsx`）は、結果を `Activity` で隠して保持し、ER 図は選んでいる間だけ描画する。
- SQL だけの画面の狭い配置の「結果」の見出しの帯は `shared/sql/SqlConsoleTabs.tsx` で扱う。
- ER 図（`shared/sql/tables/ErDiagram.tsx`）のテーブルの向きは、記事の埋め込み枠かどうか（`CodePage.tsx` が渡す `shared/layout/embedded-frame.ts`）と配置で決める。
- テーブルの一覧と ER 図は、ページの PGlite の `information_schema` を `SqlDatabase` で読む。  
  読み直すのは、ページを開いたとき、SQL を実行した後、DB を初期の状態に戻した後、このタブで DB を使えるようになったときである。  
  別のタブが DB を使い始めただけでは読み直さない。  
  SQL だけの画面では、別のタブが DB を使っていて断った SQL の後は読み直さない。  
  Node の画面では、起動し直し、または初期の状態に戻す処理や戻しの確定の途中に DB を使えるようになったとき、終わってから読み直す。
- 単独の PC の配置の帯は `shared/page-header/PageHeader.tsx` が描画し、`main` の外に置いてページのヘッダー（`banner`）にする。
- 埋め込まないページの帯の戻る矢印は `ListBackLink.tsx` で扱う。
- 記事の教材の名前の表示は `shared/page-header/ProjectName.tsx` で扱う。
- 広い配置の下のパネルのタブは `features/ide/layout/BottomTabs.container.tsx` が並べる。
  - 「ログ」「コンソール」「ネットワーク」の選択は、下のパネルの「ログ」の選択と「ログ」の中の選択の 2 つから選ぶタブを決め、狭い配置の「ログ」と共通にする。
  - 下のパネルのプレビューは `Activity` に入れず `hidden` 属性で隠す。
  - 単独の広い配置でパネルを畳んでいる間は、全部のパネルを `Activity` で隠す。
  - パネルの開閉と畳んでいる間のエラーの件数は `NodeLayout` の `useBottomCollapse` が持ち、配置が替わっても残す。
  - コンソールの `error` の件数は `consoleErrors` の累計の増分で数え、読んだ累計は store ごとに持つ。
  - 起動し直した store は 0 から数え、数えない間も読んだ累計を進める。
- プレビューで開いたパスは `NodeLayout` が `usePreviewViews`（`features/ide/preview/usePreviewViews.ts`）で持ち、`PreviewViewsContext` で渡す。  
  読み込まれなかった印は `usePreviewPorts`（`features/ide/preview/usePreviewPorts.ts`）が持つ。
- 狭い配置の下のバーは `features/ide/layout/NarrowPanes.container.tsx` が並べる。  
  下の帯の見た目は `packages/ui/src/case/PaneTabs/PaneTabs.module.css` にある。  
  下の帯は面の下端に重ね、後ろに帯の色の面を持たない。  
  中身をスクロールする面は末尾に帯の高さの余白を持ち、プレビューとターミナルは帯の上で止まる（`features/ide/layout/NarrowPanes.module.css`）。  
  エディタは `scrollMargins` で帯が覆う高さを引く（`shared/code-editor/bar-overlap.ts`）。
- ターミナルの枠の下限の設定は `features/ide/layout/WidePanes.module.css` と `NarrowPanes.module.css` にある。
- ADR: [flush-panes](adr/flush-panes.md)
- ADR: [dense-text-and-targets](adr/dense-text-and-targets.md)
- 画面キーボードで入力中に要素を隠すのは、入力領域を広げるため（`shared/layout/typing.ts`）。
  - 単独の画面の入力中の `h1` は帯の外に置く（`Toolbar.container.tsx`、`SqlHeader.container.tsx`）。
  - DB を使う Node の教材の SQL のペインでは、`shared/sql/SqlConsole.module.css` で下限を付ける。  
    入力欄の下限は `.denseEditor.bare` に、実行の行の分の下限はその直後の `.denseBody` に付ける。  
    実行の行を隠している間は、その分の高さを入力欄に回すため、`.runRowHidden` で実行の行の分の下限を外す。  
    SQL の失敗の知らせ（`role="alert"`）があり、実行の行を隠していないときは、間の余白と結果の欄 5rem の分も下限に足す。
    - 記事の埋め込みを除く広い配置の SQL のペインは、`SqlPane.container.tsx` が `fitLowPane` を渡し、`SqlConsole.tsx` が `.paneBox` で包む。  
      並びと下限は CSS のコンテナークエリ（`@container sql-pane`）で替え、要素を作り直さないため、読み上げと Tab キーの順は入力欄、実行の行、結果の欄のまま保つ。
    - 記事の埋め込みを除く広い配置で、ペインの高さが 16rem 以上かつ結果の表（`table`）があり実行の行を隠していないときは、間の余白と結果の欄 9.5rem の分を下限に足す。  
      結果の欄に 9.5rem を残すように入力欄を縮め、下限は 3rem とする。
    - 記事の埋め込みを除く広い配置で、ペインの高さが 16rem 未満かつ幅が 36rem 以上のときは、入力欄と実行の行を左、結果の欄を右に並べる。  
      入力欄の高さは実行の行を除いた残りの高さにし、下限は 3rem とする。  
      仕切りを下げてペインに収まらない分は、下のパネルの領域をスクロールして読めるようにする。  
      左右に並べるときだけ、結果の欄の左にペインの上から下まで `--app-color-border` の 1px の罫を引く。  
      幅が 36rem 未満の低いペインは、縦の並びのままにする。
    - 単独の画面で入力中のときは、`shared/sql/useTypingFit.ts` が px のしきい値を持たず、そのときの文字の大きさで測った値で「SQL を実行」と「?」の行とタブの帯を隠すかを決める。
    - 帯を表示した状態のペインの高さが「入力欄の下限 + 実行の行の上の余白 + 行の高さ」より低いと、実行の行を隠す。  
      入力欄の下限は、行に「?」がある画面では 3rem、高さ 500px 未満の入力中では固定の高さ 8rem（通常の文字で 128px）を使う。
    - 実行の行を隠した分の高さは入力欄に回す。実行の行の判定では、下の余白はペインの外に出ても行が見えるため数えない。
    - タブの帯の判定では、1 行目の全体が収まるよう、設定の高さではなく見える高さを「`.cm-content` の `padding-top`（4px） + `.cm-line` の `line-height`」と比べる。
    - 行と帯を隠すときは、高さを測り直せるよう場所だけを空けて要素を残す（`shared/sql/input/SqlRunRow.module.css` と `shared/sql/SqlSwitch.module.css`）。  
      ペインの高さから帯を隠した分の高さを除いた値で比べることで、隠した結果で判定が戻るのを防ぐ。
    - 「SQL を実行」、「?」、タブの帯にフォーカスがある間と説明を開いている間に隠さない例外を置くのは、操作を妨げないため。
  - 低い画面で入力中にファイルの一覧のドロワーを閉じた後のフォーカスは、`NarrowPanes.container.tsx` の `useFocusAfterBand` で扱う。
  - 記事と接続できない埋め込み枠は `set-typing` を受けないため、教材名の帯やタブを残す。
  - 単独の画面では `shared/layout/standalone-typing.adapter.ts` が `@fukuemon/ui/keyboard` の `keyboardInsets` を使う。  
    `innerHeight - visualViewport.height` が 120px を超えるときにキーボードが出ているとみなす。
  - 見えている領域の上端のずれ（`offsetTop`）は判定には使わず、`CodeMain.module.css` で画面の上端と高さを見えている領域に合わせるのに使う。
  - 入力している途中に拡大したまま端末を回したときは、次のとおり扱う。
    - 幅の判定には `document.documentElement.clientWidth` を使い、`window` の `resize` でも判定し直す。
    - 回す途中で直前の値を保つ間に、覆う高さが今の `innerHeight` から 120px を引いた値を超えるときは、エディタの高さが残るように `placedInsets` で置く値だけをそこまで抑え、下端だけを覆う値にする。
    - 置く値を抑えても、判定に使う直前の値は変えない。
  - 拡大中に高さだけが変わっても、直前の値を使い続ける。
  - 拡大中にキーボードが閉じたかは、画面の変化の通知が止まってから 500ms（`KEYBOARD_SETTLE_MS`）後に判定し、それまでは直前の値を保つ。
  - 入力中の Toast は、`NoticeSurfaces`（`shared/notices/NoticeSurfaces.tsx`）の `typingLineTarget` により、フォーカスのあるエディタの主のカーソルがある行を避ける。
- キーの列の「実行」の開始と失敗の Toast は、`features/ide/controls/useRunNotice.ts` が出す。
  - 失敗の Toast の「ログを見る」は、通知の「ログを見る」と同じ `onShowLog` を呼ぶ。
  - Toast が読み上げるタイトルを省くための状態は、`features/ide/state/run-notice.adapter.ts` の Store で共有する。
    - `runNoticedStore`: キーの列の「実行」で始めた今の実行を、Toast で知らせているか。  
      画面が出るか、`NodeSession` の `launches` が増えると `false` になる。
    - `readFailureStore`: Toast がタイトルを読み終えた失敗。  
      サーバーの起動の失敗はその回数、実行環境の起動の失敗は `"boot"` とし、その失敗が消えるまで残す。
  - `ServerFailureAnnouncer`（`features/ide/layout/ServerFailureAnnouncer.container.tsx`）は両方の Store を読む。
  - `PreviewPane`（`features/ide/preview/PreviewPane.container.tsx`）は `readFailureStore` を読む。

画面の配置と表示の挙動は [playground-code](../../docs/screens/playground/playground-code.md) にある。

### プロジェクト

プロジェクトの形と schema は [@fukuemon/playground-project](../../packages/playground-project/DesignDoc.md) にある。

- ツールのページは、埋め込みの ID から JSON の URL（`<fukuemon.dev の origin>/playground-projects/<埋め込みの ID>.json`）を組み立てて `fetch` する。
  - fukuemon.dev の origin は `https://fukuemon.dev` に固定する。
  - 環境変数 `VITE_SITE_ORIGIN` は、開発サーバーと `VITE_DEPLOY_TARGET=dev` のビルドだけが読む（`src/shared/lib/site-origin.ts`）。
- 埋め込みの ID が形式に合わないときに ID を表示しないのは、URL を作った人の任意の文をページに表示しないため。
- サンプルのファイル定義は `src/domain/samples/` にサンプルごとのファイルとして置く。  
  Hono だけは、ファイルの中身と起動設定を `materials/samples/hono/` に置き、`hono.ts` がビルド時に読み込む。
- サンプルを切り替えるときの URL は、`sampleUrl`（`src/domain/samples/samples.ts`）が返す `/code/?runtimes=<node|sql>&sample=<値>` とする。  
  ページを読み直すのは、実行環境をページに 1 つだけ動かし、URL が開いているサンプルを表すため。
  - 切り替えた先に保存したファイルがあるときは再訪として扱い、無いときは初回と同じに起動コマンドを自動で実行する（[node-runtime-boot](adr/node-runtime-boot.md)）。
  - サンプルを切り替えるメニューは `src/shared/page-header/SampleMenu.tsx` で扱う。
  - 確認は `ConfirmDialog` で表示し、確認を出す条件は [playground-code-sample-switch-dialog](../../docs/screens/playground/playground-code-sample-switch-dialog.md) にある。
- React（Vite）のサンプルは、素の Vite の開発サーバーを動かす。
- Hono のサンプルは、`@hono/node-server` のサーバーを `node --watch` で 3000 番に動かす。
- React と Hono のサンプルは、Vite の開発サーバーに `@hono/vite-dev-server` を追加し、5173 番の 1 つのサーバーで、`/api/` で始まるパスを Hono に、ほかを Vite に渡す。  
  プレビューのポートを 1 つにするため。

プロジェクトの読み込みとサンプルの切り替えの画面の挙動は [playground-code](../../docs/screens/playground/playground-code.md) にある。

### 保存

訪問者のファイルは、`play.fukuemon.dev` の IndexedDB に、ツールの名前と埋め込みの ID の組をキーにして保存する。  
サンプルのキーは次のとおり。

- Node の HTTP サーバーは `node:default`、PostgreSQL は `sql:default` で、サンプルを追加する前のキーと同じである。
- React（Vite）は `node:sample:react-vite`、React と Hono は `node:sample:react-hono`、Hono は `node:sample:hono` である。

ADR: [save-visitor-files](adr/save-visitor-files.md)

| ツール                 | レコード                                                                                     |
| ---------------------- | -------------------------------------------------------------------------------------------- |
| Node の実行環境        | ファイルのパスと中身、保存した時刻、初期ファイルのバージョン。DB を使うときは入力欄の SQL も |
| SQL のパネルだけの画面 | 入力欄の SQL、保存した時刻、初期ファイルのバージョン                                         |

- `src/infrastructure/persistence/` の `createSaver` は、保存の途中に来たレコードのうち最新の 1 件だけを、保存が終わった後に書く。  
  `clear` は、待っている保存を破棄し、書いている途中の保存が終わってから消す。
- 読んだ値がレコードの形に合わないときは、保存したファイルが無いときと同じに扱う。
- `infrastructure/persistence/workspace.ts` の `createWorkspace` は、書く直前に保存してあるレコードの中身（ファイルと入力欄の SQL）を、このタブが最後に読んだか書いた中身と比べる。  
  保存した時刻と初期ファイルのバージョンは比べず、読む、比べる、書く処理を 1 つの `readwrite` トランザクションで行う。  
  中身が違うとき（レコードが消えているときを含む）は書かず、これから書く中身と同じなら書く。
- 中身が違ったときは自動保存を止め、編集は続けられる（`features/ide/session/save/record-saver.adapter.ts`、`features/sql-client/session.adapter.ts`）。  
  「このタブの変更を残す」は知らせたときに見たレコードと比べ直して書き、「別のタブの変更を読み込む」は保存を止めてページ（記事の埋め込み枠では枠）を読み込み直す。  
  知らせとダイアログの文は `shared/lib/other-tab.ts` に、ダイアログは `shared/notices/OtherTabDialog.tsx` に置く。
- 保存しないファイルを除く書き直しは、保存してある最新のレコードから除き、訪問者には知らせない（`record-saver.adapter.ts` の `write`）。
- 「初期の状態に戻す」は、別のタブが保存したレコードがあれば DB とファイルを消す前に確認を出す。  
  判定と削除は `features/ide/session/launch/relaunch.adapter.ts` の `clearSaved` と `features/sql-client/session.adapter.ts` の `reset` で行う。  
  DB を消している間に別のタブが保存したときは、ファイルと保存した SQL を残して再確認を出す。  
  再確認で「やめる」を押すと、ファイルと保存した SQL は残り、DB は初期の状態に戻っており、画面では知らせない。
- DB を別のタブへ切り替えた後も、Node の画面のファイルの保存と、別のタブの保存の知らせは変わらない。
- 保存の流れと保存できないときの案内は、記事の埋め込み枠と単独のページで共通にする。
- 記事の埋め込み枠では、起動前と起動中は `bootFiles`、起動後は `files.readAll` から保存するファイルを取り出し、同じ除外規則と上限を適用する。
- 手動保存の結果（`src/shared/lib/manual-save.ts`）は `saved`、`failed`、`over-limit`、`unavailable`、`conflict`（別のタブの保存で書かなかった）である。
- Node の実行環境では、`features/ide/session/save/manual-save.adapter.ts` の `saveManually` が待っている保存をすぐに実行する。
  - ファイルの書き込みが 5 秒で終わらないときは、今の中身を保存し、保存の上限を超えていなければ `failed` を返す。どちらの場合も実行し直さない。
- 保存したファイルが無い訪問では、訪問者が操作する前の変更は保存しない。  
  自動の `npm install` が書く `package-lock.json` を保存すると、何も変えていない訪問者の起動コマンドが、次から自動で動かなくなるため。
- サンプルを切り替える前の確認は `needsSwitchConfirm`（`src/domain/project/sample-switch.ts`）が決める。
  - `record-saver.adapter.ts` は、訪問者が操作した後の変更を数え、読む前の変更の数を受けた保存が通ると、その数までを保存した扱いにする。  
    訪問者のファイル操作を受けた時点から書き込み成功後の保存完了までを保存待ちにし、変更通知を待たずに保存を予約する。  
    保存の途中に来た変更も次の保存まで待つ扱いのままにする。
  - エディタからの書き込み（`editorFiles.write`）が失敗して未反映の入力が画面に残る間も、ファイルごとに保存待ちを保つ。  
    新規ファイルの作成、ディレクトリの作成、名前の変更、削除など、画面に入力が残らない操作の失敗では保持しない。  
    保持した失敗は、同じファイルへの新しい書き込みが成功して保存が終わるか、ファイルの削除、名前変更、起動し直し、初期の状態に戻す操作で外す。  
    単独の画面では、削除と名前変更は、呼んだ時点より前に始めた書き込みの失敗だけを外す。
  - 訪問者が操作したかの印（`session-state.logic.ts` の `visitorActed`）は、ファイルの変更、ターミナルの入力、実行、入力欄の SQL の変更で立て、初期の状態に戻すと外す。  
    IndexedDB を読めないときは、印が立った後の変更を待つ扱いのままにする。
  - DB を変えたかは、Node の画面と SQL だけの画面のどちらも `watchDatabaseWrites` で判定する。  
    `watchDatabaseWrites` は `src/infrastructure/database/database-write-watch.adapter.ts` に置く。  
    読んだ印から変えたかを決める計算は `src/domain/database/write-probe.logic.ts` に置く。  
    トランザクションの外で `pg_current_snapshot()` の xmax と `pg_current_xact_id_if_assigned()` を読んで印を得る。  
    印は最初の要求の前に読み、その後は判定のたびに読んだ値を次の比較の起点にする。  
    実行のたびに前と後の 2 回は読まない。  
    進んだトランザクション ID があるときは `pg_xact_status` で状態を確認し、すべて取り消されていれば変えた扱いにしない。  
    読めないときと、ID の差が 1,000 を超えるときは、安全側に変えた扱いにする。  
    DB の読み込みに失敗すると、それまでに読んだ印を破棄する。  
    読み込み直した後に印を読み直すため、読むだけの SQL は変えた扱いにしない。  
    読み込みの失敗の前に変えた扱いになっていた DB は、そのままにする。  
    `nextval` だけでは多くの場合 ID が振られず変えた扱いにならない一方、`SELECT pg_current_xact_id()` のように明示的に ID を取得する文は変えた扱いになる。
  - トランザクションが開いている間は検出用の SQL を実行せず、`COMMIT` か `ROLLBACK` などで閉じた後にトランザクション ID の変化と `pg_xact_status` で判定する。  
    `BEGIN` の直後に検出用の `SELECT` を挟むと `SET TRANSACTION` がエラーになるため。
  - Node の画面と SQL だけの画面は、DB の停止、別のタブへの切り替え、`clear`（DB の削除）の失敗を同じ規則で扱う。  
    保存する DB は、判定が済む前に DB が停止したとき、別のタブへ切り替わったとき、`clear` が失敗したときに、書き換えた扱いにする。  
    保存しない DB は、判定が済む前に停止したときも `clear` が失敗したときも、書き換えた扱いにしない。  
    停止、切り替え、削除の失敗の前に書き換えた扱いになっていた DB は、そのままにする。  
    切り替えと削除の失敗の後は、トランザクションを開いた扱いを消す。
- 保存しないファイルの規則は `src/domain/project/save-rules.logic.ts` の 1 か所に置く。どの階層でも、次のものは保存しない。
  - `node_modules`、`.git`、`dist`、`.next`、`.nuxt`、`.cache`、`.turbo` の下のファイル。`build` と `out` はソースにも使う名前なので入れない。
  - `.env`、`.env.` で始まる名前、`.envrc`、`.npmrc`、`.netrc`、`.yarnrc`、`.yarnrc.yml`、`.git-credentials`。同じ origin のほかのツールのページが IndexedDB を読めるため。
  - シンボリックリンク、`isSafeFilePath` に合わないパス、1 MB を超えるファイル、テキストとして読めないファイル。
- 「初期の状態に戻す」の確認判定は、SQL だけの教材も DB を使う Node の教材も、`watchDatabaseWrites` の `databaseWritten` と `inTransaction` を使う。
- 確認を出さない「初期の状態に戻す」の確定の途中は、`useResettingNotice`（`shared/notices/useResettingNotice.ts`）が警告の Toast を出す。
  - 確定の途中（`pendingReset.state` が `committing` の間）に次の操作を受けると操作をやめ、`warning`・`status` の Toast を出して戻し終えると消す。
  - 対象は保存、サンプルの切り替え、SQL の実行、Node の「実行」、「実行環境を再起動」とする。
  - 確定を始めた操作の時点では `committing` に移っていないため、その操作には出さない。
- Node の画面で確定の間の書き換えを戻した後のファイルへ当てられなかったときは、閉じるまで残る失敗の Toast（`danger`・`alert`）を出す。
  - `createNodePendingReset`（`features/ide/session/pending-reset.adapter.ts`）が失敗したパスを `failedPaths` に集める。  
    本文は `failedEditsMessage`（`features/ide/session/messages.logic.ts`）で組み立てる。
  - 名前の変更は変える前のパスを出し、同じパスは 1 件として数える。
  - 書き込みの失敗は後の同じパスへの書き込みが成功すると除き、名前の変更、ディレクトリの作成、削除の失敗は残す。
  - 次の確定待ちを始めるか、確認ダイアログから初期の状態に戻すとき、`failedPaths` を空にして Toast を消す。
- 単独のページで確定待ちの間にサンプルを切り替えて確定した後、ブラウザの「戻る」で bfcache から復帰したときは、ページを読み込み直して初期の状態を出す。  
  復帰の判定は `SampleMenu`（`shared/page-header/SampleMenu.tsx`）の `pageshow` で行う。
- SQL の入力欄（`shared/sql/input/SqlEditor.tsx`）は、確定待ちが始まる前の確定に成功した回数（`commits`）を保持し、確定待ちが終わったときの回数と比べることで確定と取り消しを見分ける。  
  確定したときは入力中の状態を引き継いでカーソルを保ち、取り消したときは始まる前の状態へ戻す。
- DB を使うプロジェクトの DB は、埋め込みの ID ごとに `idb://node/<埋め込みの ID>` に保存する。  
  デフォルトのプロジェクトと `sql` のプロジェクトは保存しない。  
  保存の印と消し方は [@fukuemon/sql-runtime](../../packages/sql-runtime/DesignDoc.md#constraints) にある。
- 保存する DB は、保存名ごとの Web Locks により 1 つのタブだけが開く。  
  ほかのタブからの SQL の実行、テーブルの一覧と ER 図の読み込み、Node のコードの接続は、ほかのタブが使っている理由のエラーになる。  
  先のタブを閉じた後は次の要求から使え、別のタブで「このタブで使う」を押すと先のタブの DB を閉じて切り替えられる。  
  別のタブが使っている状態は `in-use` と `switched` とし、`isDatabaseUnavailable`（`src/shared/sql/database-access.logic.ts`）の 1 か所で決める。  
  DB を切り替えるきっかけは「このタブで使う」だけとし、切り替えの状態は DB ごとに 1 つ持つ（`src/shared/sql/takeover.adapter.ts`）。  
  切り替えの間に終わった SQL が成功しても、その結果は結果の欄に持たない。
  - ルートの ADR: [one-tab-per-database](../../docs/adr/one-tab-per-database.md)
- Node の画面で「初期の状態に戻す」の削除を行うときは、ロックの取得、書き換えた印の読み直し、別のタブの保存の確認、確認、Node と DB の間の中継の解除、削除の順に進む。  
  別のタブの保存の確認は、`discardOtherTabs` のときは飛ばす。  
  消せなかったときは中継を張り直す。  
  単独のページと記事の埋め込み枠のどちらでも、`clearSaved`（`features/ide/session/launch/relaunch.adapter.ts`）の 1 か所で行う。  
  ロックを取れないときは、DB もファイルも変えずに失敗する。  
  SQL だけの画面で DB を消す戻し操作も、ロックを取れないときは DB も保存した SQL も変えずに失敗する。
- SQL だけの画面で確認を出さずに戻す操作は、保存した SQL だけを消し、DB を消さないので、ロックを取らない。
- 保存する DB を書き換えたかは、`localStorage` に埋め込みの ID ごとの 2 つのキーで残す。保存しない DB には書かない。
  - `written` 用は `fukuemon-playground:database-written:node/<埋め込みの ID>` に値 `written` を書く。  
    `clean` 用は `fukuemon-playground:database-clean:node/<埋め込みの ID>` に値 `clean` を書く。
  - 両方のキーがあるときは `written` のキーを優先する。
  - `written` のキーは、DB を書き換えた扱いになったときに書き、「初期の状態に戻す」で DB を消せたときだけ、その直後に消す。  
    保存した SQL かファイルの削除は待たない。
  - `clean` のキーは、読み込みを終えて要求が無いときと、送った要求を全て判定して書き換えが無かったときに書く。  
    `written` のキーがあるときと、すでに書き換えた扱いのときは書かない。
  - DB に要求を送る前は `clean` のキーを消す。  
    「初期の状態に戻す」で DB を消せたときは、2 つのキーとも消す。
  - 印が無いときは、`indexedDB.databases()` に DB があれば書き換えた扱い、無ければ書き換えていない扱いにする。  
    結果が出るまでと、一覧を調べられないとき、`localStorage` を読み書きできないときは、書き換えた扱いにする。
  - 初めて開き、DB の準備が終わる前にタブを閉じると、IndexedDB に DB だけが残って印が無いことがある。  
    次に開いたときは印が無く DB がある扱いになるため、書き換えた扱いにし、「初期の状態に戻す」で確認ダイアログを出す。
  - `runtimes=sql` で開いた Node の教材も同じ 2 つのキーを読み書きし、`written` のキーがあるときとすでに書き換えた扱いのときは `clean` を書かない。  
    前に開いたときの印も画面の `databaseWritten` に反映する。
  - 別のタブが DB を使っていて断った要求は、書き換えの判定にも書き換えた印にも含めない。
  - タブは、ロックを取った直後、DB を作る前に、書き換えた印を読み直す（`database-written-mark.ts` の `reread`）。
  - 2 つのタブが同時に要求を送って片方の判定前に終了する場面と、DB の削除が終わってから印を消すまでの間にほかのタブが新しい DB に書き込む場面は、Web Locks を使えるブラウザでは起きない。  
    Web Locks を使えないブラウザでは、片方が `clean` を書くことや `written` のキーを消すことで、次に開いたときに書き換えた扱いにならない制約が残る。
- PGlite は、SQL のパネルだけの画面では開いたときに、Node の実行環境と一緒のページでは初めて使うときに読み込む。
  - ADR: [pglite-load-timing](adr/pglite-load-timing.md)

保存と「初期の状態に戻す」の画面の挙動は [playground-code](../../docs/screens/playground/playground-code.md) と [playground-code-reset-dialog](../../docs/screens/playground/playground-code-reset-dialog.md) にある。  
切り替えの確認は [playground-code-sample-switch-dialog](../../docs/screens/playground/playground-code-sample-switch-dialog.md) と [article-detail](../../docs/screens/articles/article-detail.md) にある。

### 実行環境と origin

Node の実行環境は unkernel で起動する。  
教材の ID は、埋め込みの ID かサンプルの ID から `materialIdOf`（`src/domain/project/material-id.ts`）で決める。

unkernel が使う 2 つの origin（`RUNTIME_IMAGES_ORIGIN` と `PREVIEW_ORIGIN`）の用途と配信の構成は [プレイグラウンドの仕組み](../../docs/guide/playground.md#全体の構成) にある。  
環境ごとの定数の値は `src/shared/lib/runtime-origins.ts` にある。  
開発サーバーと dev のビルドは、環境変数 `VITE_RUNTIME_IMAGES_ORIGIN` と `VITE_PREVIEW_ORIGIN` で値を替えられる。

### ローカル環境で Node の実行環境を動かす

配信中の 2 つの origin は、`localhost` のページからのリクエストを受けない。  
ローカル環境では、`apps/runtime-images` と `apps/preview` を HTTPS で起動して、その origin を渡す。  
コマンドはリポジトリのルートで実行する。

1. `localhost` の自己署名証明書を作成する。

   ```sh
   mkdir -p /tmp/fukuemon-https
   openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj /CN=localhost \
     -addext subjectAltName=DNS:localhost \
     -keyout /tmp/fukuemon-https/key.pem -out /tmp/fukuemon-https/cert.pem
   ```

2. 動かす教材のイメージを `dev-runtime-images.fukuemon.dev` から取得し、ローカル環境の R2 のエミュレーターに入れる。  
   `for` の行には、動かす教材の ID を並べる。  
   カーネルは Brotli で圧縮したまま入れ、ほかのファイルは圧縮せずに入れる。

   ```sh
   for id in react-vite; do
     base=https://dev-runtime-images.fukuemon.dev/images
     mkdir -p "/tmp/fukuemon-https/images/node"
     curl -fsS "$base/node/$id.json" -o "/tmp/fukuemon-https/images/node/$id.json"
     files=$(node -p 'const m = require(process.argv[1]); [m.kernel.path, m.os.path, m.nm.path].join("\n")' "/tmp/fukuemon-https/images/node/$id.json")
     for key in "node/$id.json" $(echo "$files"); do
       mkdir -p "$(dirname "/tmp/fukuemon-https/images/$key")"
       case $key in
         *.wasm) encoding=br ;;
         *) encoding=identity ;;
       esac
       curl -fsS -H "Accept-Encoding: $encoding" "$base/$key" -o "/tmp/fukuemon-https/images/$key"
       pnpm --filter @fukuemon/runtime-images exec wrangler r2 object put "fukuemon-dev-runtime-images-dev/images/$key" \
         --env dev --local --file "/tmp/fukuemon-https/images/$key"
     done
   done
   ```

3. 1 つ目のターミナルで、イメージの origin を起動する。

   ```sh
   pnpm --filter @fukuemon/runtime-images exec wrangler dev --env dev --port 8791 \
     --local-protocol https \
     --https-key-path /tmp/fukuemon-https/key.pem --https-cert-path /tmp/fukuemon-https/cert.pem \
     --var ALLOWED_ORIGIN:http://localhost:5173
   ```

4. 2 つ目のターミナルで、プレビューの origin を起動する。

   ```sh
   pnpm --filter @fukuemon/preview run build
   pnpm --filter @fukuemon/preview exec wrangler dev --env dev --port 8792 \
     --local-protocol https \
     --https-key-path /tmp/fukuemon-https/key.pem --https-cert-path /tmp/fukuemon-https/cert.pem \
     --var TOOL_ORIGIN:http://localhost:5173
   ```

5. 3 つ目のターミナルで、開発サーバーを起動する。

   ```sh
   VITE_RUNTIME_IMAGES_ORIGIN=https://localhost:8791 VITE_PREVIEW_ORIGIN=https://localhost:8792 \
     pnpm --filter @fukuemon/playground run dev
   ```

6. この証明書を許可した Chrome を専用のプロファイルで起動する。証明書を OS に登録しないまま、Service Worker を登録できる。

   ```sh
   spki=$(openssl x509 -in /tmp/fukuemon-https/cert.pem -pubkey -noout |
     openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | openssl base64)
   "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
     --user-data-dir=/tmp/fukuemon-https/chrome \
     --ignore-certificate-errors-spki-list="$spki" \
     "http://localhost:5173/code/?runtimes=node&sample=react-vite"
   ```

### 起動から実行まで

単独のページと記事の埋め込み枠での、プロジェクトの読み込みから起動コマンドの実行までの全体の流れは [プレイグラウンドの仕組みの起動の流れ](../../docs/guide/playground.md#起動の流れ) にある。  
ここでは、起動に伴う画面の状態の扱いと細部を書く。

- `bootUnkernelRuntime`、`npm install`、起動コマンドは、起動の Promise を持つ `src/features/ide/session/` のモジュールが進める。  
  React のコンポーネントは Effect の中でプロセスを起動しない。
- `apps/playground` は、`@fukuemon/node-runtime` が `onNotice` で出す起動の知らせを受け取らない。  
  `packages-reset`、`packages-reset-after-failure`、`not-persisted`、`not-persisted-browser` のいずれも画面に出さない。
- 記事の埋め込み枠では、起動前と起動中のファイル操作を `draft-table.logic.ts` と `draft-files.adapter.ts` のファイルの表で受け付ける。  
  エディタとツリーには `workspace-files.adapter.ts` が変わらない操作のインターフェースを渡す。
  - 起動に渡した表の写しと起動後の表の差を `flush-draft.adapter.ts` で実行環境へ書き、差が空になるまで繰り返す。
  - 差が空になったら、`await` を挟まずに表の保存監視を止め、実行環境の保存監視を付け、書き込み先を実行環境へ切り替える。
  - 反映に失敗するか 1 回の書き込みが上限を超えたときは、起動した実行環境を破棄して `bootFailed` を立て、書き込み先は表のまま編集と保存を続ける。
  - 起動し直すときは、作業ディレクトリを読み始めてからの書き換えを控えて読んだファイルに重ねて表へ戻し、破棄と起動の間の編集も同じ順で新しい実行環境へ反映する。  
    前の実行環境の停止が終わらなければ 5 秒で待つのをやめ、編集中のコードを残したまま次の起動へ進む。  
    待つのをやめた後に前の停止が終わるか失敗しても、新しい実行環境に影響しない。
  - 記事の埋め込み枠だけで `createWorkspaceFiles` が `editRefusalOf`（`draft-table.logic.ts`）で操作を断る。単独のページには当てない。
  - エディタは起動や起動し直しで作り直さず、初期の状態に戻したときだけ `key` を替える。
- 単独の画面では、`write-order.adapter.ts` と `visitor-files.adapter.ts` が、同じパスか配下の関係にあるパスへの書き込み、ディレクトリの作成、名前の変更、削除を、呼んだ順に 1 つずつ実行する。
  - エディタの読み込みは、先に呼んだそれらの操作の後に実行し、待ち時間の上限は無い。  
    先に呼んだ操作が終わらない間は読み込みも終わらず、エディタは読み取り専用のままになるが、起動し直すと開ける。
  - 起動し直しと初期の状態に戻す操作で捨てた操作は実行せず、`useFileOperations.ts` はツリーの選択とタブも動かさない。
  - ファイルの名前の変更が前の書き込みを待つ間にさらに打った文字は、名前の変更の後に元のパスへ書く。  
    元の名前のファイルがもう一度でき、後から打った文字はそのファイルに入る動きを受け入れる。
  - ファイルの削除が前の書き込みを待つ間にさらに打った文字は、削除の後に同じパスへ書く。  
    消したファイルが打った中身でもう一度できる動きを受け入れる。
- 単独の画面でも記事の埋め込み枠でも、上下か左右に並べる配置と、タブで切り替える配置の間で替わるときに、ファイルのエディタと SQL の入力欄は作り直される。
  - 狭い配置と低い配置の間では、同じ部品（`NarrowPanes` と `SqlConsoleTabs`）を使うので作り直さない。
  - 元に戻す履歴とカーソルの位置は、配置より上で持つ `editorStates` と `sqlEditorStates` に残す。
  - フォーカスを引き継ぐ印（`shared/code-editor/carried-focus.ts`）も配置より上で持つ。
  - `NodeLayout` はファイルのエディタ用の `carriedFocus` と SQL の入力欄用の `carriedSqlFocus` を、`SqlOnlyView` は SQL の入力欄用の `carriedFocus` を持つ。
  - 直前に入力欄にフォーカスがあり、配置が替わった後も同じ入力欄が見えるときだけ、`CodeEditor` は `focusOnMount` で、`SqlEditor` は `CarriedSqlFocusContext` でフォーカスを戻す。
  - フォーカスの引き継ぎは同じ描画で作り直す入力欄にだけ使い、`EditorPane` の Effect と `SqlEditor` の後始末の `queueMicrotask` で印を下ろす。
  - フォーカスを戻したときは、`keep-cursor-visible.ts` の `scrollCursorLine` で縦だけスクロールする。
  - 記事の埋め込み枠で配置が替わるときのフォーカス移動は、入力欄を `useKeepInputFocus`（`controlsPanes` が替わって隠れるとき）、入力欄でない操作を `useKeepControlFocus` が扱う。  
    どちらも `infrastructure/article-link/useArticleFrameFocus.ts` から呼ぶ。
  - Node の画面で「初期の状態に戻す」によるエディタの作り直しでも、`focusOnMount` と `scrollCursorLine` を使う。
  - `document.hasFocus()` を見るのは記事の埋め込み枠だけで、埋め込み枠の中かどうかは `EmbeddedEditorContext` で渡す。
- `session/launch/log-terminal.adapter.ts` は、`CommandLog`（起動コマンドと自動の `npm install` の行の並び）と `ShellTerminal`（シェルの出力と入力）を分けて持つ。
  - `CommandLog`（ログ）は `log-lines.logic.ts` が行を組み立て、`LogView`（`terminal/LogView.container.tsx`）が描画する。書き直しの途中の行と解析の状態はコマンドごとに持つ。
  - `ShellTerminal`（ターミナル）は `useShellTerminal`（`terminal/useShellTerminal.ts`）が xterm.js で描画する。
- `src/domain/project/restore-lock.logic.ts` は、起動に渡すファイルに足りない `package-lock.json` を足す。  
  `features/ide/session/launch/runtime-launch.adapter.ts` の `bootOptions` が起動の前に呼ぶ。
  - `package-lock.json` が無く、`package.json` の依存の宣言が開いているプロジェクト（`project.files`）の `package-lock.json` の `""` の項目と同じときに足す。
  - サンプルだけでなく、`package-lock.json` を持つ記事のプロジェクトにも当たる。
  - `package-lock.json/` で始まるパスがあるときは足さない。
  - `project.files` に `package-lock.json` が無いとき、`package.json` を読めないとき、`package.json` に `overrides` か `workspaces` があるときは足さない。
  - 初回の起動、起動し直し、記事の枠の起動で同じく足す。  
    訪問者が消した `package-lock.json` は、起動し直すと戻る。
  - 足したファイルはファイルの一覧に出て、次の保存でレコードに書き込まれる。  
    記事の枠では起動前のファイルの一覧に出ず、起動後に出る。
- `src/features/ide/session/launch/install-skip.logic.ts` は、入っている依存が作業ディレクトリのとおりかを判定する。  
  `package.json` と `package-lock.json` を `node_modules/.package-lock.json` と比べ、一致するときは自動の `npm install` を省く。  
  `package.json` に `overrides` か `workspaces` があるときは省かない。  
  `node_modules` か `node_modules/@<scope>` の直下に npm の退避先のディレクトリ（`.<名前>-<英数字 8 文字>`）が残っているときも省かない。  
  依存の宣言と `package-lock.json` の比較には `domain/project/restore-lock.logic.ts` を使う。
- `src/features/ide/session/launch/runtime-launch.adapter.ts` の `startInstall` は、自動の `npm install` を 180 秒で止める。  
  開始から `INSTALL_TIMEOUT_MS` で終わらないときにプロセスを止め、ログに終了コードの行を足さない。  
  止めてから 2 秒のうちに終わらないときは、出力をログから切り離して失敗にする。  
  止めた後は `startup` を `install-failed`（`timedOut: true`）にし、起動コマンドを実行しない。
  - ADR: [node-runtime-boot](adr/node-runtime-boot.md)
- 起動コマンドは `start` の順に起動し、前のコマンドの終了を待たない。  
  1 つ目を始められなくても 2 つ目を起動する。  
  前のコマンドが待ち受けていたときは、そのポートが一覧から消えるのを最大 2 秒待ってから起動する（`portsClosed`）。
- `NodeSession` は、今の実行で画面が出たか（`screenShown`）と、起動コマンドが失敗で終わった回数（`startFailures`）を持つ。  
  エラーの件数を消す操作の回数（`errorClears`）、実行と実行環境の起動し直しを始めた回数（`launches`）、実行環境を替えている間か（`replacing`）も持つ。  
  `launches` は始めたその場で増え、保存の後の自動の再実行でも増える点が `errorClears` と違う。  
  ただし、保存を待つ間に「実行」を呼んだときは、その保存の後の自動の再実行で増えない。  
  `run` は `busy` の間に呼んでも増える。  
  `restart` と `reset` は `busy` の間に呼ぶと増えない。  
  `screenShown` は起動コマンドを実行するたびに `false` に戻し、`PortFrame` が中継ページの `preview:loaded` で `true` にする。
- 前からあるサーバーの画面とは、画面が出たことがあり、今も待ち受けていて、止めたか終わった起動コマンドのものでない画面である。
- 起動コマンドのポートは隠している間も 30 秒を数える。
- 起動し直しで破棄する実行環境のコマンドの終了は `startFailures` に数えない。  
  `replacing` は起動し直しか初期の状態に戻す操作を始めてから実行環境が替わるまで `true` にし、その間の前の実行環境のエラーを数えない。
- 起動した `NodeRuntime` は `@fukuemon/runtime-bridge` に登録し、DB を使うプロジェクトでは中継が待ち受けるまで `ready()` を待ってから起動コマンドを実行する。  
  登録を外す関数は、単独のページでも記事の埋め込み枠でも実行環境ごとに持つ（`features/ide/session/launch/runtime-launch.adapter.ts`）。
- 起動コマンドの終了を待ち切れないときの出力の切り離しは `log-terminal.adapter.ts` の `detach` が行う。  
  自動の実行、ボタンの実行、手動保存後の再実行は 1 つのキューに並べる。
- 「実行環境を再起動」は、古いインスタンスの `files.readAll` の結果で新しいインスタンスを起動し、保存したファイルがあるときと同じに扱う。
  - 単独の画面では、読む前に待っている書き込みが終わるのを、読み込みの 5 秒とは別に 5 秒まで待つ。  
    書き込みの待ちが上限を過ぎたときも、読み込みができれば読んだ中身で起動する。
  - 読めないときと、5 秒で読み終わらないときは、最後に読めた結果で起動する。  
    最後に読めた結果が無ければ、前に起動したときのファイルで起動する。
  - ADR: [restart-with-current-files](adr/restart-with-current-files.md)
- 訪問者は、ターミナルで実行環境のシェルを制限なしで使う。
  - ADR: [unrestricted-shell](adr/unrestricted-shell.md)

SQL のパネルだけの画面は Node の実行環境を起動しない。  
`src/features/sql-client/session.adapter.ts` が、埋め込みの ID ごとに 1 つの `SqlSession` を作る。  
作成時に `SqlDatabase` を `@fukuemon/runtime-bridge` に `sql` として登録する。  
DB を使う `node` のプロジェクトを `runtimes=sql` で開くときは、Node の実行環境と同じ IndexedDB の DB に SQL を送る。

起動、ファイル操作、配置の切り替え、起動し直しの画面の挙動は [playground-code](../../docs/screens/playground/playground-code.md) にある。

## Constraints

- ツリー、タブ、ダイアログは既存のコンポーネントとキー操作を保つ。  
  ファイルの一覧の印は行の差分の表を作らず `sameLines` で判定し、エディタは行の差分を求める（どちらも `shared/lib/line-diff.logic.ts`）。
  - ファイルの一覧の印の判定は `features/ide/state/file-marks.logic.ts` に置く。
- エディタは CodeMirror の keymap で、ほかの場所は Mantine の hook を使わずに `shared/lib/useShortcuts.ts` の `useShortcuts` でキーを受ける。
  - `defaultPrevented` が真のときは処理しない。ただし `defaultPrevented` が真でも `?` は扱う。
- 画面は実行環境の全体の状態を表示しない。  
  起動の後に動かなくなったときは、訪問者が「実行環境を再起動」で起動し直す。
- `public/_headers` は Cloudflare でだけ働く。  
  `vite.config` は `vp dev` と `vp preview` でも、`/code/` と DB の Web Worker のスクリプトに同じヘッダを返す。
  - ルートの ADR: [cross-origin-isolation-scope](../../docs/adr/cross-origin-isolation-scope.md)
- DB の Web Worker のスクリプト（`/assets/pglite-worker-*`）には `Cross-Origin-Embedder-Policy: require-corp` だけを返す。  
  `/code/` のページは COEP を返さない Web Worker のスクリプトを読まない。
- 実行環境の package が React、`@fukuemon/ui`、`@fukuemon/playground-project` に依存しないことは、package の依存の宣言と knip が確認する。
- `apps/playground` が `unkernel` を直接 import しないことも、package の依存の宣言と knip が確認する。
- プレビューの 30 秒の上限は、プレビューのページそのものが読み込まれないときだけ働く。
  - 応答しないサーバーの判定は、プレビューに入れるスクリプトが送るメッセージで行う形に替える。まだ実装していない。

ファイルの一覧、エディタ、キー操作の画面の挙動は [playground-code](../../docs/screens/playground/playground-code.md) にある。

## Open Questions

### 未実装

- プレビューで応答しないサーバーのメッセージ判定（[Constraints](#constraints)）
