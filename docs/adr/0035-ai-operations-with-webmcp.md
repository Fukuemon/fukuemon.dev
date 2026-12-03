# ADR-0035: AI のエージェントからの操作を WebMCP の API で登録し、MCP-B の polyfill と relay でも呼べるようにする

操作は `document.modelContext.registerTool` で登録し、本番に origin trial のトークンを入れず、MCP-B の polyfill と relay につなぐスクリプトを自分のサイトから配る。  
操作は受け取った入力を操作の中で検証する。  
期限のあるトークンを更新する運用を持たず、WebMCP の無いブラウザとデスクトップの MCP のクライアントからも呼べるようにするためである。
