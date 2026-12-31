---
type: feature-design
title: プレイグラウンド
description: apps/playground の目的、範囲、パスと runtimes、ディレクトリと import の向き、React のツリーと状態の置き場、プロジェクトの読み込み、保存、起動から実行までの流れ、制約
status: draft
governs:
  - apps/playground/
verified_commit: unverified
---

# プレイグラウンド

## Purpose

プレイグラウンドは、訪問者がブラウザの中でコードと SQL を動かすツールを、`play.fukuemon.dev` で提供するアプリである。  
使う実行環境は、search params の `runtimes` で選ぶ。  
記事は、ツールのページを iframe で埋め込み、訪問者は同じページをトップレベルでも開ける。

全体の構成とホスト名は [fukuemon.dev Design Doc](../../docs/design/DesignDoc.md) に、実行環境の並べ方とつなぎは [プレイグラウンドのコードの実行環境の Design Doc](../../docs/design/features/playground-code/DesignDoc.md) にある。  
実行環境ごとの処理は、次の package が持つ。

- [@fukuemon/node-runtime](../../packages/node-runtime/DesignDoc.md): unkernel で動く Node と、記録の store
- [@fukuemon/sql-runtime](../../packages/sql-runtime/DesignDoc.md): Web Worker の PGlite
- [@fukuemon/runtime-bridge](../../packages/runtime-bridge/DesignDoc.md): 実行環境を登録する口と、Node のコードと PGlite のつなぎ
- [@fukuemon/playground-project](../../packages/playground-project/DesignDoc.md): プロジェクトの JSON と記事の枠で受け渡すメッセージの型と schema

## Scope

持つもの。

- アプリのパス、ディレクトリと import の向き
- ツールのページの React のツリーと、状態の置き場
- プロジェクトの読み込みと、読めないときの表示
- 訪問者のファイルの保存
- 起動から実行までの流れと、動かせないブラウザでの表示

持たないもの。

- 実行環境ごとの型、store、記録の形。上の 4 つの package が持つ。
- AI のエージェントからの操作の名前、許可、確認、記録。[AI からの操作の Design Doc](../../docs/design/features/ai-operations/DesignDoc.md) が持つ。
- キャンバスとスライドのエディタの中の構成。ディレクトリを並べる位置だけを書く。
- 画面の配置と見た目。[画面仕様書](../../docs/screens/playground/playground-code.md)と [packages/ui/DESIGN.md](../../packages/ui/DESIGN.md) が持つ。

## Structure and Flow

### アプリとパス

`apps/playground` は、Vite の React のアプリである。HTML のエントリーポイントは `code/index.html` と `licenses/index.html` の 2 つで、それぞれが 1 つの React のツリーになる。  
ADR: [コードを動かすツールを /code/ の 1 つの画面にまとめ、使う実行環境を search params で選ぶ](adr/code-screen-and-runtimes.md)

| パス         | 中身                                                    |
| ------------ | ------------------------------------------------------- |
| `/code/`     | コードの実行環境。cross-origin isolation のヘッダを返す |
| `/licenses/` | 配るイメージの部品のライセンスとソースの場所            |
| `/`          | `https://fukuemon.dev/playground` へリダイレクトする    |

- 開くプロジェクトは、クエリの `project` で指定する（`/code/?runtimes=node&project=<埋め込みの ID>`）。無いときは、Node の実行環境を起動するなら Node の、ほかは SQL のデフォルトのプロジェクトを開く。
- `runtimes` は、`node`、`go`、`sql`、`shell` をカンマで並べる。無いときと、知らない値だけのときは、4 つを選んだものとする。`go` は Node の実行環境も起動する。`shell` だけのときは、`node` と `sql` を選んだものとする。
- 出すペインは、`runtimes` で選んだものと、プロジェクトが動かせるものの重なりにする。重なりが空のときは、プロジェクトが見つからないことと、プレイグラウンドの一覧へのリンクを出す。
- 埋め込みかどうかは `window.self !== window.top` で判定する。埋め込みのときは、ページのヘッダの見出しを出さない。
  - ADR: [記事に埋め込むページとトップレベルで開くページを同じ URL にする](adr/same-url-for-embed-and-top-level.md)
- 記事のバーと接続していないときのペインの配置（`wide`、`narrow`、`short`）は、`shared/layout/` の `useLayoutMode` がページの幅と高さで決める。
  - ADR: [狭い画面ではペインをタブで切り替え、記事のバーがペインを切り替える枠では枠のタブを隠して選んだペインを表示する](adr/narrow-layout.md)
- エントリーポイントは、読み込みの初めに `@fukuemon/ui/ios-viewport` の `limitIosInputZoom` を呼ぶ。
  - ルートの ADR: [iOS と iPadOS の WebKit のときだけ、viewport に maximum-scale=1 を足して入力時の拡大を止める](../../docs/adr/no-input-zoom-on-ios.md)
- `code` と `licenses` の画面は、`@fukuemon/ui/color-theme` の `themeScript()` を `head` に埋め込み、最初の描画の前に実行する。
  - `vite.config.ts` の `colorThemeScript` が `head` の末尾に置く。先頭に置くと `meta charset` が先頭の 1,024 バイトより後ろへ押し出される。
  - `code` の明るさの切り替えは、単独の PC の配置で教材を開いた画面では帯の「…」メニューに `@fukuemon/ui` の `useThemeItems` で「自動」「ライト」「ダーク」を置く。  
    単独の狭い配置では帯の右端に `shared/theme/ThemeButton.tsx` を置く。  
    単独の PC の配置で教材を開けないときと `licenses` の画面では共通のヘッダーに `ThemeButton` を置き、埋め込みには置かない。
  - サイトへのリンクには選んだ明るさを `theme` パラメータで付ける（`useThemeChoice.ts`）。
  - URL の `theme`（`auto`、`light`、`dark`）は保存した値より先に使って `localStorage` の `fd-theme` に保存し、保存できたらほかの引数と `#` の後を残して履歴を増やさずに URL から除く。`light` と `dark` は `html` の `data-theme` に当て、`auto` と値が無いときは端末の設定に従う。
  - 保存できない端末では URL の `theme` を消さずに残し、その値を使う。ハイコントラストの設定（`forced-colors: active`）では値を保存して `data-theme` を付けず、画面の色を端末の設定に任せる。
  - エディタの色は CSS のトークンで決まる。ログとターミナルは `features/ide/terminal/color-scheme.adapter.ts` が `html` の `data-theme`（無ければ OS の設定）で配色を決める。
  - ルートの ADR: [ライトとダークの値を origin ごとに保存し、別の origin へは URL の theme で渡す](../../docs/adr/theme-passed-by-url.md)
- React Compiler を入れ、`memo`、`useMemo`、`useCallback` は計測して遅いと分かったときだけ書く。
  - ADR: [React Compiler を apps/playground にだけ入れる](adr/react-compiler.md)

### 記事との通信

記事と枠は別々に配信するため、両方で使う [@fukuemon/playground-project](../../packages/playground-project/DesignDoc.md) に、メッセージの型、バージョン、データを検証する schema を置く。  
埋め込みの ID やプロジェクトの JSON と同じく、両アプリが zod だけで検証できる。  
送受信と送信元の確認は各アプリ（プレイグラウンド側は `infrastructure/article-link/`）が行い、実行環境どうしをつなぐ `@fukuemon/runtime-bridge` は経由しない。

- ルートの ADR: [記事のバーと埋め込み枠で送信元を確認し、postMessage でペインを切り替える](../../docs/adr/article-bar-controls-embed-frame.md)

接続するのは、URL に `project` がある埋め込みの枠だけとする。  
枠は `event.origin` が記事の origin と、`event.source` が親の window と一致することを確認する。  
送信元、バージョン、データの形のどれかが違うメッセージは捨てる。  
記事も[枠の送信元を確認する](../web/DesignDoc.md#記事と埋め込み枠)。

- ペインの ID は `editor`、`preview`、`log`、`terminal`、`sql` とする。
- 記事から枠へ送るメッセージは `connect`、`show-pane`、`place-actions`、`place-close`、`set-typing`、`set-window-height` である。  
  ほかに `save`、`run`、`set-theme`、`prepare-switch` を送る。  
  `connect` は `controlsPanes`、`show-pane` は `pane` と `focus`、`place-actions` は `inFrame` と `request` を持つ。  
  `place-close` は `inFrame`、`set-typing` は `typing` と `hideFileTabs`、`set-window-height` は `low` を持つ。  
  `set-theme` は `theme`、`prepare-switch` は `requestId` を持つ。
- 枠から記事へ送るメッセージは `ready`（`project`、`panes`）、`state`、`install-state`、`actions-placed` である。  
  ほかに `close-placed`、`close-pane`、`expand`、`switch-result` を送る。  
  `state` は `project`、`pane`、`boot`、`running`、`canRun`、`save` を持つ。  
  `install-state` は `project` と `installing` を持つ。  
  `actions-placed` は `project` と `request` を持つ。  
  `close-placed` と `close-pane` は `project` を持つ。  
  `switch-result` は `requestId` と `result`（`ready`、`confirm`（`reason` 付き）、`blocked`）を持つ。
  - `install-state` は、`installing` が最後に知らせた値から変わったときに送る。
  - `ready` の直後の値は `false` とみなし、`npm install` の途中のときだけ送り直す。
  - SQL だけの教材は `install-state` を送らない。
- 画面を開く前に届いた `connect` は保持する。`save`、`run`、`prepare-switch` は、受ける登録が無い間は捨てる。
- `expand` は、エディタの `.cm-scroller` を押すか `.cm-content` に入力したときに、`ready` を送った後だけ送る。
- `prepare-switch` は確定待ちを確定し、実行せずに保存して判定する。確定で DB の確認ダイアログを出したときは `blocked`、戻せなかったときと判定が失敗したときは `confirm` を返す。
- 有効な `connect` を受けた枠がペインのタブを隠すのは、`controlsPanes: true` のときと、画面のキーボードで入力している間（`typing`）である。入力中は `controlsPanes` の値によらずタブを隠し、キーボードを閉じると戻す。
  - `controlsPanes: true` の枠は、幅と高さにかかわらずタブの帯を出さない狭い配置にする。`place-actions` の `inFrame` が真のときは帯の「実行」とエディタの「保存」（SQL だけの教材は入力欄のタブの帯の「保存」）を出し、描いた後に同じ `request` で `actions-placed` を返す。`inFrame` が偽のときと `place-actions` を受ける前は、どちらも出さない。`place-actions` を受ける前は状態の行を残し、`inFrame` の値によらず `place-actions` を受けると状態の行を出さない。`inFrame` が偽になって「保存」と「実行」が記事のバーへ移るとき、枠の帯のそのボタンにあったフォーカスは選んでいるペインへ移す（`shared/layout/useFocusPaneWhenActionsLeave.ts`）。「…」メニューは残り、Node は「保存」の項目を外して「実行環境を起動し直す」「キーの一覧」「保存の状態について」「ライセンス」と保存があるときの末尾の「初期の状態に戻す」を置く。SQL だけの教材の帯は教材の名前、`inFrame` が真のときの「実行」、「…」とする。「…」には「キーの一覧」「保存の状態について」と、保存や変更があるときの末尾の「初期の状態に戻す」を置き、結果の面に「SQL の切り替え」（結果、テーブル、ER 図）を出し、実行の行のボタンは出さない。
  - `controlsPanes: false` の接続した枠は、高さ 500px 以上なら幅にかかわらず上下の配置にし、高さ 500px 未満なら左の縦のタブの狭い配置にする。
    - Node の上下の配置は、上にファイルの一覧とエディタ、下に「プレビュー、ログ、コンソール、ネットワーク、ターミナル」（DB の教材は「SQL、ER 図」が続く）を並べ、初めは「プレビュー」を開く。  
      幅 48rem 未満ではファイルの一覧を閉じて始め、ネットワークの一覧と詳細を上下に並べる。
    - SQL だけの上下の配置は、上に入力欄、下に「結果、テーブル、ER 図」を並べ、件数と時間は結果の上に出す。
  - 上下の配置では、下のタブ、狭い配置のペイン、SQL の切り替えの選択をそろえる。
  - 未接続のときやバージョンが合わないときは、記事のバーに「記事」と「コード」の 2 つを残し、枠のタブで操作させる。
- `show-pane` で指定したペインを出し、要求があればフォーカスを移す。`save` は手動保存、`run` は「実行」と同じ処理を呼ぶ。
- 記事のページは、接続した枠へ値が変わったときと入力中に `ready` を受けたときに `set-typing`（`typing`、`hideFileTabs`）を送る。枠は `connect` を受けると入力中でない状態に戻す。
- `MESSAGE_VERSION` は 1 のままとし、`set-typing` を知らない枠は捨てて従来のまま操作できる。入力中に枠が隠す要素は「[React のツリーと状態](#react-のツリーと状態)」にある。
- 記事のページは、接続の後とウィンドウの高さが 500px の境目を越えたときに、記事の幅にかかわらず `set-window-height`（`low`）を送る。  
  枠は `infrastructure/article-link/article-connection.ts` で受け、`shared/layout/article-window.ts` の `lowArticleWindowStore` に保存する。  
  `MESSAGE_VERSION` は 1 のままとし、`set-window-height` を知らない枠はこのメッセージだけを捨てる。

### ディレクトリ

`apps/playground/src/` は、`fvsa` の層（[層と置き場](../../context/conventions/code-layers.md)）で分ける。  
`app/main.tsx` は `app/CodePage.tsx` を、`app/licenses-main.tsx` は `app/LicensesPage.tsx` を描画する。`CodePage.tsx` は、`open.ts` で URL からセッションを開き、2 つの機能の画面と読み込みの失敗の表示（`LoadError.tsx`）を切り替える。  
2 つの機能のページのヘッダが共有する部品は `shared/page-header/` に置く。  
共通のヘッダー、ページのヘッダー（`PageHeader.tsx`）、帯の左端の移動と「…」のサイト項目（`SiteRow.tsx`）、一覧へ戻る矢印、帯のクラスが当たる。  
「実行」、「保存」、保存の状態、教材の名前、キーの一覧、「…」のメニュー（保存の状態のヘルプを含む）、サンプルを切り替えるメニューも置く。  
実装の種類ごとのディレクトリ（`components/`、`hooks/`、`utils/`）を作らない。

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
        terminal/      ログと端末の表示、端末のキーと色
        state/         2 つ以上のディレクトリが読む Context、選択、ツリー、言語、エディタの状態
        session/       セッション
          launch/      起動、起動し直し、install、端末の接続
          save/        保存、下書き、読み戻し
      sql-client/      SQL のパネルだけの画面と、その状態
      licenses/        ライセンスのページ。起点の JSON の検証と取得、ライセンスとソースのリンクの表示
    infrastructure/
      article-link/    記事との postMessage 通信、接続とペイン要求の状態、操作の登録、切り替えの判定、枠の状態を計算するフック（useArticleFrame）、枠の中にフォーカスを保つフック（useArticleFrameFocus）
      database/        DB の書き換えと未確定のトランザクションの監視
      project/         埋め込みの ID、プロジェクトの JSON の読み込み
      persistence/     訪問者のファイルの保存、保存するレコードの型、IndexedDB から読んだ値の検証
    domain/
      database/        DB を書き換えたかの判定と印のロジック
      project/         デフォルトのプロジェクト、ヘッダに出すプロジェクトの名前と保存の状態の文、サンプルを切り替える前に確かめるかの判定、unkernel のイメージを引く教材の ID、保存しないファイルの規則、保存の上限、保存と起動し直しで読む範囲
      locks/           node-http、react-hono、react-vite に同梱する package-lock.json（hono は materials/samples/hono/）
      runtime/         実行環境の選択の判定のうち、I/O を持たない計算
      samples/         サンプルごとのファイルの定義と、サンプルの一覧、URL、検索、保存の範囲の判定（samples.ts）
    shared/
      code-editor/     CodeMirror 6 の拡張の組み立てと、エディタの状態の保持
      key-bar/         コードと SQL の入力欄のキーの列（KeyBar）、出し方の判定（useKeyBarTarget）、実行の受け渡し（key-bar-store）
      layout/          配置の判定（useLayoutMode）、入力中の状態（typing.ts、standalone-typing.adapter.ts）、狭い配置のフォーカスの移り先、タブとドロワーの印、アイコン
      lib/             このビルドが使う origin（SITE_ORIGIN、RUNTIME_IMAGES_ORIGIN、PREVIEW_ORIGIN）、行の差分（line-diff.logic.ts）、手動保存、ショートカット
      notices/         下端の状態の行の枠（StatusBarFrame）、通知の面（NoticeSurfaces）、フォーカスの戻し先、手動保存と遅延確定 Toast のフック
      page-header/     共通のヘッダー、ページのヘッダー（PageHeader）、帯の左端の移動と「…」のサイト項目（SiteRow）、戻る矢印、帯、「実行」、「保存」、保存の状態、教材の名前、キーの一覧、「…」のメニュー（保存の状態のヘルプを含む）、サンプルのメニュー、確認のダイアログの testid
      sql/             SQL の入力欄、実行の行、結果の欄、狭い配置のタブ、結果の表、実行計画のツリー。実行の状態とタブの選択はフックが持つ
      store/           2 つの機能が使う store の作成（createStore）、store を React で読むフック（useStore）、遅延確定の状態（pending-reset）
      theme/           明るさの切り替えボタン（ThemeButton）とリンクへの theme パラメータ付与（useThemeChoice）
```

- 機能は互いに import せず、並べるのは `app/` だけとする。
- `features/licenses/` は `@fukuemon/node-runtime` を import せず、起点の JSON を自分で検証する。`@fukuemon/node-runtime/unkernel` を import するのは、`features/ide/session/launch/runtime-backend.adapter.ts` だけである。
- 2 つの機能が使う store の作成（`createStore`）と、store を読むフック（`useStore`）は、`shared/store/` に置く。
- `shared/page-header/` は、`infrastructure/` と `domain/samples/` の値を import しない。サンプルの一覧と URL（`SAMPLE_OPTIONS`）は、2 つの機能が `domain/samples/` から読んで props で渡す。
- キャンバスとスライドのエディタは、`src/` の同じ階層に並べる。中の向きは [キャンバスの Design Doc](../../docs/design/features/canvas/DesignDoc.md#ディレクトリ) と [スライドの Design Doc](../../docs/design/features/slides/DesignDoc.md#ディレクトリと依存) にある。
- `shared/code-editor/` は、2 つの機能、スライドのエディタ、`shared/sql/` が共有し、`documents/` を import しない。
- `shared/layout/` は、React、`@fukuemon/ui`、および同じ `shared/` のモジュールだけを import する。
- 実行環境の処理は実行環境ごとの 3 つの package に、実行環境の間のつなぎは `@fukuemon/runtime-bridge` に置き、4 つの package は型、store、関数だけを持つ。React のコンポーネントと、store を React で読む処理は、`apps/playground` に置く。
  - ルートの ADR: [実行環境ごとの package と、実行環境の間をつなぐ package を置き、記録を store で、操作を関数で公開する](../../docs/adr/runtime-packages-and-bridge.md)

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

- 次の 2 つは、型だけを import する。
  - `shared/sql/` から `@fukuemon/sql-runtime`
  - `infrastructure/persistence/` から `infrastructure/project/`
- `domain/` は `@fukuemon/node-runtime` から型と純粋な関数だけを import する。
- `app/` と機能は `@fukuemon/sql-runtime/worker` の `createBrowserDatabase` を値として import する。
- 訪問者のファイルの保存と `@fukuemon/node-runtime` をつなぐ処理は、`features/ide/session/` が持つ。`shared/sql/` は `infrastructure/persistence/` を import せず、入力欄の値を props で受け取る。
- `apps/playground` の `package.json` には、`unkernel` を依存として書かない。

### React のツリーと状態

- Context は `src/features/ide/state/` に 3 つ置く。`<Context>` を provider として書き、`use(Context)` で読む。
  - 実行環境のインスタンスを、起動の Promise で渡す Context。開いたプロジェクトと、DB を使うプロジェクトの PGlite も一緒に渡す。記事の枠では起動前からファイルを編集できるよう、エディタはこの Promise の完了を待たない。
  - 画面の選択の状態を渡す Context。状態は `NodeLayout` が `useReducer` で持つ。
  - エディタの状態を渡す Context。`useEditorStatus.ts` の `EditorStatusContext` で、provider は `NodeLayout`（`features/ide/layout/NodeLayout.container.tsx`）に置く。`EditorStatusStore` が、ステータスバーに出す開いているファイルの情報と開いた直後のフォーカスを持つ。
  - ADR: [コードの実行環境の画面の状態を props と Context で渡し、状態管理のライブラリを入れない](adr/screen-state-with-context.md)
- ペインのコンポーネントが実行環境を読み、`@fukuemon/ui` の Case と `shared/sql/` に素の値の props を渡す。Case と `shared/sql/` は、`NodeRuntime` の型を import しない。
- store は `useSyncExternalStore` で読む。Effect の中で `setState` を呼んで、記録を写さない。
- `use` に渡す Promise は、React の外のモジュールが、URL の search ごとに 1 つ作って持つ。プロジェクトの JSON の Promise は `src/infrastructure/project/` が、起動の Promise は `src/features/ide/session/` が持つ。
- `Suspense` の境界はペインごとに置き、fallback は同じ Case に `state` の `pending` を渡したものにする。
- タブで切り替えるペインは `Activity` で包み、隠している間の記録は store が持つ。ログは `CommandLog` の store から行を描画し、xterm.js を使うターミナルは `Activity` で隠すと破棄されるので、ターミナルのタブに戻したときに作り直し、出力を書き直す。
- 実行中かどうかは、Node の実行環境では `useTransition` で、SQL のパネルだけの画面では `src/features/sql-client/` のモジュールの store で持つ。
- 読み込み直しを見分ける印は、`src/features/ide/session/launch/` の React に依らないモジュールが、Node の実行環境を起動するときに 1 度だけ読み、`pagehide` と `pageshow` で書く。iOS と iPadOS かは `@fukuemon/ui` の `isAppleTouchDevice` で見分ける。
  - 印のキーは、訪問者のファイルの保存のキー（`workspaceKey`）ごとに分ける。記事の枠で教材を切り替えても、別の教材の印を読んだり消したりしないためである。
  - sessionStorage の取得か書き込みが例外を投げたときは、読み込み直しと判定せず、例外を起動と入力の処理に伝えない。
  - 印が残っていたかと、保存したファイルが残っていたかは、起動の Promise と同じモジュールの store に置き、ページのヘッダが読んで `Toast` として出す。「実行」と「実行環境を起動し直す」で store から消す。
  - install の前の注意は、ターミナルへの入力を 1 行ずつ組み立てるモジュールが、Enter の行を当てて同じ store に置く。1 つのタブで 1 回だけ出すため、出したことを sessionStorage に置く。sessionStorage を使えないときは、出したことをページのメモリで覚え、そのページで 1 回だけ出す。
    - 行の組み立ては、左右の矢印、Home、End でカーソルの位置を追い、Ctrl+C と Ctrl+U で行を空にする。
    - 上下の矢印、Tab、Alt と組んだキーのような、シェルの行を知れない入力の後は、その行を Enter まで当てない。履歴と補完で入れた行と同じく、組み立てた行が正しいと言えないときは注意を出さない。
    - Toast の置き場は `ToastViewport` が [知らせの出し分け](../../packages/ui/design/components.md#知らせの出し分け)の規則で決め、端末の入力の行は `NoticeSurfaces`（`shared/notices/NoticeSurfaces.tsx`）が避ける矩形として渡す。
  - 判定は単体テストで確認し、次の場面を含める。
    - 同じタブの記事で、別の教材を順に開く。先の教材の印で、後の教材に知らせを出さない。
    - 同じタブの記事で別の教材へ切り替えて片方だけを読み込み直す。他方の教材の印で知らせを出さず、他方の印を消さない。
    - sessionStorage の取得と書き込みを、それぞれ失敗させる。知らせを出さず、起動を続け、入力したコマンドを送る。install の前の注意は、そのページで 1 回だけ出す。
    - IndexedDB を読めないときは、印の失敗と別の場面として、「残っていませんでした」の本文を出す。
  - ADR: [iOS と iPadOS のときだけ、sessionStorage の印で pagehide を通らない読み込み直しを見分け、知らせを出す](adr/memory-reload-notice.md)
- CodeMirror 6 の拡張の組み立ては `src/shared/code-editor/` の 1 か所に置く。エディタのフォーカスの輪は、キーの操作でエディタに入ったときだけ引き、押して入ったときはカーソルと今の行の面で示す。エディタと SQL の入力欄は、高さが変わったときに入力欄にフォーカスがあれば、カーソルの行まで縦だけを送り、横の位置は変えない（`keep-cursor-visible.ts`）。隠れていた高さ 0 のペインを出したときは送らない。フォーカスがある入力欄の高さが一時的に 0 になったときは、0 になる直前と違う高さに戻ったときだけカーソルの行まで送り、同じ高さに戻ったときは送らない。
- キーの列は、出している間、書き込む先の入力欄が見えるかを `ResizeObserver` と `checkVisibility()` で判定し直す（`shared/key-bar/useKeyBarTarget.ts`）。見えなくなると列を外し、見えない入力欄はキーで書き換えない（`shared/key-bar/KeyBar.tsx`）。
  - フォーカスを面の全体（`[data-pane]:not([hidden])`）へ移す処理は `shared/layout/focus-shown-pane.ts` が持つ。
  - Tab の移動か読み上げの操作で列の中にフォーカスがあるまま「キーボードを閉じる」を押したときは、見えている面の全体へフォーカスを移す。指で押したときは入力欄のフォーカスを外してキーボードを閉じ、面へは移さない。
  - 狭い配置のまま列の「実行」にフォーカスがある状態で入力欄が隠れて列が消えるときは、切り替わった後の見えている面の全体へフォーカスを移す。SQL だけの画面では「結果」の面へ移す。
  - 列の中にフォーカスがあるまま広い配置に替わって列を外すときは、替わった後の同じ入力欄へ移し、同じ SQL の入力欄が見えないときは見えているコードの入力欄へフォーカスを移す。
  - 広い配置に替わった後に SQL の入力欄もコードの入力欄も見えないときは、下のパネルのタブを切り替えずにエディタの領域の全体へフォーカスを移す。
  - フォーカスをエディタの領域の全体（`[data-testid="playground-code-editor-area"] section`）へ移す処理は `shared/layout/focus-editor-area.ts` が持つ。
  - `shared/layout/focus-editor-area.ts` の `focusEditorArea` は移すときに `tabindex="-1"` と `data-focus-ring="inset"` を付け、フォーカスが外れたら両方を消す。内側の輪は `:focus-visible` のときだけ出る。
  - 配置の切り替えで列の「実行」が入力欄の監視より先に外れても、入力欄が見えなくなっていれば `shared/key-bar/useKeyBarTarget.ts` は列にフォーカスがある状態を保ち、移し先へフォーカスを移す。
- 単独の PC の配置（幅 48rem 以上、高さ 500px 以上）で教材を開いた画面（Node と SQL だけの両方）と読み込み中は、共通のヘッダーを出さない。  
  教材を開いた画面では帯（`shared/page-header/PageHeader.tsx`）を `main` の外に置いてページのヘッダー（`banner`）にし、ペインを余白 `--app-space-md`、角 `--app-radius-sheet`、影と枠線の枠で囲み、ペインの角は丸めない。  
  単独の PC の配置で教材を開けないときとライセンスの画面では、上に高さ 64px の共通のヘッダー（署名のロゴ、「記事」「プレイグラウンド」、明るさのボタン）を置く。  
  記事の埋め込みは枠で囲まない。
- 上の帯の高さは、PC の配置と上下の配置で 54px、幅 48rem 以上で高さ 500px 未満の狭い配置で 56px、幅 48rem 未満の狭い配置で 48px にし、触る端末だけの値は持たない。
  - PC の配置と上下の配置の帯は下に 1px の罫を引く。
  - 幅 48rem 未満の狭い配置の帯は、ファイルのタブの帯と同じ `surface-pane-subtle` の面にする。
  - 単独の PC の帯は、高さ 24px の署名のロゴと一覧へ戻る矢印（「‹」）をナビゲーション領域「サイトの中の移動」に入れ、続けて教材の名前、「実行」、「…」の順に並べる（`shared/page-header/SiteRow.tsx`）。  
    単独の狭い配置の帯は、戻る矢印、教材の名前、「実行」、「…」、明るさのボタンの順に並べる。  
    記事に埋め込んだ Node の枠は、教材の名前、「実行」、「…」の順に並べ、`controlsPanes: false` で記事が `place-close`（`inFrame: true`）で求めたときは右端に「✕」を置く。
  - 全ての画面の「実行」は、高さ 32px、文字を `Button` の `XS`（13px）、三角を 16px、押せる範囲を 44×44px 以上にする。  
    丸い形と高さは `shared/page-header/RunButton.module.css` で指定し、幅 374px 以下は 32px の丸に三角だけを出す。
  - 「保存」はエディタのタブの帯（開いたファイルが無くても残る）、SQL だけの画面では入力欄のタブの帯に置く。  
    幅 374px 以下は文字を隠す。  
    キーの列を出している間はファイルのタブの帯と SQL だけの画面の入力欄のタブの帯に置かず、キーの列に置く。  
    入力中で `hideFileTabs` が真の間は、ファイルのタブの帯と SQL だけの画面の入力欄のタブの帯を隠す。
  - 幅 48rem 未満の狭い配置では、「保存」と「差分」を丸い形にし、本文の色の文字と `border` の 1px の枠にする。押した状態の「差分」と失敗した「保存」の赤い枠はほかの配置と同じにし、緑の塗りは「実行」だけにする。
  - Node の「…」は、「保存」、「実行環境を起動し直す」、「キーの一覧」、「保存の状態について」、「ライセンス」（新しいタブで開く）の順に並べる。  
    `controlsPanes: true` の接続枠では「保存」を外し、単独の起動不可では「保存」と「保存の状態について」を外す。  
    SQL だけの「…」は、「保存」、「キーの一覧」、「保存の状態について」の順に並べ、ライセンスは置かない（`controlsPanes: true` の接続枠では「保存」を外す）。  
    単独の PC の配置では、Node も SQL だけもその下に区切り線を挟んで「記事」（同じタブで移り、選んだ明るさを `theme` で付ける）、さらに区切り線と見出し「明るさ」の下に「自動」「ライト」「ダーク」を並べる。  
    「初期の状態に戻す」は危険な項目としていちばん下に置き、Node では保存したファイルがあるとき、SQL だけでは保存した SQL があるか DB を変えたかもしれないときだけ出す。
  - 帯の「?」、ライセンスのリンク、下のパネル右端の「実行環境を起動し直す」は置かない。
  - 帯の題は読み上げだけに残す。
- 通知はヘッダに出さず、件数のボタンに集める。状態の行（`shared/notices/StatusBarFrame.tsx`）を置く配置では、件数のボタンを行の右端に置く。幅 48rem 以上の画面、`controlsPanes: false` の記事の枠、幅 48rem 未満で `place-actions` を受ける前の記事の枠に置く。
  - 状態の行を置く配置では、入力中でない間は通知が無くても状態の行を残し、保存の状態を左端に、PC の配置と上下の配置では「キーの一覧」のボタンも状態の行に置く。
  - 幅 48rem 未満の単独の画面、未接続の枠、および `place-actions` を受けた `controlsPanes: true` の記事の枠には状態の行を置かない。知らせがあるときだけ、件数のボタン（`shared/notices/FloatingNoticeButton.tsx`）をペインの右下に浮かべる。
    - 下端に操作の行（`data-toast-avoid="bottom"`）があれば、その行の上に浮かべる（`shared/notices/useFloatAboveRows.ts`、`float-offset.logic.ts`）。
    - 知らせがあって浮かべている間だけ、ターミナルと文字の面の下に、ボタンの高さと位置から決めた余白を足し、知らせが無くなるか入力中でボタンを隠すと戻す。
  - 保存の状態の文は、「保存」のボタン（`shared/page-header/SaveButton.tsx`）の説明として読み上げる。見える表示は右上の印だけにする。
  - 状態の行は、マウスで操作する画面では 26px にし、触る端末（`pointer: coarse`）では画面か枠の下端にある配置を 44px にする。
  - 件数のボタンの見た目の高さはどの画面でも 24px にし、状態の行では押せる領域を縦横 44px 以上にするために行を高くする。
  - 保存の失敗、保存の上限、保存できないブラウザの通知がある間は、状態の行の左端の保存の状態を隠す。
  - Node の実行環境の起動の間は保存の失敗と保存の上限の通知を出さず、起動が終わってから出す。
  - 保存できないブラウザの通知は、起動の間も出す。
  - DB が停止すると開いたままのトランザクションの記録を消し、次の `BEGIN` まで通知を出さない。
  - 通知が 0 件になって件数のボタンが消えるときは、「…」、選んでいるタブの順に見つかった要素へフォーカスを戻す（`shared/notices/return-focus.ts`）。
  - 「お知らせ」の面から初期の状態に戻した後にフォーカスが失われていれば、狭い配置でも同じ戻し先へ移す。
  - packages/ui の ADR: [通知は種類ごとの件数のボタンに集め、押すと開く「お知らせ」の面と、下端の上に浮く Toast で伝える](../../packages/ui/adr/floating-toast-and-anchored-notice.md)
- 広い配置の SQL だけの画面は、`SqlOnlyView`（`features/sql-client/SqlOnlyView.container.tsx`）が `CodeMain` の中で画面の高さに収める。左に `TableList`、右に `SqlConsole` を並べ、ログとターミナルは出さない。
  - `SqlConsole`（`shared/sql/SqlConsole.tsx`）は `mode === "wide"` で縦の `SplitPane` を使う。初期値はエディタ 45%、結果 55% で、上にエディタ、下に `SqlPanels` を置く。単独の画面の実行は帯の「実行」で行い、「保存」は入力欄のタブの帯、保存の状態と「キーの一覧」は状態の行に置く。
  - `SqlPanels`（`features/sql-client/SqlPanels.view.tsx`）は「結果」と「ER 図」のタブを持つ。結果は `Activity` で隠して保持し、ER 図は選んでいる間だけ描画する。
  - 結果の件数と時間、行の省略は、「結果」のタブを選んでいる間だけタブの帯の右端に出す。「ER 図」を開いたまま実行すると、`SqlOnlyView` がタブの選択を「結果」へ移す。
  - 記事に埋め込んだ未接続の枠はヘッダを出さず、実行の行に「SQL を実行」と「初期の状態に戻す」を置く。
  - 記事に埋め込んだ SQL だけの枠では、保存の状態（状態の行がある配置）と入力欄の「保存」は接続した枠にだけ出す。入力欄の「保存」は `controlsPanes: false` の枠と、`controlsPanes: true` で `inFrame` が真の枠に出し、未接続の枠には置かない。
  - 記事と接続し `controlsPanes: false` で高さ 500px 以上の SQL だけの枠は、幅にかかわらず上に入力欄（タブの帯に「保存」）、下に「結果、テーブル、ER 図」を並べる上下の配置とし、件数と時間は結果の上に出す。
  - 記事と接続し `controlsPanes: true` の SQL だけの枠は、帯に教材の名前、`inFrame` が真のときの「実行」、「…」を置く。「…」にはキーの一覧、保存の状態について、保存や変更があるとき末尾に初期の状態に戻すを並べる。結果の面に「SQL の切り替え」（結果、テーブル、ER 図）を出し、実行の行のボタンは出さず、入力欄の「保存」は `inFrame` が真のときだけ出す。
- ER 図（`shared/sql/tables/ErDiagram.tsx`）のテーブルの向きは、記事の枠かどうか（`CodePage.tsx` が渡す `shared/layout/embedded-frame.ts`）と配置で決める。  
  単独の画面では広い配置（幅 48rem 以上かつ高さ 500px 以上）のときだけ横に並べ、ほかは縦に並べる。  
  記事の枠では、枠の幅が 48rem 以上で、記事のウィンドウの高さ（`shared/layout/article-window.ts`）が 500px 未満でないときに横に並べ、ほかは縦に並べる。  
  記事の枠では枠の高さを見ず、記事と接続できない枠では枠の幅だけで決め、幅または高さの条件が変わると描き直す。
- 狭い配置の SQL の「結果」タブでは、高さ 40px（触る端末では 44px）以上の見出しの帯（`shared/sql/SqlConsoleTabs.tsx`）をスクロール領域の外に常設して固定し、通知は置かない。
  - 実行の結果があるときだけ、帯に件数と時間、行を省略したときは省略の文を出す。
  - 320px 幅では 2 行に折り返して 40px を超える。
  - SQL のエラー、まだ実行していないとき、実行中で前の結果が無いときは帯を空け、`Notice` と `Loading` は帯の下に出す。
- 埋め込まないページの帯の左端には、広い配置も狭い配置も同じ戻る矢印（名前は「プレイグラウンドの一覧へ」、行き先に `theme` を付ける、`ListBackLink.tsx`）を置く。  
  単独の PC の配置では、トップへ移る高さ 24px の署名のロゴと戻る矢印をナビゲーション領域「サイトの中の移動」に並べる（`shared/page-header/SiteRow.tsx`）。
- 広い配置の下のパネルのタブ（`features/ide/layout/BottomTabs.container.tsx`）は、ログ、コンソール、ネットワーク、ターミナルを 1 段に並べ、DB を使う教材では SQL と ER 図も並べる。  
  「ログ」「コンソール」「ネットワーク」の選択は、下のパネルの「ログ」の選択と「ログ」の中の選択の 2 つから選ぶタブを決め、狭い配置の「ログ」と共通にする。  
  記事が「ログ」を指定したときは最後に見ていたものを、「ログを見る」では「ログ」を選ぶ。  
  コンソールとネットワークのタブには記録が 1 件以上のとき件数を添え、起動を待つ間と 0 件は添えず、ほかのタブを開いている間も出す。  
  タブの並びの読み上げの名前は、件数を除いた名前を「、」でつなぐ。  
  最初に開くタブは、`runtimes` の先頭が `sql` のときは SQL、それ以外はログにする。  
  上下の配置では先頭に「プレビュー」を並べ、初めは「プレビュー」を開く。  
  下のパネルのプレビューは `Activity` に入れず `hidden` 属性で隠す。  
  単独の広い配置でパネルを畳んでいる間は、全部のパネルを `Activity` で隠す。  
  パネルの開閉と畳んでいる間のエラーの件数は `NodeLayout` の `useBottomCollapse` が持ち、配置が替わっても残す。  
  コンソールの `error` の件数は `consoleErrors` の累計の増分で数え、読んだ累計は store ごとに持つ。  
  起動し直した store は 0 から数え、数えない間も読んだ累計を進める。  
  選んだタブが段の外に隠れるときは動きを付けずに段の横の位置だけを送り、全体が見えていれば動かさず、利用者が段を送った後は選ぶタブが変わるか「ログを見る」、エラーの件数、記事の要求があるまで送り直さない。  
  例外として、段の幅かタブの文が変わって、選んだタブに合わせた位置と利用者が送った位置がどちらも送れる範囲の端に収まったとき（全てのタブが段に収まったときを含む）は、選んだタブが見える位置へ合わせ直す。  
  段がいったん隠れて、再び見えたときも合わせ直す。  
  段を押してから `click` が終わるまでは、段を送らない。  
  押し終わった後に、その時に選んでいるタブが見える位置へ合わせる。  
  利用者が段を手で送っていれば合わせない。
- 狭い配置の下のバーは、`features/ide/layout/NarrowPanes.container.tsx` が並べる。DB を使う Node の教材は「エディタ、プレビュー、ログ、ターミナル、SQL」、ほかの Node の教材は「エディタ、プレビュー、ログ、ターミナル」の順にする。コンソールとネットワークは「ログ」の中の「ログの切り替え」で切り替え、ターミナルのタブに切り替えは無い。
- 単独のページの狭い配置の SQL だけの教材の下のバーは「エディタ、結果、テーブル、ER 図」の順にする。SQL だけの画面を開いた直後は、入力欄にフォーカスを置かない。
- 下のパネルと、`controlsPanes: true` の枠および入力中の狭い配置では、端末の枠の下限を 3rem にする。設定は `features/ide/layout/WidePanes.module.css` と `NarrowPanes.module.css` にある。
  - ほかの狭い配置の端末の枠の下限はデフォルトの 12rem のままにする。
- 狭い配置の下の帯は浮いた丸い帯で、選んだ項目を面で示し、幅 374px 以下は余白を詰める（`packages/ui/src/case/PaneTabs/PaneTabs.module.css`）。
  - ADR: [コードを動かす画面のペインを、間を空けずに 1px の罫で仕切り、面の角を丸めない](adr/flush-panes.md)
  - ADR: [コードを動かす画面と図とスライドのエディタだけ、文字を 12px と 13px まで小さくし、押せる領域をマウスでは 24×24 CSS px、触る端末では 44×44 CSS px にする](adr/dense-text-and-targets.md)
- 画面のキーボードで入力している間、幅 48rem 未満またはキーボードを除く前の高さが 500px 未満の画面では、入力領域を広げるために次の要素を隠し、キーボードを閉じると戻す（`shared/layout/typing.ts`）。
  - 隠すのは、教材名の帯、状態の行、浮かぶ「お知らせ」の件数のボタン、ペインのタブの帯（下、上、左）である。浮かぶ件数のボタンを隠している間は、ターミナルと文字の面の下に足した余白も戻す。
  - 単独の画面で入力中は、教材名の帯を隠し、読み上げだけに残すページの題（`h1`）を帯の外に置く（`Toolbar.container.tsx`、`SqlHeader.container.tsx`）。
  - キーボードを除く前の高さが 500px 未満で `hideFileTabs` が真のときは、ファイルのタブの帯と SQL だけの画面の入力欄のタブの帯も隠す。  
    帯に置く「保存」や「差分」も一緒に隠れる。
  - DB を使う Node の教材の SQL のペインはファイルのタブの帯を持たず、「?」を「SQL を実行」の行の右端に置いて説明を上に開く。  
    入力欄の高さは、マウスで使う端末で 127px、触る端末で 115px、高さ 500px 未満のマウスの端末で 95px、高さ 500px 未満の触る端末で 83px にする。  
    高さ 500px 未満の判定は、記事の枠では枠の高さで行う。  
    `hideFileTabs` が偽の間は、高さが足りないときだけ入力欄を 3rem（通常の文字で 48px）まで縮め、行が収まる高さのときだけ「SQL を実行」の行を画面下のキーの列の上に出す。  
    入力欄の下限は `shared/sql/SqlConsole.module.css` の `.denseEditor.bare` に、実行の行の分の下限はその直後の `.denseBody` に付ける。  
    実行の行を隠している間は、その分の高さを入力欄に回すため、`.runRowHidden` で実行の行の分の下限を外す。  
    `hideFileTabs` が真の入力中は、帯を隠す代わりに入力欄の高さを 128px にし、縮めない。  
    キーボードを除く前の高さが 500px 未満で `hideFileTabs` が真の入力中は、実行の行の「?」を隠し、キーボードを閉じると戻す。
    - 単独の画面で入力中のときは、`shared/sql/useTypingFit.ts` が px のしきい値を持たず、そのときの文字の大きさで測った値で「SQL を実行」と「?」の行とタブの帯を隠すかを決める。
    - 帯を出した状態のペインの高さが「入力欄の下限 + 実行の行の上の余白 + 行の高さ」より低いと、実行の行を隠してその分の高さを入力欄に回す。  
      入力欄の下限は、行に「?」がある画面では 3rem、高さ 500px 未満の入力中では固定の高さ 8rem（通常の文字で 128px）を使い、下の余白はペインの外に出ても行が見えるため数えない。
    - 実行の行を隠しても、帯を出した状態で見える入力欄の高さが「入力欄の上の余白 + 1 行分の高さ」に満たないときは、入力欄が 128px のときも含めて「SQL の切り替え」のタブの帯（結果、テーブル、ER 図）を隠す。  
      1 行目の全体が収まるよう、設定の高さではなく見える高さを「`.cm-content` の `padding-top`（4px） + `.cm-line` の `line-height`」と比べ、カーソルの位置とスクロールの量は使わない。
    - 行と帯を隠すときは、高さを測り直せるよう場所だけを空けて要素を残す（`shared/sql/input/SqlRunRow.module.css` と `shared/sql/SqlSwitch.module.css`）。  
      ペインの高さから帯を隠した分の高さを除いた値で比べることで、隠した結果で判定が戻るのを防ぐ。
    - 操作を妨げないため、「SQL を実行」か「?」にフォーカスがある間と説明を開いている間は行と帯を隠さず、タブの帯にフォーカスがある間は帯を隠さない。  
      フォーカスが外れた時点と説明を閉じた時点で、高さが足りなければ隠す。
    - 記事の枠では行も帯も隠さず、単独の画面でも高さが足りるときとキーボードを閉じた後は行と帯を出す。
  - 低い画面で入力中にファイルの一覧のドロワーを閉じたときは、隠れたファイルのタブの帯が戻ってからファイルのボタンへフォーカスを移す（`NarrowPanes.container.tsx` の `useFocusAfterBand`）。それまでにほかの要素がフォーカスを受けたら移さない。
  - 記事に埋め込んだ接続済みの枠は、記事から届く `set-typing` でこの状態を切り替える。記事と接続できない枠は `set-typing` を受けないため、教材名の帯やタブを残す。
  - 単独の画面では `shared/layout/standalone-typing.adapter.ts` が `@fukuemon/ui/keyboard` の `keyboardInsets` を使う。`innerHeight - visualViewport.height` が 120px を超えるときにキーボードが出ているとみなす。
  - 見えている領域の上端のずれ（`offsetTop`）は判定には使わず、`CodeMain.module.css` で画面の上端と高さを見えている領域に合わせるのに使う。
  - 単独の画面で入力中になった後は、フォーカスがボタンやタブに移っても入力中のままにし、キーボードが閉じたとき、または幅 48rem 以上かつ高さ 500px 以上になったときに終える。
  - 入力している途中に端末を回さずピンチで拡大したときは、広がった面と隠した帯、行、タブをそのままにし、高さだけが変わっても直前の値を使い続ける。
  - 入力している途中に拡大したまま端末を回して表示領域の幅が変わったときは、広がった面と隠した帯、行、タブを保ったまま、回した後の見える高さに合わせ直す。
    - 幅の判定には `document.documentElement.clientWidth` を使い、`window` の `resize` でも判定し直す。
    - 合わせ直した後は、拡大が終わるまで上端を画面の上端にし、指で動かした位置（`offsetTop`）を使わない。
    - 回す途中で直前の値を保つ間に、覆う高さが今の `innerHeight` から 120px を引いた値を超えるときは、エディタの高さが残るように `placedInsets` で置く値だけをそこまで抑え、下端だけを覆う値にする。
    - 置く値を抑えても、判定に使う直前の値は変えない。
  - 拡大中にキーボードが閉じたかは、画面の変化の知らせが止まってから 500ms（`KEYBOARD_SETTLE_MS`）後に判定し、それまでは直前の値を保つ。
    - 拡大していないときと、幅 48rem 以上かつ高さ 500px 以上になったときは、待たずに戻す。
  - 入力していないときにピンチで拡大しても、入力中にしない。
  - 入力中の Toast は、`NoticeSurfaces`（`shared/notices/NoticeSurfaces.tsx`）の `typingLineTarget` により、フォーカスのあるエディタの主のカーソルがある行を避ける。

### プロジェクト

プロジェクトの形と schema は [@fukuemon/playground-project](../../packages/playground-project/DesignDoc.md) にある。

- ツールのページは、埋め込みの ID から JSON の URL（`<fukuemon.dev の origin>/playground-projects/<埋め込みの ID>.json`）を組み立てて `fetch` する。
  - fukuemon.dev の origin は `https://fukuemon.dev` に固定する。
  - 環境変数 `VITE_SITE_ORIGIN` は、開発サーバーと `VITE_DEPLOY_TARGET=dev` のビルドだけが読む（`src/shared/lib/site-origin.ts`）。
- JSON を読めないとき、schema に合わないとき、プロジェクトが無いときは、エラーと `https://fukuemon.dev/playground` へのリンクを出す。デフォルトのプロジェクトは開かない。
- 埋め込みの ID が形式に合わないときは、JSON を取得せず、エラーの文に ID を出さない。URL を作った人の任意の文を、ページに出さないためである。
- `project` が無いときは、search params の `sample` のサンプルを開く。
  サンプルのファイルの定義は、`src/domain/samples/` にサンプルごとのファイルとして置く。
  Hono だけは、ファイルの中身と起動の設定を `materials/samples/hono/` に置き、`hono.ts` がビルドのときに読み込む。
  - 値と表示の名前: `react-vite`（React（Vite））、`react-hono`（React と Hono）、`hono`（Hono）、`node-http`（Node の HTTP サーバー）、`postgresql`（PostgreSQL）
  - `sample` も無いときは、`runtimes` で Node の実行環境を起動するなら `node-http` を、ほかは `postgresql` を開く。
  - `sample` と `project` の両方があるときは、`project` のプロジェクトを開く。
  - 知らない `sample` は、プロジェクトが無いときと同じにエラーと一覧へのリンクを出し、値をページに出さない。
- ヘッダには、記事のプロジェクトでは埋め込みの ID の後ろの区切りを、サンプルではサンプルの表示の名前を出す。上の帯に入りきらない長い教材名は末尾を省略する。サンプルでは教材を切り替えるメニューで全文を読める。記事の教材を単独で開いた画面では、名前（`shared/page-header/ProjectName.tsx`）を押すと全文を開き、再押下、外を押す、`Escape`、またはフォーカスが外れると閉じる。
- `project` も埋め込みも無いときは、ヘッダの名前をサンプルを切り替えるメニュー（`src/shared/page-header/SampleMenu.tsx`）にする。
  - メニューは 5 つのサンプルを一覧のページと同じ順に並べ、開いているサンプルに印を付ける。
  - 別のサンプルを選ぶと、`sampleUrl`（`src/domain/samples/samples.ts`）が返す `/code/?runtimes=<node|sql>&sample=<値>` へページを読み直す。実行環境はページに 1 つだけ動かし、URL が開いているサンプルを表すためである。
  - 切り替えた先は、再訪と同じに扱う（[node-runtime-boot](adr/node-runtime-boot.md)）。
  - 開いているサンプルを選んだときは、読み直さずにメニューを閉じる。
  - 切り替えで消える変更があるときだけ、`ConfirmDialog` で確認してから読み直す。確認を出す条件は「保存」の節にある。
- React（Vite）のサンプルは、素の Vite の開発サーバーを動かす。
- Hono のサンプルは、`@hono/node-server` のサーバーを `node --watch` で 3000 番に動かす。
- React と Hono のサンプルは、Vite の開発サーバーに `@hono/vite-dev-server` を足し、5173 番の 1 つのサーバーで、`/api/` で始まるパスを Hono に、ほかを Vite に渡す。  
  プレビューのポートを 1 つにするためである。

### 保存

訪問者のファイルは、`play.fukuemon.dev` の IndexedDB に、ツールの名前と埋め込みの ID の組をキーにして保存する。サンプルのキーは次のとおり。

- Node の HTTP サーバーは `node:default`、PostgreSQL は `sql:default` で、サンプルを足す前のキーと同じである。
- React（Vite）は `node:sample:react-vite`、React と Hono は `node:sample:react-hono`、Hono は `node:sample:hono` である。

ADR: [訪問者のファイルを埋め込みの ID ごとに IndexedDB に保存し、シークレットのファイル、ビルドの出力、.git、リンクを除き、上限を付ける](adr/save-visitor-files.md)

| ツール                 | レコード                                                                                     |
| ---------------------- | -------------------------------------------------------------------------------------------- |
| Node の実行環境        | ファイルのパスと中身、保存した時刻、初期ファイルのバージョン。DB を使うときは入力欄の SQL も |
| SQL のパネルだけの画面 | 入力欄の SQL、保存した時刻、初期ファイルのバージョン                                         |

- `src/infrastructure/persistence/` の `createSaver` は、保存の途中に来たレコードのうち最新の 1 件だけを、保存が終わった後に書く。`clear` は、待っている保存を捨て、書いている途中の保存が終わってから消す。
- 読んだ値がレコードの形に合わないときは、保存したファイルが無いときと同じに扱う。IndexedDB を読めないときは、初期ファイルで起動し、保存できないことを出し、ページを開いている間は書き込まない。
- Node の画面では、ファイルや入力欄の SQL を変えてから 500 ms 後に自動で保存し、入力が続くときも 2 秒以内に保存する。SQL だけの画面では、入力のたびに保存の列に入れる。どちらも自動保存では実行し直さない。
  - 記事の枠では、起動前と起動中は `bootFiles`、起動後は `files.readAll` から保存するファイルを取り出し、同じ除外規則と上限を適用する。
- Command+S、Ctrl+S、「保存」ボタン、記事からの `save` では、待っている保存をすぐに行う。
  - 手動保存の結末（`src/shared/lib/manual-save.ts`）は `saved`、`failed`、`over-limit`、`unavailable` である。
  - Node の実行環境では `features/ide/session/save/manual-save.adapter.ts` の `saveManually` が待っている保存をすぐに実行する。
  - 保存の途中に重ねて押したときは、今の保存の後にもう 1 回だけ保存する。何度押しても足すのは 1 回で、結果の知らせと実行し直しは最後に 1 回だけ行う。
  - 単独の Node の画面で起動の途中に「保存」を押したときは、待つ間の知らせを出さず、起動が終わってから保存だけを行い、その後に結果だけを出す。記事の枠では起動を待たずに保存する。
  - 起動し直しと初期の状態に戻す操作の途中の保存は、終わるのを待ってから保存だけを行う。保存が終わる前にこれらの操作を始めたときも、実行し直さない。
  - SQL だけの画面で初期の状態に戻している間の保存は、戻せたら何も書かず、戻せなかったら今の SQL を保存する。
  - ファイルの書き込みが 5 秒で終わらないときは、今の中身を保存して `failed` を返し、実行し直さない。
  - 作業ディレクトリを読めずに手動保存が失敗したときも、件数のボタンと「お知らせ」に失敗を出し、訪問者の変更を保存できたと分かると下ろす。
  - 手動保存が成功したとき、一度実行したコードなら実行し直し、動いているサーバーを再起動する。未実行のコードと SQL だけの画面では、一度実行した SQL も実行し直さず、保存だけで終える。
  - 保存待ちの間は未保存とし、保存が終わったら結果を表示して 1 回だけ読み上げる。
  - 一時的に保存できなかったときは、「保存」で再試行するよう案内する。
  - ファイルが 1,000 個か合計 10 MB を超えたときと、ブラウザが保存できないときは、保存の状態のヘルプの理由を表示して読み上げ、再試行を促さない。
  - どちらの場合も書き換えを画面に残す。記事で別の節の教材へ切り替える前の保存に失敗したときも、切り替えずに理由を表示して読み上げ、書き換えを捨てて切り替えるかを確認する。
- 訪問者が操作する前の変更は保存しない。自動の `npm install` が書く `package-lock.json` を保存すると、何も変えていない訪問者の起動のコマンドが、次から自動で動かなくなるためである。
- サンプルを切り替える前の確認は、`needsSwitchConfirm`（`src/domain/project/sample-switch.ts`）が決める。
  - Node の実行環境では、上限を超えたとき、保存に失敗したとき、保存を待っている変更があるときに確認する。
  - `record-saver.adapter.ts` は、訪問者が操作した後の変更を数え、読む前の変更の数を受けた保存が通ると、その数までを保存した扱いにする。訪問者のファイル操作を受けた時点から書き込み成功後の保存完了までを保存待ちにし、変更通知を待たずに保存を予約する。保存の途中に来た変更も次の保存まで待つ扱いのままにする。
  - エディタからの書き込み（`editorFiles.write`）が失敗して未反映の入力が画面に残る間も、ファイルごとに保存待ちを保つ。新規ファイルの作成、ディレクトリの作成、名前の変更、削除など、画面に入力が残らない操作の失敗では保持しない。保持した失敗は、同じファイルへの新しい書き込みが成功して保存が終わるか、ファイルの削除、名前変更、起動し直し、初期の状態に戻す操作で外す。
  - 訪問者が操作したかの印（`session-state.logic.ts` の `visitorActed`）は、ファイルの変更、ターミナルの入力、実行、入力欄の SQL の変更で立て、初期の状態に戻すと外す。IndexedDB を読めないときは、印が立った後の変更を待つ扱いのままにする。
  - SQL のパネルだけの画面では、入力欄の SQL を保存できていないとき、保存に失敗したとき、DB を変える SQL を実行した後に確認する。SQL を実行している間（実行中の SELECT を含む）と、トランザクションを開いたままにしている間も確認する。SELECT だけを実行し終えた後、`COMMIT` か `ROLLBACK` で閉じた後に DB を変えていないとき、開いただけでは確認しない。
  - DB を変えたかは、Node の画面と SQL だけの画面のどちらも `watchDatabaseWrites` で判定する。  
    `watchDatabaseWrites` は `src/infrastructure/database/database-write-watch.adapter.ts` に置く。  
    読んだ印から変えたかを決める計算は、`src/domain/database/write-probe.logic.ts` に置く。  
    トランザクションの外で `pg_current_snapshot()` の xmax と `pg_current_xact_id_if_assigned()` を読んで印を得る。  
    印は最初の要求の前に読み、その後は判定のたびに読んだ値を次の比較の起点にする。  
    実行のたびに前と後の 2 回は読まない。  
    進んだトランザクション ID があるときは `pg_xact_status` で状態を確認し、すべて取り消されていれば変えた扱いにしない。  
    読めないときと、ID の差が 1,000 を超えるときは、安全側に変えた扱いにする。  
    DB の読み込みに失敗すると、それまでに読んだ印を捨てる。  
    読み込み直した後に印を読み直すため、読むだけの SQL は変えた扱いにしない。  
    読み込みの失敗の前に変えた扱いになっていた DB は、そのままにする。  
    `nextval` だけでは多くの場合 ID が振られず変えた扱いにならない一方、`SELECT pg_current_xact_id()` のように明示的に ID を取得する文は変えた扱いになる。
  - トランザクションが開いている間は検出用の SQL を実行せず、`COMMIT` か `ROLLBACK` などで閉じた後にトランザクション ID の変化と `pg_xact_status` で判定する。  
    `BEGIN` の直後に検出用の `SELECT` を挟むと `SET TRANSACTION` がエラーになるため。
  - Node の画面と SQL だけの画面は、DB の停止と `clear`（DB の削除）の失敗を同じ規則で扱う。  
    保存する DB は、判定が済む前に DB が停止したときと、判定が済む前に `clear` が失敗したときに、書き換えた扱いにする。  
    保存しない DB は、判定が済む前に停止したときも `clear` が失敗したときも、書き換えた扱いにしない。  
    停止と削除の失敗の前に書き換えた扱いになっていた DB は、そのままにする。  
    削除に失敗した後は、トランザクションを開いた扱いを消す。
- 保存しないファイルの規則は `src/domain/project/save-rules.logic.ts` の 1 か所に置く。どの階層でも、次のものを保存しない。
  - `node_modules`、`.git`、`dist`、`.next`、`.nuxt`、`.cache`、`.turbo` の下のファイル。`build` と `out` は、ソースにも使う名前なので入れない。
  - `.env`、`.env.` で始まる名前、`.envrc`、`.npmrc`、`.netrc`、`.yarnrc`、`.yarnrc.yml`、`.git-credentials`。同じ origin のほかのツールのページが IndexedDB を読めるためである。
  - シンボリックリンク、`isSafeFilePath` に合わないパス、1 MB を超えるファイル、テキストとして読めないファイル。
- 保存しないディレクトリの外のファイルが 1000 個か合計 10 MB を超えたら保存せず、前のレコードを残して案内を出す。
- 保存したファイルがあるときは、Node の画面では「…」メニューの末尾に「初期の状態に戻す」を出す。SQL だけの画面では、単独と `controlsPanes: true` の枠では「…」メニューの末尾、それ以外の埋め込みの枠では実行の行に置く。保存したバージョンとプロジェクトのバージョンが違うときは、保存したファイルを開き、初期ファイルが変わったことの案内も出す。
- 「初期の状態に戻す」は、`databaseWritten || inTransaction` のとき確認ダイアログを出す。  
  SQL だけの教材も DB を使う Node の教材も、`watchDatabaseWrites` の `databaseWritten` と `inTransaction` を使う。
  - 確認ダイアログで確定したときは、DB と保存したファイルを消した後、初期ファイルで実行環境を起動し直す（SQL だけの画面では DB と入力欄を戻す）。
  - SQL だけの画面の「初期の状態に戻す」で、保存した SQL の削除だけが失敗したときは、DB を消せた時点でトランザクションと書き換えの扱いを終え、入力欄と保存の状態は残す。
  - DB への書き換えも未確定トランザクションも無いときは、押した直後に画面の表示だけを初期ファイルに戻し、「取り消す」付きの Toast「初期の状態に戻しました」を 5 秒間表示する。ポインタかフォーカスがある間と「お知らせ」の面を開いている間は時間を数えない。接続中の枠の「…」メニュー内の操作も同じ動きにする。
  - 確定は Toast が消えたとき（5 秒経過）、または確定待ちの間に編集、実行、ターミナルの入力、「実行環境を起動し直す」、保存、サンプルの切り替え、記事からの `save`・`run`・`prepare-switch` を行ったときに行う。端末が自分で返す応答とフォーカスの報告では確定しない。
  - DB を使う Node の教材で書き換えの判定が済んでいないときは、確定の前に判定を最長 3 秒待ち、済まないとき、判定に失敗したとき、消す直前に書き換えか未判定が分かったときは、消さずに表示を戻して確認ダイアログを出す。
  - SQL だけの画面では、確定待ちの間に書き換えか未確定トランザクションが分かったら、すぐ表示を戻して確認ダイアログを出す。
  - 確定すると保存ファイルと DB を消して実行環境を起動し直す。単独の画面では確定待ちと確定の間、エディタ、ファイルの一覧、SQL の欄を起動待ちの表示にせず、「実行環境を起動し直す」によって確定したときは起動のコマンドも実行する。起動し直しに失敗したときは、確定待ちの間の編集と SQL を保存し、次の起動と読み込み直しで出す（空のディレクトリは残らない）。
  - SQL だけの画面で DB を書き換えていない確定は、DB を消さず、保存した SQL の削除と入力欄の確定だけを行う。消せないときは戻せなかったことを出す。
  - 確定前に「取り消す」を押せば実行環境を起動し直さずに元の状態へ戻し、追加パッケージや除外ファイルも残る。確定前にタブを閉じると破棄が実行されず、元の保存内容が残る。
- DB を使うプロジェクトの DB は、埋め込みの ID ごとに `idb://node/<埋め込みの ID>` に保存する。デフォルトのプロジェクトと `sql` のプロジェクトは保存しない。保存の印と消し方は [@fukuemon/sql-runtime](../../packages/sql-runtime/DesignDoc.md#constraints) にある。
- 保存する DB を書き換えたかは、`localStorage` に埋め込みの ID ごとの 2 つのキーで残す。保存しない DB には書かない。
  - `written` 用は `fukuemon-playground:database-written:node/<埋め込みの ID>` に値 `written` を書く。`clean` 用は `fukuemon-playground:database-clean:node/<埋め込みの ID>` に値 `clean` を書く。
  - 両方のキーがあるときは `written` のキーを優先する。
  - `written` のキーは、DB を書き換えた扱いになったときに書き、「初期の状態に戻す」で DB を消せたときだけ、その直後に消す。  
    保存した SQL かファイルの削除は待たない。
  - `clean` のキーは、読み込みを終えて要求が無いときと、送った要求を全て判定して書き換えが無かったときに書く。`written` のキーがあるときと、すでに書き換えた扱いのときは書かない。
  - DB に要求を送る前は `clean` のキーを消す。  
    「初期の状態に戻す」で DB を消せたときは、2 つのキーとも消す。
  - 印が無いときは、`indexedDB.databases()` に DB があれば書き換えた扱い、無ければ書き換えていない扱いにする。結果が出るまでと、一覧を調べられないとき、`localStorage` を読み書きできないときは、書き換えた扱いにする。
  - 初めて開き、DB の準備が終わる前にタブを閉じると、IndexedDB に DB だけが残って印が無いことがある。  
    次に開いたときは印が無く DB がある扱いになるため、書き換えた扱いにし、「初期の状態に戻す」で確認ダイアログを出す。
  - `runtimes=sql` で開いた Node の教材も同じ 2 つのキーを読み書きし、`written` のキーがあるときとすでに書き換えた扱いのときは `clean` を書かない。前に開いたときの印も画面の `databaseWritten` に反映する。
  - 同じ教材を 2 つのタブで同時に使うとき、タブ A が要求を送って判定する前に終了することがある。その間か後にタブ B が自分の要求を書き換え無しと判定すると、タブ B が `clean` を書くため、タブ A の書き換えがあっても次に開いたときに書き換えた扱いにならない。
  - DB の削除が終わってから、初期の状態に戻しているタブが完了を受け取って印を消すまでの間に、ほかのタブが新しい DB に書き込むと、その `written` のキーも消える。  
    この場合、次に開いたときに書き換えた扱いにならないことがある。
- PGlite は、SQL のパネルだけの画面では開いたときに、Node の実行環境と一緒のページでは初めて使うときに読み込む。
  - ADR: [PGlite を、SQL のパネルだけを出すページでは開いたときに、Node の実行環境と一緒のページでは初めて使うときに読み込む](adr/pglite-load-timing.md)

### 実行環境と origin

Node の実行環境は unkernel で起動する。`src/features/ide/session/launch/runtime-backend.adapter.ts` だけが `@fukuemon/node-runtime/unkernel` を import する。
教材の ID は、埋め込みの ID かサンプルの ID から `materialIdOf`（`src/domain/project/material-id.ts`）で決める。

unkernel は、次の 2 つの origin を使う（`src/shared/lib/runtime-origins.ts`）。

| 定数                    | 使い道                                    | 本番のビルド                          | 開発サーバーと `VITE_DEPLOY_TARGET=dev` のビルド |
| ----------------------- | ----------------------------------------- | ------------------------------------- | ------------------------------------------------ |
| `RUNTIME_IMAGES_ORIGIN` | `/images` の下からイメージを読む          | `https://runtime-images.fukuemon.dev` | `https://dev-runtime-images.fukuemon.dev`        |
| `PREVIEW_ORIGIN`        | プレビューの中継のページと Service Worker | `https://preview.fukuemon.dev`        | `https://dev-preview.fukuemon.dev`               |

開発サーバーと dev のビルドは、環境変数 `VITE_RUNTIME_IMAGES_ORIGIN` と `VITE_PREVIEW_ORIGIN` で値を替えられる。

### 手元で Node の実行環境を動かす

配信中の 2 つの origin は、`localhost` のページからの要求を受けない。
手元では、`apps/runtime-images` と `apps/preview` を HTTPS で起動して、その origin を渡す。
コマンドは、リポジトリのルートで実行する。

1. `localhost` の自己署名の証明書を作る。

   ```sh
   mkdir -p /tmp/fukuemon-https
   openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj /CN=localhost \
     -addext subjectAltName=DNS:localhost \
     -keyout /tmp/fukuemon-https/key.pem -out /tmp/fukuemon-https/cert.pem
   ```

2. 動かす教材のイメージを `dev-runtime-images.fukuemon.dev` から取得し、手元の R2 のエミュレーターに入れる。  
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

3. 1 つ目の端末で、イメージの origin を起動する。

   ```sh
   pnpm --filter @fukuemon/runtime-images exec wrangler dev --env dev --port 8791 \
     --local-protocol https \
     --https-key-path /tmp/fukuemon-https/key.pem --https-cert-path /tmp/fukuemon-https/cert.pem \
     --var ALLOWED_ORIGIN:http://localhost:5173
   ```

4. 2 つ目の端末で、プレビューの origin を起動する。

   ```sh
   pnpm --filter @fukuemon/preview run build
   pnpm --filter @fukuemon/preview exec wrangler dev --env dev --port 8792 \
     --local-protocol https \
     --https-key-path /tmp/fukuemon-https/key.pem --https-cert-path /tmp/fukuemon-https/cert.pem \
     --var TOOL_ORIGIN:http://localhost:5173
   ```

5. 3 つ目の端末で、開発サーバーを起動する。

   ```sh
   VITE_RUNTIME_IMAGES_ORIGIN=https://localhost:8791 VITE_PREVIEW_ORIGIN=https://localhost:8792 \
     pnpm --filter @fukuemon/playground run dev
   ```

6. この証明書を許可した Chrome を、専用のプロファイルで起動する。証明書を OS に登録しないまま、Service Worker を登録できる。

   ```sh
   spki=$(openssl x509 -in /tmp/fukuemon-https/cert.pem -pubkey -noout |
     openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | openssl base64)
   "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
     --user-data-dir=/tmp/fukuemon-https/chrome \
     --ignore-certificate-errors-spki-list="$spki" \
     "http://localhost:5173/code/?runtimes=node&sample=react-vite"
   ```

### 起動から実行まで

単独のページと記事の枠で、プロジェクトの読み込みから起動コマンドの実行までを示す。  
記事の枠では、プロジェクトを開いた時点から編集でき、起動を始めるまでイメージを要求しない。  
枠を開いたときに対応の判定（`RuntimeBackend.isSupported`）だけを呼び、動かせないときは各ペインに理由を出してエディタの編集と保存を残す。  
記事での「コードに触れる」は、エディタの中を押す（`click`）か文字を入力したときとし、バーからペインを開いてフォーカスを移しただけでは起動しない。  
起動前と起動中の書き換えは記事の埋め込みに限定し、単独のページは開いたときに起動する。  
起動コマンドを自動で実行するのは、単独のページを初めて開き、保存したファイルが無いときだけである。

- ADR: [Node は単独のページを開くと起動し、記事ではコードに触れるか、実行するか、ターミナルに入力すると起動する](adr/node-runtime-boot.md)

```mermaid
sequenceDiagram
  actor V as 訪問者
  participant P as CodePage
  participant W as fukuemon.dev
  participant S as persistence（IndexedDB）
  participant R as node-runtime

  V->>P: ページを開く
  par
    P->>W: プロジェクトの JSON を取得する
  and
    P->>S: 保存したファイルを読む
  end
  break JSON を読めない
    P-->>V: エラーと一覧へのリンクを表示する
  end
  opt 記事の枠
    P-->>V: コードを表示する
    V->>P: コードに触れる、「実行」を押す、またはターミナルに入力する
  end
  P->>R: bootUnkernelRuntime
  break 起動に失敗する
    P-->>V: 書き換えを残して理由を表示する
  end
  opt 起動中に編集した
    P->>R: 最新のファイルを書き込む
  end
  opt 依存を入れる必要がある
    P->>R: npm install --ignore-scripts
    break インストールに失敗する
      P-->>V: 失敗と再起動の案内を表示する
    end
  end
  opt 記事の枠、再訪、再起動後のいずれかで、まだ実行の要求がない
    V->>P: 「実行」を押す
  end
  P->>R: 起動コマンドを実行する
  P-->>V: 画面が出るまで起動の 3 段階を重ねる
  alt 画面が出る前に起動コマンドが終わるか始められない
    P-->>V: 起動の失敗を表示する
  else サーバーが待ち受けて画面を読み込む
    P-->>V: プレビューを表示する
  end
```

- `bootUnkernelRuntime`、`npm install`、起動のコマンドは、起動の Promise を持つ `src/features/ide/session/` のモジュールが進める。React のコンポーネントは、Effect の中でプロセスを起動しない。
- 記事の枠では、起動前と起動中のファイル操作を `draft-table.logic.ts` と `draft-files.adapter.ts` のファイルの表で受け付ける。エディタとツリーには `workspace-files.adapter.ts` が変わらない操作の口を渡す。
  - 起動に渡した表の写しと起動後の表の差を `flush-draft.adapter.ts` で実行環境へ書き、差が空になるまで繰り返す。
  - 差が空になったら、`await` を挟まずに表の保存監視を止め、実行環境の保存監視を付け、書き込み先を実行環境へ切り替える。
  - 反映に失敗するか 1 回の書き込みが上限を超えたときは、起動した実行環境を破棄して `bootFailed` を立て、書き込み先は表のまま編集と保存を続ける。
  - 起動し直すときは、作業ディレクトリを読み始めてからの書き換えを控えて読んだファイルに重ねて表へ戻し、破棄と起動の間の編集も同じ順で新しい実行環境へ反映する。前の実行環境の停止が終わらなければ 5 秒で待つのをやめ、編集中のコードを残したまま次の起動へ進む。待つのをやめた後に前の停止が終わるか失敗しても、新しい実行環境に影響しない。
    - 前の実行環境がディスクを保持したまま 5 秒で待つのをやめた停止は、起動し直し、起動後の「初期の状態に戻す」、反映失敗時の破棄で起きる。その停止が終わっていない間に次の起動がロックを取れなかったとき（`not-persisted`）だけ、知らせを `not-persisted-previous` に切り替える。
    - それ以外でロックを取れなかったときは `not-persisted` のままにする。ブラウザが保存を制限しているときの知らせ（`not-persisted-browser`）は別に扱う。
    - 記事の枠だけで `createWorkspaceFiles` が `editRefusalOf`（`draft-table.logic.ts`）で操作を断る。単独のページには当てない。
    - パスが重なる構造の操作（ディレクトリの作成、名前の変更、移動、削除）は、前の 1 件が終わっていないときに後の操作を断る。名前を新しく使う操作（新しいファイル、ディレクトリの作成、名前の変更と移動の行き先）は、その名前か配下に触る操作（エディタの入力を含む）かその名前を含むディレクトリの削除が片付いていないときに断る。
    - 起動し直しの読み込みの間は、構造の操作を全て断る。エディタの入力は受け付け、新しいファイルの作成は重なりが無ければ受け付ける。
    - 断ったときは操作を実行せず、作成、名前の変更、削除の失敗は Toast と通知（件数のボタンと「お知らせ」）に出す。
      - 失敗の通知は、次の操作を始めるとき、「初期の状態に戻す」が成功したとき、「実行環境を起動し直す」が成功したときに消す。
      - 「初期の状態に戻す」か「実行環境を起動し直す」が失敗したときは、通知を残す。
      - 狭い配置のファイルのドロワーの中にも、失敗の題と理由を一覧の上に出し、広い配置の左の一覧には出さない。
      - ドロワーの中に出す枠には読み上げの役割を付けず、読み上げは通知に登録したときの 1 回だけにする。
    - 移動は、移動のダイアログからならダイアログの木の下に、ドラッグ＆ドロップからならファイルの一覧の下に理由を出す。
    - 前の操作が終わっていないときは、「前のファイル操作が終わっていないため、まだ変えられません。少し待ってから、もう一度試してください。終わらないときは、「実行環境を起動し直す」を押してください。」を出す。
    - 起動し直しの読み込みに関わるときは、「起動し直すためにファイルを読み込んでいるので、まだ変えられません。少し待ってから、もう一度試してください。」を出す。
  - 起動の前と起動に失敗した後に「初期の状態に戻す」を押したときは保存と DB を消して表だけを初期ファイルに戻し、起動しない。起動に失敗した後に再び起動するには「実行環境を起動し直す」を押す。起動した後に「初期の状態に戻す」を押したときは起動コマンドを実行せず実行待ちにする。
  - 「初期の状態に戻す」の処理中に「実行」を押すか端末に入力しても起動せず、その間の端末への入力は捨てる。戻し終えてからもう一度押すか入力すると起動する。
  - エディタは起動や起動し直しで作り直さず、初期の状態に戻したときだけ `key` を替える。
- 単独の画面でも記事の枠でも、上下か左右に並べる配置と、タブで切り替える配置の間で替わるときに、ファイルのエディタと SQL の入力欄は作り直される。
  - 狭い配置と低い配置の間では、同じ部品（`NarrowPanes` と `SqlConsoleTabs`）を使うので作り直さない。
  - 元に戻す履歴とカーソルの位置は、配置より上で持つ `editorStates` と `sqlEditorStates` に残す。
  - フォーカスを引き継ぐ印（`shared/code-editor/carried-focus.ts`）も配置より上で持つ。
  - `NodeLayout` はファイルのエディタ用の `carriedFocus` と SQL の入力欄用の `carriedSqlFocus` を、`SqlOnlyView` は SQL の入力欄用の `carriedFocus` を持つ。
  - 直前に入力欄にフォーカスがあり、配置が替わった後も同じ入力欄が見えるときだけ、`CodeEditor` は `focusOnMount` で、`SqlEditor` は `CarriedSqlFocusContext` でフォーカスを戻す。
  - フォーカスの引き継ぎは同じ描画で作り直す入力欄にだけ使い、`EditorPane` の Effect と `SqlEditor` の後始末の `queueMicrotask` で印を下ろす。
  - フォーカスを戻したときは、`scrollCursorLine` でカーソルの行が見える位置まで縦だけを送る。
  - 配置が替わった後にどのペインが出るかは、その配置のペインの選び方に従う。
  - 記事の枠で記事がペインを切り替えるか（`controlsPanes`）が替わって同じ入力欄が隠れるときは、`useKeepInputFocus` が選んでいるペインへフォーカスを移す。
  - 単独の画面と、記事の枠で `controlsPanes` が替わらずに同じ入力欄が隠れるときは、フォーカスを移さない。
  - 記事では、上下に並べる配置（幅 960px、高さ 600px など）でコードに入力中に、記事のバーが出る幅（48rem 未満）へ回すと、選んでいるペイン（初めはプレビュー）が出てエディタは隠れる。
  - 単独の画面の DB を使う Node の教材で、下の SQL の入力欄に入力中にウィンドウの幅を狭めたときも、エディタのペインが出て SQL の入力欄は隠れる。
  - Node の画面で「初期の状態に戻す」を押した後にエディタへ入力を続けていると、戻し終えてエディタを作り直すときにも、`focusOnMount` と `scrollCursorLine` でフォーカスを戻してカーソルの行まで縦だけを送る。
  - 作り直す直前にフォーカスが無かったときは、フォーカスを移さない。
  - `document.hasFocus()` を見るのは記事の枠だけで、枠の中かどうかは `EmbeddedEditorContext` で渡す。
  - 記事の枠では、作り直す直前に入力欄にフォーカスがあっても、記事の側にフォーカスがあり `document.hasFocus()` が偽のときはフォーカスを引き継がない。
  - 単独の画面では `document.hasFocus()` を見ず、別の窓を使っている間に作り直してもフォーカスを引き継ぐ。

記事の枠でディスクのロックを取れなかったときの知らせは次のとおり。

| 条件                                                     | 種別                     | 題                                                 | 本文                                             |
| -------------------------------------------------------- | ------------------------ | -------------------------------------------------- | ------------------------------------------------ |
| 5 秒で待つのをやめた前の実行環境の停止が終わっていない間 | `not-persisted-previous` | インストールしたパッケージはタブを閉じると消えます | 前の実行環境が、まだディスクを使っています。     |
| それ以外でロックを取れなかったとき                       | `not-persisted`          | インストールしたパッケージはタブを閉じると消えます | 別のタブがこの実行環境のディスクを使っています。 |

- 起動できないときは理由と対応ブラウザを表示する。単独のページでは初期ファイルを読み取り専用で出し、記事では書き換えを画面と保存先に残す。起動に失敗した後は、コードに触れても起動せず、「実行環境を起動し直す」で起動する。
- `session/launch/log-terminal.adapter.ts` は、`CommandLog`（起動コマンドと自動の `npm install` の行の並び）と `ShellTerminal`（シェルの出力と入力）を分けて持つ。
  - `CommandLog`（ログ）は `log-lines.logic.ts` が行を組み立て、`LogView`（`terminal/LogView.container.tsx`）が入力を受けない 1 行ずつの表示として描く。
    - 書き直しの途中の行と解析の状態はコマンドごとに持つ。同じ行を書き換える出力は最後の状態だけを出し始めの時刻で残し、バックスペースは 1 文字戻り、CR の後の行の消去は行を空にする。
    - 出力の 1 行はコードポイント単位で 10,000 文字までとし、超えた分は捨てて末尾に `…` を 1 つ付ける。行を書き直したら数え直す。
    - 新しい 1,000 行だけを保持する。カーソルを上へ動かして複数の行を書き直す出力は、新しい行として追加する。
    - 色と太字は、背景色、256 色、RGB の色、太字の 0〜7 番の明るい色を含め、ターミナルと同じ配色で表示する。
    - 終端も、打ち切る文字（CAN、SUB、U+009C、別の ESC）も最後まで来ない制御の列の後は、そのコマンドの以後の出力をログに出さない。ほかのコマンドの出力は出す。
    - 出力の行は `role="log"` と名前を残したまま `aria-live="off"` にして自動で読み上げない。複数の行を選んでコピーすると、時刻と印を含めず本文だけが 1 行ずつ入る。
    - 別の実行環境のログに替わったら末尾を追う状態に戻す。「実行」の押し直しでは、読み返している位置を保つ。
    - 別のタブへ移って戻ったときは、読み返していれば位置を保ち、末尾を追っていれば隠した間に増えた行の末尾を表示する。
  - `ShellTerminal`（ターミナル）は `useShellTerminal`（`terminal/useShellTerminal.ts`）が xterm.js で描く。Node の実行環境のシェルに入力を送り、最初のプロンプトから出力を表示する。
    - 文字の面を開いていない間は、端末の面の上に専用の行を常に空けて端末の中身には重ねず、フォーカスがある間だけ外へ移るキー（`Ctrl+M`、Mac では `Shift+Alt+M` のあと `Tab`）を案内する。
    - フォーカスが端末の外へ移ると、`Tab` で外へ移る指定を戻す。
  - 訪問者がシェルを終了したときは、同じ実行環境でシェルを起動し直し、最後の行で入力を続けられるようにする。
  - `install` の前の注意はターミナルへの入力だけを対象にし、起動できないときはログとターミナルの両方に「端末を開けません」と理由を表示する。
- `src/features/ide/session/launch/install-skip.logic.ts` は、入っている依存が作業ディレクトリのとおりかを判定する。\
  `package.json` と `package-lock.json` を `node_modules/.package-lock.json` と比べ、一致するときは自動の `npm install` を省く。\
  `package.json` に `overrides` か `workspaces` があるときは省かない。\
  省いたときは、成功したときと同じに扱う。
- `npm install` が 0 でない終了コードで終わったときは、起動のコマンドを実行しない。  
  起動のコマンドは `start` の順に起動し、前のコマンドの終了を待たない。  
  1 つ目を始められなくても 2 つ目を起動する。  
  前のコマンドが待ち受けていたときは、そのポートが一覧から消えるのを最大 2 秒待ってから起動する（`portsClosed`）。
- `NodeSession` は、今の実行で画面が出たか（`screenShown`）と、起動のコマンドが失敗で終わった回数（`startFailures`）を持つ。  
  エラーの件数を消す操作の回数（`errorClears`）と、実行環境を替えている間か（`replacing`）も持つ。  
  `screenShown` は起動のコマンドを実行するたびに `false` に戻し、`PortFrame` が中継のページの `preview:loaded` で `true` にする。  
  画面が出たと数える条件は次のとおり。
  - 画面遷移の要求が失敗した読み込み（接続の失敗、本文の途中の切断、期限切れ、返事の前の知らせ）は数えない。  
    サーバーが返した 4xx と 5xx は数える。
  - 実行の前から待ち受けていたポートと、止めたか終わった起動のコマンドのポートは数えない。  
    実行の前から待ち受けていたポートは、起動の失敗を表示している間は数える。
  - コマンドが 2 つある教材では、どちらかの画面が 1 つ出れば画面が出たとみなし、待ち受けないまま終わったコマンドはもう片方の画面が出た後でも失敗にする。
- 起動のコマンドを実行した後は、画面が出るまでプレビューの iframe の上に起動の 3 段階を重ねる。  
  画面が出る前に起動のコマンドが終わったか、1 つも始められなかったときは、起動の失敗を表示する。  
  前からあるサーバーの画面（画面が出たことがあり、今も待ち受けていて、止めたか終わった起動のコマンドのものでない画面）があるときは、失敗の表示を出さず、その画面を出す。  
  この場合の失敗は「ログ」（始められないときは通知）で伝える。
- 画面を待つ 30 秒の時間切れの扱いは次のとおり。
  - 起動のコマンドを始めて 30 秒たっても待ち受けず、ターミナルのサーバーの画面があるときは、段階の表示を外してその画面に戻す。
  - 起動のコマンドのポートは隠している間も 30 秒を数える。  
    起動のコマンドが別の番号で待ち受けたのに、30 秒たっても画面が出ないときも、画面が出たことのあるターミナルのサーバーの画面があればその画面に戻す。  
    利用者がポートを選んでいるときは、選択を変えない。
  - 戻せる画面が無いときは、起動のコマンドが待ち受けていなければ段階の表示を続け、待ち受けていれば「プレビューを開けません」を表示する。  
    起動のコマンドが待ち受けていない間のほかのサーバーの時間切れでは、段階の表示を消さない。
  - 起動の失敗を表示した後は、30 秒たっても表示を替えない。
- 起動し直しで破棄する実行環境のコマンドの終了は `startFailures` に数えない。  
  `replacing` は起動し直しか初期の状態に戻す操作を始めてから実行環境が替わるまで `true` にし、その間の前の実行環境のエラーを数えない。
- 起動した `NodeRuntime` は `@fukuemon/runtime-bridge` に登録し、DB を使うプロジェクトでは中継が待ち受けるまで `ready()` を待ってから起動のコマンドを実行する。
- 実行のボタンは、動いている起動のコマンドを止め、終了を 2 秒まで待ってから実行する。2 秒で終了を待ち切れないときは、`log-terminal.adapter.ts` の `detach` で以後の出力をログに足さないようにする。自動の実行、ボタンの実行、手動保存後の再実行は 1 つのキューに並べる。
- 「実行環境を起動し直す」は、いつでも使える。古いインスタンスの `files.readAll` の結果で新しいインスタンスを起動し、保存したファイルがあるときと同じに扱う。読めないときは 5 秒で諦め、最後に読めた結果か、前に起動したときのファイルで起動する。
  - ADR: [Node の実行環境を起動し直すときは、破棄する前の実行環境から読んだ作業ディレクトリのファイルで起動する](adr/restart-with-current-files.md)
- 訪問者は、ターミナルで実行環境のシェルを制限なしで使う。
  - ADR: [訪問者に Node の実行環境のシェルを制限なしで使わせ、動かせるかをブラウザの名前でなく起動を試して判定する](adr/unrestricted-shell.md)

SQL のパネルだけの画面は、Node の実行環境を起動しない。`src/features/sql-client/session.adapter.ts` が、埋め込みの ID ごとに 1 つの `SqlSession` を作る。  
作成時に `SqlDatabase` を `@fukuemon/runtime-bridge` に `sql` として登録する。  
DB を使う `node` のプロジェクトを `runtimes=sql` で開くときは、Node の実行環境と同じ IndexedDB の DB に SQL を送る。

## Constraints

- ツリー、タブ、ダイアログは既存のコンポーネントとキー操作を保つ。ファイルの一覧の印は行の差分の表を作らず `sameLines` で判定し、エディタは行の差分を求める（どちらも `shared/lib/line-diff.logic.ts`）。
  - ファイルの一覧の幅は単独で 240px、記事で 200px にする。記事の枠には「ファイルの一覧の開閉ボタン」（`playground-code-files-toggle`）をエディタのタブの帯の左に置き、開いた時点でディレクトリがあれば開き、配置の切り替えと「初期の状態に戻す」では選んだ開閉を保つ。
  - ファイルの一覧の印は未保存の点、`~`、`+`、閉じたディレクトリの `•` とする。除くディレクトリと `package-lock.json`、消しただけのディレクトリ、空のディレクトリには付けない（`features/ide/state/file-marks.logic.ts`）。行の高さは `pointer: fine` で 26px とし、開いたファイルは緑の面、選んだ項目は灰色の面で示す。
- エディタの追加した行と変更した行では、カーソルのある行の面は差分の面に隠れる。
  カーソルの位置は行番号の側の面で分かり、単独のページの広い配置では下の行と列の表示でも分かる。
- エディタは CodeMirror の keymap で、ほかの場所は Mantine の hook を使わずに枠の関数でキーを受ける。
  - IME の変換中、キーの押し続け、`defaultPrevented` が真のときは処理しない。`defaultPrevented` が真でも `?` は扱う。
  - ターミナルの Ctrl+S はシェルに渡す。
  - SQL のエディタの実行のキーも、IME の変換中とキーの押し続けを受け付けず、改行も足さない。macOS の Ctrl+Enter も実行になる。
- 画面は、実行環境の全体の状態を表示しない。起動の後に動かなくなったときは、訪問者が「実行環境を起動し直す」で起動し直す。
- `public/_headers` は Cloudflare でだけ働く。`vite.config` は、`vp dev` と `vp preview` でも、`/code/` と DB の Web Worker のスクリプトに同じヘッダを返す。
  - ルートの ADR: [cross-origin isolation のヘッダを、コードの実行環境のパスと、それを埋め込む記事の URL にだけ返す](../../docs/adr/cross-origin-isolation-scope.md)
- DB の Web Worker のスクリプト（`/assets/pglite-worker-*`）には、`Cross-Origin-Embedder-Policy: require-corp` だけを返す。`/code/` のページは、COEP を返さない Web Worker のスクリプトを読まない。
- 実行環境の package が React、`@fukuemon/ui`、`@fukuemon/playground-project` に依存しないことは、package の依存の宣言と knip が確認する。
- `apps/playground` が `unkernel` を直接 import しないことも、package の依存の宣言と knip が確認する。
- プレビューの iframe が 30 秒で読み込まれないときは、プレビューのペインにだけ、動かせない理由を出す。この上限は、プレビューのページそのものが読み込まれないときだけ働く。
  - 応答しないサーバーの判定は、プレビューに入れるスクリプトが送るメッセージで行う形に替える。まだ実装していない。

## Open Questions

### 未実装

- プレビューで応答しないサーバーのメッセージ判定（[Constraints](#constraints)）
