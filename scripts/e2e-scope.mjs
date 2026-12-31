#!/usr/bin/env node
/**
 * pull request で E2E を実行するかを判定し、`run=true` か `run=false` を標準出力に書く。
 *
 * 引数は、比べる 2 つのコミット（base と head）。変えたファイルが全て `UNRELATED` に当たるときだけ `false` にする。
 * 差分を取れないとき、差分が空のときは `true` にする。
 */
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

/**
 * E2E の結果を変えないと確かめたファイル。
 * E2E とビルドが読む文書（docs/、DesignDoc.md、adr/、packages/ui の文書と .mdx、記事の本文、materials/samples/）は足さない。
 * ドキュメントサイトに載る文書は docs/ と、docs/ からのシンボリックリンクの先である。
 */
export const UNRELATED = [
  /^context\/.+\.md$/,
  /^AGENTS\.md$/,
  /^CONTRIBUTING\.md$/,
  /^README\.md$/,
  /^\.github\/pull_request_template\.md$/,
  /^infra\/README\.md$/,
  /^materials\/README\.md$/,
  /^apps\/(docs-site|preview|runtime-images|web)\/README\.md$/,
  /^packages\/(config|content-model|e2e|go-runtime|node-runtime)\/README\.md$/,
  /^packages\/(playground-project|runtime-bridge|sql-runtime|ui)\/README\.md$/,
];

/** 変えたファイルのパスの一覧から、E2E を実行するかを返す。 */
export function needsE2e(paths) {
  return paths.length === 0 || paths.some((path) => !UNRELATED.some((rule) => rule.test(path)));
}

/** 改名を、前のパスの削除と後のパスの追加にして、両方を返す。 */
export function changedPaths(base, head, cwd = process.cwd()) {
  return execFileSync("git", ["diff", "--no-renames", "--name-only", "-z", base, head, "--"], {
    cwd,
    encoding: "utf8",
  })
    .split("\0")
    .filter(Boolean);
}

/** 差分を取れないときは `true` を返す。 */
export function decide(base, head, cwd) {
  try {
    return needsE2e(changedPaths(base, head, cwd));
  } catch (error) {
    console.error(error.message);
    return true;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [base = "HEAD^1", head = "HEAD"] = parseArgs({ allowPositionals: true }).positionals;
  console.log(`run=${decide(base, head)}`);
}
