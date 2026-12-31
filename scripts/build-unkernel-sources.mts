#!/usr/bin/env node
/**
 * ソースの控えの一覧（unkernel-sources.json）から、組ごとの tar を作る。
 *
 * 使い方: node scripts/build-unkernel-sources.mts --out <出力先> [--sources-dir <dir>]
 *
 * 出力は、R2 のキーと同じ `<出力先>/images/sources/<組>/<版>-<SHA-256 の先頭 8 桁>.tar` である。
 * --sources-dir の `<組>/<パス>` にあるファイルは取得せずに使う。無いファイルは入手先から取得する。
 * どちらのファイルも、できた tar も、一覧の SHA-256 と合わなければ失敗にする。
 *
 * 終了コード: 0 は成功、1 は入力の誤り、取得の失敗、SHA-256 の不一致
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { sha256Hex } from "./unkernel-images.mts";
import { buildSourceTar, readSources, sourcePath, sourceUrl } from "./unkernel-sources.mts";
import type { SourceGroup } from "./unkernel-sources.mts";

const SOURCES_FILE = fileURLToPath(new URL("./unkernel-sources.json", import.meta.url));
const ARGV_START = 2;
const EXIT_ERROR = 1;

/** 組のファイルを、手元にあれば読み、無ければ取得する。 */
async function readGroupFiles(
  group: SourceGroup,
  sourcesDir: string | undefined,
): Promise<ReadonlyMap<string, Uint8Array>> {
  const files = new Map<string, Uint8Array>();
  for (const file of group.files) {
    const local = sourcesDir === undefined ? undefined : join(sourcesDir, group.name, file.path);
    if (local !== undefined && existsSync(local)) {
      files.set(file.path, readFileSync(local));
      continue;
    }
    const url = sourceUrl(group, file);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`取得に失敗した（${response.status}）: ${url}`);
    files.set(file.path, new Uint8Array(await response.arrayBuffer()));
  }
  return files;
}

/** CLI の本体。組ごとに、パス、大きさ、SHA-256 を標準出力へ出す。 */
async function run(argv: readonly string[]): Promise<void> {
  const { values } = parseArgs({
    args: [...argv],
    options: { out: { type: "string" }, "sources-dir": { type: "string" } },
  });
  if (!values.out) throw new Error("必須の引数がない: --out");
  for (const group of readSources(SOURCES_FILE)) {
    const files = await readGroupFiles(group, values["sources-dir"]);
    const tar = buildSourceTar(group, (file) => files.get(file.path) ?? new Uint8Array());
    const sha256 = sha256Hex(tar);
    if (sha256 !== group.tar.sha256 || tar.byteLength !== group.tar.size)
      throw new Error(`tar が一覧と合わない: ${group.name}（${tar.byteLength} バイト、${sha256}）`);
    const target = join(values.out, "images", sourcePath(group));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, tar);
    process.stdout.write(`${sourcePath(group)}\t${tar.byteLength}\t${sha256}\n`);
  }
}

run(process.argv.slice(ARGV_START)).catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = EXIT_ERROR;
});
