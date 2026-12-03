# ADR-0002: 記事の関係を contentId から contentId への片方向の辺として持ち、Astro の reference() を使わない

`related` は相手の `contentId` の配列にし、著者は片方向だけ書き、逆方向はグラフが導く。  
両方向を手で書くと片側の書き忘れが検知されずに食い違い、`reference()` は参照先の collection を型で固定し、collection をまたぐ関係を参照ごとに書き分けることになるためである。
