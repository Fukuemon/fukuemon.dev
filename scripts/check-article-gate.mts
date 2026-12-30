#!/usr/bin/env node
/**
 * `main` と `develop` への pull request の確認を実行する。.github/workflows/article-gate.yml が、`main` のこのファイルを使う。
 *
 * 使い方: node check-article-gate.mts --root <pull request を取り出したディレクトリ> --base-ref <名前> --head-ref <名前>
 *         --base <コミット> --head <コミット> [--same-repository]
 *
 * 終了コード: 0 は成功、1 は確認の失敗か引数の誤り
 */

import { parseArgs } from "node:util";
import { pullRequestProblems } from "./article-gate.mts";

const ARGV_START = 2;
const EXIT_ERROR = 1;
const MAIN_REF = "refs/remotes/origin/main";

async function main(argv: readonly string[]): Promise<void> {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      root: { type: "string" },
      "base-ref": { type: "string" },
      "head-ref": { type: "string" },
      base: { type: "string" },
      head: { type: "string" },
      "same-repository": { type: "boolean" },
    },
  });
  const { root, base, head } = values;
  const baseRef = values["base-ref"];
  const headRef = values["head-ref"];
  if (!root || !baseRef || !headRef || !base || !head) throw new Error("引数が足りない");
  const problems = await pullRequestProblems({
    root,
    baseRef,
    headRef,
    base,
    head,
    sameRepository: values["same-repository"] === true,
    main: MAIN_REF,
  });
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) process.exitCode = EXIT_ERROR;
  else console.log("article-gate: OK");
}

try {
  await main(process.argv.slice(ARGV_START));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = EXIT_ERROR;
}
