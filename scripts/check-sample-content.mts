#!/usr/bin/env node
/**
 * 本番向けの出力に、サンプル記事の痕跡が無いことを確認する。ファイルのパスと中身に、サンプル記事のディレクトリの名前があれば失敗する。
 *
 * 使い方: node scripts/check-sample-content.mts <出力のディレクトリ>
 *
 * 終了コード: 0 は成功、1 は痕跡があるか、出力のディレクトリを確認できない
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { SAMPLE_CONTENT_DIRS } from "../apps/web/src/shared/sample-content.ts";

const ARGV_START = 2;
const EXIT_ERROR = 1;

/** 痕跡のあるファイルを、出力のディレクトリからのパスで返す。 */
function findSampleTraces(distDir: string): string[] {
  // constraint: ビルドしていない場所を指したときに、何も見ないまま成功させない
  if (!existsSync(join(distDir, "index.html"))) throw new Error(`${distDir}/index.html が無い`);
  return readdirSync(distDir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((file) => {
      const path = relative(distDir, file);
      const content = readFileSync(file);
      return SAMPLE_CONTENT_DIRS.some((dir) => path.includes(dir) || content.includes(dir));
    })
    .map((file) => relative(distDir, file))
    .sort();
}

try {
  const [distDir, ...rest] = process.argv.slice(ARGV_START);
  if (distDir === undefined || rest.length > 0)
    throw new Error("使い方: node scripts/check-sample-content.mts <出力のディレクトリ>");
  const traces = findSampleTraces(distDir);
  if (traces.length > 0) {
    console.error(
      `出力にサンプル記事の痕跡があります。本番の記事の本文かシリーズの名前が、サンプル記事のディレクトリの名前（${SAMPLE_CONTENT_DIRS.join("、")}）を含むときも失敗します。\n${traces.join("\n")}`,
    );
    process.exitCode = EXIT_ERROR;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = EXIT_ERROR;
}
