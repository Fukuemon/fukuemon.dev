# ADR-0001: DB の記事の SQL を、ブラウザの中で動く PGlite で実行する

DB の記事の SQL は、Postgres を WASM にした PGlite で実行する。  
DB の記事の主題は Postgres のプランナの出力で、PGlite は本物の Postgres と同じ `EXPLAIN ANALYZE` を返し、cross-origin isolation を求めないためである。
