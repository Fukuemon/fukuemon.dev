import { type PlaygroundProject, isEmbedId } from "@fukuemon/playground-project";

import { nodeDefaultProject, sqlDefaultProject } from "./defaults";

const REACT_PACKAGE = {
  name: "playground-react",
  private: true,
  type: "module",
  scripts: { dev: "vite" },
  dependencies: { react: "19.3.1", "react-dom": "19.3.1" },
  devDependencies: { vite: "8.4.1", "@vitejs/plugin-react": "6.3.1" },
};

const VITE_CONFIG = `import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // ログの端末はほかのプロセスと共有するので、画面を消さない
  clearScreen: false,
});
`;

const INDEX_HTML = `<!doctype html>
<html lang="ja">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>React（Vite）</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>
`;

const MAIN = `import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App.jsx";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
`;

const APP = `import { useState } from "react";

export function App() {
  const [count, setCount] = useState(0);
  return (
    <main>
      <h1>Hello React</h1>
      <button type="button" onClick={() => setCount((value) => value + 1)}>
        {count} 回押しました
      </button>
    </main>
  );
}
`;

/** React のコンポーネントを、Vite の開発サーバーで動かすプロジェクト。開いた直後に、5173 番の開発サーバーを動かす。 */
export const reactViteProject = {
  tool: "node",
  version: "sample-1",
  files: {
    "package.json": JSON.stringify(REACT_PACKAGE, null, 2) + "\n",
    "vite.config.js": VITE_CONFIG,
    "index.html": INDEX_HTML,
    "src/main.jsx": MAIN,
    "src/App.jsx": APP,
  },
  open: "src/App.jsx",
  start: [{ command: "npm", args: ["run", "dev"], name: "開発サーバー" }],
} satisfies PlaygroundProject;

/**
 * `project` を付けずに開くプロジェクト。ページのクエリの `sample` で選ぶ。
 * storageScope は保存のキーの後ろの部分で、無いものは、サンプルを足す前と同じ固定のキーに保存する。
 */
export type Sample = {
  id: string;
  name: string;
  project: PlaygroundProject;
  storageScope?: string;
};

export const reactViteSample: Sample = {
  id: "react-vite",
  name: "React（Vite）",
  project: reactViteProject,
  // constraint: 埋め込みの ID の形（`a/b`）と重ならない値にする。記事のプロジェクトの保存と同じキーにならないためである
  storageScope: "sample:react-vite",
};

export const nodeHttpSample: Sample = {
  id: "node-http",
  name: "Node の HTTP サーバー",
  project: nodeDefaultProject,
};

export const sqlAggregateSample: Sample = {
  id: "sql-aggregate",
  name: "SQL の集計",
  project: sqlDefaultProject,
};

const SAMPLES: readonly Sample[] = [reactViteSample, nodeHttpSample, sqlAggregateSample];

/** `sample` の値のサンプル。知らない値では undefined を返す。 */
export const findSample = (id: string): Sample | undefined =>
  SAMPLES.find((sample) => sample.id === id);

/**
 * ページの URL のクエリから、保存のキーの後ろの部分を決める。`project` があれば埋め込みの ID に、無ければ `sample` のサンプルのものにする。
 * 形に合わない埋め込みの ID と知らない `sample` では、プロジェクトを開けないので undefined を返す。
 */
export function storageScopeOf(search: string): { scope: string | undefined } | undefined {
  const params = new URLSearchParams(search);
  const embedId = params.get("project");
  if (embedId !== null) return isEmbedId(embedId) ? { scope: embedId } : undefined;
  const id = params.get("sample");
  if (id === null) return { scope: undefined };
  const sample = findSample(id);
  return sample && { scope: sample.storageScope };
}
