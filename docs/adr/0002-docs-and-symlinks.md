# ADR-0002: 文書を `docs/` に置き、Design Doc をシンボリックリンクで指す

PRD、全体の Design Doc、ルートの ADR を `docs/` に置き、機能とパッケージの Design Doc はコードの隣に置いて `docs/design/` の下からシンボリックリンクで指す。  
ドキュメントサイトが `docs/` だけをビルドしても全ての Design Doc を読め、buddy と同じ配置先にして手順とスキルを共有できるためである。
