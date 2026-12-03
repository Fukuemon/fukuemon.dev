# ADR-0014: プレイグラウンドを 1 つのアプリとして play.fukuemon.dev の 1 つの Worker に置く

プレイグラウンドの全てのツールのページを、`play.fukuemon.dev` の 1 つの Worker に置く。  
ページが使う配信のうち、Go の sandbox（ADR-0022）とシェルの中継とイメージ（ADR-0023）は別の Worker に置く。  
訪問者から見て 1 つの場所にし、ツールの間で保存したデータを同じ origin で共有するためである。
