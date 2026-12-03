# ADR-0032: スライドのテーマ、テンプレート、Marp の設定、ページを組み立てる関数を packages/slides に置く

スライドのエディタと `apps/web` のビルドが共有する処理を、`@fukuemon/slides` に置き、plugin のコードはエディタと別のサブパスから export する。  
2 つのアプリが同じテーマとページの組み立てを使い、エディタの JavaScript に plugin のコードを入れないためである。
