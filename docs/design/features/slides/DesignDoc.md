---
type: feature-design
title: スライド
description: スライドのエディタのパスと画面、テーマとテンプレートの一覧、packages/slides の関数、保存と書き出し、公開するスライドのビルドとページ送り、記事への埋め込みの書き方
status: draft
---

# スライド

## Purpose

スライドは、訪問者と運営者が Markdown からスライドを作成するエディタと、運営者が公開するスライドページの 2 つで構成する。  
エディタは `play.fukuemon.dev` のツールである。  
公開するスライドは `fukuemon.dev/slides/<slug>` の静的ページとする。

全体の構成とホスト名は [fukuemon.dev Design Doc](../../DesignDoc.md) にある。  
プレイグラウンドのアプリ構成は [プレイグラウンドの Design Doc](../../../../apps/playground/DesignDoc.md) にある。  
方式は次の ADR で決めている。

- ADR: [スライドのエディタを Marp で作り、テーマの CSS からトークンの CSS 変数を参照する](../../../adr/slides-editor-with-marp.md)
- ADR: [公開するスライドを、ビルドのときに静的な HTML にして /slides/<slug> に置き、記事には iframe で埋め込む](../../../adr/published-slides-as-static-pages.md)
- ADR: [キャンバスとスライドのエディタは、ツールごとに名前を付けた複数の図とスライドを IndexedDB に保存する](../../../adr/named-documents-per-tool.md)

## Scope

持つものは次のとおり。

- エディタのパス、ページ構成、状態の配置先
- テーマとテンプレートの一覧
- `packages/slides` が公開する関数
- 保存、ファイルを開く操作、書き出しの流れ
- 公開するスライドのビルドの流れとページ送り画面
- 記事の Markdown からスライドを埋め込む記法

持たないものは次のとおり。

- IndexedDB に保存するレコードの形式と一覧画面の中身。[キャンバスの Design Doc](../canvas/DesignDoc.md) が持つ。
  - ADR: [図とスライドを、一覧に出す値と中身の 2 つの object store に分け、訪問者のファイルと別のデータベースに保存する](../../../adr/document-records-in-two-stores.md)
- AI エージェントからの操作の登録と、スイッチ・操作記録の欄の位置。AI からの操作の設計文書が持つ。
  - ADR: [AI のエージェントからの操作を WebMCP の API で登録し、MCP-B の polyfill と relay でも呼べるようにする](../../../adr/ai-operations-with-webmcp.md)
- 公開するスライドの一覧ページ。
- 発表者用の画面（発表者ノート、タイマー）。
- Markdown に貼った画像を IndexedDB と書き出したファイルに含めること。
- 画面コンポーネントの見た目。[packages/ui/DESIGN.md](../../../../packages/ui/DESIGN.md) が持つ。

## Structure and Flow

この機能は全体が未実装である。

### エディタのパス

エディタは `play.fukuemon.dev/slides/` に配置する。

| パス       | ツール           | cross-origin isolation ヘッダ |
| ---------- | ---------------- | ----------------------------- |
| `/slides/` | スライドエディタ | 返さない                      |

- 開くスライドはクエリの `doc` で指す（`/slides/?doc=<識別子>`）。
- `doc` が無いときは最後に更新したスライドを開く。保存したスライドが 1 つも無いときはひな形を開く。
- `doc` の識別子に該当するスライドが無いときと、識別子がほかのツールの図を指すときは、`doc` が無いときと同じに扱う。
- `documents/` のモジュールは、開いているスライドが変わるたびに履歴を追加せずに URL のクエリを書き換える。再読み込みすると同じスライドが開く。
- 記事にはエディタページを埋め込まない。
- ページはプレイグラウンドのほかのツールと同様、iframe 内で開かれたかを判定する。
  - iframe 内ではページのヘッダを表示せず、AI エージェントからの操作を登録しない。
- `fukuemon.dev/playground` の一覧の「ツール」の見出しの下にあるカードから、エディタページを開く。カードの文は [キャンバスの Design Doc の「画面の文」](../canvas/DesignDoc.md#画面の文) にある。
- 明暗を渡すクエリの `theme` の扱いは、[プレイグラウンドの Design Doc](../../../../apps/playground/DesignDoc.md#アプリとパス) と ADR に従う。一覧からエディタへのリンクには、サイトで選択した明暗の値を `theme` で付ける。
  - ADR: [ライトとダークの値を origin ごとに保存し、別の origin へは URL の theme で渡す](../../../adr/theme-passed-by-url.md)

### ディレクトリと依存

```text
apps/playground/
  slides/index.html       スライドのエディタのエントリーポイント
  src/
    features/
      slides/             スライドのエディタのページ。レイアウト、プレビュー、書き出し、ファイルを開く処理、documents/ に Markdown を渡す時点を決める React の外のモジュール
    shared/
      documents/          名前を付けた図とスライドの保存、開いているものの状態、一覧のコンポーネント。キャンバスのツールと共有する
      code-editor/        CodeMirror 6 の拡張の組み立てと、エディタの状態の保持。Node の実行環境のページ、Go を動かすツールのページ、sql/ と共有する

apps/web/
  src/content/slides/     運営者が公開するスライドの Markdown

packages/
  slides/src/             テーマの CSS、テンプレート、Marp のインスタンスを作る関数、theme: を読み書きする関数、ページを組み立てる関数
    page/                 組み立てたページに入れる CSS と、ブラウザで動くスクリプト
```

テーマ、テンプレート、Marp の設定、ページを組み立てる関数は `packages/slides`（`@fukuemon/slides`）に配置する。  
ADR: [スライドのテーマ、テンプレート、Marp の設定、ページを組み立てる関数を packages/slides に置く](../../../adr/slides-package.md)

次の図は、スライドに関わるディレクトリと package の間で許可する import の向きを示す。  
矢印の無い組は import しない。

```mermaid
flowchart TB
  page["apps/playground の src/features/slides"]
  documents["apps/playground の src/shared/documents"]
  editor["apps/playground の src/shared/code-editor"]
  web["apps/web のビルド"]
  slides["@fukuemon/slides"]
  ui["@fukuemon/ui"]
  marp["@marp-team/marp-core"]

  page --> slides
  page --> documents
  page --> editor
  page --> ui
  documents --> ui
  web --> slides
  web -->|トークンの CSS| ui
  slides --> marp
```

- `@marp-team/marp-core` に依存するのは `@fukuemon/slides` だけとする。`apps/playground` と `apps/web` の `package.json` には `@marp-team/marp-core` を依存として書かない。
- `@fukuemon/slides` は React、`@fukuemon/ui`、workspace のほかの package に依存しない。
- `features/slides/` はツールページのディレクトリである。ツールページ間の import の規則は [context/codebase/placement.md](../../../../context/codebase/placement.md#appsplayground) にある。
- `documents/` は `@fukuemon/slides` を import しない。スライドの中身は文字列として受け取る。
- `documents/` はツールの種類に依らない処理を React の外のモジュールとして持つ。持つ処理の一覧は [キャンバスの Design Doc の「ディレクトリ」](../canvas/DesignDoc.md#ディレクトリ) にある。
- `features/slides/` はエディタとのやり取り、中身が変わったかの比較、ファイル形式の処理を持つ。
  - `documents/` に Markdown を渡すタイミング（500 ミリ秒の待ち）も `features/slides/` が持つ。開いているスライド、書き込み、書き込み結果は持たない。
- `code-editor/` はツールページのディレクトリと `sql/` から import される。`code-editor/` はツールページのディレクトリと `documents/` を import しない。
- `packages/slides/src/page/` のスクリプトはブラウザで動作する。tsconfig と lint の対象を package のほかのコードと分け、ほかのコードは `page/` のファイルを文字列として読み込む。

### `@fukuemon/slides`

```ts
type ThemeName = "fd-plain" | "fd-accent";

type Theme = { name: ThemeName; label: string; css: string };

type Template = { id: TemplateId; label: string; markdown: string };

type TemplateId = "title" | "toc" | "section" | "code" | "end";

declare const themes: readonly Theme[];
declare const templates: readonly Template[];
declare const starterMarkdown: string;

declare function renderSlides(markdown: string): RenderedSlides;

type RenderedSlides = { html: string; css: string; count: number; title: string | null };

type TextEdit = { from: number; to: number; insert: string };

declare function applyEdit(markdown: string, edit: TextEdit): string;

declare function readTheme(markdown: string): ThemeName;
declare function themeEdit(markdown: string, theme: ThemeName): TextEdit;

declare function slideIndexAtLine(markdown: string, line: number): number;
declare function insertAfterSlideEdit(markdown: string, index: number, fragment: string): TextEdit;

declare function buildSlidesPage(options: {
  markdown: string;
  tokensCss: string;
  fontsHref?: string;
  fallbackTitle: string;
}): BuiltPage;

type BuiltPage = { html: string; count: number; title: string };

// `@fukuemon/slides/vite` のサブパスが export する
declare function slidesAssets(): VitePlugin;
```

- Marp のインスタンスは package 内の 1 つの関数で生成する。渡す設定は次のとおり。
  - 数式の記法を無効にする。
  - 絵文字を OS の絵文字のまま出力する。絵文字の画像は読み込まない。
  - Markdown 内の HTML タグをタグとして出力しない。
  - テーマは `themes` の 2 つだけを登録する。Marp に最初から入っているテーマは登録から外す。
  - デフォルトのテーマは `fd-plain` にする。
- `renderSlides` はスライドの HTML、CSS、枚数、タイトルを返す。
  - HTML は Marp の出力のままで、n 番目の `<section>` が n 枚目のスライドに対応する。
  - タイトルは Markdown 先頭の `title:` の値とする。無いときは最初の見出しの文にし、見出しも無いときは `null` を返す。
- `readTheme` は Markdown 先頭の `theme:` の値を返す。値が無いときと `themes` に無い名前のときは `fd-plain` を返す。
- `themeEdit` は `theme:` の行を書き換える編集を返す。
  - front matter に `theme:` の行が無いときは行を追加する編集を、front matter が無いときは先頭に front matter を追加する編集を返す。
- `slideIndexAtLine` は行番号から、その行が何枚目のスライドにあるかを返す。`insertAfterSlideEdit` は指定したスライドの後ろに断片を 1 枚のスライドとして追加する編集を返す。行番号とスライド番号は 1 から数える。
- 編集（`TextEdit`）は、置き換える範囲の文字位置と差し込む文で構成する。エディタはこの編集をエディタエンジンに渡す。Markdown の全文が必要な呼び出し元は `applyEdit` を使う。
  - スライドの区切り行は、Marpit が解析した結果のスライド開始行番号から求める。`---` の行を自前で数えない。コードブロック内の `---` を区切りと数えないため。
  - front matter 内の行は 1 枚目のスライドとして扱う。
- `buildSlidesPage` は、ページ送り付きの 1 枚の HTML と、スライド枚数、ページタイトルを返す。HTML の中身は [ページ送りの画面](#ページ送りの画面) にある。
  - トークンの CSS は `tokensCss` で受け取り、`<style>` に入れる。
  - `fontsHref` を渡したときだけ、フォントの CSS を `<link>` で読み込む。
  - ページタイトルは `renderSlides` のタイトルにする。タイトルが `null` のときは `fallbackTitle` を使う。
- package はエントリーポイントを 2 つに分ける。
  - `@fukuemon/slides`: 型、テーマ、テンプレート、関数。関数はブラウザと Node の両方で動作し、DOM API を使わない。
  - `@fukuemon/slides/vite`: `slidesAssets`。ビルド設定だけが import する。エディタの JavaScript に plugin のコードを含めないため。
- DOM API を使うのは `page/` のスクリプトだけとする。
- `slidesAssets` は、テーマの CSS と `page/` の CSS・スクリプトを文字列にする Vite プラグインである。
  - `apps/playground` と `apps/web` のビルド設定は plugin を登録するだけにする。package がアプリのビルド設定に依存しないようにするため。

### テーマ

テーマは 2 つある。

| 名前        | 表示名 | 見た目                                               |
| ----------- | ------ | ---------------------------------------------------- |
| `fd-plain`  | 素     | 紙の背景に墨の文字。スライドのタイトルの下に罫を引く |
| `fd-accent` | 緑の罫 | 左端に緑の太い罫。見出しが緑。表紙は緑の淡い背景     |

- スライドのサイズは 1280×720 px とする。ほかのサイズは持たない。
- 色はセマンティックトークンの CSS 変数を参照する。テーマの CSS に色の値を書かない。
- `fd-accent` の緑はスライド用のトークン（`slide-accent`、`slide-accent-surface`）を参照する。`primary` と `primary-surface` は使わない。
- コードの色は highlight.js のクラスにコード色のトークンを対応させる。
- ライトとダークはトークンの値の切り替えに任せる。テーマの CSS に明暗ごとの規則を書かない。
- 2 つのテーマは、スライドサイズ、文字の大きさ、コードの色、テンプレートクラスの配置を共通の CSS として共有する。
- 選択したテーマは Markdown 先頭の `theme:` にだけ持つ。保存レコードにテーマの項目を置かない。
- Markdown に `paginate: true` と書くと右下にページ番号を表示する。表紙（`title`）と章の扉（`section`）には表示しない。
- 1 枚に収まらない長いコードは切る。文字の大きさは変えない。続きがあることは画面上で分からない。

### テンプレート

テンプレートは 1 枚のスライドの Markdown 断片である。  
スライドの種類は `<!-- _class: title -->` のように Marp のクラスで表す。

| 識別子    | 表示名 | クラス    | 中身                                     |
| --------- | ------ | --------- | ---------------------------------------- |
| `title`   | 表紙   | `title`   | タイトル、発表者の名前、日付             |
| `toc`     | 目次   | `toc`     | 番号付き一覧                             |
| `section` | 章の扉 | `section` | 大きな番号と章のタイトル、罫を左に寄せる |
| `code`    | コード | `code`    | 小さい見出しとコードブロック             |
| `end`     | 結び   | `end`     | まとめの箇条書きの下にリンクを縦に並べる |

- ひな形（`starterMarkdown`）は、`theme: fd-plain` と `paginate: true` を入れた front matter と、5 つのテンプレートを表の順に並べたものである。
- テーマは 5 つのクラスの見た目を持つ。章の扉（`section`）は左に寄せ、大きな番号と罫を配置する。

### エディタのページ

上部バーと下端の状態の行の高さ、ボタンの大きさ、配置を切り替える幅と高さ、一覧へ戻る操作の形、保存状態の文と読み上げ、「キーの一覧」ダイアログの形は、コードの画面（[プレイグラウンドの Design Doc](../../../../apps/playground/DesignDoc.md#react-のツリーと状態)）にそろえる。  
広い配置は幅 48rem 以上かつ高さ 500px 以上、狭い配置は幅 48rem 未満または高さ 500px 未満にする。

次の図は、エディタページのコンポーネントツリーを示す。

```mermaid
flowchart TB
  page["SlidesPage<br/>開いているスライドを読む"]
  doc["SlidesEditor<br/>スライドごとに作り直す"]
  header["上の帯<br/>一覧へ戻る操作、ツールの名前、スライドの名前、一覧、新しいスライド、テーマ、テンプレート、ファイル、保存、明暗、…"]
  layout["レイアウト"]
  editor["MarkdownPane"]
  preview["PreviewPane"]
  paneTabs["ペインのタブ（狭い配置）<br/>エディタ、プレビュー"]
  statusBar["下端の状態の行<br/>保存の状態、通知の件数"]
  list["documents のコンポーネント<br/>名前を変える入力、スライドの一覧"]
  ui["@fukuemon/ui"]

  page --> doc
  page --> list --> ui
  doc --> header --> ui
  header --> list
  doc --> layout
  layout --> editor --> ui
  layout --> preview
  layout --> paneTabs --> ui
  doc --> statusBar --> ui
```

広い配置の上部バーには、左から次の項目を並べる。

| 位置 | 中身                     | コンポーネント                    | 動き                                                                                                                     |
| ---- | ------------------------ | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| 1    | 一覧へ戻る操作           | コードの画面にそろえる            | プレイグラウンドの一覧を開く                                                                                             |
| 2    | ツール名（「スライド」） | 文                                | 無い                                                                                                                     |
| 3    | スライドの名前           | `documents/` のコンポーネント     | 押すとその場で名前を変更する                                                                                             |
| 4    | 「スライドの一覧」       | `Button`                          | 一覧ダイアログを開く                                                                                                     |
| 5    | 「新しいスライド」       | `Button`                          | ひな形から新しいスライドを作成して開く。開いていたスライドは変えない                                                     |
| 6    | 「テーマ: 素」           | `ActionMenu` のラジオ項目メニュー | 項目はテーマの表示名。選択中のテーマに印を表示する。選択すると `theme:` を書き換える。開くボタンの文に現在のテーマを出す |
| 7    | 「テンプレート」         | `ActionMenu`                      | 項目はテンプレートの表示名。選択するとカーソルのあるスライドの後ろに追加する                                             |
| 8    | 「ファイル」             | `ActionMenu`                      | ファイルを開く、Markdown を書き出す、HTML を書き出す、PDF にする                                                         |
| 9    | 「保存」                 | `Button`                          | 待機中の保存を即座に実行する。コードの画面ではエディタのタブバーに置く点が異なる                                         |
| 10   | 明暗を切り替えるボタン   | `IconButton`                      | ページの明暗を切り替える                                                                                                 |
| 11   | 「…」                    | `ActionMenu`                      | 広い配置では「キーの一覧」と「ライセンス」を並べる                                                                       |

- 「スライドの一覧」「新しいスライド」「保存」ボタンは `Button` の `secondary` にする。上部バーに主のボタンは置かない。
- 狭い配置では上部バーを 1 段にする。「…」メニューには次の 10 項目を並べ、「テーマ」と「テンプレート」は 2 段目のメニューにする。
  - スライドの一覧
  - 新しいスライド
  - テーマ
  - テンプレート
  - ファイルを開く
  - Markdown を書き出す
  - HTML を書き出す
  - PDF にする
  - キーの一覧
  - ライセンス
- 広い配置では `SplitPane` で左に `MarkdownPane`、右に `PreviewPane` を並べる。
- 狭い配置では `PaneTabs` で「エディタ」と「プレビュー」を切り替え、高さ 500px 以上は下部バーに、高さ 500px 未満は幅にかかわらず左側の縦バー（`start`）に置く。
- `MarkdownPane` は `code-editor/` のコンポーネントで、`EditorFrame` に Node の実行環境と同じエディタエンジンを渡す。タブはスライド名の 1 つだけを表示し、閉じる操作は渡さない。
- `PreviewPane` は全てのスライドを縦に並べ、幅に合わせて縮小する。スライドの左上に何枚目かを表示する。
  - スクロール領域に「プレビュー」の名前を付け、キーボードでフォーカスできるようにする。訪問者はフォーカスした後に上下の矢印キーでスクロールできる。
  - プレビューは Shadow DOM に入れる。Marp の CSS をページに適用させないため。
  - 入力のたびに `renderSlides` の結果で再描画する。
  - カーソルのあるスライドが見える位置までプレビューのスクロール位置を移動する。移動には動きを付けない。
- エディタの明暗はサイトで選択した値に合わせる。選択していないときと「自動」のときは端末の設定に従う。上部バーのボタンでページの明暗を切り替えられる。
  - ADR: [ライトとダークの値を origin ごとに保存し、別の origin へは URL の theme で渡す](../../../adr/theme-passed-by-url.md)
- スライドの名前、一覧、確認ダイアログは `documents/` のコンポーネントを使う。
  - 一覧の中身、名前の前後の空白を取り除いて保存する扱い、削除操作の確認形式は [キャンバスの Design Doc の「図の一覧」](../canvas/DesignDoc.md#図の一覧) と同じとする。
  - 画面に表示する語（「スライド」）と新しく作るものの名前の付け方は props で渡す。
- 新しいスライドの名前は `無題のスライド` に連番を付ける。連番の決め方はキャンバスツールの「新しい図」と同じとする。
- 開いているスライドの識別子、スライド一覧（名前と更新時刻）、IndexedDB を使えるか（`status`）、最後の書き込み結果は `documents/` のモジュールが Store で持つ。
  - `SlidesPage` は `useSyncExternalStore` で読む。Effect 内で `setState` を呼んで Store の値をコピーしない。
- 保存状態は上部バーに置かず、下端の状態の行に表示する。画面に表示する文は [キャンバスの Design Doc の「画面の文」](../canvas/DesignDoc.md#画面の文) の「図」を「スライド」に置き換えたものを使う。
  - まだ保存していないスライドでは保存時刻の文を表示せず、「新しい図とスライド」の文を表示する。
  - 保存失敗、IndexedDB を使えないとき（`unavailable`）、保存容量が足りないとき（`quota`）は、保存していないスライドでも `Toast` を下に重ねて表示し、下端の状態の行に残す。
  - 保存容量が足りないときは、「スライドの一覧を開く」ボタンを `Toast` と「お知らせ」の両方に置く。
- `SlidesPage` は `SlidesEditor` を配置し、`key` に読み込み番号を渡す。読み込み番号は、`documents/` のモジュールが読み込みの Promise を新しいものに切り替えるたびに進める値である。
  - スライドを切り替えると読み込み番号が進み、React が `SlidesEditor` を作り直す。
  - `documents/` は最初の保存でスライドに識別子が付いたときは Promise を切り替えない。このため `SlidesEditor` は作り直されず、カーソルと元に戻す操作の履歴が残る。
- `SlidesEditor` は `use` で読んだ中身を初期値にして `useReducer` で状態を持つ。持つのは Markdown、カーソル行、狭い配置のタブで選択したペインである。
  - 開くスライドが無いときは Promise が `undefined` で解決し、`SlidesEditor` は `starterMarkdown` を初期値にする。
  - テーマは状態に持たない。`readTheme` で Markdown から求める。
  - 状態管理ライブラリとツリーをまたぐ通知は使わない。
- `use` に渡す Promise（開くスライドの読み込み）は `documents/` のモジュールから受け取る。`features/slides/` は記事の図を読み込む関数を `documents/` に渡さない。
- テーマ選択操作とテンプレート追加操作は、`themeEdit` と `insertAfterSlideEdit` の編集をエディタエンジンに渡す。訪問者は元に戻す操作で取り消せる。

### 保存

保存するレコードの形式、データベース、IndexedDB を読み書きできないときの動作は次の ADR に従う。  
ADR: [図とスライドを、一覧に出す値と中身の 2 つの object store に分け、訪問者のファイルと別のデータベースに保存する](../../../adr/document-records-in-two-stores.md)  
スライドエディタは `documents/` のモジュールを通して読み書きする。  
保存するタイミングは [キャンバスの Design Doc の「保存の流れ」](../canvas/DesignDoc.md#保存の流れ) と同じとする。  
開くスライドの決め方は [キャンバスの Design Doc の「ツールとパス」](../canvas/DesignDoc.md#ツールとパス) と同じとする。

- ツールの種類は `slides` とする。
- 中身（`DocumentContent` の `data`）は Markdown の全文とする。テーマは Markdown の `theme:` に入っており、`DocumentContent` にスライド固有の値を追加しない。
- `features/slides/` は入力が 500 ミリ秒止まったときに Markdown を `documents/` に渡す。
- 500 ミリ秒の自動保存に加えて、上部バーの「保存」ボタンと Command+S（Ctrl+S はコードの画面と同じ）を置く。
  - まだ保存していない新しいスライドのひな形で「保存」を押したときは、中身を変えていなくても新しいスライドとして保存する。一覧に 1 件増える。
- `features/slides/` は、まだ渡していない Markdown を返す関数を `documents/` に登録する。`documents/` はスライドを切り替える前とページを閉じるとき（`pagehide`）にこの関数を呼び、返った Markdown を先に書き込む。
  - `documents/` は受け取った Markdown を、編集したときに開いていたスライドの識別子に保存する。まだ保存していないスライドのときは新しいスライドとして保存する。
- ひな形を開いただけでは自動保存しない。「新しいスライド」を押したときも同じとする。最初に編集したとき、名前を変更したとき、または「保存」を押したときに `documents/` が新しいスライドとして保存する。
- 「ファイルを開く」は `.md` ファイルを新しいスライドとして保存して開く。開いていたスライドは変えない。
  - 名前はファイル名から拡張子（`.md`）を除いたものにする。
  - テキストとして読めないファイルのときは `Toast` と下端の状態の行で通知し、何も保存しない。文は [キャンバスの Design Doc の「画面の文」](../canvas/DesignDoc.md#画面の文) のスライドの「開けないファイル」を使う。
  - IndexedDB を使えないときは保存せずに開く。

次の図は、エディタページを開いてから保存するまでの流れを示す。

```mermaid
sequenceDiagram
  participant V as 訪問者
  participant P as SlidesPage
  participant D as documents（IndexedDB）
  participant S as @fukuemon/slides

  V->>P: ページを開く
  P->>D: doc のスライドを読む。doc が無いか、当たるスライドが無いときは、最後に更新したスライドを読む
  alt IndexedDB を読めない
    D-->>P: 読めない
    P-->>V: ひな形を開き、保存できないことを表示する
  else 保存したスライドが 1 つも無い
    D-->>P: 無い
    P-->>V: ひな形を開く
  else 読めた
    D-->>P: 名前と Markdown
  end
  V->>P: Markdown を書く
  P->>S: renderSlides
  S-->>P: HTML と CSS
  P-->>V: プレビューを描き直す
  P->>D: 入力が止まったら、Markdown を渡す
  alt 書き込めた
    D->>D: 保存していないスライドは作り、保存したスライドは上書きする
    D->>D: URL の doc を、開いているスライドの識別子にする
    P-->>V: 下端の状態の行に保存の状態を出す
  else IndexedDB を使えない、または保存の容量が足りない
    D-->>P: 書き込みの結果
    P-->>V: Toast と下端の状態の行で保存できないことを知らせる
  end
```

### 書き出し

書き出すファイルは 3 種類ある。  
ファイル名はスライドの名前から付ける。

| 形式        | 作り方                                                                                   |
| ----------- | ---------------------------------------------------------------------------------------- |
| Markdown    | エディタの Markdown をそのまま `.md` ファイルにする                                      |
| 単独の HTML | `buildSlidesPage` の結果を `.html` ファイルにする。`fontsHref` は渡さない                |
| PDF         | `buildSlidesPage` の結果を画面に表示しない iframe に入れ、ブラウザの印刷ダイアログを開く |

- トークンの CSS は、`features/slides/` が `@fukuemon/ui` の `src/tokens/app.gen.css` と `src/tokens/app-dark.css` を文字列として読み込む。
  - ダークの割り当てを含む両方を `tokensCss` に渡す。`@fukuemon/ui` の `exports` にこの 2 つを含むサブパスを追加する。
- 単独の HTML は自身のファイル以外を読み込まない。フォントは埋め込まず、訪問者の端末のフォントで表示する。
- 印刷時は全てのスライドを 1 ページに 1 枚ずつ出力し、ページ送りバーを表示しない。用紙サイズはスライドと同じ 1280×720 px にする。
- ダーク画面から印刷するときはライトの色にする。背景色は残す。公開するスライドの印刷も同じとする。

### 公開するスライドのビルド

運営者は Markdown を `apps/web/src/content/slides/<slug>.md` に配置する。

- `<slug>` はファイル名とする。英小文字、数字、ハイフンだけを使う。
- 配置したスライドは全て公開する。下書きの状態は持たない。
- `apps/web` のビルドは、Markdown を記事の Markdown 処理に通さない。文字列として読み込み、`buildSlidesPage` に渡す。
- slug の一覧と Markdown を読む関数は `apps/web/src/infrastructure/` に配置する。`/slides/<slug>` の HTML は `apps/web/src/pages/slides/` のエンドポイントが出力する。
- `tokensCss` には、エディタと同じサブパスで `@fukuemon/ui` の `app.gen.css` と `app-dark.css` の両方を含むトークンの CSS を文字列として読み込み、渡す。テーマの CSS が参照する変数名がエディタと同じになる。

次の図はビルドの流れを示す。

```mermaid
sequenceDiagram
  participant B as apps/web のビルド
  participant F as src/content/slides
  participant S as @fukuemon/slides
  participant O as 出力

  B->>F: Markdown の一覧を読む
  B->>B: slug の一覧を、::slides を処理するプラグインに渡す
  loop スライドごと
    B->>S: buildSlidesPage（Markdown、トークンの CSS、書体の CSS の URL、slug）
    S-->>B: 1 枚の HTML、枚数、題
    break slug が規則に合わないか、枚数が 0
      B->>O: ビルドを失敗させる
    end
    B->>O: /slides/<slug> の HTML を書く
  end
```

- `fallbackTitle` には slug を渡す。
- `fontsHref` にはサイトのフォント CSS の URL を渡す。公開するスライドはサイトのフォントで表示される。
- `::slides` を処理するプラグインは `apps/web/src/features/articles/` に配置し、slug の一覧を引数で受け取る。記事を処理する順に依らずに slug の存在を確認できる。
- slug が規則に合わないときと、`buildSlidesPage` が返した枚数が 0 のときはビルドを失敗させる。

### ページ送りの画面

`buildSlidesPage` が生成するページは、スライドとその下のページ送りバーで構成する。  
ADR: [公開するスライドのページ送りを下の帯に置き、JavaScript が有効なときに全画面の表示とスワイプでの操作を足す](../../../adr/slides-pager.md)

```text
┌──────────────────────────────────────────────┐
│                                              │
│                  スライド                     │
│                                              │
├──────────────────────────────────────────────┤
│            前へ   3 / 12   次へ      [全画面] │
└──────────────────────────────────────────────┘
```

- 表示するスライドは URL の `#3` のような番号で決める。番号が無いときは 1 枚目を表示する。
- スライドはページの幅と、バーを除いた高さに収まるサイズで中央に表示する。
- ページ送りバーは高さ 48px で、`<nav>` に「ページ送り」の名前を付ける。
  - バーはスライドごとに 1 つ作成し、表示するスライドのバーだけを CSS の `:target` と `:has()` で表示する。JavaScript なしで番号とリンク先を変えるため。
  - 非表示のバーは `display: none` にし、Tab キーの順序と読み上げから除外する。
- HTML 内では、スライドごとのバーを全てのスライドの後ろにスライド順で並べる。
- バーの中央に「前へ」、番号、「次へ」を並べる。番号は `3 / 12` の形式で表示する。`3 / 12` は読み上げから除外し、画面に出さない文の「12 枚中 3 枚目」を読み上げに渡す。
- 1 枚目のスライドの「前へ」と最後のスライドの「次へ」は、`href` の無い、`aria-disabled` が `true` のリンクにし、`text-disabled` の色の文字で表示する。
- リンクとボタンの押せる領域は、幅と高さを 44px 以上にする。
- リンクとボタンは、キーボードでフォーカスしたときにフォーカスの輪を表示する。
- 全画面表示の間もページ送りバーを表示する。
- バーの色と罫はセマンティックトークンの CSS 変数を参照する。リンクの見た目は `@fukuemon/ui` の `Link` に、「全画面」ボタンの見た目は `Button` の `secondary` に合わせる。
  - フォーカスの輪、角丸、動きの時間と緩急は [静的なページが使う CSS 変数](#静的なページが使う-css-変数) を参照する。バーの CSS に値を書かない。
  - リンクは hover 時に下線の下へ 2px の罫を左から 1 回引く。ボタンを押して離すと、文字色の墨がにじんで消える。
  - 動きを減らす設定（`prefers-reduced-motion: reduce`）ではバーの全ての動きを止める。止める規則はページの CSS に 1 か所書く。
- バーの幅が 480px より狭いときは、「全画面」ボタンの文を表示せず印だけを表示する。ボタンの名前は読み上げに渡す。480px は画面幅ではなくバーの幅で判定する。
- スライドを切り替えるときに動きを付けない。
- 公開するスライドの明暗はサイトで選択した値に合わせる。サイトと同じ origin のため、`localStorage` の `fd-theme` を読み、最初の描画の前に適用する。JavaScript が無いときは端末の設定に従う。
  - ADR: [ライトとダークの値を origin ごとに保存し、別の origin へは URL の theme で渡す](../../../adr/theme-passed-by-url.md)

JavaScript が有効なときは、ページの 1 つの `<script>` が次の操作を追加する。

| 操作             | 動き                                                                   |
| ---------------- | ---------------------------------------------------------------------- |
| 左右の矢印キー   | 前後に送る                                                             |
| PageUp、PageDown | 前後に送る                                                             |
| Home、End        | 最初と最後のスライドに送る                                             |
| 「全画面」ボタン | ページを全画面にする。全画面の間はボタンの文を「全画面を終える」にする |
| Esc              | 全画面を終える。ブラウザが処理する                                     |
| 左右のスワイプ   | 左へのスワイプで次のスライドに、右へのスワイプで前のスライドに送る     |

- キーとスワイプは、バーのリンクを押したときと同じ処理でページ送りする。
- バーのリンクにフォーカスがあるときに送ったら、スクリプトが新しく表示されたバーの同じ向きのリンクにフォーカスを移す。同じ向きのリンクが無い端のスライドでは反対向きのリンクに移す。Enter キーを続けて押して送り続けられるようにするため。
- 修飾キーを押しているときはキーで送らない。Space にはページ送りを割り当てない。ボタンとリンクを押すキーと重なるため。
- 「全画面」ボタンは HTML では隠しておき、`document.fullscreenEnabled` が `true` のときだけスクリプトが表示する。
- スワイプの判定は次のとおり。
  - スライド領域の `touch-action` を `pan-y pinch-zoom` にする。縦の動きと 2 本の指での拡大はブラウザが処理する。
  - 入力がタッチで、指が 1 本で、横の移動が 48px 以上かつ縦の移動の 2 倍以上の動きだけを、指を離したときにスワイプと判定する。
  - `pointercancel` が発生した動き、ページを拡大している間（`visualViewport.scale` が 1 でない間）の動き、文字を選択している間の動きはスワイプと判定しない。
  - 指の動きに合わせてスライドを動かさない。

### 記事への埋め込み

記事の Markdown にはディレクティブで記述する。

```md
::slides[WAL の仕組み]{slug="wal-internals"}
```

- 角括弧の中はスライドのタイトルとする。必須であり、iframe の `title` と iframe の下のリンク文に使う。
- `slug` は `apps/web/src/content/slides/<slug>.md` の名前とする。必須。
- タイトルが無いとき、`slug` が無いとき、`slug` に該当する Markdown が無いときはビルドを失敗させる。

ビルドはディレクティブを次の HTML に変換する。

```html
<figure>
  <iframe src="/slides/wal-internals" title="WAL の仕組み" loading="lazy" allowfullscreen></iframe>
  <figcaption><a href="/slides/wal-internals">WAL の仕組み（スライドを開く）</a></figcaption>
</figure>
```

- iframe の幅は本文の幅にする。高さは幅の 16 分の 9 にバーの 48px を足した値にする。
- iframe は `border` の色の 1px の枠で囲む。`figcaption` のリンクは本文のリンクと同じ見た目にする。
- iframe 内のスライドもサイトで選択した明暗に合わせる。記事で明暗を切り替えたら、表示中の埋め込みスライドも即座に切り替わる。
- 記事ページはエディタの JavaScript と marp-core を読み込まない。

### デザインシステムに足すもの

スライドの画面は `packages/ui` に次の項目を追加して構成する。

#### 静的なページが使う CSS 変数

静的ページは `*.module.css` を読めないため、次の値を CSS 変数で参照する。  
変数は挿絵の濃さ（`--app-art-*`）と同様、色以外の値の例外としてトークンの JSON に置く。  
トークンの CSS（`app.gen.css`）はこの変数を含めて生成する。  
`src/tokens/effects.css` と `focus.css` の変数は、この表の変数を `var()` で参照する。  
値を 2 か所に書かないため。

| 名前                      | 値    | 使う場面                   |
| ------------------------- | ----- | -------------------------- |
| `--app-focus-ring-width`  | `2px` | フォーカスの輪の太さ       |
| `--app-focus-ring-offset` | `2px` | フォーカスの輪と要素の間隔 |

- 角の丸めには既存の `--app-radius-control` を使う。
- 動きの時間と緩急には既存の `--app-motion-duration-*`（`transition`、`brush`、`stroke`、`ink-spread`、`ink-fade`）と `--app-motion-ease-*` を使う。変数は追加しない。
- フォーカスの輪の色には既存の `--app-color-focus` を使う。色の変数は追加しない。
- フォーカスの輪の太さと色は、全てのコンポーネントのフォーカス表示と同じ墨の 2px の 1 重の輪とする。

#### スライド用のセマンティックトークン

色の種類に「スライド」を追加し、`fd-accent` が使う緑を配置する。

| 名前                               | ライト     | ダーク     | 使う場面                           |
| ---------------------------------- | ---------- | ---------- | ---------------------------------- |
| `--app-color-slide-accent`         | `pine-700` | `pine-300` | `fd-accent` の見出し文字と左端の罫 |
| `--app-color-slide-accent-surface` | `pine-100` | `pine-900` | `fd-accent` の表紙の背景           |

- 値は `primary` と `primary-surface` と同じプリミティブトークンを指す。
- `primary` と分ける理由は、主のボタンの色を変更したときにスライドの色が一緒に変わらないようにするため。
- コントラストのチェックの組に次の 4 つを追加する。
  - `slide-accent` の文字と、`surface`、`surface-subtle`、`surface-raised` の背景
  - `slide-accent` の文字と、`slide-accent-surface` の背景
  - `text` の文字と、`slide-accent-surface` の背景
  - `text-secondary` の文字と、`slide-accent-surface` の背景
- スライドの背景、文字、罫、リンク、コードの色は、既存のセマンティックトークン（`surface`、`text`、`text-secondary`、`border`、`link`、コードの色）を使う。

#### `ActionMenu` の変種

`ActionMenu` にラジオ項目メニューと 2 段目のメニューを追加する。

- ヘッダの「テーマ」「テンプレート」「ファイル」のメニューは、開くボタンに文を表示する。開くボタンに文を表示する変種は、キャンバスツールを実装するときに `@fukuemon/ui` に追加したものを使う。スライドの実装では追加しない。
- ラジオ項目メニュー。項目のうち 1 つを選択状態にする。「テーマ」のメニューで使う。
  - メニューの全ての項目が `role="menuitemradio"` と `aria-checked` を持つ。ラジオ項目とほかの項目を 1 つのメニューに混ぜない。
  - 選択している項目には項目の左に印を表示する。色だけで示さない。印は読み上げから除外する。
  - 項目を選択するとメニューを閉じる。キーボード操作は既存の `ActionMenu` と同じとする。
  - ラジオ項目メニューは項目が 2 つのときも使う。
- 2 段目のメニュー。狭い配置の「…」メニューの「テーマ」と「テンプレート」項目に使う。

### 置くファイル

- `apps/playground/slides/index.html`、`apps/playground/src/features/slides/`: スライドエディタ。
- `apps/playground/src/shared/documents/`: 名前を付けた図とスライドの保存と一覧コンポーネント。
- `packages/slides/`: テーマ、テンプレート、Marp の設定、ページを組み立てる関数。
- `apps/web/src/content/slides/<slug>.md`: 運営者が公開するスライドの Markdown。
- `apps/playground/src/shared/code-editor/`: CodeMirror 6 の拡張の組み立てとエディタ状態の保持。
- `apps/web/src/infrastructure/`: slug の一覧と Markdown を読む関数。
- `apps/web/src/pages/slides/`: `/slides/<slug>` の HTML を出力するエンドポイント。
- `apps/web/src/features/articles/`: `::slides` を処理するプラグイン。ディレクティブの解析には `remark-directive` を使う。
- `packages/ui/package.json`: `exports` にトークンの CSS のサブパスを追加する。
- `packages/ui/src/tokens/`: 静的ページが使う CSS 変数とスライド用のセマンティックトークン。
- `packages/ui/src/base/ActionMenu/`: ラジオ項目メニューと 2 段目のメニュー。
- `packages/ui/scripts/`: トークンの CSS の生成、コントラストチェックの組、色の値チェックの対象。
- `packages/ui/DESIGN.md`、`packages/ui/design/tokens.md`、`packages/ui/design/components.md`: 追加したトークン、変種、`MOTION-REDUCE` の例外。

### 読む値

- URL クエリの `doc`: 開くスライドの識別子。
- URL の `#<番号>`: 公開するスライドと単独の HTML で表示するスライドの番号。
- Markdown 先頭の `theme:`: テーマ名。`fd-plain` か `fd-accent`。
- Markdown 先頭の `title:`: ページのタイトル。
- IndexedDB: 名前を付けたスライド。ツールの種類は `slides`。

### 記事に書く記法

- `::slides[<題>]{slug="<slug>"}`: 公開するスライドを記事に埋め込む。

## Constraints

### 動くチェック

- ツールページのディレクトリ間の import を止めるチェックは、[context/codebase/placement.md](../../../../context/codebase/placement.md#appsplayground) にある。
- package の依存宣言と knip で次の 2 つを確認する。
  - `@fukuemon/slides` が React、`@fukuemon/ui`、workspace のほかの package に依存しないこと
  - `apps/playground` と `apps/web` が `@marp-team/marp-core` を直接 import しないこと
- `apps/web` のビルド: slug の規則、スライド枚数、`::slides` のタイトルと `slug` を確認する。
- 次の import は Oxlint で止めず、レビューで確認する。
  - `documents/` から `@fukuemon/slides` への import
  - `code-editor/` からツールページのディレクトリと `documents/` への import
  - `apps/playground/src/` から `@fukuemon/slides/vite` への import
- 色の値のチェック（`check:raw-values`）: 対象に `packages/slides` を追加する。テーマの CSS とバーの CSS に色の値とプリミティブトークン名を書けない。時間の値はチェック対象外のため、レビューで確認する。
- コントラストのチェック: スライド用トークンの 4 つの組を追加する。

### 確認した動き

端末は Apple M2、ブラウザは Playwright 1.65.0 の Chromium 158・WebKit 27.2・Firefox 159（headless）、配信は `localhost` で確認した。  
バージョンは `@marp-team/marp-core` 4.4.0 を使用した。

- HTML タグを出力しない設定（`html: false`）で、`<!-- _class: title -->` を記述したスライドの `<section>` に `title` クラスが付いた。`<b>` タグは文字として出力された。
- `fd-plain` と `fd-accent` の 2 つのテーマで、表紙・目次・コードの 3 つのクラスを描画した。色はライトとダークの両方でトークンの値と一致した。
- 下部バーの中央に「前へ」、番号、「次へ」を並べた構成で、JavaScript を無効にして前後にページ送りできた（3 つのブラウザ）。
- 確認した範囲では、章の扉と結びのクラスは描画していない。
- 確認した範囲では、全画面表示とスワイプ操作は作成していない。
- Node 24.21.0 で、`marp.markdown.parse()` の結果に含まれるスライド開始トークン（`marpit_slide_open`）は開始行番号を持っていた。コードブロック内の `---` は区切りにならなかった。
- Node 24.21.0 で、`themeSet.clear()` の後に 2 つのテーマを登録し、`themeSet.default` を `fd-plain` にした。`theme: gaia` と存在しない名前の `theme:` は `fd-plain` の CSS で描画された。

## Open Questions

### 未解決の論点

- 実機のブラウザでの動作は未確認（[確認した動き](#確認した動き)）。
- `apps/web/src/pages/slides/` のエンドポイントファイルにどの名前を付けると `/slides/<slug>` が HTML の Content-Type で配信されるかは未確認（[公開するスライドのビルド](#公開するスライドのビルド)）。
- `COEP: require-corp` を返す記事にスライドの iframe を埋め込めるかは未確認。埋め込めないときの扱いは未決（[記事への埋め込み](#記事への埋め込み)）。
- 新しい `apps/web` がフォントの CSS を固定 URL で配信するかは未確認（[公開するスライドのビルド](#公開するスライドのビルド)）。
- 数式ライブラリをエディタの JavaScript から除外できるかは未確認（[`@fukuemon/slides`](#fukuemonslides)）。
- 訪問者が印刷ダイアログから PDF に保存する操作と、WebKit・Firefox での印刷は未確認（[書き出し](#書き出し)）。

### 未実装

- スライドの機能全体が未実装（[Structure and Flow](#structure-and-flow)）。
