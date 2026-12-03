# ADR-0043: iOS と iPadOS の WebKit のときだけ、viewport に maximum-scale=1 を足して入力時の拡大を止める

コードを動かす画面と、それを埋め込んだ記事のページは、iOS と iPadOS の WebKit のときだけ読み込みの初めに viewport の指定へ `maximum-scale=1` を足す。  
見分ける関数は、両方が依存する `packages/ui` のサブパスに 1 つ置く。  
Android では、ピンチズームも止まり拡大して読む利用者が読めなくなるので足さない。
