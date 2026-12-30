---
type: feature-design
title: キャンバス
description: draw.io と Excalidraw のツールのパスとページの構成、IndexedDB に保存する図の形、図の一覧の画面、保存と書き出しの流れ、記事の図の置き場と書き方、記事の図をキャンバスで開く流れ
status: draft
---

# キャンバス

## Overview

キャンバスは、訪問者と運営者がブラウザの中で図を描くツールである。  
構成図を描く draw.io のツールと、手描きの図を描く Excalidraw のツールの 2 つを、`play.fukuemon.dev` で提供する。  
運営者は、キャンバスから書き出した SVG を記事に埋め込む。訪問者は、記事の図をキャンバスで開いて、描き変えられる。

全体の構成とホスト名は [fukuemon.dev Design Doc](../../DesignDoc.md) に、プレイグラウンドのアプリの構成は [プレイグラウンド](../../../../apps/playground/DesignDoc.md) にある。  
方式は、次の ADR が決めている。

- ADR: [キャンバスを、構成図の draw.io の Embed Mode と、手描きの図の Excalidraw の、別のパスの 2 つのツールにする](../../../adr/canvas-tools.md)
- ADR: [記事の図は、元データ入りの SVG を content/figures/ に置いて画像の記法で指し、ビルドのときにインラインにし、キャンバスには図の名前だけを渡す](../../../adr/canvas-figures-in-articles.md)
- ADR: [キャンバスとスライドのエディタは、ツールごとに名前を付けた複数の図とスライドを IndexedDB に保存する](../../../adr/named-documents-per-tool.md)

## Scope

持つものは次のとおり。

- 2 つのツールのパス、ディレクトリ、ページの構成
- IndexedDB に保存する図の形と、保存するモジュール
- 図の一覧の画面と、開く、名前を変える、消す、新しく作る操作
- 保存、ファイルの読み書き、SVG の書き出しの流れ
- 記事の図を置くディレクトリ、Markdown の書き方、ビルドの処理、図の URL
- 記事の図をキャンバスで開く流れ

持たないものは次のとおり。

- スライドのエディタの画面。保存するモジュールは、スライドのエディタと共有する。
- AI のエージェントからの操作の名前と入出力、スイッチと確認と操作の記録の画面。
  - ADR: [AI のエージェントからの操作を WebMCP の API で登録し、MCP-B の polyfill と relay でも呼べるようにする](../../../adr/ai-operations-with-webmcp.md)
- 図に入る第三者のアイコンと書体を、MIT License の対象から外すことを書いた文言。
- 画面のコンポーネントの見た目。[packages/ui/DESIGN.md](../../../../packages/ui/DESIGN.md) が持つ。

## Design

### ツールとパス

| パス           | ツール              | エディタ                              | cross-origin isolation のヘッダ |
| -------------- | ------------------- | ------------------------------------- | ------------------------------- |
| `/drawio/`     | draw.io のツール    | `embed.diagrams.net` の iframe        | 返さない                        |
| `/excalidraw/` | Excalidraw のツール | バンドルした `@excalidraw/excalidraw` | 返さない                        |

- パス、`src/` のディレクトリ、保存するデータの `tool` の値、書き出すファイルの拡張子は、同じ語（`drawio`、`excalidraw`）を使う。
- 記事に、2 つのツールのページを埋め込まない。
- ページは、プレイグラウンドのほかのツールと同じく、iframe の中で開かれたかを判定する。iframe の中では、ページのヘッダを出さず、AI のエージェントからの操作を登録しない。
- ページが読むクエリは、次の 2 つ。

| クエリ   | 値                | 動き                                 |
| -------- | ----------------- | ------------------------------------ |
| `doc`    | 保存した図の `id` | 保存した図を開く                     |
| `figure` | 記事の図の名前    | 記事の図を読み込む。`doc` は読まない |

- クエリが無いときは、そのツールの図のうち、最後に更新した図を開く。図が 1 つも無いときは、空の図を出す。
- 明暗を渡すクエリの `theme` の扱いは、[プレイグラウンドの Design Doc](../../../../apps/playground/DesignDoc.md#アプリとパス) と ADR に従う。
  - ADR: [ライトとダークの値を origin ごとに保存し、別の origin へは URL の theme で渡す](../../../adr/theme-passed-by-url.md)
- `doc` の `id` に当たる図が無いときと、`id` がほかのツールの図を指すときは、クエリが無いときと同じに扱う。
- ページは、開いている図が変わるたびに、URL のクエリを、履歴を足さずに書き換える。再読み込みで、同じ図が開く。
  - 保存した図を開いているときは、`doc` にその `id` を書き、`figure` を消す。
  - まだ保存していない空の図を開いているときは、`doc` と `figure` を消す。
  - 記事の図を開いていて、まだ保存していないときは、`figure` を残す。

### ディレクトリ

キャンバスのコードは、`apps/playground` の中に、プレイグラウンドのほかのツールと同じ階層で置く。

```text
apps/playground/
  drawio/index.html       draw.io のツールのエントリーポイント
  excalidraw/index.html   Excalidraw のツールのエントリーポイント
  src/
    drawio/               draw.io のツールのページ。iframe との postMessage、XML の読み書き
    excalidraw/           Excalidraw のツールのページ。scene の読み書き、書体の配信の設定
    documents/            図とスライドの保存、一覧のダイアログ、名前を変える操作と消す操作のコンポーネント
    figures/              記事の図の名前をクエリから読む処理、記事の図の読み込み

packages/
  figures/src/           図の名前の規則、ファイルの名前と URL のパスの形
```

図の名前の規則と、ファイルの名前と URL のパスの形は、`packages/figures`（`@fukuemon/figures`）に置く。  
`apps/web` のビルドと、`apps/playground` の `figures/` が、この package を使う。  
ADR: [記事の図は、元データ入りの SVG を content/figures/ に置いて画像の記法で指し、ビルドのときにインラインにし、キャンバスには図の名前だけを渡す](../../../adr/canvas-figures-in-articles.md)

次の図は、キャンバスのディレクトリと package の間で許す import の向きを示す。矢印の無い組は、import しない。

```mermaid
flowchart TB
  drawio["src/drawio"]
  excalidraw["src/excalidraw"]
  documents["documents"]
  figures["figures"]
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

- `documents/` は、ツールの種類ごとの処理を持たない。`data` と、ツールが `DocumentContent` に足した値を、解釈せずに、そのまま読み書きする。
- `documents/` は、ツールの種類に依らない、次の処理を、React の外のモジュールとして持つ。ツールのページは、エディタとのやり取り、中身が変わったかの比較、ファイルの形式の処理だけを持つ。
  - 開いている図の `id` の状態と、URL のクエリとの同期
  - 新しく作るか、上書きするかの判定
  - まだ IndexedDB に書いていない中身を、図を切り替える前と、ページを閉じるときに書く処理
  - 開いている図を消したときに、次に開く図を決める処理
  - 新しく作るものの名前の連番
  - 開いているものの中身を読み込む Promise。開くものが変わるたびに、新しい Promise に替える。最初の保存で `id` が付いたときは、替えない
  - 読み込みの番号の Store。Promise を替えるたびに進める。スライドのエディタが、エディタのコンポーネントを作り直す `key` に使う
  - 最後の書き込みの結果の Store。ツールのページと、名前を変えるコンポーネントの書き込みの結果を持つ
- ツールのページは、まだ `documents/` に渡していない中身を返す関数を、`documents/` に登録できる。`documents/` は、図を切り替える前と、ページを閉じるときに、この関数を呼び、返った中身を先に書く。
- ツールのページは、`figures/` の読み込みと、自分の元データを取り出す処理をつないだ関数を作り、URL から消すクエリのキー（`figure`）と一緒に、`documents/` のモジュールに引数で渡す。
  - 関数は、クエリに `figure` が無い、エラー、読めた（図の名前と中身）、の 3 つを返し分ける。
  - `documents/` は、最初にこの関数を呼び、`figure` が無いときだけ、`doc` を読む。
  - この関数は、省略できる。スライドのエディタは、渡さない。
  - クエリのキーは、`figures/` が、`@fukuemon/figures` の値を、そのまま公開する。
- `documents/` と `figures/` は、互いを import しない。2 つをつなぐ処理は、ツールのページが持つ。
- `documents/` と `workspace/`（訪問者のファイルの保存）は、互いを import しない。
- `@fukuemon/figures` は、workspace のほかの package にも、React にも依存しない。SVG を読む処理、`fetch`、2 つのアプリの origin の値を持たない。
- `@fukuemon/figures` を import するのは、`apps/playground` では `figures/` だけである。`documents/` は、import しない。
- `documents/` と `figures/` は、`project/` と、実行環境の package を import しない。`Store` の型は、`documents/` が、`@fukuemon/sql-runtime` の `Store` と同じ形で定義する。形を変えるときは、両方を直す。
- `documents/` のコンポーネントは、画面に出す語（「図」か「スライド」）と、新しく作るものの名前の付け方を、props で受ける。
- `@excalidraw/excalidraw` を import するのは、`features/excalidraw/` だけである。
- `features/drawio/` と `features/excalidraw/` は、ツールのページのディレクトリである。ツールのページの間の import の規則は、[context/codebase/placement.md](../../../../context/codebase/placement.md#appsplayground) にある。

### ページの構成

2 つのツールのページは、上の帯、エディタ、下端の状態の行で構成する。  
上の帯と下端の状態の行の高さ、ボタンの大きさ、配置を切り替える幅と高さ、一覧へ戻る操作の形、保存の状態の文と読み上げ、「キーの一覧」のダイアログの形は、コードの画面（[プレイグラウンドの Design Doc](../../../../apps/playground/DesignDoc.md#react-のツリーと状態)）にそろえる。  
広い配置は幅 48rem 以上で高さ 500px 以上、狭い配置は幅 48rem 未満または高さ 500px 未満にする。  
上の帯と一覧のダイアログは、`documents/` と `@fukuemon/ui` のコンポーネントで組む。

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

- 広い配置の上の帯は、一覧へ戻る操作、ツールの名前、開いている図の名前、「図の一覧」、「新しい図」、「ファイル」のメニュー、「保存」、明暗を切り替えるボタン、「…」のメニューを、この順に並べる。
  - 「保存」のボタンは上の帯に置く。コードの画面ではエディタのタブの帯に置く点が異なる。
  - 広い配置の「…」のメニューには、「キーの一覧」と「ライセンス」を並べる。
- 狭い配置では上の帯を 1 段にし、「図の一覧」、「新しい図」、「ファイル」の操作（ファイルを開く、ファイルに保存、SVG を書き出す）を「…」のメニューに入れる。「…」のメニューには、「キーの一覧」と「ライセンス」も並ぶ。図の名前は、1 行に収まらないときに末尾を省略する。
- 図の名前を押すと、その場で名前を変えられる。まだ保存していない図の名前を変えたときは、その時点で、新しい図として保存する。
  - 名前を変える入力は、`@fukuemon/ui` の FileTree の名前の入力と同じ形にする。TextField と確定のボタンを form に入れ、Enter で確定し、Esc で取り消す。
  - 空の名前と、空白だけの名前は確定しない。名前の前後の空白は取り除いて保存する。ほかの図と同じ名前は確定できる。
  - 図の名前のボタンの読み上げの名前は、「名前を変える: <図の名前>」にする。
  - 一覧のダイアログの中で名前を変えている間の Esc は、名前の変更だけを取り消し、ダイアログを閉じない。
- 「ファイル」のメニューは、ActionMenu で作る。開くボタンには、「ファイル」の文字を出す。
- 「ファイル」のメニューは、ファイルを開く、ファイルに保存、SVG を書き出す、の 3 つを持つ。
- 自動保存に加えて、「保存」のボタンと Command+S（Ctrl+S はコードの画面と同じ）を置く。
  - まだ保存していない図（空の図、記事から開いた図）で「保存」を押したときは、中身を変えていなくても、新しい図として保存する。一覧に 1 件増える。
  - draw.io の iframe と Excalidraw の中で押したキーをページが受けられるかは未確認で、受けられないときはエディタの外で押したときだけ働く。
- 保存の状態は上の帯に置かず、下端の状態の行に出す。保存後の文と読み上げはコードの画面にそろえる。まだ保存していない図と記事の図を開いた直後の文は、[画面の文](#画面の文) に従う。
- 保存できないときは、`Toast` を下に重ねて出し、下端の状態の行に残す。文は [画面の文](#画面の文) に従う。
  - 容量の不足では、`Toast` と「お知らせ」の両方に「図の一覧を開く」のボタンを置く。
- 開けないファイルは、`Toast` と下端の状態の行で知らせる。文は [画面の文](#画面の文) に従う。
- 記事の図を読めないときは、エディタの代わりに `Notice`（`danger`、`isAlert`）で出す。通信の失敗では、[画面の文](#画面の文) の「記事の図を読めない（通信の失敗）」の文と、「もう一度読み込む」のボタンを置く。
- draw.io のツールは、上の帯の下に [画面の文](#画面の文) の draw.io の文をいつも出す。スマホの幅では 2 行になる。閉じる操作は持たない。文は `Notice` を使わず、補足の文の大きさと色（`text-caption`、`text-secondary`）で書く。
- エディタの明暗は、サイトで選んだ値に合わせる。選んでいないときと「自動」のときは、端末の設定に従う。
  - ADR: [ライトとダークの値を origin ごとに保存し、別の origin へは URL の theme で渡す](../../../adr/theme-passed-by-url.md)
  - 編集画面の上の帯のボタンで明暗を切り替えたら、draw.io と Excalidraw の中もすぐ変える。読み込み直しが要るなら、先に中身を保存する。draw.io で読み込み直しが要るかは未確認である。
  - draw.io には `dark` のパラメータを、Excalidraw には `theme` を渡す。
- draw.io の iframe の URL には、`libs=aws4;gcp2` を渡し、draw.io の中の保存と終了のボタンを出さない設定を渡す。
- Excalidraw は、Library のボタンを隠し、書体を自分のパスから配る。
- AI のエージェントからの操作のスイッチと、操作の記録の欄の位置は、AI からの操作の設計が持つ。

### 保存するデータ

図は、`play.fukuemon.dev` の IndexedDB の `playground-documents` のデータベースに、2 つの object store に分けて保存する。  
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

- `data` は、draw.io のツールでは図の XML、Excalidraw のツールでは `.excalidraw` の JSON（scene を、Excalidraw のファイルの形式で書いた JSON）である。`.excalidraw` の JSON は、貼った画像を中に持つ。
- `source` は、記事の図から作った図だけが持つ。
- 時刻は、エポックからのミリ秒の数値である。

`documents/` は、次の型でデータベースを公開する。  
`Store` は、[SQL の実行環境](../../../../packages/sql-runtime/DesignDoc.md#structure-and-flow) の `Store` と同じ形である。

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

- `documents/` は、`DocumentContent` の `id` のほかの値を、そのまま読み書きする。ツールが `DocumentContent` に足した値も、同じ関数で通る。
- 一覧は、更新した時刻の新しい順に並ぶ。画面は、`useSyncExternalStore` で読む。`documents/` は、ツールごとに 1 つの Store を持ち、`list` は、同じツールに、いつも同じ Store を返す。
- `create`、`save`、`remove` は、2 つの store を 1 つのトランザクションで書く。`save` は、`updatedAt` を進める。`rename` は、`updatedAt` を進めない。
- 書き込みの関数は、失敗しても Promise を失敗させず、理由を持つ値を返す。ページは、失敗のときに、保存できないことを保存の状態に出す。
  - `unavailable`: IndexedDB を読めなかった。`status` が `unavailable` になり、その後は、ページを開いている間、`documents/` は IndexedDB に書き込まない。
  - `quota`: 保存の容量が足りない。`status` は変えない。次の書き込みは、もう一度試す。訪問者は、図を消して、容量を空けられる。
  - `missing`: `id` に当たる図が、`documents` に無い。ほかのタブが消した図である。`documents/` は、何も書かない。
- IndexedDB を読めないときは、一覧が空で、ページは空の図を出す。訪問者は、描いた図を、ファイルに保存できる。
- 2 つのタブで同じ図を開いたときは、後から保存したタブの中身が残る。
- 一覧は、ほかのタブの変更を、ページを開き直すまで出さない。

### 図の一覧

「図の一覧」のボタンは、ダイアログを開く。エディタは、読み込んだままにする。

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

- 一覧は、そのツールの図だけを出す。
- 一覧は、Dialog の中に、Table で作る。「新しい図」は、Dialog の `footer` に置く。
- 一覧の読み込み中は、0 件のときと区別して [画面の文](#画面の文) の読み込み中の文を出す。保存した図が 0 件のときは、0 件の文を出す。
- 行の名前を押すと、その図を開き、ダイアログを閉じる。
  - 行の名前は、`?doc=<id>` を `href` に持つ Link にする。ページは、押したときに、ページを読み込み直さずに図を切り替える。新しいタブで開く操作は、ブラウザに任せる。
- 行の「⋯」のボタンの読み上げの名前は、`<図の名前> の操作` にする。「消す」は、ActionMenu の `isDanger` の項目にする。
- 「新しい図」を押すと、まだ保存していない空の図を開き、ダイアログを閉じる。前に開いていた図は変えない。名前は、`無題の図` に、ツールごとの連番を付ける（`無題の図 2`）。
  - 連番は、そのツールの図の名前のうち、`無題の図 <数>` の形のものの、最も大きい数に 1 を足した数にする。その形の名前が無いときは、1 にする。
- 「消す」は、ConfirmDialog で確認を出し、訪問者が通したら消す。消した図は戻せない。
  - 題は「「<図の名前>」を消す」、本文は「消した図は戻せません。」、確定のボタンは「消す」にする。
  - 消した後は、一覧のダイアログを開いたままにし、フォーカスを、次の行の名前に移す。行が無いときは、「新しい図」に移す。
  - ほかのタブが先に消していたとき（`missing`）は、消せたときと同じに扱う。そのほかの失敗は、ConfirmDialog を閉じ、一覧の上に Notice（`danger`）で [画面の文](#画面の文) の削除の失敗の文を出す。
- 開いている図を消したときは、残りの図のうち、最後に更新した図を開く。残りが無いときは、空の図を出す。
- 開いている図の行には、開いていることを出す。
- 記事の図から作った図の行には、記事の図から作ったことを出す。
- 図を複製する操作は、持たない。

空の図は、最初に編集したとき、名前を変えたとき、または「保存」を押したときに、新しい図として保存する。どれもしないで閉じた空の図は、一覧に残らない。

### 保存の流れ

次の図は、ページを開いてから、編集した図が保存されるまでの流れを示す。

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

- draw.io のツールは、iframe の初期化のメッセージを受けてから、`load` で図の XML を渡す。編集のたびに届く `autosave` のイベントの XML を保存する。
- Excalidraw のツールは、`onChange` を受けてから 300 ミリ秒のあいだ次の `onChange` が無いときに、`.excalidraw` の JSON を保存する。
- ページは、`embed.diagrams.net` の origin のメッセージだけを受ける。
- 自動保存は、図の中身が変わったときだけ行う。選択、スクロール、拡大と縮小、エディタが読み込みの直後に出す通知では、自動保存しない。
  - draw.io のツールは、届いた XML を、最後にエディタに渡したか保存した XML と比べる。
  - Excalidraw のツールは、要素と、貼った画像が変わったかを比べる。
- 図を切り替えるときは、エディタを読み込み直さずに、次の図の中身を渡す。
- 図を切り替える前と、ページを閉じるとき（`pagehide`）に、まだ IndexedDB に書いていない中身を、先に書く。エディタから届いた中身は、編集したときに開いていた図の `id` に保存する。
- エディタの外から図の中身を変えたとき（AI のエージェントからの操作）は、ページが、訪問者の編集と同じ流れで保存する。

### ファイルの読み書きと書き出し

| 操作           | draw.io のツール                                          | Excalidraw のツール                                           |
| -------------- | --------------------------------------------------------- | ------------------------------------------------------------- |
| ファイルに保存 | 図の XML を、`<図の名前>.drawio` で保存する               | `.excalidraw` の JSON を、`<図の名前>.excalidraw` で保存する  |
| SVG を書き出す | 元データ入りの SVG を、`<図の名前>.drawio.svg` で保存する | 元データ入りの SVG を、`<図の名前>.excalidraw.svg` で保存する |
| ファイルを開く | `.drawio` と、元データ入りの SVG を開く                   | `.excalidraw` と、元データ入りの SVG を開く                   |

- 「ファイルを開く」は、開いたファイルを、新しい図として保存して開く。前に開いていた図は変えない。名前は、ファイルの名前から、拡張子（`.drawio.svg`、`.excalidraw.svg`、`.drawio`、`.excalidraw`、`.svg`）を除いたものにする。
- 元データ入りの SVG を開いたときは、SVG から元データ（図の XML か、`.excalidraw` の JSON）を取り出して、`data` に保存する。
- 開いたファイルに元データが無いときと、そのツールの形式でないときは、エラーを出し、何も保存しない。
- 書き出す SVG は、背景を持たない。運営者は、書き出した SVG を、そのまま記事の図のディレクトリに置ける。
  - draw.io のツールは、`export` のアクションに `xmlsvg` の形式を渡す。SVG は、明暗の両方の色を持つ。
  - Excalidraw のツールは、scene を入れる設定で、エディタの明暗に依らず、ライトの配色で書き出す。
- ファイルの読み書きは、訪問者のブラウザの中だけで行う。fukuemon.dev のサーバーに、図を送らない。

### 記事の図

運営者は、キャンバスから書き出した SVG を `apps/web/src/content/figures/` に置き、記事の Markdown から、画像の記法で指す。  
ADR: [記事の図は、元データ入りの SVG を content/figures/ に置いて画像の記法で指し、ビルドのときにインラインにし、キャンバスには図の名前だけを渡す](../../../adr/canvas-figures-in-articles.md)

```text
apps/web/src/content/figures/
  vpc.drawio.svg          draw.io のツールから書き出した図
  request-flow.excalidraw.svg   Excalidraw のツールから書き出した図
```

```md
![VPC の構成](../figures/vpc.drawio.svg "東京リージョンの VPC")
```

- ファイルの名前は、`<名前>.drawio.svg` か `<名前>.excalidraw.svg` である。`<名前>` は、小文字の英数字とハイフンだけにする（`^[a-z0-9][a-z0-9-]*$`）。
- ビルドは、ファイルの名前の検証、出力するパスの組み立て、「キャンバスで開く」のリンクのパスとクエリの組み立てに、`@fukuemon/figures` を使う。`play.fukuemon.dev` の origin は、ビルドが足す。
- 画像のパスは、記事のファイルからの相対パスで書く。ビルドは、記事のファイルの場所からパスを解決し、解決した先が `content/figures/` の直下のファイルのときに、記事の図として扱う。

`apps/web` のビルドは、記事の図を指す画像を、次のとおり置き換える。  
置き換える処理は、Markdown を HTML にする処理のプラグインとして、`apps/web/src/features/articles/` に置く。

- 画像を、`<figure>` に置き換える。中に、インラインの SVG、キャプション、「キャンバスで開く」のリンクを、この順に置く。
- 代替テキストは、SVG の読み上げの名前にする。画像の記法のタイトルは、キャプションにする。タイトルが無いときは、キャプションを出さない。
- 「キャンバスで開く」のリンクの先は、`https://play.fukuemon.dev/<ツール>/?figure=<名前>` にする。サイトで選んだ明暗の値があるときは、`theme` のクエリを付ける。`play.fukuemon.dev` は別の origin で、保存値を共有できないためである。
  - ADR: [ライトとダークの値を origin ごとに保存し、別の origin へは URL の theme で渡す](../../../adr/theme-passed-by-url.md)
  - リンクの読み上げの名前に、図の代替テキストを入れる（例: 「VPC の構成をキャンバスで開く」）。1 つの記事に複数の図があっても、リンクを見分けられるようにするためである。
  - リンクは、同じタブで開く。
- 図が本文の幅に収まらないときは、縮めずに、横にスクロールする枠に入れる。図の中の文字が、小さくなりすぎないようにするためである。
  - 枠のキーボードの操作は、`@fukuemon/ui` の Table の、幅に収まらない表の枠と同じにする。Tab のキーで枠にフォーカスし、左右の矢印のキーで横にスクロールする。
- Excalidraw の図で、運営者が選んだ色は、ダークでもライトの色のままである。運営者は、図を置くときに、ライトとダークの両方で読めることを確認する。
- インラインにする SVG は、色の値を、トークンの CSS 変数に置き換える。
  - ADR: [記事の図は、元データ入りの SVG を content/figures/ に置いて画像の記法で指し、ビルドのときにインラインにし、キャンバスには図の名前だけを渡す](../../../adr/canvas-figures-in-articles.md)
  - draw.io の SVG は、ルートの `color-scheme` の指定を外し、背景と線の色の変数の値を、トークンの CSS 変数にする。
  - Excalidraw の SVG は、線と文字のデフォルトの色を、トークンに置き換える。
- インラインにする SVG からは、元データ（draw.io の `content` の属性、Excalidraw の scene）を外す。元データは、図の URL で配る SVG が持つ。
- ビルドは、次のときに失敗する。
  - 代替テキストが空である。
  - 指したファイルが無い。
  - ファイルの名前が、規則に合わない。
  - SVG の中の元データが、拡張子のツールと合わない。
- 1 つの記事に複数の図を入れて、SVG の中の `id` が重なるときは、ビルドが、図ごとに `id` を付け替える。

ビルドは、置いた SVG を、変えずに `https://fukuemon.dev/figures/<名前>.<ツール>.svg` に出力する。  
`fukuemon.dev` は、`/figures/*` に、`play.fukuemon.dev` を許す `Access-Control-Allow-Origin` を返す。ヘッダは、`apps/web/public/_headers` に書く。

### 記事の図をキャンバスで開く

次の図は、訪問者が記事の「キャンバスで開く」のリンクを押してから、図が保存されるまでの流れを示す。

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

- `figures/` は、`@fukuemon/figures` で、URL のクエリの `figure` から図の名前を読み、検証する。名前とツールから URL のパスを組み立てて、`fetch` する。`figures/` は、図の名前と、SVG の文字列を返す。クエリに `figure` が無いときは、無いことを返す。
- SVG から元データを取り出して、そのツールの形式かを確認する処理は、ツールのページが持つ。「ファイルを開く」と同じ関数を使う。
- ツールのページは、`figures/` に、自分のツール（`drawio` か `excalidraw`）を渡す。図を描いたツールの型は、`@fukuemon/figures` が持つ。`figures/` と `documents/` は、互いの型を使わない。
  - `@fukuemon/figures` のツールの型の値は、`ToolKind` から `slides` を除いた値と同じ文字列である。2 つの型は互いを import しないので、ツールのページが、同じ文字列を `figures/` と `documents/` の両方に渡す。
- `figures/` は、名前が規則に合わないときは、`fetch` しない。
- URL は、`<fukuemon.dev の origin>/figures/<名前>.<ツール>.svg` である。パスは `@fukuemon/figures` が組み立て、origin は `figures/` が足す。ツールは、ページのパスで決まる。fukuemon.dev の origin は、[プレイグラウンドのプロジェクト](../../../../apps/playground/DesignDoc.md#プロジェクト) と同じ、ビルドのときの環境変数から読む。
- `fetch` は、リダイレクトを辿らない。
- 開いただけでは、IndexedDB に保存しない。最初に編集したとき、名前を変えたとき、または「保存」を押したときに、新しい図として保存する。同じリンクを開くたびに、一覧に図が増えないようにするためである。
  - ADR: [キャンバスとスライドのエディタは、ツールごとに名前を付けた複数の図とスライドを IndexedDB に保存する](../../../adr/named-documents-per-tool.md)
- 新しい図の名前は、記事の図の名前にする。レコードの `source` に、記事の図の名前を持つ。
- 保存してあった図は変えない。同じ記事の図から作った図が保存してあっても、リンクは、記事の図を開く。
- エラーのときは、保存してある図を開かない。リンクの先は、`https://fukuemon.dev/playground` である。
- 通信の失敗（`fetch` の失敗）では、[画面の文](#画面の文) の「記事の図を読めない（通信の失敗）」の文と、「もう一度読み込む」のボタンと、プレイグラウンドの一覧へのリンクを出す。ほかの失敗（名前が規則に合わない、元データが無い）には「もう一度読み込む」を置かず、一覧へのリンクを残す。

### プレイグラウンドの一覧のカード

`fukuemon.dev/playground` に「ツール」の見出しを分け、次のカードを 3 枚足す。  
見出しの下の文とカードの説明は、[画面の文](#画面の文) にある。

- 「構成図」（`/drawio/`）
- 「手描きの図」（`/excalidraw/`）
- 「スライド」（`/slides/`）

### 画面の文

図とスライドの画面に出す文は次のとおり。  
スライドの画面では、「図」を「スライド」に置き換える。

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

## Interface

### 置くファイル

- `apps/playground/drawio/`、`apps/playground/excalidraw/`: ツールのエントリーポイント。
- `apps/playground/src/features/drawio/`、`src/features/excalidraw/`、`src/shared/documents/`、`src/shared/figures/`: キャンバスのコード。
- `packages/figures/`: 図の名前の規則と、ファイルの名前と URL のパスの形。
- `apps/web/src/content/figures/<名前>.drawio.svg`、`<名前>.excalidraw.svg`: 運営者が置く、記事の図。
- `apps/web/src/features/articles/`: 記事の図を指す画像を置き換えるプラグインと、図を `/figures/` に出力する処理。
- `apps/web/public/_headers`: `/figures/*` に返す `Access-Control-Allow-Origin`。

### 読む値

- URL のクエリの `doc`: 保存した図の `id`。
- URL のクエリの `figure`: 記事の図の名前。
- IndexedDB の `playground-documents`: object store の `documents` と `contents`。
- `https://fukuemon.dev/figures/<名前>.<ツール>.svg`: 記事の図の、元データ入りの SVG。

### 動くチェック

- ツールのページのディレクトリの間の import を止めるチェックは、[context/codebase/placement.md](../../../../context/codebase/placement.md#appsplayground) にある。
- Oxlint の `no-restricted-imports`: `apps/playground/src/features/excalidraw/` のほかからの、`@excalidraw/excalidraw` の import を止める。
- Oxlint の `no-restricted-imports`: `apps/playground` の中の、`src/shared/figures/` のほかからの、`@fukuemon/figures` の import を止める。
- Oxlint の `no-restricted-imports`: `apps/playground/src/shared/` の、`documents/` と `figures/` の間の import を止める。
- `apps/web` のビルド: 図を指す画像の代替テキスト、ファイルの有無、ファイルの名前、拡張子と元データの一致を確認する。
