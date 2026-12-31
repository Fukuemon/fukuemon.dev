# AI のエージェントからの操作を WebMCP の API で登録し、MCP-B の polyfill と relay でも呼べるようにする

## 決定

- 操作は `document.modelContext.registerTool` で登録し、本番に origin trial のトークンを入れない。
- MCP-B の polyfill と relay に接続するスクリプトを自サイトから配信する。
- 各操作は、受け取った入力を自身の内部で検証する。

## 理由（Why）

- 期限のあるトークンを更新する運用を持たないため。
- WebMCP に対応していないブラウザと、デスクトップの MCP クライアントからも呼べるようにするため。
- ブラウザの `executeTool` は `inputSchema` に合わない値もそのまま操作に渡すため。

## 捨てた案とトレードオフ

- **不採用案**: origin trial のトークンを入れる案は、期限ごとにトークンの更新が必要で、API が変わると訪問者に影響するため採用しない。
- **不採用案**: WebMCP だけにする案は、Firefox、Safari、デスクトップの MCP クライアントから呼べないため採用しない。
- **不採用案**: ローカルの MCP サーバーと WebSocket の橋渡しを自作する案は、実装と保守の量が増えるため採用しない。
- **受け入れた制約**: WebMCP は origin trial の段階で API が変わることがあり、変わった場合は登録コードと polyfill のバージョンを修正する。
- **受け入れた制約**: relay を通して呼ぶには、利用者が MCP クライアントに relay を追加する。

## 見直す条件

- WebMCP がブラウザに出荷されたときは、origin trial のトークンを入れない判断と登録コードを再確認する。
- MCP-B の polyfill か relay が使えなくなったときは、WebMCP に対応していないブラウザから呼ぶ手段を決め直す。

## 関連

- [AI からの操作の Design Doc](../design/features/ai-operations/DesignDoc.md)
- [fukuemon.dev PRD](../PRD.md)
- [ai-operations-permission](ai-operations-permission.md)
- [no-reader-identity](no-reader-identity.md)
- 出典: [Chrome: WebMCP Imperative API](https://developer.chrome.com/docs/ai/webmcp/imperative-api)
- 出典: [@mcp-b/global（npm）](https://www.npmjs.com/package/@mcp-b/global)
