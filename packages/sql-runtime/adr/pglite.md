# DB の記事の SQL を、ブラウザの中で動く PGlite で実行する

## 決定

- DB 関連の記事と SQL パネルの実行エンジンに、ブラウザ内で動く Postgres WASM である PGlite（`@electric-sql/pglite`）を採用する。
- PGlite はページの Web Worker 内で動かし、SQL の実行と実行計画の取得は `@fukuemon/sql-runtime` 経由で行う。

## 理由（Why）

- DB の記事は Postgres のプランナの出力（`EXPLAIN ANALYZE` の cost、`Buffers:`、`Planning Time`）を主題とするため、本物の Postgres と同じ出力が必要になる。
- PGlite は cross-origin isolation を求めないため、SQL だけを動かす記事に COOP と COEP のヘッダ制約を掛けずに公開できる。

## 捨てた案とトレードオフ

- **不採用案:** SQLite WASM（`opfs-sahpool` などの VFS）を使う案は、配信サイズが小さい一方、`EXPLAIN QUERY PLAN` が見積もりやバッファ情報を返さないため採らない。
- **受け入れた制約:** 取得サイズが SQLite より大きくなるため、初回の読み込み待機表示と読み込みのタイミング制御が必要になる。

## 見直す条件

- Postgres 固有の実行計画に依存しない汎用 SQL 入門の記事を主軸にするときに見直す。
- より軽量で Postgres と同等のプランナ出力を返せるブラウザ実行エンジンが現れたときに見直す。

## 関連

- [SQL の実行環境](../DesignDoc.md)
- [コードベースの境界と依存規約](../../../context/codebase/boundaries.md)
- [shared-pglite](../../../docs/adr/shared-pglite.md)
- [cross-origin-isolation-scope](../../../docs/adr/cross-origin-isolation-scope.md)
- 出典: [PGlite](https://pglite.dev/docs/about)
