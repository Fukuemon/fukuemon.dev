# 本文をシステムフォントで描き、Web フォントを記事の題、見出し、プレイグラウンドの教材の名前の明朝と等幅だけにする

## 決定

- 本文の和文と欧文はシステムフォントで描画し、Web フォントは記事タイトル・見出し・プレイグラウンドの教材名の明朝（Zen Old Mincho）と、コードの等幅だけにする。
- Web フォントはバリアブルフォントを使わずに Fontsource で self-host し、外部 CDN から読み込まない。

## 理由（Why）

- 本文の Web フォント取得をなくすと、トップの Performance が simulate の中央値で 90 に達した。
- 和の印象は、記事タイトルと見出しの明朝で残す。
- 同一オリジンから配信すると、COEP の下でも第三者のヘッダ方針に左右されない。

## 捨てた案とトレードオフ

- **不採用案**: 本文に Noto Sans JP を分割配信する案は、Performance が 75、LCP が 5.71 秒で要求を満たさないため採用しない。
- **不採用案**: Noto Sans JP をサイトで使う文字だけのファイルにする案は、Performance が 89 で 90 に達しないため採用しない。
- **不採用案**: 欧文に STIX Two Text を追加する案は、本文で Web フォントを取得することになるため採用しない。
- **受け入れた制約**: 本文の字形、文字幅、行の折り返しが、端末に入っているフォントごとに変わる。
- **受け入れた制約**: 本文が DADS のフォントである Noto Sans JP から外れる。

## 見直す条件

- 本文の Web フォントを配信しても、トップの Performance と LCP が要求を満たす手段が見つかったときは、本文のフォントを決め直す。
- サイトの基盤要求（Performance が 90 以上、LCP が 2.5 秒以内）が変わったときは、本文のフォントを決め直す。

## 関連

- [fukuemon.dev PRD](../PRD.md)
- [デザインシステム（packages/ui）の Design Doc](../../packages/ui/DesignDoc.md)
- [packages/ui/src/tokens/fonts.css](../../packages/ui/src/tokens/fonts.css)
- [apps/web/src/shared/fonts/subset-fonts.ts](../../apps/web/src/shared/fonts/subset-fonts.ts)
- [cross-origin-isolation-scope](cross-origin-isolation-scope.md)
- 出典: [DADS のタイポグラフィ](https://design.digital.go.jp/dads/foundations/typography/)
