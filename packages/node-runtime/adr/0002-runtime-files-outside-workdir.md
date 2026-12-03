# ADR-0002: 実行環境が足すファイルを訪問者の作業ディレクトリの外に置き、preload を NODE_OPTIONS で渡す

実行環境が足すファイルは `/tmp` の下の実行環境のディレクトリに置き、preload は起動のコマンドのプロセスとシェルに渡す `NODE_OPTIONS` で足す。  
訪問者のファイルに実行環境のファイルが入らず、シェルで打ったコマンドと `npm run` が起動する `node` にも preload が入るためである。

# packages/go-runtime/adr/
