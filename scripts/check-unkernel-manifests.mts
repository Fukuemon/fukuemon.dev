#!/usr/bin/env node
/**
 * 配信元が、教材ごとの起点 JSON を返すかを確認する。`<origin>/images/node/<教材の ID>.json` が、
 * HTTP 200 で、同じ materialId を持つことを見る。ネットワークに依存するので、`pnpm run check` には入れない。
 *
 * 使い方: pnpm run check:unkernel-manifests -- <origin> [--include-drafts]
 *
 * 既定では `published` の教材だけを確認し、`--include-drafts` で `draft` の記事の教材も確認する。
 *
 * 終了コード: 0 は成功、1 は引数の誤りか、確認に失敗した教材がある
 */

import { parseArgs } from "node:util";
import { listUnkernelMaterials } from "./unkernel-materials.mts";

const ARGV_START = 2;
const EXIT_ERROR = 1;
const HTTP_OK = 200;
const TIMEOUT_MS = 30_000;

/** 1 件の起点 JSON を取り、失敗の理由を返す。成功なら undefined。 */
async function problemOf(origin: string, materialId: string): Promise<string | undefined> {
  const url = new URL(`/images/node/${materialId}.json`, origin);
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (response.status !== HTTP_OK) return `HTTP ${response.status}`;
    const body: unknown = await response.json();
    const actual =
      typeof body === "object" && body !== null && "materialId" in body
        ? body.materialId
        : undefined;
    return actual === materialId ? undefined : `materialId が違う: ${String(actual)}`;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

async function main(argv: readonly string[]): Promise<void> {
  // constraint: pnpm は、区切りの `--` を取り除かずにスクリプトへ渡す(2026-12-24 に pnpm 10.27.0 で確認)
  const args = argv[0] === "--" ? argv.slice(1) : [...argv];
  const { values, positionals } = parseArgs({
    args,
    options: { "include-drafts": { type: "boolean" } },
    allowPositionals: true,
  });
  const [origin, ...rest] = positionals;
  if (origin === undefined || rest.length > 0 || !URL.canParse(origin))
    throw new Error("使い方: check:unkernel-manifests -- <origin> [--include-drafts]");
  const materials = listUnkernelMaterials().filter(
    (material) => values["include-drafts"] === true || material.status === "published",
  );
  const results = await Promise.all(
    materials.map(async ({ materialId }) => ({
      materialId,
      problem: await problemOf(origin, materialId),
    })),
  );
  for (const { materialId, problem } of results)
    console.log(problem === undefined ? `OK\t${materialId}` : `NG\t${materialId}\t${problem}`);
  if (results.some((result) => result.problem !== undefined)) process.exitCode = EXIT_ERROR;
}

try {
  await main(process.argv.slice(ARGV_START));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = EXIT_ERROR;
}
