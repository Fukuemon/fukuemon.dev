# ADR-0022: 訪問者の Go のプログラムを、別の origin の sandbox の iframe の中の Web Worker で動かし、外への HTTP を送らない

訪問者の Go のプログラムは、`go-sandbox.fukuemon.dev` から配る sandbox の iframe の中の Web Worker で動かす。  
iframe の文書の CSP で、同じ origin へのものも含めて HTTP のリクエストを送らせない。  
どちらも、コンパイルした Go のコードが `syscall/js` で、プレイグラウンドのストレージと外に届かないようにするためである。

## Considered Options

- Web Worker と同じ origin への HTTP のリクエストだけを通す: sandbox の iframe は opaque な origin になり、配信が CORS のヘッダを返さないと応答を読めないので、やめた。
