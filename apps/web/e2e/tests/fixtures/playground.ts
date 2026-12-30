/** プレイグラウンドの一覧に並ぶサンプル。apps/web/src/pages/playground/index.astro の並びと同じ順にする。 */
export const PLAYGROUND_TOOLS = [
  {
    name: "React（Vite）",
    url: "https://play.fukuemon.dev/code/?runtimes=node&sample=react-vite",
    description: "React のコンポーネントを書き、Vite の開発サーバーで表示を確かめます。",
    technologies: ["React", "Vite"],
  },
  {
    name: "React と Hono",
    url: "https://play.fukuemon.dev/code/?runtimes=node&sample=react-hono",
    description: "React の画面から Hono の API を呼び、1 つの Vite の開発サーバーで動かします。",
    technologies: ["React", "Vite", "Hono"],
  },
  {
    name: "Hono",
    url: "https://play.fukuemon.dev/code/?runtimes=node&sample=hono",
    description: "Hono で HTTP サーバーを書き、ブラウザの中の Node.js で動かします。",
    technologies: ["Hono", "Node.js"],
  },
  {
    name: "Node の HTTP サーバー",
    url: "https://play.fukuemon.dev/code/?runtimes=node&sample=node-http",
    description: "Node.js のコードを書き、サーバーをブラウザの中で動かします。",
    technologies: ["Node.js"],
  },
  {
    name: "PostgreSQL",
    url: "https://play.fukuemon.dev/code/?runtimes=sql&sample=postgresql",
    description: "PostgreSQL で SQL を実行し、結果と実行計画を見ます。",
    technologies: ["PostgreSQL"],
  },
] as const;
