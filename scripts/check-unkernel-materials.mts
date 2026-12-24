#!/usr/bin/env node
/**
 * unkernel の教材の一覧と、リポジトリのサンプル、記事の原稿、package-lock.json が食い違わないかを確認する。
 *
 * 使い方: pnpm run check:unkernel-materials
 *
 * 終了コード: 0 は成功、1 は食い違いがあるか、原稿を読めない
 */

import { findMaterialProblems, listUnkernelMaterials } from "./unkernel-materials.mts";

const EXIT_ERROR = 1;

function main(): void {
  const problems = findMaterialProblems();
  if (problems.length > 0) throw new Error(problems.join("\n"));
  for (const { materialId, status, lockPath } of listUnkernelMaterials())
    console.log(`${materialId}\t${status}\t${lockPath}`);
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = EXIT_ERROR;
}
