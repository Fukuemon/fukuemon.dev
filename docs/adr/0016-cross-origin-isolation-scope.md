# ADR-0016: cross-origin isolation のヘッダを、コードの実行環境のパスと、それを埋め込む記事の URL にだけ返す

`play.fukuemon.dev` は `/code/*` と、そのページが作る Web Worker のスクリプトにだけ COOP、COEP、CORP を返す。  
`fukuemon.dev` はコードの実行環境を埋め込む記事の URL にだけ COOP と COEP を返し、記事の iframe は訪問者がボタンを押してから作る。  
全てのページに返すと、CORP を返さない外部のリソースがブロックされ、別の origin のページを iframe で読み込むツールが動かないためである。
