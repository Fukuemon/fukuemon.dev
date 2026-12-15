# コードの色を、セマンティックトークンから生成したテーマで、コードブロック、エディタ、端末に配る

## 決定

- コードの面、7 種類の字句、端末の ANSI 16 色のトークンをセマンティックトークン（`--fd-color-code-*`）として持ち、ライトとダークの参照先を切り替える。
- `scripts/build-code-theme.mjs` でテーマごとの色値を解決して `code-theme.gen.json` へ書き出し、`toVsCodeTheme` で VS Code 形式のテーマに変換して配る。
- CSS の変数を読めるエディタ描画（CodeMirror）は CSS 変数を直接参照し、コメントの斜体とキーワードの太字を重ねて色だけで字句を分けない。

## 理由（Why）

- Expressive Code、Shiki、xterm.js などは CSS 変数を直接読まないため、色値を解決したテーマ JSON を配る必要がある。
- エンジンごとにテーマを手書きすると同じ値が複数箇所へ分散し、片方の修正漏れやコントラスト不整合が起きる。

## 捨てた案とトレードオフ

- **不採用案:** 全てのエンジンへ CSS 変数を使う案は、xterm.js が CSS 変数を読めず Expressive Code でも動作が保証されないため採らない。
- **不採用案:** エンジンごとにテーマ定義を手で書く案は、セマンティックトークンの変更に追随できなくなるため採らない。
- **受け入れた制約:** 生成スクリプトの実行と生成物のコミットが必要になり、CI で `pnpm run check:tokens` による同期確認を保つ手間が増える。

## 見直す条件

- 採用しているコードブロック、エディタ、端末の全てのエンジンが実行時に CSS 変数をそのまま解決できるようになったときに見直す。

## 関連

- [デザインシステム（packages/ui）](../DesignDoc.md#コードの色)
- [tokens-of-fukuemon-dev](tokens-of-fukuemon-dev.md)
- [code-theme.ts](../src/tokens/code-theme.ts)
- [build-code-theme.mjs](../../../scripts/build-code-theme.mjs)
