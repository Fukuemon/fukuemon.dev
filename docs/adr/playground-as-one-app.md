# プレイグラウンドを 1 つのアプリとして play.fukuemon.dev の 1 つの Worker に置く

プレイグラウンドの全てのツールのページを、`play.fukuemon.dev` の 1 つの Worker に置く。  
ページが使う配信のうち、Go の sandbox（[go-sandbox-origin](go-sandbox-origin.md)）とシェルの中継とイメージ（[shell-pane-with-unkernel](shell-pane-with-unkernel.md)）は別の Worker に置く。  
訪問者から見て 1 つの場所にし、ツールの間で保存したデータを同じ origin で共有するためである。
