// プレイグラウンドの一覧に並ぶツール。apps/web/src/pages/playground/index.astro の並びと同じ順にする
export const PLAYGROUND_TOOLS = [
  {
    name: "Node",
    url: "https://play.fukuemon.dev/code/?runtimes=node",
    description: "Node.js のコードを書き、サーバーをブラウザの中で動かします。",
  },
  {
    name: "SQL",
    url: "https://play.fukuemon.dev/code/?runtimes=sql",
    description: "PostgreSQL で SQL を実行し、結果と実行計画を見ます。",
  },
] as const;
