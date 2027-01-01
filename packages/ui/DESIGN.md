# fukuemon.dev のデザインシステム

この文書は、fukuemon.dev の画面とコンポーネントのコードを書く人が、書く前に読む規則である。  
値は fukuemon.dev が決め、アクセシビリティ、タイポグラフィ、配色、レイアウトの指標と参考に、デジタル庁デザインシステム（DADS）を使う。  
構成の判断は [Design Doc](DesignDoc.md) と、[components-and-catalog](adr/components-and-catalog.md)、[tokens-of-fukuemon-dev](adr/tokens-of-fukuemon-dev.md)、[code-colors-from-tokens](adr/code-colors-from-tokens.md) にある。  
[radius-shadow-and-stitch](adr/radius-shadow-and-stitch.md)、[floating-toast-and-anchored-notice](adr/floating-toast-and-anchored-notice.md)、[apps/playground の dense-text-and-targets](../../apps/playground/adr/dense-text-and-targets.md) にもある。書体の方針は [ルートの system-font-for-body](../../docs/adr/system-font-for-body.md) にある。

- 出典: [デジタル庁デザインシステム](https://design.digital.go.jp/dads/)
- ADR: [components-and-catalog](adr/components-and-catalog.md)
- ADR: [tokens-of-fukuemon-dev](adr/tokens-of-fukuemon-dev.md)
- ADR: [floating-toast-and-anchored-notice](adr/floating-toast-and-anchored-notice.md)
- apps/playground の ADR: [dense-text-and-targets](../../apps/playground/adr/dense-text-and-targets.md)

カタログは https://docs.fukuemon.dev/catalog/ で開ける。  
ローカルでは、リポジトリのルートで `pnpm --filter @fukuemon/ui storybook` を流し、`http://localhost:6106` を開く。

## 話題ごとの文書

デザインシステムの文書は、この文書と、次の 3 つの文書でできている。  
**画面とコンポーネントのコードを書く前に、この文書と 3 つの文書を全て読む。** この文書だけを読むと、トークンの使う場面と、コンポーネントの使い方と状態を知らないまま書くことになる。

| 文書                                             | 対象                                                                               |
| ------------------------------------------------ | ---------------------------------------------------------------------------------- |
| [トークン](design/tokens.md)                     | セマンティックトークンの使う場面、テーマ、文字、レイアウト、区切り、重なり、動き   |
| [コンポーネントとパターン](design/components.md) | コンポーネントごとの使う場面、変種、状態、内容の制約、キーボードの操作と、パターン |
| [カタログ](design/catalog.md)                    | カタログのページ、題の決め方、カタログに載せてよいもの                             |

## 関連ドキュメント

デザインシステムの文書には、使い方の規則だけを書き、値と振る舞いはコードを参照先にする。

| 知りたいこと                                                                                                      | 参照先                                                                                                |
| ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 色、文字、動きの時間と緩急の値                                                                                    | `src/tokens/base.tokens.json`                                                                         |
| セマンティックトークンの名前と、プリミティブトークンのどの値を指すか                                              | `src/tokens/app.tokens.json`（ライト）と `src/tokens/app-dark.tokens.json`（ダーク）                  |
| JSON から作った CSS（`--base-…`、`--app-…`、`--app-dark-…`）と、ダークの割り当て。静的なファイルもこの 2 つを読む | `src/tokens/app.gen.css`（生成物）、`src/tokens/app-dark.css`                                         |
| 初期化、画面に出さず読み上げにだけ渡す規則（`[data-sr-only]`）、フォーカスの表示を 1 か所で持つ CSS               | `src/base.css`（`@layer base`）                                                                       |
| エンジンに渡すコードの色                                                                                          | `src/tokens/code-theme.gen.json`（生成物）と、VS Code の形式のテーマを作る `src/tokens/code-theme.ts` |
| コンポーネントの props と振る舞い                                                                                 | `src/base/`、`src/case/` のコードと、カタログのコンポーネントのページの「props」と「状態」            |
| 構成の判断と、却下した案                                                                                          | `adr/`                                                                                                |

## 元にしたデザインシステムとの関係

DADS から外れる規則は、この表に並べず、外れる規則の隣に、DADS が求めることと外れる理由を書いている。

| 項目                   | DADS の扱い                                    | このプロダクト                                                                                                                                                                                                                                                                                 |
| ---------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 主の色                 | 使う側に任せる                                 | 深い緑（`primary`）                                                                                                                                                                                                                                                                            |
| 余白の段               | 使う側に任せる                                 | `--app-space-…` の段。ブロックの間は 8px の倍数                                                                                                                                                                                                                                                |
| 角丸と影               | コンポーネントごとに値を持つ                   | 操作できる要素と通常の重なる面の角は 4px で丸め、ボタンと入力欄とボタングループにステッチを引く。通常の重なる面にはずらした影を付け、例外として浮く操作の面と引き上がる面には透過ガラスと専用の角丸・影を使う。理由は [トークン](design/tokens.md)の「レイアウト、区切り、重なり、動き」にある |
| コントラスト           | 変えない（文字 4.5:1、文字でないもの 3:1）     | 確認: `pnpm run check:contrast`。ライト、OS の設定のダーク、Storybook のダークの 3 つの条件で見る                                                                                                                                                                                              |
| 状態の色相と意味の対応 | 変えない（成功は緑、エラーは赤、注意は黄か橙） | 確認: レビュー。注意だけを錆にする理由は [トークン](design/tokens.md)の「色」にある                                                                                                                                                                                                            |

### 個性として残すもの

運営者は、旧サイトの和の感じを残すと決めた（[token-values](adr/token-values.md)、[radius-shadow-and-stitch](adr/radius-shadow-and-stitch.md)、[apps/web の sumi-gate-and-garden](../../apps/web/adr/sumi-gate-and-garden.md)、[ルートの system-font-for-body](../../docs/adr/system-font-for-body.md)）。  
規則の本文は、右の列の文書にある。  
残すものと使う場所は次のとおり。

| 残すもの                       | 使う場所                                                                                                                                                                                                                                   | 規則の場所                                                         |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| 和紙の地、墨の文字、罫         | 全ての画面                                                                                                                                                                                                                                 | [トークン](design/tokens.md)の「色」                               |
| 深い緑、藍、錆の差し色         | 緑は主の色と内部のリンク、藍は外部のリンクと情報、錆は `TableOfContents` の読んでいる見出しと注意。サイトに目次は無い                                                                                                                      | [トークン](design/tokens.md)の「色」                               |
| 記事の題と見出しの明朝         | 記事の題、見出し、小見出し、ダイアログの題、トップの名前とセクションの見出し、プレイグラウンドの教材の名前                                                                                                                                 | [トークン](design/tokens.md)の「文字」                             |
| 罫線の版面                     | 全ての画面。区切りは罫線と余白で示す。操作できる要素と通常の重なる面は 4px で丸めてずらした影を付け、例外として浮く操作の面と引き上がる面は透過ガラスと専用の角丸・影にする                                                                | [トークン](design/tokens.md)の「レイアウト、区切り、重なり、動き」 |
| 版画風の挿絵                   | カタログだけ。サイトのページには置かない（[apps/web の ink-background-as-css-mask](../../apps/web/adr/ink-background-as-css-mask.md)）。トップは水墨の門の絵と立体の庭にする                                                               | [挿絵の Design Doc](src/art/DesignDoc.md)、`ArtBand`               |
| 筆の線を引く動きと、墨のにじみ | 選んだタブの下（幅 48rem 未満の狭い配置のファイルのタブは筆の形にしない）、`SearchBox` の欄のフォーカス、ダイアログの上端、パンくずリスト、押したボタン、画面を覆った面の中央に出す待ちの印（`PageLoading`）。サイトにまだ検索の画面は無い | [Design Doc の「動き」](DesignDoc.md#動き)                         |

## 画面を作るときの原則

- `COLOR-TOKEN`: 色、文字、動きは、`var(--app-…)` のセマンティックトークンだけで書く。色の値とプリミティブトークンの名前を、画面のコードに直に書かない。
  - 確認: 色の値とプリミティブトークンの名前は、チェック（`pnpm run check:raw-values`）で見る。文字、動きの時間と遅れの値は、レビューで見る。アニメーションと緩急の値は、`MOTION-TOKEN` のチェックで見る。
  - 例外: 薄墨の背景（`InkBackground.astro`）の濃さと霞の `animation`、一覧の本文の後ろの紙の色（`InkVeil.astro`）の 60% と 42% は、`<style>` に直に書く。値はこの背景だけのもので、ほかの画面では使わないためである（[apps/web の ink-background-as-css-mask](../../apps/web/adr/ink-background-as-css-mask.md)）。
  - 例外: トップの墨の絵と署名の色と長さは、`InkGate.astro` の `<style>` に直に書く。ビルドのときに作った SVG を文字列で挿入するので、SVG の中の `path` にクラスを付けられないためである。
- `STATE-NOT-COLOR-ONLY`: 状態を色だけで伝えない。エラーと注意には、文と印を色と一緒に出す。
  - 確認: レビューで、色を見分けられない人がエラーの場所と内容を読み取れるかを見る。
- `TEXT-MIN-SIZE`: 14px より小さい文字を使わない。本文と操作の文字は 16px にし、14px は補足だけに使う。
  - 例外: 実装済みのコードを動かす画面と、未実装の図（draw.io、Excalidraw）およびスライドのエディタのコンポーネントは、コンソールの値と補足を 12px まで小さくしてよい。コードと操作のラベル、ファイルツリーの行、入力欄の値、表のセル、メニューの項目、開閉の中身、空の状態の文、知らせの本文、読み込み中の文は 13px まで小さくしてよい。SQL の結果の文（影響した行の数、ページの番号、実行計画のツリーと時間）も 13px まで小さくしてよい。公開するスライドと記事に埋め込んだスライドは対象に含めない。DevTools とコードエディタに近い密度で、多くの行を見渡すためである（[apps/playground の dense-text-and-targets](../../apps/playground/adr/dense-text-and-targets.md)）。
    - 使うトークンは、`text-compact`、`text-label-compact`、`text-body-compact`、`text-code-compact` の 4 つである。
    - apps/playground の ADR: [dense-text-and-targets](../../apps/playground/adr/dense-text-and-targets.md)
  - 例外: 一覧の行（`LinkRow`）の技術の名前は、`--app-text-compact-*`（12px）を使う。
  - 例外: 実装済みのコードを動かす画面と、未実装の図とスライドのエディタの通知は 14px にする。
    - トークンには `--app-text-notice-*` を使う。
  - 確認: `pnpm run check:css-modules`。4 つのトークンを実装済みのコードを動かす画面、未実装の図とスライドのエディタ、`LinkRow` の技術の名前の外で使っていないかは、レビューで見る。
- `PRIMARY-ACTION-ONE`: 主のボタンは、1 つの画面かダイアログに 1 つまでにする。
  - 例外: 記事の本文の「エディタで開く」は、面を開く前だけ全てのボタンを `primary` の塗りにする。
    - 次に押すボタンを見た目で示すため、1 つの記事に教材が複数あると、面を閉じている間は主のボタンが複数並ぶ。
    - 面を開いている間は、全ての「エディタで開く」を `secondary` の見た目にする。
    - 印刷では、面の開閉によらず `secondary` の見た目にする。  
      背景を印刷しないと `primary` の塗りが出ず、白い文字が読めないため。
  - 確認: レビューで、画面の主の操作が 1 つに決まるかを見る。
- `FOCUS-ONE`: フォーカスの表示は 1 つの仕組み（要素の `data-focus-ring` が受ける、墨の 2px の 1 重の輪）だけを使い、コンポーネントごとに色や太さを変えない。例外の理由は DesignDoc の「フォーカスの表示」に書いた。
  - 例外: 検索の欄（`TextField` の `appearance="underline"`）の緑の罫。
  - 例外: コードを動かす画面の詰めたペインの中の行と、`FileTree` の名前の欄の、内側に引く輪（`data-focus-ring="inset"`）。
  - 例外: ペインの全体を占めるスクロールする領域の、外側の要素の `::after` に引く内側の輪（`data-focus-ring="frame"`）。
  - ADR: [inset-focus-ring](adr/inset-focus-ring.md)
  - 例外: CodeMirror を囲む要素の `data-focus-ring="editor"`（外側の輪）と `"editor-inset"`（ペインの包みの `::after` に引く内側の輪）。`apps/playground/src/playground.css` に置く、3 つ目の輪の置き場である。上の ADR は、`inset` と `frame` に加えて、`editor-inset` の内側の輪も対象にする。
  - DADS は、黄色の輪と黒の枠の 2 重の表示を求める。墨の輪にする理由は、DesignDoc の「フォーカスの表示」にある。
  - 確認: `pnpm run check:css-modules`。`data-focus-ring` の `inset`、`frame`、`editor`、`editor-inset` を、詰めたペインと CodeMirror を囲む要素の外で使っていないかは、レビューで見る。
- `FOCUS-VISIBLE`: フォーカスの表示を消さない。`outline: none` と `outline: 0` を書かない。
  - 確認: `pnpm run check:css-modules`。共有の `src/base.css` と `src/tokens/focus.css` と `apps/playground/src/playground.css` は `*.module.css` ではないので、チェックの対象に入らない。この 3 つの読み方はレビューで見る。
  - 同じ要素で別のセレクタが表示を戻すかどうかと、`outline: transparent` は、チェックが見ない。
- `TARGET-SIZE`: 押せる領域は 44×44 CSS px 以上にする。WCAG 2.2 の AA（2.5.8）の 24×24 より厳しい、AAA（2.5.5）の値を選んでいる。見た目を小さくするときは、見た目の外に押せる領域を広げる。
  - 例外: `Link` は対象にせず、WCAG 2.2 の AA（2.5.8）の 24×24 CSS px 以上にする。本文の中の文字のリンクを 44×44 CSS px にすると、行の高さが崩れるためである。
    - 文中に置かないリンクのうち、行の中身がリンクの文字だけの一覧のリンクは、`isLargeTarget` で 44×44 CSS px 以上にする。
  - 例外: 実装済みのコードを動かす画面と、未実装の図とスライドのエディタのコンポーネントは、WCAG 2.2 の AA（2.5.8）の 24×24 CSS px 以上にする。コンソールの値の木の行と開閉の要約（`Disclosure`）は 24px、ファイルツリー（`appearance="outline"` の `body-compact`）は 26px にする。ボタン、入力欄、タブは 28〜32px にする（[apps/playground の dense-text-and-targets](../../apps/playground/adr/dense-text-and-targets.md)）。公開するスライドと記事に埋め込んだスライドは対象に含めない。
    - apps/playground の ADR: [dense-text-and-targets](../../apps/playground/adr/dense-text-and-targets.md)
    - 触る端末（`pointer: coarse`）では、実装済みのコードを動かす画面と未実装の図とスライドのエディタのコンポーネントも 44×44 CSS px 以上を押せるようにする。ボタン、アイコンボタン、タブの閉じるボタンは、見た目を 32px にし、押せる領域を見た目の外まで 44px に広げる。
  - 例外: `FileIcon` の拡張子の印の文字は約 9px にする。印は読み上げから外した図で、ファイルの名前を同じ行に 13px の文字で並べる。
  - 例外: マウスで押す端末の `SplitPane` の仕切りは、押せる幅を 8px にする。キーボードの矢印のキーで同じ操作ができる。
    - apps/playground の ADR: [dense-text-and-targets](../../apps/playground/adr/dense-text-and-targets.md)
  - 確認: `pnpm run test:ui` の component の project で、コンポーネントごとの、名前に「44 px」を含むテストが見る。コードを動かす画面の例外のコンポーネントでは、名前に「24 px」、「26 px」、または「28 px」、仕切りでは「8 px」を含むテストが見る。例は、`src/base/Button/Button.test.tsx` の「S のボタンは、見た目の外まで 44×44 px 以上を押せる」である。カタログのアクセシビリティの自動チェックは、押せる領域の大きさを確認しない。
- `SPACING-SCALE`: 余白は、トークンの文書の「レイアウト、区切り、重なり、動き」の表の余白の段（`--app-space-…`）だけで書く。段にない値を書かない。
  - 確認: `pnpm run check:css-modules`
  - 入力欄と、その見出し、補足の文、誤りの文の間は、`--app-space-sm`（8px）以上にする。フォーカスの表示は、欄の外へ 4px 広がる。狭いと、フォーカスの表示が近くの文字に重なる。
    - 確認: レビューで、欄と近くの文字の間が、その段以上かを見る。
- `BODY-WIDTH`: 文字の列（記事の本文、シリーズの説明、トップの Profile）の幅は、`max-inline-size: 40rem` で抑える。`ch` の単位で抑えない。
  - `65ch` のような幅は、本文の書体の「0」の幅で決まる。本文は端末に入っている書体で描くので、1 行の字数が端末ごとにずれる。
  - 確認: レビューで、文字の列の幅が `rem` で抑えられているかを見る。
- `LAYOUT-OVERFLOW`: レイアウトのブレークポイントの幅ごとに、ページの横方向のオーバーフローを出さない。長い文字とデータの多い状態でも出さない。
  - 確認: ページの全体の幅は、`pnpm run test:ui` の `src/screens/Playground.test.tsx` の、名前に `LAYOUT-OVERFLOW` を含むテストで見る。320px、767px、768px、1280px の幅を見る。内側の領域で切れた文字とボタンは、撮った画像をレビューで見る。
- `MOTION-TOKEN`: アニメーションと緩急は、トークンの文書の「レイアウト、区切り、重なり、動き」の表の動きの変数（`--app-motion-…`）だけで書く。`*.module.css` に `@keyframes` と `animation` を直に書かない。トークンを通らない値は、`MOTION-REDUCE` の止め方では止まらない。
  - 確認: `pnpm run check:css-modules`
  - 例外: 薄墨の背景の霞の 48 秒と 64 秒の往復は、`InkBackground.astro` の `<style>` に直に書く（[apps/web の ink-background-as-css-mask](../../apps/web/adr/ink-background-as-css-mask.md)）。
  - 例外: トップのイントロの遷移とアニメーションの時間とイージングは、直に書く。値は `intro-timing.ts` の時刻に合わせたイントロだけのもので、ほかの画面では使わないためである。
    - `InkGate.astro` は `<style>` に直に書く。
    - 庭の値は `apps/web/src/features/garden-scene/garden-shared.css` に置く。`--garden-animation-appear` と `--garden-transition-canvas` を定義する。
    - 使う側は `garden-scene` の `GardenStage.module.css`、`overlay/GardenNav.module.css` である。
- `MOTION-REDUCE`: 利用者が OS で動きを減らす設定（`prefers-reduced-motion: reduce`）にしたときは、位置、大きさ、回転を動かすアニメーションと遷移、スクロールに合わせた動きを止める。残すのは、状態の変化を伝える短い透明度の変化と、機能に欠かせない動きだけにする。今の止め方は、透明度の変化を含めて、時間で進むアニメーションと遷移を全て止める。WCAG 2.2 の AA に無い、AAA（2.3.3）の基準を選んでいる。止め方は `src/base.css` の末尾の 1 か所に置き、画面のコードに設定ごとの条件を書かない。スクロールに合わせた右端の薄い色の緩急は、`src/tokens/effects.css` が `--app-scroll-fade-ease` を `step-end` に切り替えて止める（動きを減らす設定と `data-motion="off"`）。
  - 使う側は、`html` の `data-motion` に `on` か `off` を書いて、訪問者の表示の設定を渡せる。`off` のときは OS の設定に依らず同じ止め方を当て、`on` のときは OS の設定に依らず動きを出す。属性が無いときは、OS の設定に従う。
  - 例外: 薄墨の背景の霞は、止め方を 1 か所に置き、画面のコードに設定ごとの条件を書かない規則の例外にする。霞は `html[data-motion="on"]` のセレクタの中でだけ動かす。JavaScript が動かないときに霞を止めるには、`data-motion` が付かないことを条件にする必要があるためである。表示の設定でアニメーションをオフにしたときは、`src/base.css` の止め方でも止まる（[apps/web の ink-background-as-css-mask](../../apps/web/adr/ink-background-as-css-mask.md)）。
  - 例外: スクロールに合わせた動きのうち、`scroll-fade-end` だけは残す。`scroll-fade-end` は右に続きがあることを知らせる印で、途中の濃さを出さず、右端まで送ったときに一度に消える。
  - 確認: レビューで、`src/base.css` の末尾の止め方を見る。
  - 確認: 動きを減らす設定で描画した画面を調べるテスト（`apps/web/e2e/tests/specs/`）は次のとおり。
    - `articles/article-gestures.e2e.ts`
    - `articles/scroll-box-fade.e2e.ts`。記事 `article-elements/body-and-figure` を開くので、本文を変えるときは、spec が見る語を残す。
    - `garden/garden-background.e2e.ts`
    - `garden/garden-intro.e2e.ts`
    - `settings/site-settings.e2e.ts`
    - `site-header/site-menu.e2e.ts`
    - `site/compact-bar.e2e.ts`
- `PLAYGROUND-ONLY`: 実装済みのコードを動かす画面と、未実装の図とスライドのエディタだけの面、角丸、高さの条件を、それらの画面とそのコンポーネントの外で使わない。公開するスライドと記事に埋め込んだスライドは対象に含めない。対象は、`surface-ground`、`surface-pane`、`surface-pane-side`、`surface-pane-subtle`、`--app-radius-control-compact` である。高さが 500px 未満の `@media` も対象にする。`packages/ui` の Base では、`density="compact"` か `size="XS"` のときだけ使う。例外として、コードを動かす画面だけで使う `PageLoading` は、`density` と `size` によらず、覆いの面に `surface-pane` を使う。同じく、コードを動かす画面だけで使う `Select` は、`density` によらず、欄の面に `surface-pane` を使う。  
  `SplitPane` の `boundary="surface"` も、コードを動かす画面だけで使い、`density` と `size` によらず、`secondary` に `surface-pane`、触る端末の仕切りに `surface-pane-subtle` を使う。
  - apps/playground の ADR: [narrow-layout](../../apps/playground/adr/narrow-layout.md)
  - apps/playground の ADR: [flush-panes](../../apps/playground/adr/flush-panes.md)
  - 確認: レビューで、実装済みのコードを動かす画面と未実装の図とスライドのエディタ、およびそのコンポーネントの外で使っていないか、Base の中で compact の分岐の外に書いていないかを見る。

### 原則と確認の方法の対応

| ID                     | 確認の方法                                                                                                                                                                                                                                                                     | チェックが見ないもの                                                                                                                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `COLOR-TOKEN`          | `pnpm run check:raw-values`                                                                                                                                                                                                                                                    | 文字、動きの時間と緩急の値                                                                                                                                                                                    |
| `STATE-NOT-COLOR-ONLY` | レビュー                                                                                                                                                                                                                                                                       |                                                                                                                                                                                                               |
| `TEXT-MIN-SIZE`        | `pnpm run check:css-modules`                                                                                                                                                                                                                                                   | compact の 4 つの文字のトークンを、実装済みのコードを動かす画面、未実装の図とスライドのエディタ、`LinkRow` の技術の名前の外で使った書き方（`check:css-modules` も `var(--…)` かどうかだけを見るため止めない） |
| `PRIMARY-ACTION-ONE`   | レビュー                                                                                                                                                                                                                                                                       |                                                                                                                                                                                                               |
| `FOCUS-ONE`            | `pnpm run check:css-modules`                                                                                                                                                                                                                                                   | フォーカスの変種に ring、outline、border、shadow を直に書いた書き方                                                                                                                                           |
| `FOCUS-VISIBLE`        | `pnpm run check:css-modules`                                                                                                                                                                                                                                                   | 同じ要素で別のセレクタが表示を戻すかどうか。`outline: transparent`                                                                                                                                            |
| `TARGET-SIZE`          | `pnpm run test:ui`（名前に「44 px」、例外は「24 px」、「26 px」、または「28 px」、仕切りは「8 px」を含むテスト。触る端末の大きさは、`*.coarse.test.tsx` をタッチのエミュレーションで流し、要素の中心から上下左右に 21px の点を押して、見た目の外に広げた押せる領域も確認する） | `Link` の 24×24 CSS px と、画面のコードで組んだ押せる要素                                                                                                                                                     |
| `SPACING-SCALE`        | `pnpm run check:css-modules`                                                                                                                                                                                                                                                   | 任意値でない段の選び方。入力欄と近くの文字の間の段                                                                                                                                                            |
| `BODY-WIDTH`           | レビュー                                                                                                                                                                                                                                                                       | 段（`rem` 以外の単位）で抑えた文字の列。スタイルに直に書いた `max-inline-size`                                                                                                                                |
| `LAYOUT-OVERFLOW`      | `pnpm run test:ui`（名前に `LAYOUT-OVERFLOW` を含むテスト）                                                                                                                                                                                                                    | 内側の領域で切れた文字とボタン。見た目の崩れ。コードを動かす画面のほかの画面（記事の画面）。ダークのテーマ                                                                                                    |
| `MOTION-TOKEN`         | `pnpm run check:css-modules`                                                                                                                                                                                                                                                   | 時間と遅れの任意値。任意のプロパティ（`[animation:...]`）と、スタイルに直に書いた `animation`                                                                                                                 |
| `MOTION-REDUCE`        | レビュー                                                                                                                                                                                                                                                                       |                                                                                                                                                                                                               |
| `PLAYGROUND-ONLY`      | レビュー                                                                                                                                                                                                                                                                       | 実装済みのコードを動かす画面と未実装の図とスライドのエディタの外での使用。Base の中の、compact の分岐の外での使用                                                                                             |

## 画面を作るときの手順

### 順

1. 参照先の表、トークンの文書、コンポーネントの文書、カタログから、使うパターン、コンポーネント、トークンを探す。合うものがなければ、画面のコードで作らず、デザインシステムに足すかを尋ねる。
2. `var(--app-…)` のセマンティックトークンと、このデザインシステムのコンポーネントだけで書く。
3. 使ったコンポーネントの状態のうち、画面で起きるものを作る。
4. 下の「流すコマンド」を、表の順に流す。
5. 描画した画面を、トークンの文書のブレークポイントの幅ごとと、テーマごとに撮り、横方向のオーバーフローを確認する。撮った画像はレビューで見る。
6. チェックが通らなければ直し、手順 4 から再実行する。チェックの出力を見て自分で直すのは、2 回までにする。<!-- 回数を変えるときは、ここの数を直す -->
   - 2 回直しても通らないか、違反の数が減らないときは、直すのをやめて止まる。最後に全てのチェックが通ったコミットに、通らない変更を混ぜない。通らない変更は、コミットせずに差分として報告に添える。
   - 全てのチェックが通ったコミットが無いときは、作業を始めたときのコミットを代わりにし、そのときに既に通らなかった原則の ID を報告に書く。
7. 下の「報告の形」で報告する。止まったときは、最後に通ったコミットの SHA と、通らないまま残った原則の ID を書く。

### 流すコマンド

| コマンド                     | 見るもの                                                                                                                       | 原則の ID                                                                      |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| `pnpm run check:tokens`      | 3 つの生成物が、トークンと合っているか                                                                                         |                                                                                |
| `pnpm run check:css-modules` | `*.module.css` の、原則に反する書き方。原則の ID がこの文書にあるか                                                            | `SPACING-SCALE`、`TEXT-MIN-SIZE`、`MOTION-TOKEN`、`FOCUS-ONE`、`FOCUS-VISIBLE` |
| `pnpm run check:contrast`    | セマンティックトークンの組のコントラスト比                                                                                     |                                                                                |
| `pnpm run check:raw-values`  | 画面のコードの色の値とプリミティブトークンの名前                                                                               | `COLOR-TOKEN`                                                                  |
| `pnpm run lint`              | 規則の違反（`COLOR-TOKEN` を含む Oxlint の規則）                                                                               | `COLOR-TOKEN`                                                                  |
| `pnpm run typecheck`         | 型の検査                                                                                                                       |                                                                                |
| `pnpm run test:ui`           | コンポーネントの状態、押せる領域の大きさ、コードを動かす画面の幅ごとのページの横方向のオーバーフロー、story のアクセシビリティ | `TARGET-SIZE`、`LAYOUT-OVERFLOW`                                               |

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

| 項目                         | 基準                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | 確認の方法                                                                                                                       |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 文字のコントラスト           | 4.5:1 以上                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `pnpm run check:contrast`                                                                                                        |
| 文字でないもののコントラスト | 入力欄と押せる枠の境界、フォーカスの表示が 3:1 以上                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `pnpm run check:contrast`（`border-field`、フォーカスの表示の組）                                                                |
| フォーカスの見え方           | 全ての操作できる要素で、フォーカスの表示を出す                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `pnpm run check:css-modules`（`FOCUS-ONE`）と、レビュー                                                                          |
| ターゲットの大きさ           | 44×44 CSS px 以上。AA の 2.5.8 の 24×24 より厳しい、このプロダクトの選択（AAA の 2.5.5）。実装済みのコードを動かす画面と未実装の図とスライドのエディタは例外で、マウスで押す端末は 24×24 以上（[apps/playground の dense-text-and-targets](../../apps/playground/adr/dense-text-and-targets.md)）、`SplitPane` の仕切りは幅 8px（[apps/playground の dense-text-and-targets](../../apps/playground/adr/dense-text-and-targets.md)）、触る端末は 44×44 以上（[apps/playground の dense-text-and-targets](../../apps/playground/adr/dense-text-and-targets.md)） | `pnpm run test:ui`（`TARGET-SIZE`）                                                                                              |
| キーボードの操作             | コンポーネントの文書のとおりに動く                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `pnpm run test:ui` のコンポーネントのテスト                                                                                      |
| 入力の誤りの伝え方           | 欄ごとの誤りの文は `aria-describedby` で欄に結び付け、`role="alert"` を付けない。送った後は最初の誤りの欄へフォーカスを移す。送れなかったときの文だけを `role="alert"` で読み上げる                                                                                                                                                                                                                                                                                                                                                                            | `pnpm run test:ui` の `TextField` のテスト（欄ごとの誤りの文）。送った後のフォーカスの移り方と、送れなかったときの文は、レビュー |
| 動きを減らす設定             | 設定が `reduce` のとき、位置、大きさ、回転を動かすアニメーションと遷移、スクロールに合わせた動きを止める。このプロダクトの選択（AAA の 2.3.3）                                                                                                                                                                                                                                                                                                                                                                                                                 | レビュー（`MOTION-REDUCE`）                                                                                                      |
| ハイコントラスト             | `forced-colors: active` で、状態を枠と塗りの違いで見分けられる。背景の色と影だけで状態を表さない                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `pnpm run test:ui`（`*.forced-colors.test.tsx`）と、レビュー                                                                     |

## ハイコントラスト

Windows のハイコントラスト（`forced-colors: active`）では、ブラウザが背景の色と影を消し、色をシステムの色に置き換える。
背景の色と影だけで境界と状態を表す要素は、見分けられなくなる。

直し方は、`@media (forced-colors: active)` の中に、システムの色で枠と塗りを引く規則を、その要素の `*.module.css` に足すことである。
通常の表示には何も変わらない。

選択とオンの色は `src/tokens/focus.css` の `--app-forced-on` が持つ。使い方は [design/tokens.md](design/tokens.md#ハイコントラスト) にある。
システムの色（`CanvasText`、`GrayText`、`SelectedItem` など）は、ブラウザが決める値で、テーマごとに変わらない。そのため、プリミティブトークンを通さず、`@media (forced-colors: active)` の中に直に書く。

- フォーカスの輪は `outline` なので、ハイコントラストでも残る。`data-focus-ring` だけで書く。
- 状態を背景の色か影だけで表すコンポーネントを足すときは、`@media (forced-colors: active)` の規則を足す。
- 状態の違いは、各コンポーネントの `*.forced-colors.test.tsx` が、Chromium を `forced-colors: active` にして確認する。見た目は、Chromium の DevTools の Rendering で `forced-colors: active` を再現して、カタログの story を開いて見る。

## 決まっていない選択

- カタログのアクセシビリティの自動チェックを、テーマごとに動かすか: 今はデフォルトのテーマ（OS の設定。テストのブラウザではライト）だけで動く。案は、`pnpm run test:ui` の storybook の project を、ライトとダークの 2 つの条件で流すこと。ダークの組み合わせは `pnpm run check:contrast` が見ているが、描画した story の違反は見ていないためである。
- `LAYOUT-OVERFLOW` のテストを、記事の画面とダークのテーマに広げるか: 今は、コードを動かす画面をライトで見るだけである。案は、記事の画面の story にも同じ幅のテストを足すこと。
- 動きを減らす設定で、状態の変化を伝える短い透明度の変化を残すか: `MOTION-REDUCE` は残してよいとしているが、今の止め方は透明度の変化も止める。案は、今のまま全てを止めること。残したい動きが出たときに、止め方の例外として足す。
