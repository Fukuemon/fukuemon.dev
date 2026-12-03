# ADR-0001: Go のコードを、Go のコンパイラとリンカの WASM でブラウザの中でビルドする

訪問者の Go のコードは、`cmd/compile` と `cmd/link` を js/wasm にした WASM でブラウザの中でコンパイルとリンクし、プログラムを Web Worker で動かす。  
言語と標準ライブラリが手元の Go と同じになり、インタプリタで動かなかった `iter` とジェネリックな関数が動くためである。  
外部のモジュール（`go get`）は対象にしない。

## Considered Options

- Yaegi のインタプリタの WASM で動かす: `iter` とジェネリックな関数が動かないので、やめた。

# apps/docs-site/adr/
