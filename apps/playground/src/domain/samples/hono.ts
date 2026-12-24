import type { PlaygroundProject } from "@fukuemon/playground-project";

import packageLock from "../locks/hono/package-lock.json?raw";

const HONO_PACKAGE = {
  name: "playground-hono",
  private: true,
  type: "module",
  scripts: { dev: "node --watch src/index.js" },
  dependencies: { hono: "4.13.19", "@hono/node-server": "2.1.11" },
};

const JSON_INDENT = 2;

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
    "package.json": JSON.stringify(HONO_PACKAGE, null, JSON_INDENT) + "\n",
    "package-lock.json": packageLock,
    "src/index.js": HONO_INDEX,
    "src/routes/books.js": HONO_BOOKS,
    "src/data.js": HONO_DATA,
  },
  open: "src/routes/books.js",
  start: [{ command: "npm", args: ["run", "dev"], name: "サーバー" }],
} satisfies PlaygroundProject;
