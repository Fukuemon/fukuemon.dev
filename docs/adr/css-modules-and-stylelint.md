# スタイルを CSS Modules で書き、design-system の stylelint と check-raw-values で原則を検査する

## 決定

- スタイルは CSS Modules（`*.module.css`）で書く。
- design-system-v0.5.2 の CSS Modules 向け stylelint（`check-css-modules.mts`）と `check-raw-values.mts` で、デザインシステムの原則を検査する。
- トークンは DTCG 形式の JSON をリポジトリに置き、`build-tokens-css.mts`（Style Dictionary）で CSS を生成する。
- 画面とコンポーネントは CSS Modules だけで書き、Tailwind CSS v4 と `better-tailwindcss` を使わない。

## 理由（Why）

- 運営者が保守するほかのリポジトリと同じ書き方にそろえると、2 つのリポジトリで同じ規約と同じ検査を使える。
- `agent-harness` の `design-system` パッケージの規則と検査をそのまま使える。

## 捨てた案とトレードオフ

- **不採用案**: Tailwind CSS v4 と `better-tailwindcss` を維持する案は採用しない。運営者が保守するほかのリポジトリと書き方が分かれ、design-system の stylelint の例をそのまま使えないためである。
- **不採用案**: utility と手書きの CSS Modules を恒久的に併用する案は、従う規約がファイルごとに変わるため採用しない。
- **不採用案**: Tailwind CSS を採用せずに素の CSS で書く案は、CSS Modules を使わずに class 名の衝突を自前で防ぐことになるため採用しない。
- **受け入れた制約**: stylelint 18.2.0 の要件により、Node.js は `>=24.15.0`（または `^22.22.2 || >=26.0.0`）を保つ。
- **受け入れた制約**: 初期化とフォーカス表示を共有の `base.css` で管理する。
- **受け入れた制約**: トークンの変更時に `build-tokens-css.mts` で CSS を再生成し、生成物をコミットする手間が残る。

## 見直す条件

- `agent-harness` の `design-system` が推奨するスタイル方式や検査手段を変えたときは、この決定を決め直す。
- CSS Modules と共有の CSS 変数では表現できない制約が生じたときは、この決定を決め直す。

## 関連

- [デザインシステム（packages/ui）の Design Doc](../../packages/ui/DesignDoc.md)
- [サイト（apps/web）の Design Doc](../../apps/web/DesignDoc.md)
- [スタイリングの規約](../../context/conventions/styling.md)
- [トークンを DTCG の JSON で 2 層に持ち、Style Dictionary で CSS を生成する](packages/ui/tokens-of-fukuemon-dev.md)
