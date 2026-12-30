import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = fileURLToPath(new URL("../../../scripts/check-garden-bundle.mjs", import.meta.url));
const ENTRY = "garden-entry.adapter-a.js";
const KOI = "garden-koi.adapter-b.js";

/** gzip で 4 分の 3 ほどにしか縮まない文字列を返す */
const filler = (bytes: number) => `/*${randomBytes(bytes).toString("base64").slice(0, bytes)}*/`;

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

/** `files` を置いた `dist/_astro` で確認を実行し、終了コードを返す */
const check = (files: Record<string, string>): number | null => {
  const root = mkdtempSync(join(tmpdir(), "garden-bundle-"));
  roots.push(root);
  const dir = join(root, "apps/web/dist/_astro");
  mkdirSync(dir, { recursive: true });
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return spawnSync(process.execPath, [SCRIPT], { cwd: root }).status;
};

const entry = `const k=()=>import(\`./${KOI}\`);export{k};`;
const koi = `import{k}from"./${ENTRY}";`;

describe("check-garden-bundle", () => {
  it("入口と鯉のファイルがそろっていれば成功する", () => {
    expect(check({ [ENTRY]: entry, [KOI]: koi })).toBe(0);
  });

  it("副作用だけの import の先が無ければ失敗する", () => {
    expect(check({ [ENTRY]: `import"./shared.js";${entry}`, [KOI]: koi })).toBe(2);
  });

  it("鯉のファイルが読むファイルが無ければ失敗する", () => {
    expect(check({ [ENTRY]: entry, [KOI]: `${koi}import"./shared.js";` })).toBe(2);
  });

  it("鯉のファイルと、その先の合計が上限を超えれば失敗する", () => {
    const files = {
      [ENTRY]: entry,
      [KOI]: `${koi}import"./shared.js";${filler(16_000)}`,
      "shared.js": filler(16_000),
    };

    expect(check(files)).toBe(1);
  });

  it("入口が静的に読むファイルは、場面のバンドルの上限に足す", () => {
    const files = {
      [ENTRY]: `import"./shared.js";${entry}`,
      [KOI]: koi,
      "shared.js": filler(220_000),
    };

    expect(check(files)).toBe(1);
  });
});
