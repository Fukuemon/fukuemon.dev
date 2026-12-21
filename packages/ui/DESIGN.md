# fukuemon.dev のデザインシステム

この文書は、fukuemon.dev の画面とコンポーネントのコードを書く人が、書く前に読む規則である。  
値は fukuemon.dev が決め、アクセシビリティ、タイポグラフィ、配色、レイアウトの指標と参考に、デジタル庁デザインシステム（DADS）を使う。  
構成の判断は [Design Doc](DesignDoc.md) と、[components-and-catalog](adr/components-and-catalog.md)、[tokens-of-fukuemon-dev](adr/tokens-of-fukuemon-dev.md)、[code-colors-from-tokens](adr/code-colors-from-tokens.md) にある。  
[radius-shadow-and-stitch](adr/radius-shadow-and-stitch.md)、[floating-toast-and-anchored-notice](adr/floating-toast-and-anchored-notice.md)、[apps/playground の dense-text-and-targets](../../apps/playground/adr/dense-text-and-targets.md) にもある。書体の方針は [ルートの system-font-for-body](../../docs/adr/system-font-for-body.md) にある。

- 出典: [デジタル庁デザインシステム](https://design.digital.go.jp/dads/)
- ADR: [packages/ui に Base と Case の React のコンポーネントを置き、packages/ui の Storybook をカタログにする](adr/components-and-catalog.md)
- ADR: [トークンを、プリミティブトークン、セマンティックトークン、テーマ変数の 3 つの層にし、テーマ変数にないクラスを lint で止める](adr/tokens-of-fukuemon-dev.md)
- ADR: [操作の結果と一時的な注意は操作帯の下に浮く手動閉じの Toast にし、継続する知らせは該当する要素のバッジと浮く詳細にする](adr/floating-toast-and-anchored-notice.md)
- apps/playground の ADR: [コードを動かす画面だけ、文字を 12px と 13px まで小さくし、押せる領域をマウスでは 24×24 CSS px、触る端末では 44×44 CSS px にする](../../apps/playground/adr/dense-text-and-targets.md)

カタログは https://docs.fukuemon.dev/catalog/ で開ける。  
ローカルでは、リポジトリのルートで `pnpm --filter @fukuemon/ui storybook` を流し、`http://localhost:6106` を開く。

## 話題ごとの文書

デザインシステムの文書は、この文書と、次の 3 つの文書でできている。  
**画面とコンポーネントのコードを書く前に、この文書と 3 つの文書を全て読む。** この文書だけを読むと、トークンの使う場面と、コンポーネントの使い方と状態を知らないまま書くことになる。

| 文書                                             | 持つ規則                                                                           |
| ------------------------------------------------ | ---------------------------------------------------------------------------------- |
| [トークン](design/tokens.md)                     | セマンティックトークンの使う場面、テーマ、文字、レイアウト、区切り、重なり、動き   |
| [コンポーネントとパターン](design/components.md) | コンポーネントごとの使う場面、変種、状態、内容の制約、キーボードの操作と、パターン |
| [カタログ](design/catalog.md)                    | カタログのページ、題の決め方、カタログに載せてよいもの                             |

## 知りたいことごとの参照先

デザインシステムの文書には、使い方の規則だけを書き、値と振る舞いはコードを参照先にする。

| 知りたいこと                                                                                                                | 参照先                                                                                                |
| --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 色、文字、動きの時間と緩急の値                                                                                              | `src/tokens/primitive.css`                                                                            |
| セマンティックトークンの名前と、プリミティブトークンのどの値を指すか                                                        | `src/tokens/semantic.css`（ライト）と `src/tokens/semantic-dark.css`（ダーク）                        |
| JSON で持つトークン（DTCG）。`base` がプリミティブトークン、`app` がライトのセマンティックトークン、`app-dark` がダークの値 | `src/tokens/base.tokens.json`、`src/tokens/app.tokens.json`、`src/tokens/app-dark.tokens.json`        |
| JSON から作った CSS（`--base-…`、`--app-…`、`--app-dark-…`）と、ダークの割り当て                                            | `src/tokens/app.gen.css`（生成物）、`src/tokens/app-dark.css`                                         |
| 初期化とフォーカスの表示を 1 か所で持つ CSS                                                                                 | `src/base.css`（`@layer base`）                                                                       |
| 画面のコードで書くユーティリティの名前                                                                                      | `src/tokens/theme.css`                                                                                |
| 静的なファイルが読むトークンの CSS                                                                                          | `src/tokens/tokens.gen.css`（生成物）                                                                 |
| エンジンに渡すコードの色                                                                                                    | `src/tokens/code-theme.gen.json`（生成物）と、VS Code の形式のテーマを作る `src/tokens/code-theme.ts` |
| コンポーネントの props と振る舞い                                                                                           | `src/base/`、`src/case/` のコードと、カタログのコンポーネントのページの「props」と「状態」            |
| 構成の判断と、却下した案                                                                                                    | `docs/adr/`                                                                                           |

## 元にしたデザインシステムとの関係

DADS から外れる規則は、この表に並べず、外れる規則の隣に、DADS が求めることと外れる理由を書いている。

| 項目                   | DADS の扱い                                    | このプロダクト                                                                                                                                                                                                                                                                         |
| ---------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 主の色                 | 使う側に任せる                                 | くすんだ緑（`primary`）                                                                                                                                                                                                                                                                |
| 余白の段               | 使う側に任せる                                 | Tailwind のデフォルトの段（1 段 4px）。ブロックの間は 8px の倍数                                                                                                                                                                                                                       |
| 角丸と影               | コンポーネントごとに値を持つ                   | 角丸は 4px の 1 つだけを、操作できる要素と重なる面に使う。ボタン、枠のある入力欄、ボタングループのボタンには、枠線の内側にステッチ（破線）を引く。影は、ずらした影の 1 つだけを、重なる面に使う。外れる理由は [トークン](design/tokens.md)の「レイアウト、区切り、重なり、動き」にある |
| コントラスト           | 変えない（文字 4.5:1、文字でないもの 3:1）     | 確認: `pnpm run check:contrast`。ライト、OS の設定のダーク、Storybook のダークの 3 つの条件で見る                                                                                                                                                                                      |
| 状態の色相と意味の対応 | 変えない（成功は緑、エラーは赤、注意は黄か橙） | 確認: レビュー。注意だけを錆にする理由は [トークン](design/tokens.md)の「色」にある                                                                                                                                                                                                    |

### 個性として残すもの

運営者は、旧サイトの和の感じを残すと決めた（[token-values](adr/token-values.md)、[radius-shadow-and-stitch](adr/radius-shadow-and-stitch.md)、[apps/web の sumi-gate-and-garden](../../apps/web/adr/sumi-gate-and-garden.md)、[ルートの system-font-for-body](../../docs/adr/system-font-for-body.md)）。  
規則の本文は、右の列の文書にある。  
残すものと使う場所は次のとおり。

| 残すもの                           | 使う場所                                                                                                                                                                                                                                                        | 規則の場所                                                                                                  |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 生成りの地、墨の文字、温かい灰の罫 | 全ての画面                                                                                                                                                                                                                                                      | [トークン](design/tokens.md)の「色」                                                                        |
| くすんだ緑、藍、錆の差し色         | 緑は主の色と内部のリンク、藍は外部のリンクと情報、錆は目次の現在地、ヘッダーのナビの今いるページ、注意                                                                                                                                                          | [トークン](design/tokens.md)の「色」                                                                        |
| 記事の題と見出しの明朝             | 記事の題、見出し、小見出し、ダイアログの題                                                                                                                                                                                                                      | [トークン](design/tokens.md)の「文字」                                                                      |
| 罫線の版面                         | 全ての画面。区切りは罫線と余白で示す。角は操作できる要素と重なる面だけを 4px で丸め、影は重なる面だけに付ける                                                                                                                                                   | [トークン](design/tokens.md)の「レイアウト、区切り、重なり、動き」                                          |
| 版画風の挿絵                       | カタログだけ。サイトのページには置かない（[apps/web の ink-background-as-css-mask](../../apps/web/adr/ink-background-as-css-mask.md)）。トップは水墨の門の絵と立体の庭にし、庭の上端と下端に霞（`garden-mist-day`、夜は `garden-mist-night`）を敷いて字を載せる | [挿絵の Design Doc](src/art/DesignDoc.md)、`ArtBand`、`apps/web/src/features/garden-scene/GardenMist.astro` |
| 筆の線を引く動きと、墨のにじみ     | 選んだタブの下、検索の欄のフォーカス、ダイアログの上端、ヘッダーのナビ、パンくずリスト、押したボタン、画面を覆った面の中央に出す待ちの印（`PageLoading`）                                                                                                       | [Design Doc の「動き」](DesignDoc.md#動き)                                                                  |

## 画面を作るときの原則

- `COLOR-TOKEN`: 色、文字、動きは、テーマ変数のユーティリティだけで書く。色の値とプリミティブトークンの名前を、画面のコードに直に書かない。
  - 確認: 色の値とプリミティブトークンの名前は、チェック（`pnpm run check:raw-values`）で見る。文字、動きの時間と遅れの値は、レビューで見る。アニメーションと緩急の任意値は、`MOTION-TOKEN` のチェックで見る。
  - 例外: 薄墨の背景（`InkBackground.astro`）の濃さと霞の `animation`、一覧の本文の後ろの紙の色（`InkVeil.astro`）の 60% と 42% は、`<style>` に直に書く。値はこの背景だけのもので、ほかの画面では使わないためである（[apps/web の ink-background-as-css-mask](../../apps/web/adr/ink-background-as-css-mask.md)）。
  - 例外: トップの墨の絵と署名の色と長さは、`InkGate.astro` の `<style>` に直に書く。ビルドのときに作った SVG を文字列で挿入するので、SVG の中の `path` にユーティリティを付けられないためである。
- `STATE-NOT-COLOR-ONLY`: 状態を色だけで伝えない。エラーと注意には、文と印を色と一緒に出す。
  - 確認: レビューで、色を見分けられない人がエラーの場所と内容を読み取れるかを見る。
- `TEXT-MIN-SIZE`: 14px より小さい文字を使わない。本文と操作の文字は 16px にし、14px は補足だけに使う。
  - 例外: コードを動かす画面のコンポーネントは、コンソールの値と補足を 12px まで小さくしてよい。コードと操作のラベル、ファイルの木の行、入力欄の値、表のセル、メニューの項目、開閉の中身、空の状態の文、注意の枠の本文、読み込み中の文は 13px まで小さくしてよい。SQL の結果の文（影響した行の数、ページの番号、実行計画のツリーと時間）も 13px まで小さくしてよい。DevTools とコードエディタに近い密度で、多くの行を見渡すためである（[apps/playground の dense-text-and-targets](../../apps/playground/adr/dense-text-and-targets.md)）。
    - 使うトークンは、`text-compact`、`text-label-compact`、`text-body-compact`、`text-code-compact` の 4 つである。
    - apps/playground の ADR: [コードを動かす画面だけ、文字を 12px と 13px まで小さくし、押せる領域をマウスでは 24×24 CSS px、触る端末では 44×44 CSS px にする](../../apps/playground/adr/dense-text-and-targets.md)
  - 確認: `pnpm run check:utilities`。4 つのトークンをコードを動かす画面の外で使っていないかは、レビューで見る。
- `PRIMARY-ACTION-ONE`: 主のボタンは、1 つの画面かダイアログに 1 つまでにする。
  - 確認: レビューで、画面の主の操作が 1 つに決まるかを見る。
- `FOCUS-ONE`: フォーカスの表示は 1 つのユーティリティ（墨の 2px の 1 重の輪）だけを使い、コンポーネントごとに色や太さを変えない。例外の理由は DesignDoc の「フォーカスの表示」に書いた。
  - 例外: 検索の欄（`TextField` の `appearance="underline"`）の緑の罫。
  - 例外: コードを動かす画面の詰めたペインの中の行と、`FileTree` の名前の欄の、内側に引く輪（`focus-ring-inset`）。
  - 例外: ペインの全体を占めるスクロールする領域の、外側の要素の `::after` に引く内側の輪（`focus-ring-frame`）。
  - 例外: `*.module.css` のコンポーネントが `data-focus-ring="inset"` と `"frame"` で受ける、上の 2 つと同じ内側の輪。
  - 例外: CodeMirror を囲む要素の `data-focus-ring="editor"`（外側の輪）と `"editor-inset"`（ペインの包みの `::after` に引く内側の輪）。`apps/playground/src/playground.css` に置く、3 つ目の輪の置き場である。
    - ADR: [コードを動かす画面の詰めたペイン、木の行の中の名前の欄、SplitPane の仕切りで、フォーカスの輪を要素の内側に引く](adr/inset-focus-ring.md)
  - DADS は、黄色の輪と黒の枠の 2 重の表示を求める。墨の輪にする理由は、DesignDoc の「フォーカスの表示」にある。
  - 確認: `pnpm run check:utilities`。`focus-ring-inset` と `focus-ring-frame`、`data-focus-ring="inset"` と `"frame"` を詰めたペインの外で使っていないかは、レビューで見る。
- `FOCUS-VISIBLE`: フォーカスの表示を消さない。`outline: none` と `outline: 0` を書かない。
  - 確認: `pnpm run check:css-modules`。共有の `src/base.css` と `src/tokens/focus.css` と `apps/playground/src/playground.css` は `*.module.css` ではないので、チェックの対象に入らない。この 3 つの読み方はレビューで見る。
  - 同じ要素で別のセレクタが表示を戻すかどうかと、`outline: transparent` は、チェックが見ない。
- `TARGET-SIZE`: 押せる領域は 44×44 CSS px 以上にする。WCAG 2.2 の AA（2.5.8）の 24×24 より厳しい、AAA（2.5.5）の値を選んでいる。見た目を小さくするときは、見た目の外に押せる領域を広げる。
  - 例外: `Link` は対象にせず、WCAG 2.2 の AA（2.5.8）の 24×24 CSS px 以上にする。本文の中の文字のリンクを 44×44 CSS px にすると、行の高さが崩れるためである。
    - 文中に置かないリンクのうち、行の中身がリンクの文字だけの一覧のリンクは、`isLargeTarget` で 44×44 CSS px 以上にする。
  - 例外: コードを動かす画面のコンポーネントは、WCAG 2.2 の AA（2.5.8）の 24×24 CSS px 以上にする。木の行と開閉の要約（`Disclosure`）は 24px、ボタン、入力欄、タブは 28〜32px にする（[apps/playground の dense-text-and-targets](../../apps/playground/adr/dense-text-and-targets.md)）。
    - apps/playground の ADR: [コードを動かす画面だけ、文字を 12px と 13px まで小さくし、押せる領域をマウスでは 24×24 CSS px、触る端末では 44×44 CSS px にする](../../apps/playground/adr/dense-text-and-targets.md)
    - 触る端末（`pointer: coarse`）では、コードを動かす画面のコンポーネントも 44×44 CSS px 以上を押せるようにする。ボタン、アイコンボタン、タブの閉じるボタンは、見た目を 32px にし、押せる領域を見た目の外まで 44px に広げる。
  - 例外: `FileIcon` の拡張子の印の文字は約 9px にする。印は読み上げから外した図で、ファイルの名前を同じ行に 13px の文字で並べる。
  - 例外: マウスで押す端末の `SplitPane` の仕切りは、押せる幅を 8px にする。キーボードの矢印のキーで同じ操作ができる。
    - apps/playground の ADR: [コードを動かす画面だけ、文字を 12px と 13px まで小さくし、押せる領域をマウスでは 24×24 CSS px、触る端末では 44×44 CSS px にする](../../apps/playground/adr/dense-text-and-targets.md)
  - 確認: `pnpm run test:ui` の component の project で、コンポーネントごとの、名前に「44 px」を含むテストが見る。コードを動かす画面の例外のコンポーネントでは、名前に「24 px」か「28 px」、仕切りでは「8 px」を含むテストが見る。例は、`src/base/Button/Button.test.tsx` の「S のボタンは、見た目の外まで 44×44 px 以上を押せる」である。カタログのアクセシビリティの自動チェックは、押せる領域の大きさを確認しない。
- `SPACING-SCALE`: 余白は、トークンの文書の「レイアウト、区切り、重なり、動き」の表の余白の段のユーティリティだけで書く。任意値（`p-[13px]` のような書き方）を書かない。
  - 確認: `pnpm run check:utilities`
  - 入力欄と、その見出し、補足の文、誤りの文の間は、`gap-2`（8px）以上にする。フォーカスの表示（`focus-ring`）は、欄の外へ 4px 広がる。狭いと、フォーカスの表示が近くの文字に重なる。
    - 確認: レビューで、欄と近くの文字の間が、その段以上かを見る。
- `BODY-WIDTH`: 文字の列（記事の本文、シリーズの説明、トップの Profile）の幅は、テーマ変数の `--container-body`（40rem）のユーティリティの `max-w-body` で抑える。`max-w-prose` を書かない。
  - `max-w-prose` は Tailwind の `65ch` で、幅が本文の書体の「0」の幅で決まる。本文は端末に入っている書体で描くので、1 行の字数が端末ごとにずれる。
  - `max-w-prose` はテーマ変数を読まず、`65ch` に固定されている。
  - 確認: `pnpm run check:utilities`
- `LAYOUT-OVERFLOW`: レイアウトのブレークポイントの幅ごとに、ページの横方向のオーバーフローを出さない。長い文字とデータの多い状態でも出さない。
  - 確認: ページの全体の幅は、`pnpm run test:ui` の `src/screens/Playground.test.tsx` の、名前に `LAYOUT-OVERFLOW` を含むテストで見る。320px、767px、768px、1280px の幅を見る。内側の領域で切れた文字とボタンは、撮った画像をレビューで見る。
- `MOTION-TOKEN`: アニメーションと緩急は、トークンの文書の「レイアウト、区切り、重なり、動き」の表の動きのユーティリティだけで書く。任意値（`animate-[ping_1s_infinite]` のような書き方）を書かない。アニメーションの任意値はテーマ変数を通らないので、`MOTION-REDUCE` の止め方では止まらない。
  - 確認: `pnpm run check:utilities`
  - 例外: 薄墨の背景の霞の 48 秒と 64 秒の往復は、`InkBackground.astro` の `<style>` に直に書く（[apps/web の ink-background-as-css-mask](../../apps/web/adr/ink-background-as-css-mask.md)）。
  - 例外: トップのイントロの遷移とアニメーションの時間とイージングは、次の `<style>` に直に書く。対象は `InkGate.astro` と、`garden-scene` の `GardenStage.astro`、`GardenMist.astro`、`GardenNav.astro` である。値は `intro-timing.ts` の時刻に合わせたイントロだけのもので、ほかの画面では使わないためである。
- `MOTION-REDUCE`: 利用者が OS で動きを減らす設定（`prefers-reduced-motion: reduce`）にしたときは、位置、大きさ、回転を動かすアニメーションと遷移、スクロールに合わせた動きを止める。残すのは、状態の変化を伝える短い透明度の変化と、機能に欠かせない動きだけにする。今の止め方は、透明度の変化を含めて、時間で進むアニメーションと遷移を全て止める。WCAG 2.2 の AA に無い、AAA（2.3.3）の基準を選んでいる。移行の間は、同じ止め方を Tailwind の画面用の `src/tokens/theme.css` の末尾と、CSS Modules の画面用の `src/base.css` の末尾の 2 か所に置き、画面のコードに設定ごとの条件を書かない。スクロールに合わせた右端の薄い色の緩急は、`src/tokens/effects.css` が `--app-scroll-fade-ease` を `step-end` に切り替えて止める（動きを減らす設定と `data-motion="off"`）。
  - 使う側は、`html` の `data-motion` に `on` か `off` を書いて、訪問者の表示の設定を渡せる。`off` のときは OS の設定に依らず同じ止め方を当て、`on` のときは OS の設定に依らず動きを出す。属性が無いときは、OS の設定に従う。
  - 例外: 薄墨の背景の霞は、止め方を 1 か所に置き、画面のコードに設定ごとの条件を書かない規則の例外にする。霞は `html[data-motion="on"]` のセレクタの中でだけ動かす。JavaScript が動かないときに霞を止めるには、`data-motion` が付かないことを条件にする必要があるためである。表示の設定でアニメーションをオフにしたときは、テーマ変数のファイルの止め方でも止まる（[apps/web の ink-background-as-css-mask](../../apps/web/adr/ink-background-as-css-mask.md)）。
  - 例外: スクロールに合わせた動きのうち、`scroll-fade-end` だけは残す。`scroll-fade-end` は右に続きがあることを知らせる印で、途中の濃さを出さず、右端まで送ったときに一度に消える。
  - 確認: レビューで、`src/tokens/theme.css` と `src/base.css` の末尾の止め方を見る。
  - 確認: 動きを減らす設定で描画した画面を調べるテストは、`apps/web/e2e/tests/specs/` の次の 2 つ。
    - `articles/scroll-box-fade.e2e.ts`。記事 `article-elements/body-and-figure` を開くので、本文を変えるときは、spec が見る語を残す。
    - `settings/site-settings.e2e.ts`
- `PLAYGROUND-ONLY`: コードを動かす画面だけの面、角丸、高さの条件を、コードを動かす画面と、そのコンポーネントの外で使わない。対象は、`surface-ground`、`surface-pane`、`surface-pane-subtle`、`rounded-control-compact`、`short:` である。`packages/ui` の Base では、`density="compact"` か `size="XS"` のときだけ使う。例外として、コードを動かす画面だけで使う `PageLoading` は、`density` と `size` によらず、覆いの面に `surface-pane` を使う。同じく、コードを動かす画面だけで使う `Select` は、`density` によらず、欄の面に `surface-pane` を使う。
  - apps/playground の ADR: [コードを動かす画面を、幅が 48rem 未満か高さが 500px 未満のときに狭い配置にし、高さが 500px 未満ではペインを左の縦のタブで切り替える](../../apps/playground/adr/narrow-layout.md)
  - apps/playground の ADR: [コードを動かす画面のペインを、間を空けずに 1px の罫で仕切り、面の角を丸めない](../../apps/playground/adr/flush-panes.md)
  - 確認: `pnpm run check:utilities`。使ってよい置き場は、チェックのスクリプトの `PLAYGROUND_PATHS` に列挙する。Base の中で compact の分岐の外に書いていないかは、レビューで見る。

### 原則と確認の方法の対応

| ID                     | 確認の方法                                                                                                                                                                                                                                                    | チェックが見ないもの                                                                                                                                                                      |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `COLOR-TOKEN`          | `pnpm run check:raw-values`                                                                                                                                                                                                                                   | 文字、動きの時間と緩急の値                                                                                                                                                                |
| `STATE-NOT-COLOR-ONLY` | レビュー                                                                                                                                                                                                                                                      |                                                                                                                                                                                           |
| `TEXT-MIN-SIZE`        | `pnpm run check:utilities`、`pnpm run check:css-modules`                                                                                                                                                                                                      | compact の 4 つの文字のトークンを、コードを動かす画面の外で使った書き方（`check:css-modules` も `var(--…)` かどうかだけを見るため止めない）。クラスの名前を文字列の連結で組み立てた書き方 |
| `PRIMARY-ACTION-ONE`   | レビュー                                                                                                                                                                                                                                                      |                                                                                                                                                                                           |
| `FOCUS-ONE`            | `pnpm run check:utilities`、`pnpm run check:css-modules`                                                                                                                                                                                                      | フォーカスの変種に ring、outline、border、shadow を直に書いた書き方。クラスの名前を文字列の連結で組み立てた書き方                                                                         |
| `FOCUS-VISIBLE`        | `pnpm run check:css-modules`                                                                                                                                                                                                                                  | 同じ要素で別のセレクタが表示を戻すかどうか。`outline: transparent`                                                                                                                        |
| `TARGET-SIZE`          | `pnpm run test:ui`（名前に「44 px」、例外は「24 px」か「28 px」、仕切りは「8 px」を含むテスト。触る端末の大きさは、`*.coarse.test.tsx` をタッチのエミュレーションで流し、要素の中心から上下左右に 21px の点を押して、見た目の外に広げた押せる領域も確認する） | `Link` の 24×24 CSS px と、画面のコードで組んだ押せる要素                                                                                                                                 |
| `SPACING-SCALE`        | `pnpm run check:utilities`、`pnpm run check:css-modules`                                                                                                                                                                                                      | 任意値でない段の選び方。入力欄と近くの文字の間の段                                                                                                                                        |
| `BODY-WIDTH`           | `pnpm run check:utilities`                                                                                                                                                                                                                                    | `max-w-body` でない段（`max-w-xl` など）と `ch` の任意値（`max-w-[65ch]`）で抑えた文字の列。スタイルに直に書いた `max-width`。クラスの名前を文字列の連結で組み立てた書き方                |
| `LAYOUT-OVERFLOW`      | `pnpm run test:ui`（名前に `LAYOUT-OVERFLOW` を含むテスト）                                                                                                                                                                                                   | 内側の領域で切れた文字とボタン。見た目の崩れ。コードを動かす画面のほかの画面（記事の画面）。ダークのテーマ                                                                                |
| `MOTION-TOKEN`         | `pnpm run check:utilities`、`pnpm run check:css-modules`                                                                                                                                                                                                      | 時間と遅れの任意値。任意のプロパティ（`[animation:...]`）と、スタイルに直に書いた `animation`。クラスの名前を文字列の連結で組み立てた書き方                                               |
| `MOTION-REDUCE`        | レビュー                                                                                                                                                                                                                                                      |                                                                                                                                                                                           |
| `PLAYGROUND-ONLY`      | `pnpm run check:utilities`                                                                                                                                                                                                                                    | Base の中の、compact の分岐の外での使用。`*.module.css`（`check:css-modules` では検査しない）。クラスの名前を文字列の連結で組み立てた書き方                                               |

## 画面を作るときの手順

### 順

1. 参照先の表、トークンの文書、コンポーネントの文書、カタログから、使うパターン、コンポーネント、トークンを探す。合うものがなければ、画面のコードで作らず、デザインシステムに足すかを尋ねる。
2. テーマ変数のユーティリティと、このデザインシステムのコンポーネントだけで書く。
3. 使ったコンポーネントの状態のうち、画面で起きるものを作る。
4. 下の「流すコマンド」を、表の順に流す。
5. 描画した画面を、トークンの文書のブレークポイントの幅ごとと、テーマごとに撮り、横方向のオーバーフローを確認する。撮った画像はレビューで見る。
6. チェックが通らなければ直し、手順 4 から再実行する。チェックの出力を見て自分で直すのは、2 回までにする。<!-- 回数を変えるときは、ここの数を直す -->
   - 2 回直しても通らないか、違反の数が減らないときは、直すのをやめて止まる。最後に全てのチェックが通ったコミットに、通らない変更を混ぜない。通らない変更は、コミットせずに差分として報告に添える。
   - 全てのチェックが通ったコミットが無いときは、作業を始めたときのコミットを代わりにし、そのときに既に通らなかった原則の ID を報告に書く。
7. 下の「報告の形」で報告する。止まったときは、最後に通ったコミットの SHA と、通らないまま残った原則の ID を書く。

### 流すコマンド

| コマンド                     | 見るもの                                                                                                                       | 原則の ID                                                                                      |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `pnpm run check:tokens`      | 3 つの生成物が、トークンと合っているか                                                                                         |                                                                                                |
| `pnpm run check:css-modules` | `*.module.css` の、原則に反する書き方。原則の ID がこの文書にあるか                                                            | `SPACING-SCALE`、`TEXT-MIN-SIZE`、`MOTION-TOKEN`、`FOCUS-ONE`、`FOCUS-VISIBLE`                 |
| `pnpm run check:contrast`    | セマンティックトークンの組のコントラスト比                                                                                     |                                                                                                |
| `pnpm run check:raw-values`  | 画面のコードの色の値とプリミティブトークンの名前                                                                               | `COLOR-TOKEN`                                                                                  |
| `pnpm run check:utilities`   | 画面のコードの、原則に反するユーティリティ。規則の ID がこの文書にあるか                                                       | `TEXT-MIN-SIZE`、`FOCUS-ONE`、`SPACING-SCALE`、`MOTION-TOKEN`、`BODY-WIDTH`、`PLAYGROUND-ONLY` |
| `pnpm run lint`              | テーマ変数にないクラスと、任意の値のクラス                                                                                     | `COLOR-TOKEN`                                                                                  |
| `pnpm run test:ui`           | コンポーネントの状態、押せる領域の大きさ、コードを動かす画面の幅ごとのページの横方向のオーバーフロー、story のアクセシビリティ | `TARGET-SIZE`、`LAYOUT-OVERFLOW`                                                               |

### 受け入れ条件

- [ ] 「流すコマンド」が全て終了コード 0 で終わった
- [ ] 「確認の方法」がレビューの原則を、描画した画面で見た
- [ ] 幅とテーマごとに撮った画像を、レビューで見た
- [ ] 使ったコンポーネントの状態が、コンポーネントの文書のそのコンポーネントのセクションと合っている
- [ ] 報告に、5 つの状態のどれでもない原則がない
- [ ] 報告に、対象のコミット、コミットしていない変更の有無、デザインシステムの文書のバージョンがある

### 報告の形

| 状態           | 意味                                                                                 |
| -------------- | ------------------------------------------------------------------------------------ |
| 通った         | チェックが流れ、基準を満たした                                                       |
| 通らない       | 違反の証拠がある。場所と、出たチェックの出力を添える                                 |
| レビューで見る | 描画した画面かコードはあるが、判断はレビューの人がする                               |
| 見ていない     | 確認の規則、チェック、証拠のどれかが無い。前のコマンドの失敗で流していないものも含む |
| 対象外         | 作業の範囲から外れる。理由を添える                                                   |

| 項目                               | 書くこと                                                                                                                                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 対象のコミット                     | チェックを流したときの `git rev-parse HEAD` の SHA                                                                                                                                         |
| コミットしていない変更             | なし、またはあり。ありのときは、変えたファイルの一覧（`git status --short` の出力）                                                                                                        |
| デザインシステムの文書のバージョン | この文書と 3 つの文書のどれかを最後に変えたコミットの SHA（`git log -1 --format=%H -- packages/ui/DESIGN.md packages/ui/design/`）。どれかにコミットしていない変更があれば、そのことも書く |

## アクセシビリティ

| 項目                         | 基準                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | 確認の方法                                                                                                                       |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 文字のコントラスト           | 4.5:1 以上                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `pnpm run check:contrast`                                                                                                        |
| 文字でないもののコントラスト | 入力欄と押せる枠の境界、フォーカスの表示が 3:1 以上                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `pnpm run check:contrast`（`border-field`、フォーカスの表示の組）                                                                |
| フォーカスの見え方           | 全ての操作できる要素で、フォーカスの表示を出す                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `pnpm run check:utilities`（`FOCUS-ONE`）と、レビュー                                                                            |
| ターゲットの大きさ           | 44×44 CSS px 以上。AA の 2.5.8 の 24×24 より厳しい、このプロダクトの選択（AAA の 2.5.5）。コードを動かす画面は例外で、マウスで押す端末は 24×24 以上（[apps/playground の dense-text-and-targets](../../apps/playground/adr/dense-text-and-targets.md)）、`SplitPane` の仕切りは幅 8px（[apps/playground の dense-text-and-targets](../../apps/playground/adr/dense-text-and-targets.md)）、触る端末は 44×44 以上（[apps/playground の dense-text-and-targets](../../apps/playground/adr/dense-text-and-targets.md)） | `pnpm run test:ui`（`TARGET-SIZE`）                                                                                              |
| キーボードの操作             | コンポーネントの文書のとおりに動く                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `pnpm run test:ui` のコンポーネントのテスト                                                                                      |
| 入力の誤りの伝え方           | 欄ごとの誤りの文は `aria-describedby` で欄に結び付け、`role="alert"` を付けない。送った後は最初の誤りの欄へフォーカスを移す。送れなかったときの文だけを `role="alert"` で読み上げる                                                                                                                                                                                                                                                                                                                                  | `pnpm run test:ui` の `TextField` のテスト（欄ごとの誤りの文）。送った後のフォーカスの移り方と、送れなかったときの文は、レビュー |
| 動きを減らす設定             | 設定が `reduce` のとき、位置、大きさ、回転を動かすアニメーションと遷移、スクロールに合わせた動きを止める。このプロダクトの選択（AAA の 2.3.3）                                                                                                                                                                                                                                                                                                                                                                       | レビュー（`MOTION-REDUCE`）                                                                                                      |
| ハイコントラスト             | `forced-colors: active` で、状態を枠と塗りの違いで見分けられる。背景の色と `ring` だけで状態を表さない                                                                                                                                                                                                                                                                                                                                                                                                               | `pnpm run test:ui`（`*.forced-colors.test.tsx`）と、レビュー                                                                     |

## ハイコントラスト

Windows のハイコントラスト（`forced-colors: active`）では、ブラウザが背景の色と影（`ring` を含む）を消し、色をシステムの色に置き換える。
背景の色と `ring` だけで境界と状態を表す要素は、見分けられなくなる。

直し方は、`src/tokens/theme.css` の `forced-*` のユーティリティを、その要素に足すことである。
通常の表示には何も変わらない。

ユーティリティの一覧と使い方は [design/tokens.md](design/tokens.md#ハイコントラスト) にある。
システムの色（`CanvasText`、`GrayText`、`SelectedItem` など）は、ブラウザが決める値で、テーマごとに変わらない。そのため、プリミティブトークンを通さず、`theme.css` の `forced-*` に直に書く。

- フォーカスの輪は `outline` なので、ハイコントラストでも残る。`focus-ring` のユーティリティだけで書く。
- 状態を背景の色か `ring` だけで表すコンポーネントを足すときは、`forced-*` を足す。
- 状態の違いは、各コンポーネントの `*.forced-colors.test.tsx` が、Chromium を `forced-colors: active` にして確認する。見た目は、Chromium の DevTools の Rendering で `forced-colors: active` を再現して、カタログの story を開いて見る。

## 決まっていない選択

- カタログのアクセシビリティの自動チェックを、テーマごとに動かすか: 今はデフォルトのテーマ（OS の設定。テストのブラウザではライト）だけで動く。案は、`pnpm run test:ui` の storybook の project を、ライトとダークの 2 つの条件で流すこと。ダークの組み合わせは `pnpm run check:contrast` が見ているが、描画した story の違反は見ていないためである。
- `LAYOUT-OVERFLOW` のテストを、記事の画面とダークのテーマに広げるか: 今は、コードを動かす画面をライトで見るだけである。案は、記事の画面の story にも同じ幅のテストを足すこと。
- 動きを減らす設定で、状態の変化を伝える短い透明度の変化を残すか: `MOTION-REDUCE` は残してよいとしているが、今の止め方は透明度の変化も止める。案は、今のまま全てを止めること。残したい動きが出たときに、止め方の例外として足す。
