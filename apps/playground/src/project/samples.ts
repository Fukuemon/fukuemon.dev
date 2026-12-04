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

const HONO_PACKAGE = {
  name: "playground-hono",
  private: true,
  type: "module",
  scripts: { dev: "node --watch src/index.js" },
  dependencies: { hono: "4.13.19", "@hono/node-server": "2.1.11" },
};

const HONO_INDEX = `import { serve } from "@hono/node-server";
import { Hono } from "hono";

const app = new Hono();

app.get("/", (c) => c.html("<h1>Hello Hono</h1><p><a href=\\"/api/hello\\">/api/hello</a></p>"));
app.get("/api/hello", (c) => c.json({ message: "Hello Hono" }));

serve({ fetch: app.fetch, port: 3000 }, (info) => {
  console.log(\`http://localhost:\${info.port} で待ち受けています\`);
});
`;

/** Hono の HTTP サーバーを、Node.js で動かすプロジェクト。ファイルを保存すると、node --watch がサーバーを起動し直す。 */
export const honoProject = {
  tool: "node",
  version: "sample-1",
  files: {
    "package.json": JSON.stringify(HONO_PACKAGE, null, 2) + "\n",
    "src/index.js": HONO_INDEX,
  },
  open: "src/index.js",
  start: [{ command: "npm", args: ["run", "dev"], name: "サーバー" }],
} satisfies PlaygroundProject;

const REACT_HONO_PACKAGE = {
  name: "playground-react-hono",
  private: true,
  type: "module",
  scripts: { dev: "vite" },
  dependencies: { hono: "4.13.19", react: "19.3.1", "react-dom": "19.3.1" },
  devDependencies: {
    "@hono/vite-dev-server": "0.26.1",
    "@vitejs/plugin-react": "6.3.1",
    vite: "8.4.1",
  },
};

const REACT_HONO_VITE_CONFIG = `import devServer from "@hono/vite-dev-server";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    react(),
    // /api/ で始まるパスだけを Hono に渡し、ほかは Vite が画面を返す
    devServer({ entry: "server/index.js", exclude: [/^(?!\\/api\\/).*/] }),
  ],
  // ログの端末はほかのプロセスと共有するので、画面を消さない
  clearScreen: false,
});
`;

const REACT_HONO_SERVER = `import { Hono } from "hono";

const app = new Hono();

app.get("/api/hello", (c) => c.json({ message: "Hello Hono" }));

export default app;
`;

const REACT_HONO_APP = `import { useEffect, useState } from "react";

export function App() {
  const [message, setMessage] = useState("読み込み中");
  useEffect(() => {
    fetch("/api/hello")
      .then((response) => response.json())
      .then((data) => setMessage(data.message));
  }, []);
  return (
    <main>
      <h1>React と Hono</h1>
      <p>/api/hello の返事: {message}</p>
    </main>
  );
}
`;

/** React の画面と Hono の API を、1 つの Vite の開発サーバー（5173 番）で動かすプロジェクト。 */
export const reactHonoProject = {
  tool: "node",
  version: "sample-1",
  files: {
    "package.json": JSON.stringify(REACT_HONO_PACKAGE, null, 2) + "\n",
    "vite.config.js": REACT_HONO_VITE_CONFIG,
    "index.html": INDEX_HTML.replace(
      "<title>React（Vite）</title>",
      "<title>React と Hono</title>",
    ),
    "server/index.js": REACT_HONO_SERVER,
    "src/main.jsx": MAIN,
    "src/App.jsx": REACT_HONO_APP,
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

export const reactHonoSample: Sample = {
  id: "react-hono",
  name: "React と Hono",
  project: reactHonoProject,
  storageScope: "sample:react-hono",
};

export const honoSample: Sample = {
  id: "hono",
  name: "Hono",
  project: honoProject,
  storageScope: "sample:hono",
};

export const nodeHttpSample: Sample = {
  id: "node-http",
  name: "Node の HTTP サーバー",
  project: nodeDefaultProject,
};

export const postgresqlSample: Sample = {
  id: "postgresql",
  name: "PostgreSQL",
  project: sqlDefaultProject,
};

const SAMPLES: readonly Sample[] = [
  reactViteSample,
  reactHonoSample,
  honoSample,
  nodeHttpSample,
  postgresqlSample,
];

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
