# コードの色を、セマンティックトークンから生成したテーマで、コードブロック、エディタ、端末に配る

## 決定

- コードの背景、7 種類の字句、ターミナルの ANSI 16 色のトークンをセマンティックトークン（`--app-color-code-*`）として持ち、ライトとダークの参照先を切り替える。
- `scripts/build-code-theme.mjs` でテーマごとの色の値を解決して `code-theme.gen.json` へ書き出し、`toVsCodeTheme` で VS Code 形式のテーマに変換して提供する。
- CSS 変数を解釈できるエディタ描画（CodeMirror）は CSS 変数を直接参照し、コメントの斜体とキーワードの太字も併用して色だけで字句を区別しない。

## 理由（Why）

- xterm.js は CSS 変数を解釈せず、Shiki はビルド時に色を解決するため、色の値を解決したテーマを提供する必要がある。
- エンジンごとにテーマを手書きすると同じ値が複数か所へ分散し、片方の修正漏れやコントラスト不整合が起きる。

## 捨てた案とトレードオフ

- **不採用案**: 全てのエンジンへ CSS 変数を使う案は、xterm.js が CSS 変数を解釈できず Expressive Code での動作も未確認のため採用しない。
- **不採用案**: エンジンごとにテーマ定義を手書きする案は、セマンティックトークンの変更に追随できなくなるため採用しない。
- **受け入れた制約**: 生成スクリプトの実行と生成物のコミットが必要になり、CI で `pnpm run check:tokens` による同期確認を保つ手間が増える。

## 見直す条件

- 採用しているコードブロック、エディタ、ターミナルの全てのエンジンが実行時に CSS 変数をそのまま解決できるようになったとき。

## 関連

- [デザインシステム（packages/ui）](../DesignDoc.md#コードの色)
- [tokens-of-fukuemon-dev](tokens-of-fukuemon-dev.md)
- [code-theme.ts](../src/tokens/code-theme.ts)
- [build-code-theme.mjs](../../../scripts/build-code-theme.mjs)
