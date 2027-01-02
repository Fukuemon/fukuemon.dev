/** React（Vite）のサンプルの `index.html`。`/src/main.tsx` を読み込む。 */
export const INDEX_HTML = `<!doctype html>
<html lang="ja">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>React（Vite）</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`;

/** React のサンプルの入口。`./App.tsx` と `./style.css` を読み込み、`#root` に描く。 */
export const MAIN = `import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App.tsx";
import "./style.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
`;

/** React のサンプルの共通の CSS。OS の明暗に合わせるため、色はシステムカラーで指定する。 */
export const STYLE = `:root {
  font-family: system-ui, sans-serif;
  line-height: 1.6;
  color-scheme: light dark;
  color: CanvasText;
  background: Canvas;
}

body {
  margin: 0;
}

main {
  max-width: 40rem;
  margin: 0 auto;
  padding: 1.5rem 1rem;
}

h1 {
  font-size: 1.5rem;
  margin: 0 0 1rem;
}

ul {
  list-style: none;
  margin: 0;
  padding: 0;
}

li {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.75rem 0;
  border-bottom: 1px solid GrayText;
}

button,
input {
  font: inherit;
  padding: 0.375rem 0.75rem;
  border: 1px solid ButtonBorder;
  border-radius: 4px;
  background: Canvas;
  color: inherit;
}

button {
  cursor: pointer;
}

button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}
`;
