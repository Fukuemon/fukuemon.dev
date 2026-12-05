# ADR-0015: iOS と iPadOS のときだけ、sessionStorage の印で pagehide を通らない読み込み直しを見分け、知らせを出す

Node の実行環境を起動する画面は、iOS と iPadOS のときだけ、動いている間 sessionStorage に印を置き、`pagehide` で消して `pageshow` で置き直す。  
開いたときに印が残っていれば、前のページが `pagehide` を通らずに終わった、つまりタブが落とされて読み込み直されたとみなし、印を消して読み込み直しの知らせを出す。  
落ちた原因は分からないので、ほかの原因で落ちることが少なく、WebContainers がメモリの不足を警告する iOS と iPadOS に限る。

実機で、タブが落とされて読み込み直された後も sessionStorage の印が残り、落とされる前に `pagehide` が届かないことを確認している。  
navigation の type は、落とされた後の読み込み直しでも `navigate` になるので、条件に使わない。
