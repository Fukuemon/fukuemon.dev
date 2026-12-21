# フォーカスの表示を、要素から 2px 離した墨の 2px の 1 重の輪にする

## 決定

- フォーカスの表示はセマンティックトークン `focus`（ライトは `sumi-900`、ダークは `sumi-25`）を用い、要素から 2px 離した 2px の 1 重の輪（`data-focus-ring`）にする。
- 墨の下罫だけで組む検索欄（`TextField` の `appearance="underline"`）だけは輪で囲まず、`primary` の緑の筆の線を左から 1 回引く。
- フォーカスの色と各背景面（`surface`、`surface-subtle`、`surface-raised`、`primary-surface`、`code-surface` など）の組をコントラストチェックで検証する。

## 理由（Why）

- 墨は差し色（主の色、リンク、情報、現在地、エラー）のどれとも重ならず、ヘッダーや表の罫と同じ 2px の太さで囲んだ要素が重く見えない。
- テーマごとに `focus` の値を切り替えることで、ライトとダークの双方で面に対するコントラスト比 3:1 以上を保てる。
- DADS が定める黄と黒の 2 重の表示は和の質感と版面に合わず、検索欄を輪で囲むと下罫だけの版面が崩れる。

## 捨てた案とトレードオフ

- **不採用案:** DADS の黄と黒の 2 重の表示を採る案は、どの背景上でも見えやすい一方、生成りの紙と墨の和の質感に合わないため採らない。
- **不採用案:** 緑や藍の 1 重の輪を採る案は、主のボタンの面や外部リンクの色と重なりボタンの枠が太く見えるだけになるため採らない。
- **受け入れた制約:** DADS のフォーカス表示と異なる独自の形式になり、1 重の輪であるため墨と明度が近い面の上では見えにくくなる。

## 見直す条件

- 1 重の墨の輪では背景との識別が難しい操作要素が増え、2 重の輪や別のフォーカス色へ改める必要が生じたときに見直す。

## 関連

- [デザインシステム（packages/ui）](../DesignDoc.md#フォーカスの表示)
- [fukuemon.dev のデザインシステム](../DESIGN.md#画面を作るときの原則)
- [トークン](../design/tokens.md#色)
- [inset-focus-ring](inset-focus-ring.md)
- [token-values](token-values.md)
- 出典: [Understanding SC 2.4.13: Focus Appearance](https://www.w3.org/WAI/WCAG22/Understanding/focus-appearance.html)
