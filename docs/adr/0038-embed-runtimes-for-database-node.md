# ADR-0038: 記事の iframe の runtimes に埋め込みの設定の tool を写し、DB を使う Node のプロジェクトには sql を足す

`apps/web` は、記事の iframe の URL を `/code/?runtimes=<runtimes>&project=<埋め込みの ID>` で組む。  
`<runtimes>` には埋め込みの設定の `tool` を写し、`tool` が `node` で `database` が `true` のプロジェクトでは `node,sql` にする。  
画面が `runtimes` で選んだペインだけを出す規則を変えずに、DB を使う Node の記事で、読者が Node のコードと同じ DB を SQL のペインで読めるようにするためである。

## Considered Options

- `tool` を写し、画面が DB を使う Node のプロジェクトで SQL のペインを足す: `runtimes` で出すペインを選ぶ規則に例外ができるので、やめた。
- `tool` を写し、記事の SQL のタブの節を消す: 読者が、Node のコードと同じ DB を SQL で読む手順を失うので、やめた。
