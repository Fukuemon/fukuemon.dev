# トークンを、プリミティブトークン、セマンティックトークン、テーマ変数の 3 つの層にし、テーマ変数にないクラスを lint で止める

## 決定

- トークンをプリミティブ、セマンティック、テーマ変数の 3 層に分け、`packages/ui/src/tokens/` へ置く。
- `primitive.css`、`semantic.css`、`semantic-dark.css`、`theme.css` で各層の定義を持つ。
- テーマ変数は Tailwind CSS の `@theme inline` で定義し、`--color-*: initial` などで Tailwind のデフォルトの値を消す。
- テーマ変数にないクラスと任意値のクラスを Oxlint の `better-tailwindcss` 規則で止め、生の値と違反ユーティリティを `check:raw-values` と `check:utilities` で止める。
- ライトとダークの切り替えはセマンティックトークンの参照先変更で行い、画面やコンポーネントのコードに `dark:` などの条件を書かない。

## 理由（Why）

- Tailwind CSS v4 ではテーマ変数にないクラスを書いても CSS を出力しないだけでビルドが通るため、lint で機械的に検出しないと誤記やデフォルト値への逃避を見逃す。
- 任意値のクラス（`bg-[#fff]` など）はテーマ変数を通らずに CSS を出力するため、セマンティックトークン経由の色・余白・動きの統制を維持するには禁止が必要である。
- テーマの分岐をセマンティックトークン層に閉じ込めれば、画面とコンポーネントはテーマを意識せず同じクラス名で組める。

## 捨てた案とトレードオフ

- **不採用案:** トークンだけを `@theme` に集約して手書き CSS を残す案は、utility と手書き CSS が混在しファイルごとに規約が揺れるため採らない。
- **不採用案:** テーマごとにプリミティブトークンのファイルを分ける案は、同じ色階調を二重に記述することになり管理とコントラスト確認の元が増えるため採らない。
- **受け入れた制約:** テーマ変数を追加するたびに lint と `check:utilities`・`check:contrast` の設定を同期させ、クラス名を文字列連結で組まない注意が要る。

## 見直す条件

- Tailwind CSS のユーティリティ体系から別のスタイリング機構へ移行するときに見直す。
- `oxlint` や `better-tailwindcss` の検査方式が変わり、未定義クラスや任意値の検出手段を差し替える必要が生じたときに見直す。

## 関連

- [デザインシステム（packages/ui）](../DesignDoc.md#トークンの層)
- [fukuemon.dev のデザインシステム](../DESIGN.md#画面を作るときの原則)
- [トークン](../design/tokens.md)
- [スタイリングの規約](../../../context/conventions/styling.md)
- [token-values](token-values.md)
- [oxlint.config.ts](../../../oxlint.config.ts)
