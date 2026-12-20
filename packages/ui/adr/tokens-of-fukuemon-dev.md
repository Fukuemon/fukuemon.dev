# トークンを DTCG の JSON で 2 層に持ち、Style Dictionary（build-tokens-css.mts）で CSS を生成して stylelint と check-raw-values で原則を止める

## 決定

- 目標はプリミティブとセマンティックの 2 層を DTCG の JSON（`$value`・`$type`）で置き、`build-tokens-css.mts` で CSS を生成する構成である。
- プリミティブは `node_modules/` を読まずリポジトリ内の DTCG JSON にコピーし、出典とライセンスを `$extensions` に置く。
- 画面のコードはセマンティックトークンを `var(--app-…)` で参照し、文字、角丸、影、動きも同層に用途名で持つ（文字は合成トークンにしない）。
- `check-raw-values.mts` が `COLOR-TOKEN` とプリミティブ接頭辞（`BASE_PREFIXES`）の参照を止める。
- `check-css-modules.mts` が `SPACING-SCALE`、`TEXT-MIN-SIZE`、`MOTION-TOKEN`、`FOCUS-ONE`、`FOCUS-VISIBLE` を止める。
- 移行の完了まで、手書きの既存トークン CSS、Tailwind CSS v4、`better-tailwindcss`、`check:utilities` を併存させる。
- `@theme inline` のテーマ変数の層は、移行の完了後に廃止する。
- ライトとダークの切り替えはセマンティックトークンの参照先変更で行い、画面やコンポーネントのコードに `dark:` などの条件を書かない。

## 理由（Why）

- `agent-harness` の `design-system`（`tokens.md`）と `buddy` にそろえると、生成とコントラスト検査と stylelint を共用できる。
- トークンを DTCG の JSON で持つと、デザインツールとの値の受け渡しを標準形式に合わせられる。
- 色、余白、文字の大きさ、動き、フォーカスの原則を `check-raw-values.mts` と `check-css-modules.mts` で機械的に止めると、セマンティックトークンを通らない書き方を見逃さない。
- テーマの分岐をセマンティックトークン層に閉じ込めれば、画面とコンポーネントはテーマを意識せず同じ変数名で組める。

## 捨てた案とトレードオフ

- **不採用案:** 手書きの 2 層 CSS カスタムプロパティを拡張して保つ案は、生成の手間は省けるが `design-system` パッケージの CSS Modules 方式と食い違い、`buddy` と構成が分かれるため採らない。
- **不採用案:** 依存パッケージ（`node_modules/`）のファイルを `build-tokens-css.mts` に直接渡す案は、`design-system` の規則に反し元の更新が意図せず波及するため採らない。
- **不採用案:** Tailwind のデフォルトのトークンを残したまま使う案は、セマンティックトークンを通らない書き方を止められないため採らない。
- **不採用案:** テーマごとにプリミティブトークンのファイルを分ける案は、同じ色階調を二重に記述することになり管理とコントラスト確認の元が増えるため採らない。
- **受け入れた制約:** トークンを変更するたびに `build-tokens-css.mts` で CSS を再生成し、生成物を同じコミットに含める手間が残る。
- **受け入れた制約:** `build-tokens-css.mts` はダークモードの `:root` 以外のブロックを生成しないため、ダークテーマ切替の CSS の扱いとコントラスト検査の条件別実行を別に整える必要がある。
- **受け入れた制約:** 移行の完了まで、`theme.css` の変数と `better-tailwindcss`、`check:utilities`、`check:contrast` の設定を同期させ、クラス名を文字列連結で組まない注意が要る。

## 見直す条件

- CSS Modules から別のスタイリング機構へ移行するときに見直す。
- `agent-harness` の `design-system` の生成方式、stylelint、`check-raw-values.mts` が変わり、手段を替える必要があるときに見直す。

## 関連

- [デザインシステム（packages/ui）](../DesignDoc.md#トークンの層)
- [fukuemon.dev のデザインシステム](../DESIGN.md#画面を作るときの原則)
- [トークン](../design/tokens.md)
- [スタイリングの規約](../../../context/conventions/styling.md)
- [css-modules-and-stylelint](../../../docs/adr/css-modules-and-stylelint.md)
- [token-values](token-values.md)
- [oxlint.config.ts](../../../oxlint.config.ts)
