# AI のエージェントからの操作を WebMCP の API で登録し、MCP-B の polyfill と relay でも呼べるようにする

## 決定

- 操作は `document.modelContext.registerTool` で登録し、本番に origin trial のトークンを入れない。
- MCP-B の polyfill と relay につなぐスクリプトを、自分のサイトから配る。
- 操作は受け取った入力を操作の中で検証する。

## 理由（Why）

- 期限のあるトークンを更新する運用を持たないため。
- WebMCP の無いブラウザと、デスクトップの MCP のクライアントからも呼べるようにするため。
- ブラウザの `executeTool` は、`inputSchema` に合わない値もそのまま操作に渡す。

## 捨てた案とトレードオフ

- **不採用案:** origin trial のトークンを入れる案は、期限ごとにトークンの更新が要り、API が変わると訪問者に影響するので採らない。
- **不採用案:** WebMCP だけにする案は、Firefox と Safari とデスクトップの MCP のクライアントから呼べないので採らない。
- **不採用案:** ローカルの MCP のサーバーと WebSocket の橋渡しを自分で作る案は、作って保守する量が増えるので採らない。
- **受け入れた制約:** WebMCP は origin trial の段階で API が変わることがあり、変わったら登録のコードと polyfill のバージョンを直す。
- **受け入れた制約:** relay を通して呼ぶには、利用者が MCP のクライアントに relay を足す。

## 見直す条件

- WebMCP がブラウザに出荷されたときは、origin trial のトークンを入れない判断と登録のコードを確認し直す。
- MCP-B の polyfill か relay が使えなくなったときは、WebMCP の無いブラウザから呼ぶ手段を決め直す。

## 関連

- [AI からの操作の Design Doc](../design/features/ai-operations/DesignDoc.md)
- [fukuemon.dev PRD](../PRD.md)
- [ai-operations-permission](ai-operations-permission.md)
- [no-reader-identity](no-reader-identity.md)
- 出典: [Chrome: WebMCP Imperative API](https://developer.chrome.com/docs/ai/webmcp/imperative-api)
- 出典: [@mcp-b/global（npm）](https://www.npmjs.com/package/@mcp-b/global)
