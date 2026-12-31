#!/usr/bin/env node
/**
 * check-items.mjs の項目を実行する。
 *
 * - 引数なし: 全ての項目を順に実行する（`pnpm run check`）
 * - `--job <名前> [--shard <番号>/<総数>]`: CI の 1 つのジョブの項目を実行する
 * - `--matrix`: CI の matrix の JSON を書き出す
 *
 * 項目が失敗したら、その終了コードで止まる。一覧に誤りがあるときは、何も実行せずに失敗する。
 *
 * `base` の付いた項目があるジョブは、環境変数 `CHECK_BASE` の git の ref との差分だけを調べる。
 * 基点を取れないときは、何も実行せずに失敗する。引数なしの実行は `CHECK_BASE` を読まない。
 */
import { execFileSync, spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { items, jobs } from "./check-items.mjs";

/** 一覧とジョブの食い違いを文で返す。空なら食い違いは無い。 */
export function findProblems(itemList, jobMap) {
  const unknown = itemList
    .filter(({ job }) => !Object.hasOwn(jobMap, job))
    .map(({ script, job }) => `${script} のジョブ ${job} が jobs に無い`);
  const empty = Object.keys(jobMap)
    .filter((name) => !itemList.some(({ job }) => job === name))
    .map((name) => `ジョブ ${name} に項目が無い`);
  const missing = Object.entries(jobMap).flatMap(([name, { requires = [] }]) =>
    requires
      .filter((script) => !itemList.some((item) => item.script === script))
      .map((script) => `ジョブ ${name} が先に実行する ${script} が items に無い`),
  );
  return [...unknown, ...empty, ...missing];
}

/** CI の matrix の要素を返す。分けるジョブは、分けた数だけ要素を持つ。 */
export function buildMatrix(jobMap) {
  return Object.entries(jobMap).flatMap(([job, { apm = false, playwright = "", shards = 1 }]) =>
    Array.from({ length: shards }, (_, index) => {
      const shard = shards > 1 ? `${index + 1}/${shards}` : "";
      return { name: shard ? `${job} ${shard}` : job, job, shard, apm, playwright };
    }),
  );
}

/**
 * `ref` と HEAD の分岐点のコミットの SHA を返す。
 * react-doctor の `--base` は `^` を含む ref を受け付けないので、`HEAD^1` は SHA にして渡す。
 *
 * @throws {Error} `ref` が空のとき、分岐点を取れないとき
 */
export function findBase(ref, cwd = process.cwd()) {
  if (!ref) throw new Error("基点の環境変数 CHECK_BASE が空である");
  return execFileSync("git", ["merge-base", ref, "HEAD"], { cwd, encoding: "utf8" }).trim();
}

/**
 * 実行するコマンドの引数を順に返す。
 * `shard` は、分けるジョブの項目にだけ渡す。`--fully-parallel` を付けないと、Playwright はファイルの単位で分ける。
 * `base` は、ジョブを指定したときに、`base` の付いた項目にだけ渡す。
 *
 * @throws {Error} `job` が `jobMap` に無いとき、`shard` の有無がジョブの分け方と合わないとき、
 *   `base` の付いた項目があるのに `base` が無いとき
 */
export function planCommands(itemList, jobMap, job, shard, base) {
  if (job === undefined) return itemList.map(({ script }) => ["run", script]);
  if (!Object.hasOwn(jobMap, job)) throw new Error(`ジョブ ${job} は jobs に無い`);
  const { requires = [], shards = 1 } = jobMap[job];
  if (shards > 1 !== Boolean(shard)) {
    throw new Error(`ジョブ ${job} の分ける数は ${shards} で、--shard の指定と合わない`);
  }
  const extra = shard ? [`--shard=${shard}`, "--fully-parallel"] : [];
  const baseArgs = (item) => {
    if (!item.base) return [];
    if (!base) throw new Error(`${item.script} に渡す基点が無い`);
    return ["--base", base];
  };
  return [
    ...requires.map((script) => ["run", script]),
    ...itemList
      .filter((item) => item.job === job)
      .map((item) => ["run", item.script, ...baseArgs(item), ...extra]),
  ];
}

function main() {
  const { values } = parseArgs({
    options: { job: { type: "string" }, shard: { type: "string" }, matrix: { type: "boolean" } },
  });
  const problems = findProblems(items, jobs);
  if (problems.length > 0) {
    for (const problem of problems) console.error(problem);
    return 1;
  }
  if (values.matrix) {
    console.log(JSON.stringify({ include: buildMatrix(jobs) }));
    return 0;
  }
  const needsBase = items.some((item) => item.base && item.job === values.job);
  const base = needsBase ? findBase(process.env.CHECK_BASE) : undefined;
  for (const args of planCommands(items, jobs, values.job, values.shard || undefined, base)) {
    const { status } = spawnSync("pnpm", args, { stdio: "inherit" });
    if (status !== 0) return status ?? 1;
  }
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main();
}
