import { Hono } from "hono";

import { addBook, findBook, listBooks } from "../data.ts";

// リクエストの本文は、確かめるまで型が分からない
type NewBook = { title?: unknown; author?: unknown };

export const books = new Hono();

books.get("/", (c) => c.json(listBooks(c.req.query("q"))));

books.get("/:id", (c) => {
  const book = findBook(Number(c.req.param("id")));
  if (!book) return c.json({ error: "本が見つかりません" }, 404);
  return c.json(book);
});

books.post("/", async (c) => {
  const body = (await c.req.json<NewBook>().catch(() => null)) ?? {};
  if (typeof body.title !== "string" || body.title.trim() === "") {
    return c.json({ error: "title を文字列で送ってください" }, 400);
  }
  return c.json(addBook(body.title.trim(), String(body.author ?? "")), 201);
});
