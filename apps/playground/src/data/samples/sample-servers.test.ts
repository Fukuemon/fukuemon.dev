import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import type { PlaygroundProject } from "@fukuemon/playground-project";
import { afterAll, describe, expect, it } from "vitest";

import { honoProject } from "./hono";
import { reactHonoProject } from "./react-hono";

type FetchApp = { request: (path: string, init?: RequestInit) => Promise<Response> };

const appDir = fileURLToPath(new URL("../../..", import.meta.url));
const created: string[] = [];

// constraint: サンプルのファイルは apps/playground の node_modules の下に書く。サンプルの `import "hono"` を、devDependencies の hono で解決するためである
async function importSample(project: PlaygroundProject, entry: string): Promise<FetchApp> {
  const dir = await mkdtemp(join(appDir, "node_modules", ".sample-test-"));
  created.push(dir);
  for (const [path, content] of Object.entries(project.files)) {
    const file = join(dir, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content);
  }
  return import(pathToFileURL(join(dir, entry)).href) as Promise<FetchApp>;
}

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

afterAll(async () => {
  await Promise.all(created.map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("サンプルの hono の版", () => {
  it.each([
    ["Hono", honoProject],
    ["React と Hono", reactHonoProject],
  ])("%s のサンプルは、このテストが使う hono と同じ版を指す", async (_, project) => {
    const own = JSON.parse(await readFile(join(appDir, "package.json"), "utf8"));
    const sample = JSON.parse(project.files["package.json"] ?? "{}");
    expect(sample.dependencies.hono).toBe(own.devDependencies.hono);
  });
});

describe("Hono のサンプルの本の API", () => {
  const load = async () =>
    ((await importSample(honoProject, "src/routes/books.js")) as unknown as { books: FetchApp })
      .books;

  it("一覧、絞り込み、1 冊を JSON で返す", async () => {
    const books = await load();
    const all = await books.request("/");
    const filtered = await books.request("/?q=React");
    const one = await books.request("/1");
    expect([all.status, filtered.status, one.status]).toStrictEqual([200, 200, 200]);
    expect(await all.json()).toHaveLength(3);
    expect(await filtered.json()).toStrictEqual([
      { id: 1, title: "React ではじめる画面づくり", author: "山田" },
    ]);
    expect(await one.json()).toMatchObject({ id: 1 });
  });

  it("無い本は、404 と error の JSON を返す", async () => {
    const response = await (await load()).request("/999");
    expect(response.status).toBe(404);
    expect(await response.json()).toStrictEqual({ error: "本が見つかりません" });
  });

  it("POST で本を足し、一覧に加える", async () => {
    const books = await load();
    const created = await books.request("/", json({ title: " 新しい本 ", author: "田中" }));
    expect(created.status).toBe(201);
    expect(await created.json()).toStrictEqual({ id: 4, title: "新しい本", author: "田中" });
    const all = await (await books.request("/")).json();
    expect(all).toHaveLength(4);
    expect(all).toContainEqual({ id: 4, title: "新しい本", author: "田中" });
  });

  it.each([
    ["title が無い", { author: "田中" }],
    ["JSON が null の", null],
  ])("%s POST は、400 と error の JSON を返して足さない", async (_, body) => {
    const books = await load();
    const response = await books.request("/", json(body));
    expect(response.status).toBe(400);
    expect(await response.json()).toStrictEqual({ error: "title を文字列で送ってください" });
    expect(await (await books.request("/")).json()).toHaveLength(3);
  });
});

describe("React と Hono のサンプルのメモの API", () => {
  const load = async () =>
    ((await importSample(reactHonoProject, "server/index.js")) as unknown as { default: FetchApp })
      .default;

  it("初期の 3 件を返し、追加と削除を一覧に反映する", async () => {
    const app = await load();
    const list = async () => (await app.request("/api/notes")).json();
    const initial = await list();
    expect(initial).toHaveLength(3);
    const created = await app.request("/api/notes", json({ text: "テストのメモ" }));
    expect(created.status).toBe(201);
    expect(await created.json()).toStrictEqual({ id: 4, text: "テストのメモ" });
    expect(await list()).toStrictEqual([...initial, { id: 4, text: "テストのメモ" }]);
    const removed = await app.request("/api/notes/4", { method: "DELETE" });
    expect(removed.status).toBe(204);
    expect(await list()).toStrictEqual(initial);
  });

  it.each([
    ["空白だけのメモ", { text: "  " }],
    ["JSON の null", null],
  ])("%s の POST は、400 と error の JSON を返して足さない", async (_, body) => {
    const app = await load();
    const response = await app.request("/api/notes", json(body));
    expect(response.status).toBe(400);
    expect(await response.json()).toStrictEqual({ error: "メモが空です" });
    expect(await (await app.request("/api/notes")).json()).toHaveLength(3);
  });

  it("無いメモの削除は、404 と error の JSON を返す", async () => {
    const missing = await (await load()).request("/api/notes/999", { method: "DELETE" });
    expect(missing.status).toBe(404);
    expect(await missing.json()).toStrictEqual({ error: "メモが見つかりません" });
  });
});
