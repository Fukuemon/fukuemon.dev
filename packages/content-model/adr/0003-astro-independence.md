# ADR-0003: @fukuemon/content-model を Astro に依存させず、zod だけに依存する純粋な関数にする

schema、`ContentRef` の型、関係のグラフの構築と検証は、`zod` だけに依存する純粋な関数として置く。  
Astro なしで単体テストでき、データソースを差し替えても使い続けられるためである。

# packages/node-runtime/adr/
