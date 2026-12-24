# iOS と iPadOS のときだけ、sessionStorage の印で pagehide を通らない読み込み直しを見分け、知らせを出す

## 決定

- Node の実行環境を起動する画面では、iOS と iPadOS のときだけ sessionStorage に保存のキーごとの印を置き、`pagehide` で消して `pageshow` で置き直す。
- 開いたときに印が残っていれば読み込み直しの知らせを出し、読み取りの直後にこのページの印を同じキーへ置き直す。
- sessionStorage を読み書きできないときは読み込み直しと判定せず、起動と端末への入力をそのまま続ける。

## 理由（Why）

- 実機でタブが落とされて読み込み直された場合も `pagehide` が届かず、`navigation` の型も `navigate` になるため、残った印で見分ける。
- 印のキーを保存のキーごとに分けると、同じタブの記事で別の教材へ切り替えてもほかの教材の印を消さずに済む。
- 落ちた原因は分からないため、ほかの原因で落ちることが少なく、WebContainers がメモリの不足を警告する iOS と iPadOS に限定する。
- unkernel でも iOS と iPadOS でメモリの不足が起きやすいかは未確認である。

## 捨てた案とトレードオフ

- **不採用案:** `navigation` の型が `reload` かどうかで判定する案は、実機でタブが落とされた後の再読み込みでも `navigate` になるので採らない。
- **不採用案:** 印を IndexedDB の保存のレコードに置く案は、実機で読み込み直された後も sessionStorage の印が残ることを確認したため採らない。
- **受け入れた制約:** 落ちた原因は分からないため、メモリの不足以外の原因で `pagehide` を通らずに終わった場合にも知らせが出る可能性があり、sessionStorage を使えない環境では検出できない。

## 見直す条件

- iOS と iPadOS で Node の実行環境の実行中にタブが落とされて読み込み直される事象が起きなくなったとき。
- タブが落とされて読み込み直されたかをブラウザの API で直接判別できるようになったとき。

## 関連

- [プレイグラウンド](../DesignDoc.md)
- [プレイグラウンドのコードの実行環境](../../../docs/design/features/playground-code/DesignDoc.md)
- [save-visitor-files](save-visitor-files.md)
- [no-input-zoom-on-ios](../../../docs/adr/no-input-zoom-on-ios.md)
