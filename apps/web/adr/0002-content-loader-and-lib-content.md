# ADR-0002: データソースの切り替え点を content.config.ts の loader の 1 か所にし、ページから astro:content を直接読まない

データソースを差し替える場所は `src/content.config.ts` の loader だけにし、`pages/` と `components/` は `lib/content/` の公開関数だけを通して記事を読む。  
描画のレイヤとデータソースを差し替えるときに直す場所が、1〜2 か所で済むためである。
