import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import type { PlaygroundProject } from "@fukuemon/playground-project";
import { afterAll, assert, describe, expect, it } from "vitest";

import { reactHonoProject } from "./react-hono";

type FetchApp = { request: (path: string, init?: RequestInit) => Promise<Response> };

const appDir = fileURLToPath(new URL("../../..", import.meta.url));
const created: string[] = [];

const property = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;

const isFetchApp = (value: unknown): value is FetchApp =>
  typeof property(value, "request") === "function";

const isList = (value: unknown): value is unknown[] => Array.isArray(value);

// constraint: サンプルのファイルは apps/playground の node_modules の下に書く。サンプルの `import "hono"` を、devDependencies の hono で解決するためである
async function importSample(
  project: PlaygroundProject,
  entry: string,
  exportName: string,
): Promise<FetchApp> {
  const dir = await mkdtemp(join(appDir, "node_modules", ".sample-test-"));
  created.push(dir);
  for (const [path, content] of Object.entries(project.files)) {
    const file = join(dir, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content);
  }
  // constraint: Node は node_modules の下の .ts を実行しないので、型を取り除いた .mjs を読み込む
  const script = join(dir, `${entry}.mjs`);
  await writeFile(script, stripTypeScriptTypes(project.files[entry] ?? ""));
  const module: unknown = await import(pathToFileURL(script).href);
  const app = property(module, exportName);
  assert(isFetchApp(app));
  return app;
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
  it("React と Hono のサンプルは、このテストが使う hono と同じ版を指す", async () => {
    const own: unknown = JSON.parse(await readFile(join(appDir, "package.json"), "utf8"));
    const sample: unknown = JSON.parse(reactHonoProject.files["package.json"] ?? "{}");
    const version = property(property(own, "devDependencies"), "hono");
    expect(version).toBeTypeOf("string");
    expect(property(property(sample, "dependencies"), "hono")).toBe(version);
  });
});

describe("React と Hono のサンプルのメモの API", () => {
  const load = () => importSample(reactHonoProject, "server/index.ts", "default");

  it("初期の 3 件を返し、追加と削除を一覧に反映する", async () => {
    const app = await load();
    const list = async (): Promise<unknown> => (await app.request("/api/notes")).json();
    const initial: unknown = await list();
    assert(isList(initial));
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
