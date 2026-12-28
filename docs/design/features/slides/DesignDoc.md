---
type: feature-design
title: スライド
description: スライドのエディタのパスと画面、テーマとテンプレートの一覧、packages/slides の関数、保存と書き出し、公開するスライドのビルドとページ送り、記事への埋め込みの書き方
status: draft
---

# スライド

## Overview

スライドは、訪問者と運営者が Markdown からスライドを作るエディタと、運営者が公開するスライドのページの 2 つである。  
エディタは、`play.fukuemon.dev` のツールである。  
公開するスライドは、`fukuemon.dev/slides/<slug>` の静的なページである。

全体の構成とホスト名は [fukuemon.dev Design Doc](../../DesignDoc.md) にある。  
プレイグラウンドのアプリの構成は [プレイグラウンドの Design Doc](../../../../apps/playground/DesignDoc.md) にある。  
方式は、次の ADR が決めている。

- ADR: [スライドのエディタを Marp で作り、テーマの CSS からトークンの CSS 変数を参照する](../../../adr/slides-editor-with-marp.md)
- ADR: [公開するスライドを、ビルドのときに静的な HTML にして /slides/<slug> に置き、記事には iframe で埋め込む](../../../adr/published-slides-as-static-pages.md)
- ADR: [キャンバスとスライドのエディタは、ツールごとに名前を付けた複数の図とスライドを IndexedDB に保存する](../../../adr/named-documents-per-tool.md)

## Scope

持つものは次のとおり。

- エディタのパス、ページの構成、状態の置き場
- テーマとテンプレートの一覧
- `packages/slides` が公開する関数
- 保存、ファイルを開く操作、書き出しの流れ
- 公開するスライドのビルドの流れと、ページ送りの画面
- 記事の Markdown から、スライドを埋め込む書き方

持たないものは次のとおり。

- IndexedDB に保存するレコードの形と、一覧の画面の中身。[キャンバスの Design Doc](../canvas/DesignDoc.md) が持つ。
  - ADR: [図とスライドを、一覧に出す値と中身の 2 つの object store に分け、訪問者のファイルと別のデータベースに保存する](../../../adr/document-records-in-two-stores.md)
- AI のエージェントからの操作の登録と、スイッチと操作の記録の欄の位置。AI からの操作の設計の文書が持つ。
  - ADR: [AI のエージェントからの操作を WebMCP の API で登録し、MCP-B の polyfill と relay でも呼べるようにする](../../../adr/ai-operations-with-webmcp.md)
- 公開するスライドの一覧のページ。
- 発表者用の画面（発表者のノート、タイマー）。
- Markdown に貼った画像を、IndexedDB と書き出したファイルに入れること。
- 画面のコンポーネントの見た目。[packages/ui/DESIGN.md](../../../../packages/ui/DESIGN.md) が持つ。

## Design

### エディタのパス

エディタは、`play.fukuemon.dev/slides/` に置く。

| パス       | ツール             | cross-origin isolation のヘッダ |
| ---------- | ------------------ | ------------------------------- |
| `/slides/` | スライドのエディタ | 返さない                        |

- 開くスライドは、クエリの `doc` で指す（`/slides/?doc=<識別子>`）。
- `doc` が無いときは、最後に更新したスライドを開く。保存したスライドが 1 つも無いときは、ひな形を開く。
- `doc` の識別子のスライドが無いときと、識別子がほかのツールの図を指すときは、`doc` が無いときと同じに扱う。
- `documents/` のモジュールは、開いているスライドが変わるたびに、URL のクエリを、履歴を足さずに書き換える。再読み込みで、同じスライドが開く。
- 記事に、エディタのページを埋め込まない。
- ページは、プレイグラウンドのほかのツールと同じく、iframe の中で開かれたかを判定する。iframe の中では、ページのヘッダを出さず、AI のエージェントからの操作を登録しない。
- `fukuemon.dev/playground` の一覧の「ツール」の見出しの下のカードから、エディタのページを開く。カードの文は [キャンバスの Design Doc の「画面の文」](../canvas/DesignDoc.md#画面の文) にある。
- 明暗を渡すクエリの `theme` の扱いは、[プレイグラウンドの Design Doc](../../../../apps/playground/DesignDoc.md#アプリとパス) と ADR に従う。一覧からエディタへのリンクには、サイトで選んだ明暗の値を `theme` で付ける。
  - ADR: [ライトとダークの値を origin ごとに保存し、別の origin へは URL の theme で渡す](../../../adr/theme-passed-by-url.md)

### ディレクトリと依存

```text
apps/playground/
  slides/index.html       スライドのエディタのエントリーポイント
  src/
    slides/               スライドのエディタのページ。レイアウト、プレビュー、書き出し、ファイルを開く処理、documents/ に Markdown を渡す時点を決める React の外のモジュール
    documents/            名前を付けた図とスライドの保存、開いているものの状態、一覧のコンポーネント。キャンバスのツールと共有する
    code-editor/          CodeMirror 6 の拡張の組み立てと、エディタの状態の保持。Node の実行環境のページ、Go を動かすツールのページ、sql/ と共有する

apps/web/
  src/content/slides/     運営者が公開するスライドの Markdown

packages/
  slides/src/             テーマの CSS、テンプレート、Marp のインスタンスを作る関数、theme: を読み書きする関数、ページを組み立てる関数
    page/                 組み立てたページに入れる CSS と、ブラウザで動くスクリプト
```

テーマ、テンプレート、Marp の設定、ページを組み立てる関数は、`packages/slides`（`@fukuemon/slides`）に置く。  
ADR: [スライドのテーマ、テンプレート、Marp の設定、ページを組み立てる関数を packages/slides に置く](../../../adr/slides-package.md)

次の図は、スライドに関わるディレクトリと package の間で許す import の向きを示す。  
矢印の無い組は、import しない。

```mermaid
flowchart TB
  page["apps/playground の src/slides"]
  documents["apps/playground の src/documents"]
  editor["apps/playground の src/code-editor"]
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

- `@marp-team/marp-core` に依存するのは、`@fukuemon/slides` だけである。`apps/playground` と `apps/web` の `package.json` には、`@marp-team/marp-core` を依存として書かない。
- `@fukuemon/slides` は、React、`@fukuemon/ui`、workspace のほかの package に依存しない。
- `features/slides/` は、ツールのページのディレクトリである。ツールのページの間の import の規則は、[context/codebase/placement.md](../../../../context/codebase/placement.md#appsplayground) にある。
- `documents/` は、`@fukuemon/slides` を import しない。スライドの中身は、文字列として受け取る。
- `documents/` は、ツールの種類に依らない処理を、React の外のモジュールとして持つ。持つ処理の一覧は、[キャンバスの Design Doc の「ディレクトリ」](../canvas/DesignDoc.md#ディレクトリ) にある。
- `features/slides/` は、エディタとのやり取り、中身が変わったかの比較、ファイルの形式の処理を持つ。`documents/` に Markdown を渡す時点（500 ミリ秒の待ち）も、`features/slides/` が持つ。開いているスライド、書き込み、書き込みの結果は、持たない。
- `code-editor/` は、ツールのページのディレクトリと `sql/` から import される。`code-editor/` は、ツールのページのディレクトリと、`documents/` を import しない。
- `packages/slides/src/page/` のスクリプトは、ブラウザで動く。tsconfig と lint の対象を、package のほかのコードと分ける。package のほかのコードは、`page/` のファイルを、文字列として読み込む。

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

- Marp のインスタンスは、package の中の 1 つの関数が作る。渡す設定は、次のとおり。
  - 数式の記法を無効にする。
  - 絵文字を、OS の絵文字のまま出す。絵文字の画像を読み込まない。
  - Markdown の中の HTML のタグを、タグとして出さない。
  - テーマは、`themes` の 2 つだけを登録する。Marp に最初から入っているテーマは、登録から外す。
  - デフォルトのテーマは、`fd-plain` にする。
- `renderSlides` は、スライドの HTML、CSS、枚数、題を返す。HTML は、Marp の出力のままで、n 番目の `<section>` が、n 枚目のスライドである。題は、Markdown の先頭の `title:` の値である。無いときは、最初の見出しの文にする。見出しも無いときは、`null` を返す。
- `readTheme` は、Markdown の先頭の `theme:` の値を返す。値が無いときと、`themes` に無い名前のときは、`fd-plain` を返す。
- `themeEdit` は、`theme:` の行を書き換える編集を返す。front matter に `theme:` の行が無いときは、行を足す編集を返す。front matter が無いときは、先頭に front matter を足す編集を返す。
- `slideIndexAtLine` は、行の番号から、その行が何枚目のスライドにあるかを返す。`insertAfterSlideEdit` は、指定したスライドの後ろに、断片を 1 枚のスライドとして足す編集を返す。行の番号と、スライドの番号は、1 から数える。
- 編集（`TextEdit`）は、置き換える範囲の文字の位置と、差し込む文である。エディタは、編集を、エディタのエンジンに渡す。Markdown の全文が要る呼び出し元は、`applyEdit` を使う。
  - スライドの区切りの行は、Marpit が解析した結果の、スライドの始まりの行の番号から求める。`---` の行を、自分で数えない。コードブロックの中の `---` を、区切りと数えないためである。
  - front matter の中の行は、1 枚目のスライドとして扱う。
- `buildSlidesPage` は、ページ送りつきの 1 枚の HTML と、スライドの枚数と、ページの題を返す。HTML の中身は [ページ送りの画面](#ページ送りの画面) にある。
  - トークンの CSS は、`tokensCss` で受け取り、`<style>` に入れる。
  - `fontsHref` を渡したときだけ、書体の CSS を `<link>` で読み込む。
  - ページの題は、`renderSlides` の題にする。題が `null` のときは、`fallbackTitle` を使う。
- package は、エントリーポイントを 2 つに分ける。
  - `@fukuemon/slides`: 型、テーマ、テンプレート、関数。関数は、ブラウザと Node の両方で動き、DOM の API を使わない。
  - `@fukuemon/slides/vite`: `slidesAssets`。ビルドの設定だけが import する。エディタの JavaScript に、plugin のコードを入れないためである。
- DOM の API を使うのは、`page/` のスクリプトだけである。
- `slidesAssets` は、テーマの CSS と、`page/` の CSS とスクリプトを、文字列にする Vite の plugin である。`apps/playground` と `apps/web` のビルドの設定は、plugin を登録するだけにする。package が、アプリのビルドの設定に依らないようにするためである。

### テーマ

テーマは 2 つである。

| 名前        | 表示の名前 | 見た目                                                 |
| ----------- | ---------- | ------------------------------------------------------ |
| `fd-plain`  | 素         | 紙の背景に、墨の文字。スライドの題の下に、罫を引く     |
| `fd-accent` | 緑の罫     | 左の端に、緑の太い罫。見出しが緑。表紙は、緑の淡い背景 |

- スライドの大きさは、1280×720 px である。ほかの大きさは、持たない。
- 色は、セマンティックトークンの CSS 変数を参照する。テーマの CSS に、色の値を書かない。
- `fd-accent` の緑は、スライド用のトークン（`slide-accent`、`slide-accent-surface`）を参照する。`primary` と `primary-surface` は、使わない。
- コードの色は、highlight.js のクラスに、コードの色のトークンを対応させる。
- ライトとダークは、トークンの値の切り替えに任せる。テーマの CSS に、明暗ごとの規則を書かない。
- 2 つのテーマは、スライドの大きさ、文字の大きさ、コードの色、テンプレートのクラスの配置を、共通の CSS として共有する。
- 選んだテーマは、Markdown の先頭の `theme:` にだけ持つ。保存するレコードに、テーマの項目を置かない。
- Markdown に `paginate: true` と書くと、右下にページの番号を出す。表紙（`title`）と章の扉（`section`）には出さない。
- 1 枚に入らない長いコードは切る。文字の大きさは変えない。続きがあることは画面で分からない。

### テンプレート

テンプレートは、1 枚のスライドの Markdown の断片である。  
スライドの種類は、`<!-- _class: title -->` のように、Marp のクラスで表す。

| 識別子    | 表示の名前 | クラス    | 中身                                       |
| --------- | ---------- | --------- | ------------------------------------------ |
| `title`   | 表紙       | `title`   | 題、発表者の名前、日付                     |
| `toc`     | 目次       | `toc`     | 番号付きの一覧                             |
| `section` | 章の扉     | `section` | 大きな番号と章の題、罫を左に寄せる         |
| `code`    | コード     | `code`    | 小さい見出しと、コードブロック             |
| `end`     | 結び       | `end`     | まとめの箇条書きの下に、リンクを縦に並べる |

- ひな形（`starterMarkdown`）は、`theme: fd-plain` と `paginate: true` を入れた front matter と、5 つのテンプレートを表の順に並べたものである。
- テーマは、5 つのクラスの見た目を持つ。章の扉（`section`）は左に寄せ、大きな番号と罫を置く。

### エディタのページ

上の帯と下端の状態の行の高さ、ボタンの大きさ、配置を切り替える幅と高さ、一覧へ戻る操作の形、保存の状態の文と読み上げ、「キーの一覧」のダイアログの形は、コードの画面（[プレイグラウンドの Design Doc](../../../../apps/playground/DesignDoc.md#react-のツリーと状態)）にそろえる。  
広い配置は幅 48rem 以上で高さ 500px 以上、狭い配置は幅 48rem 未満または高さ 500px 未満にする。

次の図は、エディタのページのツリーを示す。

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

広い配置の上の帯には、左から次のものを並べる。

| 位置 | 中身                         | コンポーネント                          | 動き                                                                                                                              |
| ---- | ---------------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 1    | 一覧へ戻る操作               | コードの画面にそろえる                  | プレイグラウンドの一覧を開く                                                                                                      |
| 2    | ツールの名前（「スライド」） | 文                                      | 無い                                                                                                                              |
| 3    | スライドの名前               | `documents/` のコンポーネント           | 押すと、その場で名前を変える                                                                                                      |
| 4    | 「スライドの一覧」           | `Button`                                | 一覧のダイアログを開く                                                                                                            |
| 5    | 「新しいスライド」           | `Button`                                | ひな形から、新しいスライドを作って開く。開いていたスライドは変えない                                                              |
| 6    | 「テーマ: 素」               | `ActionMenu` の、ラジオの項目のメニュー | 項目は、テーマの表示の名前である。選んでいるテーマに、印を出す。選ぶと、`theme:` を書き換える。開くボタンの文に、今のテーマを出す |
| 7    | 「テンプレート」             | `ActionMenu`                            | 項目は、テンプレートの表示の名前である。選ぶと、カーソルのあるスライドの後ろに足す                                                |
| 8    | 「ファイル」                 | `ActionMenu`                            | ファイルを開く、Markdown を書き出す、HTML を書き出す、PDF にする                                                                  |
| 9    | 「保存」                     | `Button`                                | 待っている保存をすぐに行う。コードの画面ではエディタのタブの帯に置く点が異なる                                                    |
| 10   | 明暗を切り替えるボタン       | `IconButton`                            | ページの明暗を切り替える                                                                                                          |
| 11   | 「…」                        | `ActionMenu`                            | 広い配置では「キーの一覧」と「ライセンス」を並べる                                                                                |

- 「スライドの一覧」「新しいスライド」「保存」のボタンは、`Button` の `secondary` にする。上の帯に、主のボタンは置かない。
- 狭い配置では上の帯を 1 段にする。「…」のメニューには、次の 10 項目を並べる。「テーマ」と「テンプレート」は 2 段目のメニューにする。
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
- 広い配置は、`SplitPane` で左に `MarkdownPane`、右に `PreviewPane` を並べる。狭い配置では `PaneTabs` で「エディタ」と「プレビュー」を切り替え、高さ 500px 以上は下のバーに、高さ 500px 未満は幅にかかわらず左の縦の帯（`start`）に置く。
- `MarkdownPane` は、`code-editor/` のコンポーネントで、`EditorFrame` に、Node の実行環境と同じエディタのエンジンを渡す。タブは、スライドの名前の 1 つだけを出す。閉じる操作は渡さない。
- `PreviewPane` は、全てのスライドを縦に並べ、幅に合わせて縮める。スライドの左上に、何枚目かを出す。
  - スクロールする領域に、「プレビュー」の名前を付け、キーボードでフォーカスできるようにする。訪問者は、フォーカスした後に、上下の矢印のキーでスクロールできる。
  - プレビューは、Shadow DOM に入れる。Marp の CSS を、ページに適用させないためである。
  - 入力のたびに、`renderSlides` の結果で描き直す。
  - カーソルのあるスライドが見えるところまで、プレビューのスクロールの位置を変える。位置は、動きを付けずに変える。
- エディタの明暗は、サイトで選んだ値に合わせる。選んでいないときと「自動」のときは、端末の設定に従う。上の帯のボタンで、ページの明暗を切り替えられる。
  - ADR: [ライトとダークの値を origin ごとに保存し、別の origin へは URL の theme で渡す](../../../adr/theme-passed-by-url.md)
- スライドの名前、一覧、確認のダイアログは、`documents/` のコンポーネントを使う。一覧の中身、名前の前後の空白を取り除いて保存する扱い、消す操作の確認の形は、[キャンバスの Design Doc の「図の一覧」](../canvas/DesignDoc.md#図の一覧) と同じである。画面に出す語（「スライド」）と、新しく作るものの名前の付け方は、props で渡す。
- 新しいスライドの名前は、`無題のスライド` に連番を付ける。連番の決め方は、キャンバスのツールの「新しい図」と同じである。
- 開いているスライドの識別子、スライドの一覧（名前と、更新した時刻）、IndexedDB を使えるか（`status`）、最後の書き込みの結果は、`documents/` のモジュールが Store で持つ。`SlidesPage` は、`useSyncExternalStore` で読む。Effect の中で `setState` を呼んで、Store の値を写さない。
- 保存の状態は上の帯に置かず、下端の状態の行に出す。画面に出す文は、[キャンバスの Design Doc の「画面の文」](../canvas/DesignDoc.md#画面の文) の「図」を「スライド」に置き換えたものを使う。
  - まだ保存していないスライドでは、保存した時刻の文を出さず、「新しい図とスライド」の文を出す。
  - 保存の失敗、IndexedDB を使えないとき（`unavailable`）、保存の容量が足りないとき（`quota`）は、保存していないスライドでも `Toast` を下に重ねて出し、下端の状態の行に残す。
  - 保存の容量が足りないときは、「スライドの一覧を開く」のボタンを、`Toast` と「お知らせ」の両方に置く。
- `SlidesPage` は、`SlidesEditor` を置き、`key` に、読み込みの番号を渡す。読み込みの番号は、`documents/` のモジュールが、読み込みの Promise を新しいものに替えるたびに進める値である。
  - スライドを切り替えると、読み込みの番号が進み、React が `SlidesEditor` を作り直す。
  - `documents/` は、最初の保存でスライドに識別子が付いたときは、Promise を替えない。このため、`SlidesEditor` は作り直されず、カーソルと、元に戻す操作の履歴が残る。
- `SlidesEditor` は、`use` で読んだ中身を初期値にして、`useReducer` で状態を持つ。持つのは、Markdown、カーソルの行、狭い配置のタブで選んだペインである。
  - 開くスライドが無いときは、Promise は `undefined` で解決し、`SlidesEditor` は `starterMarkdown` を初期値にする。
  - テーマは、状態に持たない。`readTheme` で、Markdown から求める。
  - 状態管理のライブラリと、ツリーをまたぐ通知は使わない。
- `use` に渡す Promise（開くスライドの読み込み）は、`documents/` のモジュールから受け取る。`features/slides/` は、記事の図を読み込む関数を、`documents/` に渡さない。
- テーマを選ぶ操作と、テンプレートを足す操作は、`themeEdit` と `insertAfterSlideEdit` の編集を、エディタのエンジンに渡す。訪問者は、元に戻す操作で取り消せる。

### 保存

保存するレコードの形、データベース、IndexedDB を読み書きできないときの動きは、次の ADR に従う。  
ADR: [図とスライドを、一覧に出す値と中身の 2 つの object store に分け、訪問者のファイルと別のデータベースに保存する](../../../adr/document-records-in-two-stores.md)  
スライドのエディタは、`documents/` のモジュールを通して、読み書きする。  
保存する時点は、[キャンバスの Design Doc の「保存の流れ」](../canvas/DesignDoc.md#保存の流れ) と同じである。  
開くスライドの決め方は、[キャンバスの Design Doc の「ツールとパス」](../canvas/DesignDoc.md#ツールとパス) と同じである。

- ツールの種類は、`slides` である。
- 中身（`DocumentContent` の `data`）は、Markdown の全文である。テーマは、Markdown の `theme:` に入っている。`DocumentContent` に、スライドだけの値を足さない。
- `features/slides/` は、入力が 500 ミリ秒止まったときに、Markdown を `documents/` に渡す。
- 500 ミリ秒の自動保存に加えて、上の帯の「保存」のボタンと Command+S（Ctrl+S はコードの画面と同じ）を置く。
  - まだ保存していない新しいスライドのひな形で「保存」を押したときは、中身を変えていなくても、新しいスライドとして保存する。一覧に 1 件増える。
- `features/slides/` は、まだ渡していない Markdown を返す関数を、`documents/` に登録する。`documents/` は、スライドを切り替える前と、ページを閉じるとき（`pagehide`）に、この関数を呼び、返った Markdown を先に書く。
  - `documents/` は、受け取った Markdown を、編集したときに開いていたスライドの識別子に保存する。まだ保存していないスライドのときは、新しいスライドとして保存する。
- ひな形を開いただけでは、自動保存しない。「新しいスライド」を押したときも同じである。最初に編集したとき、名前を変えたとき、または「保存」を押したときに、`documents/` が新しいスライドとして保存する。
- 「ファイルを開く」は、`.md` のファイルを、新しいスライドとして保存して開く。開いていたスライドは変えない。
  - 名前は、ファイルの名前から、拡張子（`.md`）を除いたものにする。
  - テキストとして読めないファイルのときは、`Toast` と下端の状態の行で知らせ、何も保存しない。文は [キャンバスの Design Doc の「画面の文」](../canvas/DesignDoc.md#画面の文) のスライドの「開けないファイル」を使う。
  - IndexedDB を使えないときは、保存せずに開く。

次の図は、エディタのページを開いてから、保存するまでの流れを示す。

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

書き出すファイルは 3 つである。  
ファイルの名前は、スライドの名前から付ける。

| 形式        | 作り方                                                                                     |
| ----------- | ------------------------------------------------------------------------------------------ |
| Markdown    | エディタの Markdown を、そのまま `.md` のファイルにする                                    |
| 単独の HTML | `buildSlidesPage` の結果を、`.html` のファイルにする。`fontsHref` は渡さない               |
| PDF         | `buildSlidesPage` の結果を、画面に出さない iframe に入れ、ブラウザの印刷のダイアログを開く |

- トークンの CSS は、`features/slides/` が `@fukuemon/ui` の `src/tokens/app.gen.css` と `src/tokens/app-dark.css` を文字列として読み込む。ダークの割り当てを含む両方を `tokensCss` に渡す。`@fukuemon/ui` の `exports` に、この 2 つを含むサブパスを足す。
- 単独の HTML は、自分のファイルのほかを読み込まない。書体は埋め込まず、訪問者の端末の書体で出す。
- 印刷のときは、全てのスライドを 1 ページに 1 枚ずつ出し、ページ送りの帯を出さない。用紙の大きさは、スライドと同じ 1280×720 px にする。
- ダークの画面から印刷するときは、ライトの色にする。背景の色は残す。公開するスライドの印刷も同じである。

### 公開するスライドのビルド

運営者は、Markdown を `apps/web/src/content/slides/<slug>.md` に置く。

- `<slug>` は、ファイルの名前である。英小文字、数字、ハイフンだけを使う。
- 置いたスライドは、全て公開する。下書きの状態は持たない。
- `apps/web` のビルドは、Markdown を、記事の Markdown の処理に通さない。文字列として読み、`buildSlidesPage` に渡す。
- slug の一覧と Markdown を読む関数は、`apps/web/src/infrastructure/` に置く。`/slides/<slug>` の HTML は、`apps/web/src/pages/slides/` のエンドポイントが出力する。
- `tokensCss` には、エディタと同じサブパスで、`@fukuemon/ui` の `app.gen.css` と `app-dark.css` の両方を含むトークンの CSS を文字列として読んで渡す。テーマの CSS が参照する変数の名前が、エディタと同じになる。

次の図は、ビルドの流れを示す。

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

- `fallbackTitle` には、slug を渡す。
- `fontsHref` には、サイトの書体の CSS の URL を渡す。公開するスライドは、サイトの書体で出る。
- `::slides` を処理するプラグインは、`apps/web/src/features/articles/` に置き、slug の一覧を、引数で受け取る。記事を処理する順に依らずに、slug があることを確認できる。
- slug が規則に合わないときと、`buildSlidesPage` の返した枚数が 0 のときは、ビルドを失敗させる。

### ページ送りの画面

`buildSlidesPage` が作るページは、スライドと、その下の帯でできている。  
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

- 表示するスライドは、URL の `#3` のような番号で決める。番号が無いときは、1 枚目を出す。
- スライドは、ページの幅と、帯を除いた高さに収まる大きさで、中央に出す。
- 帯は、高さ 48px で、`<nav>` に「ページ送り」の名前を付ける。帯は、スライドごとに 1 つ作り、表示するスライドの帯だけを、CSS の `:target` と `:has()` で出す。JavaScript なしで、番号とリンクの先を変えるためである。出さない帯は、`display: none` にして、Tab のキーの順と読み上げから外す。
- HTML の中では、スライドごとの帯を、全てのスライドの後ろに、スライドの順に並べる。
- 帯の中央に、「前へ」、番号、「次へ」を並べる。番号は `3 / 12` の形で出す。`3 / 12` は読み上げから外し、画面に出さない文の「12 枚中 3 枚目」を、読み上げに渡す。
- 1 枚目のスライドの「前へ」と、最後のスライドの「次へ」は、`href` の無い、`aria-disabled` が `true` のリンクにし、`text-disabled` の色の文字で出す。
- リンクとボタンの押せる領域は、幅と高さを 44px 以上にする。
- リンクとボタンは、キーボードでフォーカスしたときに、フォーカスの輪を出す。
- 全画面の間も、帯を出す。
- 帯の色と罫は、セマンティックトークンの CSS 変数を参照する。リンクの見た目は `@fukuemon/ui` の `Link` に、「全画面」のボタンの見た目は `Button` の `secondary` に合わせる。
  - フォーカスの輪、角、動きの時間と緩急は、[静的なページが使う CSS 変数](#静的なページが使う-css-変数) を参照する。帯の CSS に、値を書かない。
  - リンクは、hover で、下線の下に 2px の罫を左から 1 回引く。ボタンを押して離すと、文字の色の墨がにじんで消える。
  - 動きを減らす設定（`prefers-reduced-motion: reduce`）では、帯の全ての動きを止める。止める規則は、ページの CSS に 1 か所書く。
- 帯の幅が 480px より狭いときは、「全画面」のボタンの文を出さず、印だけを出す。ボタンの名前は、読み上げに渡す。480px は、画面の幅ではなく、帯の幅で判定する。
- スライドを切り替えるときに、動きを付けない。
- 公開するスライドの明暗は、サイトで選んだ値に合わせる。サイトと同じ origin なので、`localStorage` の `fd-theme` を読み、最初の描画の前に当てる。JavaScript が無いときは端末の設定に従う。
  - ADR: [ライトとダークの値を origin ごとに保存し、別の origin へは URL の theme で渡す](../../../adr/theme-passed-by-url.md)

JavaScript が有効なときは、ページの 1 つの `<script>` が、次の操作を足す。

| 操作               | 動き                                                                     |
| ------------------ | ------------------------------------------------------------------------ |
| 左右の矢印のキー   | 前後に送る                                                               |
| PageUp、PageDown   | 前後に送る                                                               |
| Home、End          | 最初と最後のスライドに送る                                               |
| 「全画面」のボタン | ページを全画面にする。全画面の間は、ボタンの文を「全画面を終える」にする |
| Esc                | 全画面を終える。ブラウザが処理する                                       |
| 左右のスワイプ     | 左へのスワイプで次のスライドに、右へのスワイプで前のスライドに送る       |

- キーとスワイプは、帯のリンクを押したのと同じ処理で送る。
- 帯のリンクにフォーカスがあるときに送ったら、スクリプトが、新しく出た帯の、同じ向きのリンクにフォーカスを移す。同じ向きのリンクが無い端のスライドでは、反対の向きのリンクに移す。Enter のキーを続けて押して、送り続けられるようにするためである。
- キーは、修飾キーを押しているときは、送らない。Space には、ページ送りを割り当てない。ボタンとリンクを押すキーと重なるためである。
- 「全画面」のボタンは、HTML では隠しておき、`document.fullscreenEnabled` が `true` のときだけ、スクリプトが出す。
- スワイプの判定は、次のとおり。
  - スライドの領域の `touch-action` を、`pan-y pinch-zoom` にする。縦の動きと、2 本の指での拡大は、ブラウザが処理する。
  - 入力がタッチで、指が 1 本で、横の移動が 48px 以上で、縦の移動の 2 倍以上の動きだけを、指を離したときにスワイプと判定する。
  - `pointercancel` が来た動き、ページを拡大している間（`visualViewport.scale` が 1 でない間）の動き、文字を選んでいる間の動きは、スワイプと判定しない。
  - 指の動きに合わせて、スライドを動かさない。

### 記事への埋め込み

記事の Markdown には、ディレクティブで書く。

```md
::slides[WAL の仕組み]{slug="wal-internals"}
```

- 角括弧の中は、スライドの題である。必須にする。iframe の `title` と、iframe の下のリンクの文に使う。
- `slug` は、`apps/web/src/content/slides/<slug>.md` の名前である。必須にする。
- 題が無いとき、`slug` が無いとき、`slug` に当たる Markdown が無いときは、ビルドを失敗させる。

ビルドは、ディレクティブを、次の HTML にする。

```html
<figure>
  <iframe src="/slides/wal-internals" title="WAL の仕組み" loading="lazy" allowfullscreen></iframe>
  <figcaption><a href="/slides/wal-internals">WAL の仕組み（スライドを開く）</a></figcaption>
</figure>
```

- iframe の幅は、本文の幅にする。高さは、幅の 16 分の 9 に、帯の 48px を足した値にする。
- iframe は、`border` の色の 1px の枠で囲む。`figcaption` のリンクは、本文のリンクと同じ見た目にする。
- iframe の中のスライドも、サイトで選んだ明暗に合わせる。記事で明暗を切り替えたら、表示中の埋め込みのスライドもすぐ変わる。
- 記事のページは、エディタの JavaScript と、marp-core を読み込まない。

### デザインシステムに足すもの

スライドの画面は、`packages/ui` に、次のものを足して作る。

#### 静的なページが使う CSS 変数

静的なページは、`*.module.css` を読めないので、次の値を、CSS 変数で読む。
変数は、挿絵の濃さ（`--app-art-*`）と同じく、色でない値の例外として、トークンの JSON に置く。トークンの CSS（`app.gen.css`）は、この変数を含めて生成する。
`src/tokens/effects.css` と `focus.css` の変数は、この表の変数を `var()` で参照する。値を 2 か所に書かないためである。

| 名前                      | 値    | 使う場面                   |
| ------------------------- | ----- | -------------------------- |
| `--app-focus-ring-width`  | `2px` | フォーカスの輪の太さ       |
| `--app-focus-ring-offset` | `2px` | フォーカスの輪と、要素の間 |

- 角の丸めは、今ある `--app-radius-control` を使う。
- 動きの時間と緩急は、今ある `--app-motion-duration-*`（`transition`、`brush`、`stroke`、`ink-spread`、`ink-fade`）と `--app-motion-ease-*` を使う。変数は足さない。
- フォーカスの輪の色は、今ある `--app-color-focus` を使う。色の変数は足さない。
- フォーカスの輪の太さと色は、全てのコンポーネントのフォーカスの表示と同じ、墨の 2px の 1 重の輪である。

#### スライド用のセマンティックトークン

色の種類に「スライド」を足し、`fd-accent` が使う緑を置く。

| 名前                               | ライト     | ダーク     | 使う場面                                 |
| ---------------------------------- | ---------- | ---------- | ---------------------------------------- |
| `--app-color-slide-accent`         | `pine-700` | `pine-300` | `fd-accent` の見出しの文字と、左の端の罫 |
| `--app-color-slide-accent-surface` | `pine-100` | `pine-900` | `fd-accent` の表紙の背景                 |

- 値は、`primary` と `primary-surface` と同じプリミティブトークンを指す。
- `primary` と分ける理由は、主のボタンの色を変えたときに、スライドの色が一緒に変わらないようにするためである。
- コントラストのチェックの組に、次の 4 つを足す。
  - `slide-accent` の文字と、`surface`、`surface-subtle`、`surface-raised` の背景
  - `slide-accent` の文字と、`slide-accent-surface` の背景
  - `text` の文字と、`slide-accent-surface` の背景
  - `text-secondary` の文字と、`slide-accent-surface` の背景
- スライドの背景、文字、罫、リンク、コードの色は、今あるセマンティックトークン（`surface`、`text`、`text-secondary`、`border`、`link`、コードの色）を使う。

#### `ActionMenu` の変種

`ActionMenu` に、ラジオの項目のメニューと、2 段目のメニューを足す。

- ヘッダの「テーマ」「テンプレート」「ファイル」のメニューは、開くボタンに文を出す。開くボタンに文を出す変種は、キャンバスのツールを実装するときに `@fukuemon/ui` に足したものを使う。スライドの実装では、足さない。
- ラジオの項目のメニュー。項目のうち 1 つを、選んでいる状態にする。「テーマ」のメニューが使う。
  - メニューの全ての項目が、`role="menuitemradio"` と `aria-checked` を持つ。ラジオの項目と、ほかの項目を、1 つのメニューに混ぜない。
  - 選んでいる項目には、項目の左に印を出す。色だけで示さない。印は、読み上げから外す。
  - 項目を選ぶと、メニューを閉じる。キーボードの操作は、今の `ActionMenu` と同じである。
  - ラジオの項目のメニューは、項目が 2 つのときも使う。
- 2 段目のメニュー。狭い配置の「…」のメニューの、「テーマ」と「テンプレート」の項目に使う。

## Interface

### 置くファイル

- `apps/playground/slides/index.html`、`apps/playground/src/features/slides/`: スライドのエディタ。
- `apps/playground/src/shared/documents/`: 名前を付けた図とスライドの保存と、一覧のコンポーネント。
- `packages/slides/`: テーマ、テンプレート、Marp の設定、ページを組み立てる関数。
- `apps/web/src/content/slides/<slug>.md`: 運営者が公開するスライドの Markdown。
- `apps/playground/src/shared/code-editor/`: CodeMirror 6 の拡張の組み立てと、エディタの状態の保持。
- `apps/web/src/infrastructure/`: slug の一覧と Markdown を読む関数。
- `apps/web/src/pages/slides/`: `/slides/<slug>` の HTML を出力するエンドポイント。
- `apps/web/src/features/articles/`: `::slides` を処理するプラグイン。ディレクティブの解析に、`remark-directive` を使う。
- `packages/ui/package.json`: `exports` に、トークンの CSS のサブパスを足す。
- `packages/ui/src/tokens/`: 静的なページが使う CSS 変数と、スライド用のセマンティックトークン。
- `packages/ui/src/base/ActionMenu/`: ラジオの項目のメニューと 2 段目のメニュー。
- `packages/ui/scripts/`: トークンの CSS の生成、コントラストのチェックの組、色の値のチェックの対象。
- `packages/ui/DESIGN.md`、`packages/ui/design/tokens.md`、`packages/ui/design/components.md`: 足したトークン、変種、`MOTION-REDUCE` の例外。

### 読む値

- URL のクエリの `doc`: 開くスライドの識別子。
- URL の `#<番号>`: 公開するスライドと、単独の HTML で、表示するスライドの番号。
- Markdown の先頭の `theme:`: テーマの名前。`fd-plain` か `fd-accent`。
- Markdown の先頭の `title:`: ページの題。
- IndexedDB: 名前を付けたスライド。ツールの種類は `slides`。

### 記事に書く記法

- `::slides[<題>]{slug="<slug>"}`: 公開するスライドを、記事に埋め込む。

### 動くチェック

- ツールのページのディレクトリの間の import を止めるチェックは、[context/codebase/placement.md](../../../../context/codebase/placement.md#appsplayground) にある。
- package の依存の宣言と knip: 次の 2 つを確認する。
  - `@fukuemon/slides` が、React、`@fukuemon/ui`、workspace のほかの package に依存しないこと
  - `apps/playground` と `apps/web` が、`@marp-team/marp-core` を直接は import しないこと
- `apps/web` のビルド: slug の規則、スライドの枚数、`::slides` の題と `slug` を確認する。
- 次の import は、Oxlint で止めず、レビューで見る。
  - `documents/` から `@fukuemon/slides` への import
  - `code-editor/` から、ツールのページのディレクトリと `documents/` への import
  - `apps/playground/src/` から `@fukuemon/slides/vite` への import
- 色の値のチェック（`check:raw-values`）: 対象に `packages/slides` を足す。テーマの CSS と、帯の CSS に、色の値とプリミティブトークンの名前を書けない。時間の値は、チェックが見ないので、レビューで見る。
- コントラストのチェック: スライド用のトークンの 4 つの組を足す。

## Verification

端末は Apple M2、ブラウザは Playwright 1.65.0 の Chromium 158、WebKit 27.2、Firefox 159（headless）、配信は `localhost` である。  
バージョンは、`@marp-team/marp-core` 4.4.0 である。  
実機のブラウザは未確認である。

- HTML のタグを出さない設定（`html: false`）で、`<!-- _class: title -->` を書いたスライドの `<section>` に、`title` のクラスが付いた。`<b>` のタグは、文字として出た。
- `apps/web/src/pages/slides/` のエンドポイントのファイルにどの名前を付けると、`/slides/<slug>` が HTML の Content-Type で配られるかは、未確認である。
- `fd-plain` と `fd-accent` の 2 つのテーマで、表紙、目次、コードの 3 つのクラスを描いた。色は、ライトとダークの両方で、トークンの値と一致した。
- 下の帯の中央に「前へ」、番号、「次へ」を並べた形で、JavaScript を無効にして、前後に送れた（3 つのブラウザ）。
- 章の扉と結びのクラスは、描いていない。
- 全画面の表示と、スワイプでの操作は、作っていない。
- Node 24.21.0 で、`marp.markdown.parse()` の結果の、スライドの始まりのトークン（`marpit_slide_open`）は、始まりの行の番号を持っていた。コードブロックの中の `---` は、区切りにならなかった。
- Node 24.21.0 で、`themeSet.clear()` の後に 2 つのテーマを登録し、`themeSet.default` を `fd-plain` にした。`theme: gaia` と、無い名前の `theme:` は、`fd-plain` の CSS で描かれた。
- `COEP: require-corp` を返す記事に、スライドの iframe を埋め込めるかは、未確認である。埋め込めないときの扱いは、決めていない。
- 新しい `apps/web` が、書体の CSS を、固定の URL で配るかは、未確認である。
- 数式のライブラリを、エディタの JavaScript から外せるかは、未確認である。
- 訪問者が、印刷のダイアログから PDF に保存する操作と、WebKit と Firefox の印刷は、未確認である。
