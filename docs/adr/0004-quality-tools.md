# ADR-0004: 品質のチェックに react-doctor、knip、similarity-ts を採り、Bun と Biome を採らない

React の診断に react-doctor、使われないコードと依存に knip、重複したコードに similarity-ts を使い、lint と format は Oxlint と Oxfmt にする。  
Bun は pnpm workspace の決定と衝突し、Biome は Oxlint と Oxfmt と役割が重なるので採らない。  
similarity-ts が無い環境では、チェックを通ったと扱わない。
