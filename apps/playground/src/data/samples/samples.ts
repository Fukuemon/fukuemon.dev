import { type PlaygroundProject, isEmbedId } from "@fukuemon/playground-project";

import { nodeDefaultProject, sqlDefaultProject } from "../project/defaults";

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
import "./style.css";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
`;

const STYLE = `:root {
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

const CART_APP = `import { useState } from "react";

import { ItemList } from "./ItemList.jsx";
import { Total } from "./Total.jsx";

const PRODUCTS = [
  { id: "apple", name: "りんご", price: 120 },
  { id: "bread", name: "食パン", price: 250 },
  { id: "milk", name: "牛乳", price: 210 },
];

// 数量は App が持ち、一覧と合計の両方に渡す（状態の持ち上げ）
export function App() {
  const [quantities, setQuantities] = useState({ apple: 1, bread: 0, milk: 2 });

  function changeQuantity(id, quantity) {
    setQuantities((current) => ({ ...current, [id]: Math.max(0, quantity) }));
  }

  return (
    <main>
      <h1>買い物かご</h1>
      <ItemList products={PRODUCTS} quantities={quantities} onChange={changeQuantity} />
      <Total products={PRODUCTS} quantities={quantities} />
    </main>
  );
}
`;

const CART_ITEM_LIST = `import { Item } from "./Item.jsx";

export function ItemList({ products, quantities, onChange }) {
  return (
    <ul>
      {products.map((product) => (
        <Item
          key={product.id}
          product={product}
          quantity={quantities[product.id]}
          onChange={(quantity) => onChange(product.id, quantity)}
        />
      ))}
    </ul>
  );
}
`;

const CART_ITEM = `export function Item({ product, quantity, onChange }) {
  return (
    <li>
      <span style={{ flex: 1 }}>
        {product.name}（{product.price} 円）
      </span>
      <button
        type="button"
        aria-label={product.name + "を 1 つ減らす"}
        disabled={quantity === 0}
        onClick={() => onChange(quantity - 1)}
      >
        −
      </button>
      <span aria-live="polite">{quantity}</span>
      <button
        type="button"
        aria-label={product.name + "を 1 つ増やす"}
        onClick={() => onChange(quantity + 1)}
      >
        ＋
      </button>
    </li>
  );
}
`;

const CART_TOTAL = `export function Total({ products, quantities }) {
  const count = products.reduce((sum, product) => sum + quantities[product.id], 0);
  const price = products.reduce(
    (sum, product) => sum + product.price * quantities[product.id],
    0,
  );
  return (
    <p>
      {count} 点、合計 <strong>{price.toLocaleString("ja-JP")} 円</strong>
    </p>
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
    "src/App.jsx": CART_APP,
    "src/ItemList.jsx": CART_ITEM_LIST,
    "src/Item.jsx": CART_ITEM,
    "src/Total.jsx": CART_TOTAL,
    "src/style.css": STYLE,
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
import { html } from "hono/html";

import { books } from "./routes/books.js";

const app = new Hono();

app.get("/", (c) =>
  c.html(html\`<!doctype html>
    <html lang="ja">
      <head>
        <meta charset="UTF-8" />
        <title>本の API</title>
        <style>
          body { font-family: system-ui, sans-serif; line-height: 1.6; max-width: 40rem; margin: 0 auto; padding: 1.5rem 1rem; }
          code { font-size: 0.875em; }
        </style>
      </head>
      <body>
        <h1>本の API</h1>
        <ul>
          <li><a href="/api/books">GET /api/books</a>: 本の一覧</li>
          <li><a href="/api/books?q=React">GET /api/books?q=React</a>: 題で絞り込む</li>
          <li><a href="/api/books/1">GET /api/books/1</a>: 1 冊を返す</li>
          <li><a href="/api/books/999">GET /api/books/999</a>: 無い本は 404</li>
          <li><code>POST /api/books</code>: 本を足す（JSON の <code>title</code> と <code>author</code>）</li>
        </ul>
      </body>
    </html>\`),
);

app.route("/api/books", books);

serve({ fetch: app.fetch, port: 3000 }, (info) => {
  console.log("http://localhost:" + info.port + " で待ち受けています");
});
`;

const HONO_BOOKS = `import { Hono } from "hono";

import { addBook, findBook, listBooks } from "../data.js";

export const books = new Hono();

books.get("/", (c) => c.json(listBooks(c.req.query("q"))));

books.get("/:id", (c) => {
  const book = findBook(Number(c.req.param("id")));
  if (!book) return c.json({ error: "本が見つかりません" }, 404);
  return c.json(book);
});

books.post("/", async (c) => {
  const body = (await c.req.json().catch(() => null)) ?? {};
  if (typeof body.title !== "string" || body.title.trim() === "") {
    return c.json({ error: "title を文字列で送ってください" }, 400);
  }
  return c.json(addBook(body.title.trim(), String(body.author ?? "")), 201);
});
`;

const HONO_DATA = `// データはメモリに持つので、サーバーを起動し直すと初期の 3 冊に戻る
const books = [
  { id: 1, title: "React ではじめる画面づくり", author: "山田" },
  { id: 2, title: "Hono で書く小さな API", author: "佐藤" },
  { id: 3, title: "SQL の集計入門", author: "鈴木" },
];

export function listBooks(query) {
  if (!query) return books;
  return books.filter((book) => book.title.includes(query));
}

export function findBook(id) {
  return books.find((book) => book.id === id);
}

export function addBook(title, author) {
  const book = { id: Math.max(0, ...books.map((b) => b.id)) + 1, title, author };
  books.push(book);
  return book;
}
`;

/** Hono の HTTP サーバーを、Node.js で動かすプロジェクト。ファイルを保存すると、node --watch がサーバーを起動し直す。 */
export const honoProject = {
  tool: "node",
  version: "sample-1",
  files: {
    "package.json": JSON.stringify(HONO_PACKAGE, null, 2) + "\n",
    "src/index.js": HONO_INDEX,
    "src/routes/books.js": HONO_BOOKS,
    "src/data.js": HONO_DATA,
  },
  open: "src/routes/books.js",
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

// メモはメモリに持つので、開発サーバーを起動し直すか、このファイルを保存すると初期の 3 件に戻る
let notes = [
  { id: 1, text: "牛乳を買う" },
  { id: 2, text: "Hono のルートを読む" },
  { id: 3, text: "React のフォームを直す" },
];
let nextId = 4;

const app = new Hono();

app.get("/api/notes", (c) => c.json(notes));

app.post("/api/notes", async (c) => {
  const body = (await c.req.json().catch(() => null)) ?? {};
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (text === "") return c.json({ error: "メモが空です" }, 400);
  const note = { id: nextId++, text };
  notes.push(note);
  return c.json(note, 201);
});

app.delete("/api/notes/:id", (c) => {
  const id = Number(c.req.param("id"));
  if (!notes.some((note) => note.id === id)) {
    return c.json({ error: "メモが見つかりません" }, 404);
  }
  notes = notes.filter((note) => note.id !== id);
  return c.body(null, 204);
});

export default app;
`;

const REACT_HONO_API = `// Hono の /api/notes を呼ぶ関数。失敗したときは、画面に出す文を持つ Error を投げる
async function request(path, init) {
  const response = await fetch(path, init);
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error ?? "通信に失敗しました（" + response.status + "）");
  }
  return response.status === 204 ? undefined : response.json();
}

export const fetchNotes = () => request("/api/notes");

export const createNote = (text) =>
  request("/api/notes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });

export const deleteNote = (id) => request("/api/notes/" + id, { method: "DELETE" });
`;

const REACT_HONO_APP = `import { useEffect, useState } from "react";

import { createNote, deleteNote, fetchNotes } from "./api.js";
import { NoteForm } from "./NoteForm.jsx";
import { NoteList } from "./NoteList.jsx";

export function App() {
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    // 後始末の後に返った古い一覧は、画面に反映しない
    let ignore = false;
    fetchNotes()
      .then((data) => !ignore && setNotes(data))
      .catch((e) => !ignore && setError(e.message))
      .finally(() => !ignore && setLoading(false));
    return () => {
      ignore = true;
    };
  }, []);

  // 追加できたかを返し、フォームは成功したときだけ入力欄を空にする
  async function add(text) {
    setError("");
    try {
      const note = await createNote(text);
      setNotes((current) => [...current, note]);
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    }
  }

  async function remove(id) {
    setError("");
    try {
      await deleteNote(id);
      setNotes((current) => current.filter((note) => note.id !== id));
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <main>
      <h1>メモ帳</h1>
      <NoteForm onAdd={add} disabled={loading} />
      {error && <p role="alert">{error}</p>}
      {loading ? <p>読み込み中…</p> : <NoteList notes={notes} onDelete={remove} />}
    </main>
  );
}
`;

const REACT_HONO_FORM = `import { useState } from "react";

// 一覧を読み込む間は、追加した結果が読み込んだ一覧で消えないように、disabled で追加を止める
export function NoteForm({ onAdd, disabled }) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (disabled || sending || text.trim() === "") return;
    setSending(true);
    // 失敗したときは、書いた本文を残して送り直せるようにする
    if (await onAdd(text)) setText("");
    setSending(false);
  }

  return (
    <form onSubmit={submit} style={{ display: "flex", gap: "0.5rem", marginBottom: "1rem" }}>
      <input
        aria-label="メモ"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="メモを書く"
        disabled={disabled || sending}
        style={{ flex: 1 }}
      />
      <button type="submit" disabled={disabled || sending}>
        追加
      </button>
    </form>
  );
}
`;

const REACT_HONO_LIST = `export function NoteList({ notes, onDelete }) {
  if (notes.length === 0) return <p>メモはありません。</p>;
  return (
    <ul>
      {notes.map((note) => (
        <li key={note.id}>
          <span style={{ flex: 1 }}>{note.text}</span>
          <button type="button" onClick={() => onDelete(note.id)}>
            削除
          </button>
        </li>
      ))}
    </ul>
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
    "src/api.js": REACT_HONO_API,
    "src/NoteForm.jsx": REACT_HONO_FORM,
    "src/NoteList.jsx": REACT_HONO_LIST,
    "src/style.css": STYLE,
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

/** 一覧のページと同じ順のサンプル。 */
export const SAMPLES: readonly Sample[] = [
  reactViteSample,
  reactHonoSample,
  honoSample,
  nodeHttpSample,
  postgresqlSample,
];

/** サンプルを開くページの URL。`runtimes` は、サンプルのプロジェクトの `tool` にする。 */
export const sampleUrl = (sample: Sample): string =>
  `/code/?runtimes=${sample.project.tool}&sample=${sample.id}`;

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
