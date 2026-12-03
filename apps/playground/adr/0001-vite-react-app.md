# ADR-0001: プレイグラウンドを Vite の React のアプリにする

`apps/playground` は、Astro のページに island を置く形にせず、Vite の React のアプリにする。  
1 つのページが 1 つの React のツリーになり、ペインの間の状態を props と Context で渡せるためである。
