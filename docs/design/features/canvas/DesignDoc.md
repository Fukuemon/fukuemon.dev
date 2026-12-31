---
type: feature-design
title: キャンバス
description: draw.io と Excalidraw のツールのパスとページの構成、IndexedDB に保存する図の形、図の一覧の画面、保存と書き出しの流れ、記事の図の置き場と書き方、記事の図をキャンバスで開く流れ
status: draft
---

# キャンバス

## Purpose

キャンバスは、訪問者と運営者がブラウザ上で図を描くツールである。  
構成図を描く draw.io ツールと、手描きの図を描く Excalidraw ツールの 2 つを `play.fukuemon.dev` で提供する。  
運営者はキャンバスから書き出した SVG を記事に埋め込む。  
訪問者は記事の図をキャンバスで開いて描き変えられる。

全体の構成とホスト名は [fukuemon.dev Design Doc](../../DesignDoc.md) に、プレイグラウンドのアプリ構成は [プレイグラウンド](../../../../apps/playground/DesignDoc.md) にある。  
方式は次の ADR で決めている。

- ADR: [キャンバスを、構成図の draw.io の Embed Mode と、手描きの図の Excalidraw の、別のパスの 2 つのツールにする](../../../adr/canvas-tools.md)
- ADR: [記事の図は、元データ入りの SVG を content/figures/ に置いて画像の記法で指し、ビルドのときにインラインにし、キャンバスには図の名前だけを渡す](../../../adr/canvas-figures-in-articles.md)
- ADR: [キャンバスとスライドのエディタは、ツールごとに名前を付けた複数の図とスライドを IndexedDB に保存する](../../../adr/named-documents-per-tool.md)

## Scope

持つものは次のとおり。

- 2 つのツールのパス、ディレクトリ、ページ構成
- IndexedDB に保存する図のデータ形式と保存モジュール
- 図の一覧画面と、開く・名前変更・削除・新規作成の操作
- 保存、ファイルの読み書き、SVG 書き出しの流れ
- 記事の図を配置するディレクトリ、Markdown の記法、ビルド処理、図の URL
- 記事の図をキャンバスで開く流れ

持たないものは次のとおり。

- スライドエディタの画面。保存モジュールはスライドエディタと共有する。
- AI エージェントからの操作の名前と入出力、スイッチ、確認、操作記録の画面。
  - ADR: [AI のエージェントからの操作を WebMCP の API で登録し、MCP-B の polyfill と relay でも呼べるようにする](../../../adr/ai-operations-with-webmcp.md)
- 図に含まれる第三者のアイコンとフォントを MIT License の対象から除外する文言。
- 画面コンポーネントの見た目。[packages/ui/DESIGN.md](../../../../packages/ui/DESIGN.md) が持つ。

## Structure and Flow

この機能は全体が未実装である。

### ツールとパス

| パス           | ツール            | エディタ                              | cross-origin isolation ヘッダ |
| -------------- | ----------------- | ------------------------------------- | ----------------------------- |
| `/drawio/`     | draw.io ツール    | `embed.diagrams.net` の iframe        | 返さない                      |
| `/excalidraw/` | Excalidraw ツール | バンドルした `@excalidraw/excalidraw` | 返さない                      |

- パス、`src/` 配下のディレクトリ、保存データの `tool` の値、書き出すファイルの拡張子には、同じ語（`drawio`、`excalidraw`）を使う。
- 記事には 2 つのツールページを埋め込まない。
- ページはプレイグラウンドのほかのツールと同様、iframe 内で開かれたかを判定する。
  - iframe 内ではページのヘッダを表示せず、AI エージェントからの操作を登録しない。
- ページが読むクエリは次の 2 つ。

| クエリ   | 値                | 動き                                 |
| -------- | ----------------- | ------------------------------------ |
| `doc`    | 保存した図の `id` | 保存した図を開く                     |
| `figure` | 記事の図の名前    | 記事の図を読み込む。`doc` は読まない |

- クエリが無いときは、そのツールの図のうち最後に更新した図を開く。図が 1 つも無いときは空の図を表示する。
- 明暗を渡すクエリの `theme` の扱いは、[プレイグラウンドの Design Doc](../../../../apps/playground/DesignDoc.md#アプリとパス) と ADR に従う。
  - ADR: [ライトとダークの値を origin ごとに保存し、別の origin へは URL の theme で渡す](../../../adr/theme-passed-by-url.md)
- `doc` の `id` に該当する図が無いときと、`id` がほかのツールの図を指すときは、クエリが無いときと同じに扱う。
- 開いている図が変わるたびに、ページは履歴を追加せずに URL のクエリを書き換える。再読み込みすると同じ図が開く。
  - 保存した図を開いているときは、`doc` にその `id` を書き、`figure` を削除する。
  - まだ保存していない空の図を開いているときは、`doc` と `figure` を削除する。
  - 記事の図を開いていてまだ保存していないときは、`figure` を残す。

### ディレクトリ

キャンバスのコードは、`apps/playground` 内にプレイグラウンドのほかのツールと同じ階層で配置する。

```text
apps/playground/
  drawio/index.html       draw.io のツールのエントリーポイント
  excalidraw/index.html   Excalidraw のツールのエントリーポイント
  src/
    features/
      drawio/             draw.io のツールのページ。iframe との postMessage、XML の読み書き
      excalidraw/         Excalidraw のツールのページ。scene の読み書き、書体の配信の設定
    shared/
      documents/          図とスライドの保存、一覧のダイアログ、名前を変える操作と消す操作のコンポーネント
      figures/            記事の図の名前をクエリから読む処理、記事の図の読み込み

packages/
  figures/src/           図の名前の規則、ファイルの名前と URL のパスの形
```

図の名前の規則と、ファイル名・URL パスの形式は `packages/figures`（`@fukuemon/figures`）に置く。  
`apps/web` のビルドと `apps/playground` の `figures/` がこの package を使う。  
ADR: [記事の図は、元データ入りの SVG を content/figures/ に置いて画像の記法で指し、ビルドのときにインラインにし、キャンバスには図の名前だけを渡す](../../../adr/canvas-figures-in-articles.md)

次の図は、キャンバスのディレクトリと package の間で許可する import の向きを示す。  
矢印の無い組は import しない。

```mermaid
flowchart TB
  drawio["src/features/drawio"]
  excalidraw["src/features/excalidraw"]
  documents["src/shared/documents"]
  figures["src/shared/figures"]
  ui["@fukuemon/ui"]
  fp["@fukuemon/figures"]

  drawio --> documents
  drawio --> figures
  drawio --> ui
  excalidraw --> documents
  excalidraw --> figures
  excalidraw --> ui
  documents --> ui
  figures --> fp
```

- `documents/` はツールの種類ごとの処理を持たない。`data` と、ツールが `DocumentContent` に追加した値を解釈せず、そのまま読み書きする。
- `documents/` はツールの種類に依らない次の処理を、React の外のモジュールとして持つ。ツールページはエディタとのやり取り、中身が変わったかの比較、ファイル形式の処理だけを持つ。
  - 開いている図の `id` の状態と URL クエリとの同期
  - 新規作成か上書きかの判定
  - まだ IndexedDB に書いていない中身を、図を切り替える前とページを閉じるときに書き込む処理
  - 開いている図を削除したときに次に開く図を決める処理
  - 新しく作るものの名前の連番
  - 開いているものの中身を読み込む Promise。開くものが変わるたびに新しい Promise に切り替える。最初の保存で `id` が付いたときは切り替えない
  - 読み込み番号の Store。Promise を切り替えるたびに進める。スライドエディタがエディタのコンポーネントを作り直す `key` に使う
  - 最後の書き込み結果の Store。ツールページと、名前を変更するコンポーネントの書き込み結果を持つ
- ツールページは、まだ `documents/` に渡していない中身を返す関数を `documents/` に登録できる。
  - `documents/` は図を切り替える前とページを閉じるときにこの関数を呼び、返った中身を先に書き込む。
- ツールページは、`figures/` の読み込みと自身の元データを取り出す処理をつないだ関数を作り、URL から削除するクエリのキー（`figure`）と一緒に `documents/` のモジュールへ引数で渡す。
  - 関数は、クエリに `figure` が無い、エラー、読めた（図の名前と中身）、の 3 つを返し分ける。
  - `documents/` は最初にこの関数を呼び、`figure` が無いときだけ `doc` を読む。
  - この関数は省略できる。スライドエディタは渡さない。
  - クエリのキーは、`figures/` が `@fukuemon/figures` の値をそのまま公開する。
- `documents/` と `figures/` は互いを import しない。2 つをつなぐ処理はツールページが持つ。
- `documents/` と `workspace/`（訪問者のファイルの保存）は互いを import しない。
- `@fukuemon/figures` は workspace のほかの package にも React にも依存しない。SVG を読む処理、`fetch`、2 つのアプリの origin の値を持たない。
- `apps/playground` で `@fukuemon/figures` を import するのは `figures/` だけとする。`documents/` は import しない。
- `documents/` と `figures/` は `project/` と実行環境の package を import しない。
  - `Store` の型は、`documents/` が `@fukuemon/sql-runtime` の `Store` と同じ形で定義する。形を変えるときは両方を修正する。
- `documents/` のコンポーネントは、画面に表示する語（「図」か「スライド」）と、新しく作るものの名前の付け方を props で受け取る。
- `@excalidraw/excalidraw` を import するのは `features/excalidraw/` だけとする。
- `features/drawio/` と `features/excalidraw/` はツールページのディレクトリである。ツールページ間の import の規則は [context/codebase/placement.md](../../../../context/codebase/placement.md#appsplayground) にある。

### ページの構成

2 つのツールページは、上部バー、エディタ、下端の状態の行で構成する。  
上部バーと下端の状態の行の高さ、ボタンの大きさ、配置を切り替える幅と高さ、一覧へ戻る操作の形、保存状態の文と読み上げ、「キーの一覧」ダイアログの形は、コードの画面（[プレイグラウンドの Design Doc](../../../../apps/playground/DesignDoc.md#react-のツリーと状態)）にそろえる。  
広い配置は幅 48rem 以上かつ高さ 500px 以上、狭い配置は幅 48rem 未満または高さ 500px 未満にする。  
上部バーと一覧ダイアログは `documents/` と `@fukuemon/ui` のコンポーネントで構成する。

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ [一覧へ戻る] draw.io [VPC の構成]  [図の一覧][新しい図][ファイル ▾][保存][明暗][⋯] │
│ エディタは draw.io のサーバーから読み込みます。PDF への書き出しも、…             │
├────────────────────────────────────────────────────────────────────────────┤
│                                                                            │
│                                  エディタ                                    │
│                                                                            │
├────────────────────────────────────────────────────────────────────────────┤
│ 保存の状態                                                          通知の件数 │
└────────────────────────────────────────────────────────────────────────────┘
```

- 広い配置の上部バーは、一覧へ戻る操作、ツール名、開いている図の名前、「図の一覧」、「新しい図」、「ファイル」メニュー、「保存」、明暗を切り替えるボタン、「…」メニューをこの順に並べる。
  - 「保存」ボタンは上部バーに置く。コードの画面ではエディタのタブバーに置く点が異なる。
  - 広い配置の「…」メニューには、「キーの一覧」と「ライセンス」を並べる。
- 狭い配置では上部バーを 1 段にし、「図の一覧」、「新しい図」、「ファイル」の操作（ファイルを開く、ファイルに保存、SVG を書き出す）を「…」メニューに入れる。
  - 「…」メニューには「キーの一覧」と「ライセンス」も並ぶ。図の名前は 1 行に収まらないときに末尾を省略する。
- 図の名前を押すと、その場で名前を変更できる。まだ保存していない図の名前を変更したときは、その時点で新しい図として保存する。
  - 名前変更の入力は、`@fukuemon/ui` の FileTree の名前入力と同じ形にする。TextField と確定ボタンを form に入れ、Enter で確定し、Esc で取り消す。
  - 空の名前と空白だけの名前は確定しない。名前の前後の空白は取り除いて保存する。ほかの図と同じ名前は確定できる。
  - 図の名前のボタンの読み上げの名前は「名前を変える: <図の名前>」にする。
  - 一覧ダイアログの中で名前を変更している間の Esc は、名前の変更だけを取り消し、ダイアログを閉じない。
- 「ファイル」メニューは ActionMenu で構成する。開くボタンには「ファイル」の文字を表示する。
- 「ファイル」メニューは、ファイルを開く、ファイルに保存、SVG を書き出す、の 3 つを持つ。
- 自動保存に加えて、「保存」ボタンと Command+S（Ctrl+S はコードの画面と同じ）を置く。
  - まだ保存していない図（空の図、記事から開いた図）で「保存」を押したときは、中身を変えていなくても新しい図として保存する。一覧に 1 件増える。
  - draw.io の iframe と Excalidraw の中で押したキーをページが受け取れるかは未確認で、受け取れないときはエディタの外で押したときだけ動作する。
- 保存状態は上部バーに置かず、下端の状態の行に表示する。
  - 保存後の文と読み上げはコードの画面にそろえる。まだ保存していない図と記事の図を開いた直後の文は [画面の文](#画面の文) に従う。
- 保存できないときは `Toast` を下に重ねて表示し、下端の状態の行に残す。文は [画面の文](#画面の文) に従う。
  - 容量不足では、`Toast` と「お知らせ」の両方に「図の一覧を開く」ボタンを置く。
- 開けないファイルは `Toast` と下端の状態の行で通知する。文は [画面の文](#画面の文) に従う。
- 記事の図を読めないときは、エディタの代わりに `Notice`（`danger`、`isAlert`）で表示する。
  - 通信失敗では、[画面の文](#画面の文) の「記事の図を読めない（通信の失敗）」の文と「もう一度読み込む」ボタンを置く。
- draw.io ツールは、上部バーの下に [画面の文](#画面の文) の draw.io の文を常時表示する。
  - スマホの幅では 2 行になる。閉じる操作は持たない。文は `Notice` を使わず、補足文の大きさと色（`text-caption`、`text-secondary`）で記述する。
- エディタの明暗はサイトで選択した値に合わせる。選択していないときと「自動」のときは端末の設定に従う。
  - ADR: [ライトとダークの値を origin ごとに保存し、別の origin へは URL の theme で渡す](../../../adr/theme-passed-by-url.md)
  - 編集画面の上部バーのボタンで明暗を切り替えたら、draw.io と Excalidraw の中もすぐ切り替える。再読み込みが必要なら、先に中身を保存する。draw.io で再読み込みが必要かは未確認。
  - draw.io には `dark` パラメータを、Excalidraw には `theme` を渡す。
- draw.io の iframe の URL には `libs=aws4;gcp2` を渡し、draw.io 内の保存と終了のボタンを表示しない設定を渡す。
- Excalidraw は Library ボタンを隠し、フォントを自身のパスから配信する。
- AI エージェントからの操作のスイッチと、操作記録の欄の位置は、AI からの操作の設計が持つ。

### 保存するデータ

図は、`play.fukuemon.dev` の IndexedDB の `playground-documents` データベースに、2 つの object store に分けて保存する。  
ADR: [図とスライドを、一覧に出す値と中身の 2 つの object store に分け、訪問者のファイルと別のデータベースに保存する](../../../adr/document-records-in-two-stores.md)

| object store | キー | レコード                       | index               |
| ------------ | ---- | ------------------------------ | ------------------- |
| `documents`  | `id` | 一覧に出す値（`DocumentMeta`） | `[tool, updatedAt]` |
| `contents`   | `id` | 図の中身（`DocumentContent`）  | 無い                |

```ts
type ToolKind = "drawio" | "excalidraw" | "slides";

type DocumentMeta = {
  id: string;
  tool: ToolKind;
  name: string;
  createdAt: number;
  updatedAt: number;
  source?: { kind: "figure"; name: string };
};

type DocumentContent = {
  id: string;
  data: string;
};
```

- `data` は、draw.io ツールでは図の XML、Excalidraw ツールでは `.excalidraw` の JSON（scene を Excalidraw のファイル形式で書いた JSON）とする。`.excalidraw` の JSON は貼った画像を中に持つ。
- `source` は記事の図から作った図だけが持つ。
- 時刻はエポックからのミリ秒の数値とする。

`documents/` は次の型でデータベースを公開する。  
`Store` は [SQL の実行環境](../../../../packages/sql-runtime/DesignDoc.md#structure-and-flow) の `Store` と同じ形である。

```ts
type DocumentBody = Omit<DocumentContent, "id">;

type WriteResult = { ok: true } | { ok: false; reason: "unavailable" | "quota" | "missing" };

type DocumentStore = {
  status: Store<{ kind: "ready" } | { kind: "unavailable" }>;
  list: (tool: ToolKind) => Store<readonly DocumentMeta[]>;
  read: (id: string) => Promise<{ meta: DocumentMeta; content: DocumentBody } | undefined>;
  create: (input: {
    tool: ToolKind;
    name: string;
    content: DocumentBody;
    source?: DocumentMeta["source"];
  }) => Promise<{ ok: true; meta: DocumentMeta } | { ok: false; reason: "unavailable" | "quota" }>;
  save: (id: string, content: DocumentBody) => Promise<WriteResult>;
  rename: (id: string, name: string) => Promise<WriteResult>;
  remove: (id: string) => Promise<WriteResult>;
};
```

- `documents/` は `DocumentContent` の `id` 以外の値をそのまま読み書きする。ツールが `DocumentContent` に追加した値も同じ関数で通る。
- 一覧は更新時刻の新しい順に並べる。画面は `useSyncExternalStore` で読む。
  - `documents/` はツールごとに 1 つの Store を持ち、`list` は同じツールに対して常に同じ Store を返す。
- `create`、`save`、`remove` は 2 つの store を 1 つのトランザクションで書き込む。`save` は `updatedAt` を進める。`rename` は `updatedAt` を進めない。
- 書き込みの関数は、失敗しても Promise を失敗させず、理由を持つ値を返す。ページは失敗時に、保存できないことを保存状態に表示する。
  - `unavailable`: IndexedDB を読めなかった。`status` が `unavailable` になり、その後はページを開いている間、`documents/` は IndexedDB に書き込まない。
  - `quota`: 保存容量が足りない。`status` は変えない。次の書き込みはもう一度試す。訪問者は図を削除して容量を空けられる。
  - `missing`: `id` に該当する図が `documents` に無い。ほかのタブが削除した図である。`documents/` は何も書き込まない。
- IndexedDB を読めないときは一覧が空になり、ページは空の図を表示する。訪問者は描いた図をファイルに保存できる。
- 2 つのタブで同じ図を開いたときは、後から保存したタブの中身が残る。
- 一覧は、ほかのタブの変更をページを開き直すまで反映しない。

### 図の一覧

「図の一覧」ボタンを押すとダイアログが開く。  
エディタは読み込んだままにする。

```text
┌────────────────────────────────────────────────┐
│ 図の一覧                                        ✕ │
│ 名前                      更新                   │
│ VPC の構成（開いている）    11/13 12:34     [⋯]   │
│ 無題の図 2                 11/12 09:10     [⋯]   │
│ vpc（記事の図から）         11/10 21:02     [⋯]   │
│                                     [新しい図]   │
└────────────────────────────────────────────────┘
[⋯] のメニュー: 名前を変える、消す
```

- 一覧はそのツールの図だけを表示する。
- 一覧は Dialog の中に Table で構成する。「新しい図」は Dialog の `footer` に置く。
- 一覧の読み込み中は 0 件のときと区別して [画面の文](#画面の文) の読み込み中の文を表示する。保存した図が 0 件のときは 0 件の文を表示する。
- 行の名前を押すとその図を開き、ダイアログを閉じる。
  - 行の名前は `?doc=<id>` を `href` に持つ Link にする。ページは押されたときにページを再読み込みせずに図を切り替える。新しいタブで開く操作はブラウザに任せる。
- 行の「⋯」ボタンの読み上げの名前は `<図の名前> の操作` にする。「消す」は ActionMenu の `isDanger` 項目にする。
- 「新しい図」を押すと、まだ保存していない空の図を開き、ダイアログを閉じる。前に開いていた図は変えない。名前は `無題の図` にツールごとの連番を付ける（`無題の図 2`）。
  - 連番は、そのツールの図の名前のうち、`無題の図 <数>` の形式に該当する最大の数に 1 を足した数にする。その形式の名前が無いときは 1 にする。
- 「消す」は ConfirmDialog で確認を表示し、訪問者が許可したら削除する。削除した図は戻せない。
  - 題は「「<図の名前>」を消す」、本文は「消した図は戻せません。」、確定ボタンは「消す」にする。
  - 削除後は一覧ダイアログを開いたままにし、フォーカスを次の行の名前に移す。行が無いときは「新しい図」に移す。
  - ほかのタブが先に削除していたとき（`missing`）は、削除できたときと同じに扱う。そのほかの失敗は ConfirmDialog を閉じ、一覧の上に Notice（`danger`）で [画面の文](#画面の文) の削除失敗の文を表示する。
- 開いている図を削除したときは、残りの図のうち最後に更新した図を開く。残りが無いときは空の図を表示する。
- 開いている図の行には、開いていることを表示する。
- 記事の図から作った図の行には、記事の図から作ったことを表示する。
- 図を複製する操作は持たない。

空の図は、最初に編集したとき、名前を変更したとき、または「保存」を押したときに新しい図として保存する。  
どれもしないで閉じた空の図は一覧に残らない。

### 保存の流れ

次の図は、ページを開いてから編集した図が保存されるまでの流れを示す。

```mermaid
sequenceDiagram
  participant V as 訪問者
  participant P as ツールのページ
  participant D as documents（IndexedDB）
  participant E as エディタ

  V->>P: ページを開く
  P->>D: 開く図を読む（doc の id か、最後に更新した図）
  alt 図がある
    D-->>P: 一覧に出す値と中身
  else 図が無い、または IndexedDB を読めない
    D-->>P: 無し
    opt IndexedDB を読めない
      P-->>V: 保存できないことを出す
    end
  end
  P->>E: 中身（無いときは空の図）を渡す
  V->>E: 図を編集する
  E-->>P: 編集した後の中身
  alt 保存した図を開いている
    P->>D: save（id、中身）
  else まだ保存していない図（空の図、記事の図）
    P->>D: create（ツール、名前、中身、記事の図の名前）
    P-->>V: URL の doc を、新しい id に書き換える
  end
  P-->>V: 下端の状態の行に保存の状態を出す
```

- draw.io ツールは iframe の初期化メッセージを受けてから、`load` で図の XML を渡す。編集のたびに届く `autosave` イベントの XML を保存する。
- Excalidraw ツールは `onChange` を受けてから 300 ミリ秒の間次の `onChange` が無いときに、`.excalidraw` の JSON を保存する。
- ページは `embed.diagrams.net` の origin からのメッセージだけを受け取る。
- 自動保存は図の中身が変わったときだけ行う。選択、スクロール、拡大・縮小、エディタが読み込み直後に出す通知では自動保存しない。
  - draw.io ツールは、届いた XML を最後にエディタに渡したか保存した XML と比較する。
  - Excalidraw ツールは、要素と貼った画像が変わったかを比較する。
- 図を切り替えるときは、エディタを再読み込みせずに次の図の中身を渡す。
- 図を切り替える前とページを閉じるとき（`pagehide`）に、まだ IndexedDB に書いていない中身を先に書き込む。
- エディタから届いた中身は、編集したときに開いていた図の `id` に保存する。
- エディタの外から図の中身を変えたとき（AI エージェントからの操作）は、ページが訪問者の編集と同じ流れで保存する。

### ファイルの読み書きと書き出し

| 操作           | draw.io ツール                                           | Excalidraw ツール                                            |
| -------------- | -------------------------------------------------------- | ------------------------------------------------------------ |
| ファイルに保存 | 図の XML を `<図の名前>.drawio` で保存する               | `.excalidraw` の JSON を `<図の名前>.excalidraw` で保存する  |
| SVG を書き出す | 元データ入りの SVG を `<図の名前>.drawio.svg` で保存する | 元データ入りの SVG を `<図の名前>.excalidraw.svg` で保存する |
| ファイルを開く | `.drawio` と元データ入りの SVG を開く                    | `.excalidraw` と元データ入りの SVG を開く                    |

- 「ファイルを開く」は、開いたファイルを新しい図として保存して開く。前に開いていた図は変えない。
  - 名前はファイル名から拡張子（`.drawio.svg`、`.excalidraw.svg`、`.drawio`、`.excalidraw`、`.svg`）を除いたものにする。
- 元データ入りの SVG を開いたときは、SVG から元データ（図の XML か `.excalidraw` の JSON）を取り出して `data` に保存する。
- 開いたファイルに元データが無いときと、そのツールの形式でないときはエラーを表示し、何も保存しない。
- 書き出す SVG は背景を持たない。運営者は書き出した SVG をそのまま記事の図のディレクトリに配置できる。
  - draw.io ツールは `export` アクションに `xmlsvg` 形式を渡す。SVG は明暗の両方の色を持つ。
  - Excalidraw ツールは scene を入れる設定で、エディタの明暗に依らずライトの配色で書き出す。
- ファイルの読み書きは訪問者のブラウザ内だけで行う。fukuemon.dev のサーバーに図を送信しない。

### 記事の図

運営者はキャンバスから書き出した SVG を `apps/web/src/content/figures/` に配置し、記事の Markdown から画像の記法で指す。  
ADR: [記事の図は、元データ入りの SVG を content/figures/ に置いて画像の記法で指し、ビルドのときにインラインにし、キャンバスには図の名前だけを渡す](../../../adr/canvas-figures-in-articles.md)

```text
apps/web/src/content/figures/
  vpc.drawio.svg          draw.io のツールから書き出した図
  request-flow.excalidraw.svg   Excalidraw のツールから書き出した図
```

```md
![VPC の構成](../figures/vpc.drawio.svg "東京リージョンの VPC")
```

- ファイル名は `<名前>.drawio.svg` か `<名前>.excalidraw.svg` とする。`<名前>` は小文字の英数字とハイフンだけにする（`^[a-z0-9][a-z0-9-]*$`）。
- ビルドはファイル名の検証、出力パスの組み立て、「キャンバスで開く」リンクのパスとクエリの組み立てに `@fukuemon/figures` を使う。`play.fukuemon.dev` の origin はビルドが追加する。
- 画像のパスは記事ファイルからの相対パスで書く。ビルドは記事ファイルの場所からパスを解決し、解決先が `content/figures/` 直下のファイルのときに記事の図として扱う。

`apps/web` のビルドは、記事の図を指す画像を次のとおり置き換える。  
置き換え処理は、Markdown を HTML に変換する処理のプラグインとして `apps/web/src/features/articles/` に配置する。

- 画像を `<figure>` に置き換え、中にインラインの SVG、キャプション、「キャンバスで開く」リンクをこの順に配置する。
- 代替テキストは SVG の読み上げの名前にする。画像の記法のタイトルはキャプションにする。タイトルが無いときはキャプションを表示しない。
- 「キャンバスで開く」リンクの先は `https://play.fukuemon.dev/<ツール>/?figure=<名前>` にする。サイトで選択した明暗の値があるときは `theme` クエリを付ける。`play.fukuemon.dev` は別の origin で保存値を共有できないため。
  - ADR: [ライトとダークの値を origin ごとに保存し、別の origin へは URL の theme で渡す](../../../adr/theme-passed-by-url.md)
  - リンクの読み上げの名前に図の代替テキストを入れる（例: 「VPC の構成をキャンバスで開く」）。1 つの記事に複数の図があってもリンクを見分けられるようにするため。
  - リンクは同じタブで開く。
- 図が本文の幅に収まらないときは縮めずに、横にスクロールする枠に入れる。図の中の文字が小さくなりすぎないようにするため。
  - 枠のキーボード操作は `@fukuemon/ui` の Table の、幅に収まらない表の枠と同じにする。Tab キーで枠にフォーカスし、左右の矢印キーで横にスクロールする。
- Excalidraw の図で運営者が選択した色は、ダークでもライトの色のままである。運営者は図を配置するときにライトとダークの両方で読めることを確認する。
- インラインにする SVG は色の値をトークンの CSS 変数に置き換える。
  - ADR: [記事の図は、元データ入りの SVG を content/figures/ に置いて画像の記法で指し、ビルドのときにインラインにし、キャンバスには図の名前だけを渡す](../../../adr/canvas-figures-in-articles.md)
  - draw.io の SVG はルートの `color-scheme` 指定を外し、背景と線の色の変数の値をトークンの CSS 変数にする。
  - Excalidraw の SVG は線と文字のデフォルト色をトークンに置き換える。
- インラインにする SVG からは元データ（draw.io の `content` 属性、Excalidraw の scene）を外す。元データは図の URL で配信する SVG が持つ。
- ビルドは次のときに失敗する。
  - 代替テキストが空である。
  - 指したファイルが無い。
  - ファイル名が規則に合わない。
  - SVG 内の元データが拡張子のツールと一致しない。
- 1 つの記事に複数の図を入れて SVG 内の `id` が重複するときは、ビルドが図ごとに `id` を付け替える。

ビルドは配置した SVG を変えずに `https://fukuemon.dev/figures/<名前>.<ツール>.svg` へ出力する。  
`fukuemon.dev` は `/figures/*` に対し、`play.fukuemon.dev` を許可する `Access-Control-Allow-Origin` を返す。  
ヘッダは `apps/web/public/_headers` に書く。

### 記事の図をキャンバスで開く

次の図は、訪問者が記事の「キャンバスで開く」リンクを押してから図が保存されるまでの流れを示す。

```mermaid
sequenceDiagram
  participant V as 訪問者
  participant A as 記事のページ
  participant P as ツールのページ
  participant W as fukuemon.dev
  participant D as documents（IndexedDB）

  V->>A: 「キャンバスで開く」を押す
  A->>P: /drawio/?figure=vpc を開く
  alt 名前が規則に合わない
    P-->>V: エラーと、プレイグラウンドの一覧へのリンクを出す
  else 合う
    P->>W: /figures/vpc.drawio.svg を fetch する
    alt 通信に失敗した
      P-->>V: エラー、「もう一度読み込む」、一覧へのリンクを出す
      opt 訪問者が「もう一度読み込む」を押す
        V->>P: 「もう一度読み込む」を押す
        P->>W: /figures/vpc.drawio.svg をもう一度 fetch する
      end
    else 元データが無い
      P-->>V: エラーと、プレイグラウンドの一覧へのリンクを出す
    else 読めた
      W-->>P: 元データ入りの SVG
      P-->>V: 図をエディタに出す。保存はしない
      V->>P: 図を編集する
      P->>D: create（ツール、名前、中身、記事の図の名前）
      P-->>V: URL を doc の id に書き換える
    end
  end
```

- `figures/` は `@fukuemon/figures` を使って URL クエリの `figure` から図の名前を読み、検証する。名前とツールから URL パスを組み立てて `fetch` し、図の名前と SVG 文字列を返す。クエリに `figure` が無いときは無いことを返す。
- SVG から元データを取り出してそのツールの形式かを確認する処理はツールページが持つ。「ファイルを開く」と同じ関数を使う。
- ツールページは `figures/` に自身のツール（`drawio` か `excalidraw`）を渡す。図を描いたツールの型は `@fukuemon/figures` が持つ。`figures/` と `documents/` は互いの型を使わない。
  - `@fukuemon/figures` のツールの型の値は、`ToolKind` から `slides` を除いた値と同じ文字列である。2 つの型は互いを import しないため、ツールページが同じ文字列を `figures/` と `documents/` の両方に渡す。
- `figures/` は名前が規則に合わないときは `fetch` しない。
- URL は `<fukuemon.dev の origin>/figures/<名前>.<ツール>.svg` とする。パスは `@fukuemon/figures` が組み立て、origin は `figures/` が追加する。
  - ツールはページのパスで決まる。fukuemon.dev の origin は [プレイグラウンドのプロジェクト](../../../../apps/playground/DesignDoc.md#プロジェクト) と同じ、ビルド時の環境変数から読む。
- `fetch` はリダイレクトを辿らない。
- 開いただけでは IndexedDB に保存しない。最初に編集したとき、名前を変更したとき、または「保存」を押したときに新しい図として保存する。同じリンクを開くたびに一覧に図が増えないようにするため。
  - ADR: [キャンバスとスライドのエディタは、ツールごとに名前を付けた複数の図とスライドを IndexedDB に保存する](../../../adr/named-documents-per-tool.md)
- 新しい図の名前は記事の図の名前にする。レコードの `source` に記事の図の名前を持つ。
- 保存してあった図は変えない。同じ記事の図から作った図が保存してあっても、リンクは記事の図を開く。
- エラーのときは保存してある図を開かない。リンク先は `https://fukuemon.dev/playground` とする。
- 通信失敗（`fetch` の失敗）では、[画面の文](#画面の文) の「記事の図を読めない（通信の失敗）」の文と、「もう一度読み込む」ボタンと、プレイグラウンドの一覧へのリンクを表示する。
- ほかの失敗（名前が規則に合わない、元データが無い）には「もう一度読み込む」を置かず、一覧へのリンクを残す。

### プレイグラウンドの一覧のカード

`fukuemon.dev/playground` に「ツール」の見出しを分け、次のカードを 3 枚追加する。  
見出しの下の文とカードの説明は [画面の文](#画面の文) にある。

- 「構成図」（`/drawio/`）
- 「手描きの図」（`/excalidraw/`）
- 「スライド」（`/slides/`）

### 画面の文

図とスライドの画面に表示する文は次のとおり。  
スライド画面では、「図」を「スライド」に置き換える。

| 場面                             | 文                                                                                                     |
| -------------------------------- | ------------------------------------------------------------------------------------------------------ |
| 新しい図とスライド               | `まだ保存していません`                                                                                 |
| 記事の図を開いた直後             | `記事の図です。変えると、新しい図として保存します。`                                                   |
| 保存の失敗                       | `保存できませんでした。「保存」を押して、もう一度試してください。`                                     |
| 容量の不足                       | `保存できませんでした。ブラウザの保存の容量が足りません。図を消すと、容量が空きます。`                 |
| 保存できないブラウザ             | `保存できません。このブラウザでは保存できません。変更はこのタブを閉じると消えます。`                   |
| 開けないファイル（draw.io）      | `ファイルを開けませんでした。.drawio か、draw.io のツールから書き出した SVG を選んでください。`        |
| 開けないファイル（Excalidraw）   | `ファイルを開けませんでした。.excalidraw か、Excalidraw のツールから書き出した SVG を選んでください。` |
| 開けないファイル（スライド）     | `ファイルを開けませんでした。テキストの .md のファイルを選んでください。`                              |
| 記事の図を読めない（通信の失敗） | `記事の図を読み込めませんでした。通信の状態を確かめてから、「もう一度読み込む」を押してください。`     |
| 一覧の読み込み中                 | `図の一覧を読み込んでいます。`                                                                         |
| 一覧が 0 件                      | `保存した図はありません。`                                                                             |
| 削除の失敗                       | `図を消せませんでした。図は残っています。もう一度「消す」を選んでください。`                           |
| draw.io の画面にいつも出す文     | `エディタは draw.io のサーバーから読み込みます。PDF への書き出しも、draw.io のサーバーを通ります。`    |
| 一覧の「ツール」の下             | `図とスライドを作って、ファイルに書き出せます。`                                                       |
| カード「構成図」                 | `箱と線で構成図を描き、SVG に書き出します。`                                                           |
| カード「手描きの図」             | `手描き風の図を描き、SVG に書き出します。`                                                             |
| カード「スライド」               | `Markdown でスライドを書き、HTML と PDF に書き出します。`                                              |

### 置くファイル

- `apps/playground/drawio/`、`apps/playground/excalidraw/`: ツールのエントリーポイント。
- `apps/playground/src/features/drawio/`、`src/features/excalidraw/`、`src/shared/documents/`、`src/shared/figures/`: キャンバスのコード。
- `packages/figures/`: 図の名前の規則と、ファイル名・URL パスの形式。
- `apps/web/src/content/figures/<名前>.drawio.svg`、`<名前>.excalidraw.svg`: 運営者が配置する記事の図。
- `apps/web/src/features/articles/`: 記事の図を指す画像を置き換えるプラグインと、図を `/figures/` へ出力する処理。
- `apps/web/public/_headers`: `/figures/*` に返す `Access-Control-Allow-Origin`。

### 読む値

- URL クエリの `doc`: 保存した図の `id`。
- URL クエリの `figure`: 記事の図の名前。
- IndexedDB の `playground-documents`: object store の `documents` と `contents`。
- `https://fukuemon.dev/figures/<名前>.<ツール>.svg`: 記事の図の元データ入り SVG。

## Constraints

### 動くチェック

- ツールページのディレクトリ間の import を止めるチェックは、[context/codebase/placement.md](../../../../context/codebase/placement.md#appsplayground) にある。
- Oxlint の `no-restricted-imports`: `apps/playground/src/features/excalidraw/` 以外からの `@excalidraw/excalidraw` の import を止める。
- Oxlint の `no-restricted-imports`: `apps/playground` 内の `src/shared/figures/` 以外からの `@fukuemon/figures` の import を止める。
- Oxlint の `no-restricted-imports`: `apps/playground/src/shared/` 内の `documents/` と `figures/` の間の import を止める。
- `apps/web` のビルド: 図を指す画像の代替テキスト、ファイルの有無、ファイル名、拡張子と元データの一致を確認する。

## Open Questions

### 未実装

- キャンバスの機能全体が未実装（[Structure and Flow](#structure-and-flow)）。
