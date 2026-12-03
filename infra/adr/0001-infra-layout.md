# ADR-0001: infra/ をリポジトリのルートの直下に置き、modules/ と環境ごとのディレクトリを作らない

Terraform のコードは `packages/` に入れずリポジトリのルートの `infra/` に置き、`modules/` を作らず、環境をディレクトリで分けず staging を持たない。  
`packages/` はアプリから import される場所で、infra はどこからも import されず、対象が 1 アカウント、1 zone、1 サイトで括り出す重複が無いためである。
