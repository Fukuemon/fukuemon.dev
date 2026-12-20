# トークンを、プリミティブとセマンティックの 2 層の CSS カスタムプロパティにし、stylelint と check-raw-values で原則を止める

## 決定

- 目標の構成は、プリミティブとセマンティックの 2 層の CSS カスタムプロパティで、`packages/ui/src/tokens/` に置く。
- `primitive.css`、`semantic.css`、`semantic-dark.css` で各層の定義を持ち、`@theme inline` のテーマ変数の層は移行の完了後に廃止する。
- `check-raw-values.mts` が `COLOR-TOKEN` とプリミティブ接頭辞の参照を止める。
- `check-css-modules.mts` が `SPACING-SCALE`、`TEXT-MIN-SIZE`、`MOTION-TOKEN`、`FOCUS-ONE`、`FOCUS-VISIBLE` を止める。
- 移行の完了まで、Tailwind CSS v4、`theme.css`、`better-tailwindcss`、`check:utilities` を一時的に併存させる。
- ライトとダークの切り替えはセマンティックトークンの参照先変更で行い、画面やコンポーネントのコードに `dark:` などの条件を書かない。

## 理由（Why）

- スタイルを CSS Modules で書く判断により、テーマ変数は utility の名前を作る役目を失い、CSS から CSS 変数を直接参照できる。
- 色、余白、文字の大きさ、動き、フォーカスの原則を stylelint で機械的に止めると、セマンティックトークンを通らない書き方を見逃さない。
- テーマの分岐をセマンティックトークン層に閉じ込めれば、画面とコンポーネントはテーマを意識せず同じ変数名で組める。

## 捨てた案とトレードオフ

- **不採用案:** Tailwind のデフォルトのトークンを残したまま使う案は、セマンティックトークンを通らない書き方を止められないため採らない。
- **不採用案:** テーマごとにプリミティブトークンのファイルを分ける案は、同じ色階調を二重に記述することになり管理とコントラスト確認の元が増えるため採らない。
- **受け入れた制約:** 移行の完了まで、`theme.css` の変数と `better-tailwindcss`、`check:utilities`、`check:contrast` の設定を同期させ、クラス名を文字列連結で組まない注意が要る。

## 見直す条件

- CSS Modules から別のスタイリング機構へ移行するときに見直す。
- `agent-harness` の `design-system` の stylelint や `check-raw-values.mts` の検査方式が変わり、検査の手段を差し替える必要が生じたときに見直す。

## 関連

- [デザインシステム（packages/ui）](../DesignDoc.md#トークンの層)
- [fukuemon.dev のデザインシステム](../DESIGN.md#画面を作るときの原則)
- [トークン](../design/tokens.md)
- [スタイリングの規約](../../../context/conventions/styling.md)
- [css-modules-and-stylelint](../../../docs/adr/css-modules-and-stylelint.md)
- [token-values](token-values.md)
- [oxlint.config.ts](../../../oxlint.config.ts)
