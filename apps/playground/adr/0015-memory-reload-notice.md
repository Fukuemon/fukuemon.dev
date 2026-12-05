# ADR-0015: iOS と iPadOS のときだけ、sessionStorage の印で pagehide を通らない読み込み直しを見分け、知らせを出す

Node の実行環境を起動する画面は、iOS と iPadOS のときだけ、動いている間 sessionStorage に印を置き、`pagehide` で消して `pageshow` で置き直す。  
開いたときに印が残っていれば、前のページが `pagehide` を通らずに終わった、つまりタブが落とされて読み込み直されたとみなし、読み込み直しの知らせを出す。  
印が残っていたかを読んだら、すぐにこのページの印を同じキーに置き直す。読み込み直したページがまた落とされたときも、次に開いたページで見分けるためである。  
落ちた原因は分からないので、ほかの原因で落ちることが少なく、WebContainers がメモリの不足を警告する iOS と iPadOS に限る。

印は、訪問者のファイルの保存のキーと同じもの（ツールの名前と、記事では埋め込みの ID、サンプルでは storageScope）ごとに分ける。  
sessionStorage は同じタブの同じ origin の iframe で共有されるので、記事の 2 つの枠が、動いている他方の印を読んだり消したりしないようにするためである。  
同じ記事に同じプロジェクトを 2 枠置くことは、記事のビルド（`apps/web/src/lib/playground/rehype-playground.ts` の `resolveEmbed`）が埋め込みの名前の重なりで止めるので、起きない。

sessionStorage を取得できないか書き込めないときは、読み込み直しと判定せず、Node の実行環境の起動と端末への入力を続ける。

実機で、タブが落とされて読み込み直された後も sessionStorage の印が残り、落とされる前に `pagehide` が届かないことを確認している。  
navigation の type は、落とされた後の読み込み直しでも `navigate` になるので、条件に使わない。
