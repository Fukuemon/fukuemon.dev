# iOS と iPadOS のときだけ、sessionStorage の印で pagehide を通らない読み込み直しを見分け、知らせを出す

## 決定

- Node の実行環境を起動する画面では、iOS と iPadOS のときだけ sessionStorage に保存のキーごとの印を置き、`pagehide` で消して `pageshow` で置き直す。
- 開いたときに印が残っていれば読み込み直しの知らせを出し、読み取りの直後にこのページの印を同じキーへ置き直す。
- sessionStorage を読み書きできないときは読み込み直しと判定せず、起動と端末への入力をそのまま続ける。

## 理由（Why）

- タブがメモリ不足で落とされた後の読み込み直しでは `pagehide` が届かず、`navigation` の型も `navigate` になるため、残った印でしか見分けられない。
- 印のキーを保存のキーごとに分けると、同じタブの記事内に複数の埋め込み枠があっても互いの印を消さずに済む。
- ほかの原因での終了と誤認しにくく、WebContainers がメモリ不足を警告する iOS と iPadOS に限定する。

## 捨てた案とトレードオフ

- **不採用案:** `navigation` の型が `reload` かどうかで判定する案は、実機でタブが落とされた後の再読み込みでも `navigate` になるので採らない。
- **不採用案:** 印を IndexedDB に置く案は、ページの終了に同期して `pagehide` で印を消せないので採らない。
- **受け入れた制約:** ブラウザが強制終了した以外の原因で `pagehide` を通らずに終わった場合にも知らせが出る可能性があり、sessionStorage を使えない環境では検出できない。

## 見直す条件

- iOS と iPadOS で WebContainers のメモリ不足によるタブの再読み込みが起きなくなったとき。
- ブラウザがメモリ不足による強制終了を判別できる公式の API を提供するようになったとき。

## 関連

- [プレイグラウンド](../DesignDoc.md)
- [プレイグラウンドのコードの実行環境](../../../docs/design/features/playground-code/DesignDoc.md)
- [save-visitor-files](save-visitor-files.md)
- [no-input-zoom-on-ios](../../../docs/adr/no-input-zoom-on-ios.md)
