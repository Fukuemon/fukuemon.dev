# iOS と iPadOS の WebKit のときだけ、viewport に maximum-scale=1 を足して入力時の拡大を止める

## 決定

- コードを動かす画面と、それを埋め込んだ記事のページは、iOS と iPadOS の WebKit のときだけ、読み込みの初めに viewport の指定へ `maximum-scale=1` を足す。
- iOS と iPadOS を見分ける関数は、両方のページが依存する `packages/ui` の、React に依存しないサブパスに 1 つ置く。

## 理由（Why）

- iOS の Safari が 16px 未満の文字の入力欄へのフォーカスでページを拡大するのを、文字を 16px に上げずに止めるため。
- iOS 10 からの Safari は、`maximum-scale=1` でフォーカスしたときの自動の拡大だけを止め、ピンチズームは止めない。
- 見分ける関数を 1 か所に置くと、ツールのページと記事のページの見分け方を 1 か所で確認できる。

## 捨てた案とトレードオフ

- **不採用案:** viewport の指定をどの端末にも足す案は、Android の Chrome でピンチズームも止まり、拡大して読む利用者が読めなくなるので採らない。
- **不採用案:** 触る端末だけエディタの文字を 16px にする案は、エディタだけが周りの文字より大きくなり、1 行に入る文字が減るので採らない。
- **受け入れた制約:** iPadOS の Safari は Mac の Safari と同じ UA を名乗るので、UA の文字列のほかに触る点の数と `vendor` で見分ける処理を、ページの読み込みの初めに置く。

## 見直す条件

- 実機で入力時の拡大が止まらないか、ピンチズームまで止まるときは、viewport の指定をやめ、触る端末でフォーカスを受ける入力の要素の文字を 16px にする形に書き直す。

## 関連

- [プレイグラウンドの Design Doc](../../apps/playground/DesignDoc.md)
- [デザインシステム（packages/ui）の Design Doc](../../packages/ui/DesignDoc.md)
- [packages/ui/src/platform/ios-viewport.ts](../../packages/ui/src/platform/ios-viewport.ts)
- [cross-origin-isolation-scope](cross-origin-isolation-scope.md)
- 出典: [Preventing iOS Textbox Auto Zooming and ViewPort Sizing（Rick Strahl's Weblog）](https://weblog.west-wind.com/posts/2023/Apr/17/Preventing-iOS-Textbox-Auto-Zooming-and-ViewPort-Sizing)
