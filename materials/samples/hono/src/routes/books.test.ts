import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { Book } from "../data.ts";
import { books } from "./books.ts";

const post = (body: unknown) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

const readBook = async (response: Response) => (await response.json()) as Book;
const readBooks = async (response: Response) => (await response.json()) as Book[];
const list = async () => readBooks(await books.request("/"));

// constraint: 本の一覧はモジュールが持つので、本を足すテストは最後に置く
describe("Hono のサンプルの本の API", () => {
  it("一覧、絞り込み、1 冊を JSON で返す", async () => {
    const all = await books.request("/");
    const filtered = await books.request("/?q=React");
    const one = await books.request("/1");
    assert.deepEqual([all.status, filtered.status, one.status], [200, 200, 200]);
    assert.equal((await readBooks(all)).length, 3);
    assert.deepEqual(await filtered.json(), [
      { id: 1, title: "React ではじめる画面づくり", author: "山田" },
    ]);
    assert.equal((await readBook(one)).id, 1);
  });

  it("無い本は、404 と error の JSON を返す", async () => {
    const response = await books.request("/999");
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: "本が見つかりません" });
  });

  for (const { label, body } of [
    { label: "title が無い", body: { author: "田中" } },
    { label: "JSON が null の", body: null },
  ]) {
    it(`${label} POST は、400 と error の JSON を返して足さない`, async () => {
      const response = await books.request("/", post(body));
      assert.equal(response.status, 400);
      assert.deepEqual(await response.json(), { error: "title を文字列で送ってください" });
      assert.equal((await list()).length, 3);
    });
  }

  it("POST で本を足し、一覧に加える", async () => {
    const created = await books.request("/", post({ title: " 新しい本 ", author: "田中" }));
    assert.equal(created.status, 201);
    const added = { id: 4, title: "新しい本", author: "田中" };
    assert.deepEqual(await created.json(), added);
    const all = await list();
    assert.equal(all.length, 4);
    assert.deepEqual(all.at(-1), added);
  });
});
