# ADR-0030: 公開するスライドを、ビルドのときに静的な HTML にして /slides/<slug> に置き、記事には iframe で埋め込む

運営者は公開するスライドの Markdown を `apps/web/src/content/slides/<slug>.md` に置き、ビルドが `/slides/<slug>` の静的な HTML にする。  
ページ送りはリンクと CSS の `:target` で作り、記事には iframe で埋め込む。  
JavaScript を無効にしても前後に送れ、記事の CSS と Marp の CSS を分けるためである。
