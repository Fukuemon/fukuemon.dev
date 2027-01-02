---
type: context
title: スタイリングの規約
description: apps/web と apps/playground の共通 CSS、`:where()` と `data-*` の状態記述、44×44px の当たり判定、DESIGN.md と `check:raw-values` の除外理由
status: stable
governs:
  - apps/web/src/styles/site.css
  - apps/playground/src/playground.css
  - apps/web/src/features/articles/Prose.module.css
  - apps/web/src/features/garden-scene/garden-shared.css
  - apps/web/src/layouts/Page.module.css
  - apps/web/src/shared/band/band.module.css
  - packages/ui/DESIGN.md
  - packages/ui/src/base.css
  - packages/ui/src/tokens/focus.css
  - packages/ui/src/tokens/effects.css
  - packages/ui/.storybook/preview.css
  - scripts/check-raw-values.mts
verified_commit: d1ef8411
---

# スタイリングの規約

`packages/ui` のコンポーネントと、`packages/ui` で組む画面は [packages/ui/DESIGN.md](../../packages/ui/DESIGN.md) とそこから指す 3 文書に従う。  
トークンの層は [デザインシステム（packages/ui）の Design Doc](../../packages/ui/DesignDoc.md#トークンの層) に、層の順と CSS Modules への移行方針は [css-modules-and-stylelint](../../docs/adr/css-modules-and-stylelint.md) にある。  
`apps/web`、`apps/playground`、`packages/ui`（Storybook を含む）は CSS Modules で書き、Tailwind CSS は使わない。

## サイトの共通の CSS

- サイトの共通 CSS は `apps/web/src/styles/site.css` に置き、`layouts/SiteLayout.astro` が読み込む。
- `site.css` は `@fukuemon/ui` の `fonts.css`、`app.gen.css`、`app-dark.css`、`base.css`、`pele.css` を読み込む。
  - ADR: [css-modules-and-stylelint](../../docs/adr/css-modules-and-stylelint.md)
- `.astro` のスタイルは、同じディレクトリの `*.module.css` に書く。  
  `<style>` に書く例外は `InkBackground.astro`、`InkVeil.astro`、`InkGate.astro` の 3 つで、根拠は [packages/ui/DESIGN.md の「画面を作るときの原則」](../../packages/ui/DESIGN.md#画面を作るときの原則) にある。
  - 色と余白と文字は `var(--app-…)` で書く。  
    ページの外枠など複数のページが使う規則は `layouts/Page.module.css` に置く。
  - 複数の部品が使うボタングループは `shared/band/band.module.css` に置く。
  - 庭の部品が共有する `@keyframes`、出現と canvas の遷移の変数、「スキップ」ボタンの時間帯ごとの色の組は、`features/garden-scene/garden-shared.css` に置く。
- 記事本文の要素スタイリングは `features/articles/Prose.module.css` の `.prose :where(...)` に書く。
  - Markdown から出る要素には class が付かないため要素セレクタで指定し、`:where()` で詳細度を 0 に抑える。  
    rehype のプラグインと Expressive Code が書く class は `:global` で書く。
  - 外部のリンクの色だけは `site.css` に置く。  
    `build-origins.ts` の `siteOriginCss` が `/styles/site.css` の `https://fukuemon.dev` をビルドの origin に置き換えるため。  
    本文は `data-prose` で受ける。
- 本文の表と図は `apps/web/src/shared/rehype/rehype-scroll-box.ts` が横スクロール可能なフォーカスできる枠で包む。  
  縮めて本文幅に収めると表の列が潰れ、図の文字が 14px より小さくなるため。
  - Markdown の表には `caption` を書けないため、`packages/ui` の `Table` と異なり題を持たない。
  - 枠の右端は背景色で薄くする。  
    `@keyframes` は `packages/ui/src/tokens/effects.css` に置き、`Prose.module.css` は `--app-motion-animation-name-scroll-fade-end` で参照する（`MOTION-TOKEN`）。
- コードブロックは Expressive Code が描く `pre` を横スクロールさせる。  
  `.prose` の中の `pre` に、枠と同じ薄い色を付ける。  
  その薄い色は、背景の `code-surface` の色にする。
  - Expressive Code のコピーのボタンとコードブロックのフォーカスの輪は、要素に `data-focus-ring` を付けられないため、`site.css` が共有の輪と同じ形で上書きする。
- Expressive Code の `styleOverrides` と Pele の図の色は、`var(--app-…)` で書く。  
  Pele の図の色は `@fukuemon/ui/pele.css` が Pele の CSS 変数（`--pele-fg` など）にトークンを割り当てて決める。
  - apps/web の ADR: [mermaid-with-pele](../../apps/web/adr/mermaid-with-pele.md)
- 記事に埋め込む実行環境を開くボタンは、Node で動く rehype（`rehype-playground.adapter.ts`）が素の `<button>` として書く。  
  Node は `*.module.css` を読めないため、`buttonClassName` を import せず、`Prose.module.css` が `packages/ui` の `Button`（secondary、M）と同じ見た目を描く。
  - Astro のページが素の `<button>` に Button の見た目を付けるときは、`@fukuemon/ui/button-class-name` の `buttonClassName` を使う。  
    要素には `data-focus-ring="outer"` を付ける。
- 本文は `SiteLayout.astro` の `<main>` に置く。  
  スキップリンクは置かず `<main>` と `<h1>` で WCAG 2.4.1 を満たす。
- 検索エンジンに載せないページ（404 など）は `SiteLayout.astro` に `noindex` を渡し、canonical を出さず `<meta name="robots" content="noindex">` を出す。
- `scroll-padding-block-start` は画面上部に固定ヘッダーを置くときにヘッダーの高さに合わせて決める。

## CSS Modules の基盤

CSS Modules の基盤は、`apps/web`、`apps/playground`、`packages/ui` の Storybook が使う。

- トークンは `packages/ui/src/tokens/` に DTCG の JSON（`base.tokens.json`、`app.tokens.json`、`app-dark.tokens.json`）で置く。
  - `pnpm run build:tokens-css` が `app.gen.css` を作る。
  - 画面のコードはセマンティックトークンを `var(--app-…)` で書く。  
    `--base-…` と `--app-dark-…` は `check:raw-values` の `BASE_PREFIXES` が止める。
  - ダークの切り替えは `app-dark.css` が `--app-…` に `--app-dark-…` を割り当てて行う。
- フォーカスの輪の変種、選択色、動きの共有定義は、`packages/ui/src/tokens/focus.css` と `effects.css` に置く。
  - 輪の変種は `data-focus-ring` の値（無し、`outer`、`double`、`inset`、`frame`、`peer`、`toast`）で選ぶ。
  - ハイコントラストの選択色は `--app-forced-on` で、`@keyframes` と筆の線のマスクも `effects.css` にある。
  - 読み込み中の罫の動き（`--app-motion-animation-loading`）と、横スクロールする枠の右端を薄くする `@keyframes` も `effects.css` に置く。
  - 薄い色の背景は `--app-scroll-fade-bg` で渡し、未設定なら `surface` になる。  
    緩急は `--app-scroll-fade-ease` で、動きを減らす設定では `step-end` になる。
  - 条件なしで画面に出さず読み上げにだけ渡す規則（`sr-only` 相当）は、`packages/ui/src/base.css` の `@layer base` の `[data-sr-only]` に置く。  
    使う側は要素に `data-sr-only` 属性を付ける。  
    `.astro` でもそのまま使うため、React のコンポーネントにはしない。
    - `*.module.css` は層の外にあり `base.css` に勝つ。  
      `data-sr-only` を付けた要素に `clip-path` を指定すると、文字が画面に出る。  
      `data-sr-only` を付けた要素に `position`、`width`、`height` を指定すると、`clip-path: inset(50%)` が残るので文字は出ないが、場所を取って周りの要素がずれる。
    - `data-sr-only` の規則は `position: absolute` を指定しているため、スクロール領域の中で使うときは、その領域に `position: relative` を指定する。  
      指定しないと、スクロール領域の外へはみ出し、ページ全体か外側のスクロール領域がスクロールするようになる。
    - 条件が合うときだけ隠す規則は、各 `*.module.css` に書く。  
      `apps/playground` の対象は次のとおり。
      - `RunButton.module.css` の `.label`（幅 374px 以下、およびキーの列の `data-compact` では幅 48rem 未満）
      - `SaveButton.module.css` の `.label`（幅 374px 以下、およびキーの列の `data-compact` では幅 48rem 未満）
      - `titles.module.css` の `.title`（高さ 500px 未満）
  - `*.module.css` の `:hover` で面や色を変える規則は、`@media (hover: hover)` で囲む。  
    タッチ端末でタップした後に hover の面が残るのを防ぐため。  
    例外として、下線と筆の線を引く hover の装飾は囲まない。  
    対象は `Link`、`Breadcrumb`、`SeriesPager`、`TableOfContents` と、記事本文と庭のプロフィールのリンクの罫。  
    タップした後に線が残っても、リンクの操作を妨げないため。
  - `*.module.css` は輪を書かず、要素に `data-focus-ring` を付けて受ける。  
    `@keyframes` の名前は CSS Modules が書き換えるため、`--app-motion-animation-…` の変数で参照する。
- 共有の `packages/ui/src/base.css` は、初期化、画面に出さず読み上げにだけ渡す規則（`[data-sr-only]`）、フォーカスの表示を `@layer base` に持つ。  
  `focus.css` と `effects.css` も読み込む。
  - 画面のエントリー（`apps/web` の `site.css`、`apps/playground` の `playground.css`、Storybook の `preview.css`）が読み込む。
  - 初期化は次のとおり。
    - リンクの `text-decoration: inherit`
    - `img` と `video` の `height: auto`
    - `iframe` の `border: 0`
    - `[hidden]` の非表示
    - `input`、`select`、`textarea` の枠、余白、背景と、`option`、`fieldset`、`legend` の余白
    - `html` の `tab-size: 4` と `-webkit-tap-highlight-color: transparent`
    - `button`、`input`、`select`、`optgroup`、`textarea` の `opacity: 1`
  - `hr` の初期化は、`apps/web` と `apps/playground` が `hr` を使わないので持たない。
  - `pre` の `margin` と、`border` のデフォルトの `solid` は持たない。  
    `<pre>` と枠線を引く規則は、使う `*.module.css` が `margin: 0` と線の種類を書く。
  - 動きを減らす設定（`data-motion` と `::backdrop` を含む `!important`）は、層の中で優先順が逆転するのを避けるため、層の外（末尾）に持つ。
  - `@layer base` に置いた規則は、層の外にある `*.module.css` が上書きできる。
- Storybook の `packages/ui/.storybook/preview.css` は、`fonts.css`、`app.gen.css`、`app-dark.css`、`base.css` を読み込み、自分の規則は `--app-…` で書く。
  - `*.module.css` で書く story と MDX は、`--app-…` と輪をそのまま使える。
  - `Shape.stories.module.css` の `band` と `stitch` は、ボタングループとステッチの見本。  
    `Shape.test.tsx` と `Shape.forced-colors.test.tsx` が描画を確認する。
  - テストは、色をクラス名のプローブではなく `src/test/token-color.ts` の `tokenColor` で比べる。
- CodeMirror のエディタは、押して入っても `:focus-visible` が真になるため、`useEditorFocusOrigin` が付ける `data-editor-focus` がキーの操作のときだけ輪を引く。
  - 輪は、エディタを囲む要素の `data-focus-ring="editor"` と、ペインを囲む要素の `data-focus-ring="editor-inset"`（`::after` の内側の輪）で受ける。
  - 輪を引くのは `apps/playground/src/playground.css` で、共有の輪と同じ形にする。  
    FOCUS-ONE の輪の配置先としては、`base.css` と `focus.css` に続く 3 つ目。
  - CodeMirror の検索パネルなどが書く要素には `data-focus-ring` を付けられない。  
    そのため、`extensions.ts` の `EditorView.theme` が `--app-color-focus` で同じ形を書く。
- `*.module.css` は、ほかの feature の `*.module.css` を import すると TypeScript と同じ規則で `fvsa/layer-dependencies` が止める。  
  同じ feature の `*.view.tsx` などが自分の `*.module.css` を import するのは通る。
- `fvsa/role-files` の `requireRoles` は `true` だが、Oxlint は CSS を読まないため、`*.module.css` に役割の名前の形は求めない。

## 状態の書き方

**基準値と状態の上書きは同じ層に置く**。  
基準値と状態の規則を同じ `*.module.css` に書き、状態は属性セレクタで受ける。

| 状態の出どころ                        | CSS セレクタの例                          |
| ------------------------------------- | ----------------------------------------- |
| 要素自身の `data-*` 属性              | `.steps__mark[data-state="done"]`         |
| 要素自身の `aria-current`             | `.steps__link[aria-current]`              |
| 親の状態                              | `.steps__link[aria-current] .steps__text` |
| 離れた祖先の `data-*` 属性            | `[data-open="false"]` の子孫              |
| `<dialog>` と `<details>` の `[open]` | `.sheet[open]`                            |
| ページの中のほかの要素の有無          | `body:has([data-side]) .foot`             |

- `aria-current` の有無で当てるときは `[aria-current]` を使う。  
  `[aria-current="true"]` は、手順の現在地 `aria-current="step"` に当たらない。
- `<dialog>` に `display` を当てるときは `[open]` に限定する。  
  限定しないと UA のデフォルトの `dialog:not([open]) { display: none }` に勝ち、閉じたダイアログが出る。

## 当たり判定

押せる領域は 44×44 CSS px 以上（WCAG 2.2 AAA 2.5.5）を基準とする。  
例外（`Link`、コードを動かす画面のマウス操作など）とテスト方法は [packages/ui/DESIGN.md の「アクセシビリティ」](../../packages/ui/DESIGN.md#アクセシビリティ) にある。

- タッチ端末だけで寸法を変えるときは、`apps/web` と `apps/playground` では `@media (pointer: coarse)` で書く。
- 押せる範囲を疑似要素で広げる CSS はサイト共通 CSS に持たず、`packages/ui` のコンポーネントで扱う。

## DESIGN.md と check:raw-values の除外理由

`DESIGN.md` の原則 `COLOR-TOKEN` は `pnpm run check:raw-values` と Oxlint の `design-system/no-raw-values` で検査する。  
`oxlint.config.ts` では `scripts/check-raw-values.mts` の `EXCLUDES` と同じ 3 か所について `design-system/no-raw-values` だけを除外する。  
片方の除外を変更したらもう片方もそろえ、ほかの `design-system/*` 規則は除外しない。  
除外する箇所は次のとおり。

- `EXCLUDES` の `packages/ui/src/tokens`: トークン定義そのものを置く場所のため。
- `EXCLUDES` の `apps/web/src/features/garden-scene/ink/scene-colors.logic.ts` とそのテスト: トップの庭の場面の色はトークン対象外。
  - 対象外の範囲は `packages/ui/DesignDoc.md` の Scope にあり、テストも混色式を色の値で確認するため除外する。
- 行ごとの `design-system-allow`（トップの庭の場面のコードで three の `new Color(` を呼ぶ 3 行）: 色の関数 `color(` と同形に見えるが three のコンストラクタ。  
  色の値を直書きしていないため除外する。
- `<style>` への直書き例外（`InkBackground.astro`、`InkVeil.astro`、`InkGate.astro`）の根拠は [packages/ui/DESIGN.md の「画面を作るときの原則」](../../packages/ui/DESIGN.md#画面を作るときの原則) にある。
