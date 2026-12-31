# 重なる面の上の hover の面に、セマンティックトークン surface-raised-subtle を足す

## 決定

- 重なる面（`surface-raised`）の上の hover 用の面としてセマンティックトークン `surface-raised-subtle` を追加し、ライトを `sumi-50`、ダークを `sumi-750` にする。
- `ActionMenu` の項目（`density` によらず）、`SearchBox` の候補、`Dialog` と `FileDrawer` の閉じるボタンの hover 時の面を `surface-raised-subtle` にする。
- `surface-raised-subtle` は `PLAYGROUND-ONLY` の対象外としてサイト全体で使い、コントラストチェックの面一覧に加える。

## 理由（Why）

- ダークテーマでは `surface-raised` と `surface-subtle` がともに `sumi-800` のため、重なる面の上の hover が背景と同化して見えない。
- `surface-subtle` や `surface-raised` の値を変えると既存のページの面や重なる面の区別が崩れるため、重なる面専用の hover トークンを分ける。

## 捨てた案とトレードオフ

- **不採用案**: ダークの `surface-raised` の値を変える案は、ページの面やペインの面との明暗関係が変わり、全ての重なる面の再確認が必要になるため採用しない。
- **不採用案**: `ActionMenu` の `compact` だけを `surface-pane-subtle` にする案は、`SearchBox` や `Dialog` の問題が解決しないため採用しない。
- **受け入れた制約**: 面のセマンティックトークンが 1 つ増え、通常の面の上（`surface-subtle`）と重なる面の上（`surface-raised-subtle`）を使い分ける必要がある。

## 見直す条件

- ダークテーマの `surface-raised` と `surface-subtle` の色階調そのものを再設計して別の値へ分けるとき。

## 関連

- [デザインシステム（packages/ui）](../DesignDoc.md)
- [トークン](../design/tokens.md#色)
- [tokens-of-fukuemon-dev](tokens-of-fukuemon-dev.md)
- [radius-shadow-and-stitch](radius-shadow-and-stitch.md)
- [flush-panes](../../../apps/playground/adr/flush-panes.md)
