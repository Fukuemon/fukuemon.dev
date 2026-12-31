# iOS と iPadOS の WebKit のときだけ、viewport に maximum-scale=1 を足して入力時の拡大を止める

## 決定

- コードを実行する画面とそれを埋め込んだ記事ページは、iOS と iPadOS の WebKit のときだけ、読み込み開始時に viewport の指定へ `maximum-scale=1` を追加する。
- iOS と iPadOS を判定する関数は、両方のページが依存する `packages/ui` の、React に依存しないサブパスに 1 つ置く。

## 理由（Why）

- iOS の Safari が文字サイズ 16px 未満の入力欄へのフォーカスでページを拡大するのを、文字サイズを 16px に上げずに止めるため。
- iOS 10 以降の Safari は `maximum-scale=1` でフォーカス時の自動拡大だけを止め、ピンチズームは止めない。
- 判定関数を 1 か所に置くと、ツールのページと記事ページの判定方法を 1 か所で確認できる。

## 捨てた案とトレードオフ

- **不採用案**: viewport の指定をどの端末にも追加する案は、Android の Chrome でピンチズームも止まり、拡大して読む利用者が読めなくなるため採用しない。
- **不採用案**: タッチ端末だけエディタの文字サイズを 16px にする案は、エディタだけが周りの文字より大きくなり、1 行に入る文字数が減るため採用しない。
- **受け入れた制約**: iPadOS の Safari は Mac の Safari と同じ UA を返すため、UA 文字列のほかにタッチ点数と `vendor` で判定する処理をページ読み込み開始時に置く。

## 見直す条件

- 実機で入力時の拡大が止まらないか、ピンチズームまで止まるときは、viewport の指定をやめ、タッチ端末でフォーカスを受ける入力要素の文字サイズを 16px にする形に書き直す。

## 関連

- [プレイグラウンドの Design Doc](../../apps/playground/DesignDoc.md)
- [デザインシステム（packages/ui）の Design Doc](../../packages/ui/DesignDoc.md)
- [packages/ui/src/platform/ios-viewport.ts](../../packages/ui/src/platform/ios-viewport.ts)
- [cross-origin-isolation-scope](cross-origin-isolation-scope.md)
- 出典: [Preventing iOS Textbox Auto Zooming and ViewPort Sizing（Rick Strahl's Weblog）](https://weblog.west-wind.com/posts/2023/Apr/17/Preventing-iOS-Textbox-Auto-Zooming-and-ViewPort-Sizing)
