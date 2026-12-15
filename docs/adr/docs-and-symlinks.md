# 文書を `docs/` に置き、コードの隣の文書をシンボリックリンクで指す

## 決定

- PRD、全体の Design Doc、ルートの ADR を `docs/` に置く。
- 機能とパッケージの Design Doc はコードの隣に置き、`docs/design/` の下からシンボリックリンクで指す。
- 単位の ADR は単位の `adr/` に置き、`docs/adr/<単位>/` の下からファイルごとのシンボリックリンクで指す。

## 理由（Why）

- ドキュメントサイトが `docs/` だけをビルドしても、全ての Design Doc と ADR を読める。
- 運営者が保守する buddy と同じ配置先にして、手順とスキルを共有できる。
- 機能の Design Doc をコードの隣に置くと、コードを消すときに文書も一緒に消える。

## 捨てた案とトレードオフ

- **不採用案:** 文書をリポジトリのルートに置いたままにする案は、buddy と文書の配置先が違い、ドキュメントサイトがルートの複数の場所を読むことになる。
- **受け入れた制約:** シンボリックリンクは、Windows の checkout で設定によってはリンクにならない。
- **受け入れた制約:** 単位の ADR を足すときは、シンボリックリンクと `docs/adr/.nav.yml` の単位を一緒に足す。

## 見直す条件

- ドキュメントサイトが `docs/` の外のファイルを直接読めるようになったとき。
- buddy と手順とスキルを共有しなくなったとき。

## 関連

- [ADR の規約](../../context/conventions/adr.md)
- [ドキュメントサイト（apps/docs-site）](../../apps/docs-site/DesignDoc.md)
- [build-docs-source.mjs](../../scripts/build-docs-source.mjs)
- [check-unit-adr-links.mjs](../../scripts/check-unit-adr-links.mjs)
