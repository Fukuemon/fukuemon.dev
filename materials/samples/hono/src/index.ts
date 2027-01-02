import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { html } from "hono/html";

import { books } from "./routes/books.ts";

const app = new Hono();

app.get("/", (c) =>
  c.html(html`<!doctype html>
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
    </html>`),
);

app.route("/api/books", books);

serve({ fetch: app.fetch, port: 3000 }, (info) => {
  console.log("http://localhost:" + info.port + " で待ち受けています");
});
