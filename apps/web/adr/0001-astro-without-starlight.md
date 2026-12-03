# ADR-0001: Starlight を使わず、Astro だけで画面を組み、コードの見た目に Expressive Code を使う

記事の画面は Astro のページとして自前で組み、Markdown の描画とコードの見た目は既存のライブラリ（Expressive Code）に任せる。  
Starlight にはサイドバーだけを外して目次を自前で置く標準の方法が無く、画面案に合わせるための Override が多くなるためである。
