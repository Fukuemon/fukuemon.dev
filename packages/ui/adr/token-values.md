# プリミティブトークンの地と罫と差し色を旧サイトの値に、書体の太さと文字の大きさと行高を DADS の値にする

## 決定

- 地・罫・差し色のプリミティブトークンには、旧サイト由来の生成りの地、墨の文字、温かい灰の罫、くすんだ緑・藍・錆の値を使う。
- 差し色は、くすんだ緑を主の色と内部リンク、藍を外部リンクと情報、錆を目次の現在地・今いるページ・注意に割り当て、訪問済みリンクは色で分けない。
- 書体の太さ、文字の大きさ、行高は DADS の `@digital-go-jp/design-tokens` 2.1.0 の値をコピーして使い、13px 等幅向けの行高 154% を追加する。
- `packages/ui/src/tokens/base.tokens.json` の `$extensions` に、DADS の出典 URL（`source`）と MIT License 表記（`license`）を持たせる。
- 状態の色は生成りの地の上でコントラスト比 4.5:1 以上となる値を選ぶ。

## 理由（Why）

- DADS の色は地が白で灰が冷たいため、そのまま使うと和の紙と墨の印象が失われる。
- 13px の等幅文字を行高 20px 前後に置くには DADS の 150%（19.5px）では詰まるため、154% の行高を補う必要がある。
- DADS のパッケージを直接依存に入れずに必要な値だけをコピーすることで、使う値だけを持ちつつ独自の調整を加えられる。

## 捨てた案とトレードオフ

- **不採用案:** DADS の色の値もコピーして使う案は、地が白く冷たい灰になり旧サイトの和の感じが失われるため採らない。
- **不採用案:** `@digital-go-jp/design-tokens` を依存パッケージから直接読む案は、不要なトークンまで読み込まれ独自の値を持てないため採らない。
- **受け入れた制約:** 状態色やダークテーマの配色は DADS の指針に頼れず、`check:contrast` で組み合わせごとにコントラストを検証する必要がある。

## 見直す条件

- サイト全体の配色方針を刷新し、生成りの地と和の差し色を廃止して別テーマへ移行するときに見直す。
- DADS のタイポグラフィ階調やライセンス体系が大きく変わり、参照元の値を更新するときに見直す。

## 関連

- [デザインシステム（packages/ui）](../DesignDoc.md#トークンの層)
- [fukuemon.dev のデザインシステム](../DESIGN.md#元にしたデザインシステムとの関係)
- [トークン](../design/tokens.md#色)
- [tokens-of-fukuemon-dev](tokens-of-fukuemon-dev.md)
- [sumi-focus-ring](sumi-focus-ring.md)
- [dense-text-and-targets](../../../apps/playground/adr/dense-text-and-targets.md)
- 出典: [デジタル庁デザインシステムの色](https://design.digital.go.jp/dads/foundations/color/)
- 出典: [digital-go-jp/design-tokens](https://github.com/digital-go-jp/design-tokens)
