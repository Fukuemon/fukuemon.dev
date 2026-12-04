// プレイグラウンドの一覧に並ぶサンプル。apps/web/src/pages/playground/index.astro の並びと同じ順にする
export const PLAYGROUND_KINDS = ["フロントエンド", "バックエンド", "データベース"] as const;

export const PLAYGROUND_TOOLS = [
  {
    name: "React（Vite）",
    url: "https://play.fukuemon.dev/code/?runtimes=node&sample=react-vite",
    description: "React のコンポーネントを書き、Vite の開発サーバーで表示を確かめます。",
  },
  {
    name: "Node の HTTP サーバー",
    url: "https://play.fukuemon.dev/code/?runtimes=node&sample=node-http",
    description: "Node.js のコードを書き、サーバーをブラウザの中で動かします。",
  },
  {
    name: "SQL の集計",
    url: "https://play.fukuemon.dev/code/?runtimes=sql&sample=sql-aggregate",
    description: "PostgreSQL で SQL を実行し、結果と実行計画を見ます。",
  },
] as const;
