# ADR-0018: 実行環境ごとの package と、実行環境の間をつなぐ package を置き、記録を store で、操作を関数で公開する

実行環境の処理は実行環境ごとの package に、実行環境の間のつなぎは `@fukuemon/runtime-bridge` に置き、記録は `subscribe` と `getSnapshot` を持つ store で、操作は関数で公開する。  
実行環境の間の要求は全てページが中継する。  
画面が実行環境の実装に依らず、実行環境を差し替えても画面を作り直さずに済むためである。
