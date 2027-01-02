import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { Book } from "../data.ts";
import { books } from "./books.ts";

const post = (body: unknown) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

const list = async (): Promise<unknown> => (await books.request("/")).json();

const react: Book = { id: 1, title: "React ではじめる画面づくり", author: "山田" };
const initial: Book[] = [
  react,
  { id: 2, title: "Hono で書く小さな API", author: "佐藤" },
  { id: 3, title: "SQL の集計入門", author: "鈴木" },
];

// constraint: 本の一覧はモジュールが持つので、本を足すテストは最後に置く
describe("Hono のサンプルの本の API", () => {
  it("一覧、絞り込み、1 冊を JSON で返す", async () => {
    const all = await books.request("/");
    const filtered = await books.request("/?q=React");
    const one = await books.request("/1");
    assert.deepEqual([all.status, filtered.status, one.status], [200, 200, 200]);
    assert.deepEqual(await all.json(), initial);
    assert.deepEqual(await filtered.json(), [react]);
    assert.deepEqual(await one.json(), react);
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
      assert.deepEqual(await list(), initial);
    });
  }

  it("POST で本を足し、一覧に加える", async () => {
    const created = await books.request("/", post({ title: " 新しい本 ", author: "田中" }));
    assert.equal(created.status, 201);
    const added = { id: 4, title: "新しい本", author: "田中" };
    assert.deepEqual(await created.json(), added);
    assert.deepEqual(await list(), [...initial, added]);
  });
});
