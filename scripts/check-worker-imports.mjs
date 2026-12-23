#!/usr/bin/env node
// プレイグラウンドの DB の Web Worker のスクリプトが、ほかのスクリプトを読まない 1 つのファイルかを確認する。
// WebKit は Worker が読むスクリプトにも COEP を求め、COEP は /assets/pglite-worker-* にだけ返すためである。
// ビルドした apps/playground/dist/ を読むので、pnpm run build の後に流す。引数でディレクトリを替えられる。
// 終了コード: 0 は読み込みが無い、1 は読み込みがある、2 は Worker のスクリプトが見つからないか 2 つ以上ある
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const EXIT_FAILURE_CODE = 2;
const CONTEXT_BEFORE_CHARS = 40;
const CONTEXT_AFTER_CHARS = 60;

const DIR = process.argv[2] ?? "apps/playground/dist/assets";
const PATTERNS = [
  ["static import", /\bimport(?=\s*[{*"'`]|\s+[\w$])(?!\s*\.)/],
  ["re-export", /\bexport\s*(?:\*(?:\s*as\s+[\w$]+)?|\{[^}]*\})\s*from\s*["'`]/],
  ["dynamic import", /\bimport\s*\(/],
  ["importScripts", /\bimportScripts\s*\(/],
];

const files = existsSync(DIR)
  ? readdirSync(DIR).filter((f) => /^pglite-worker-.*\.js$/.test(f))
  : [];
if (files.length !== 1) {
  console.error(
    `${DIR} に DB の Web Worker のスクリプトが 1 つだけあるはずが、${files.length} 個あった`,
  );
  process.exit(EXIT_FAILURE_CODE);
}
const code = readFileSync(join(DIR, files[0]), "utf8");
const found = PATTERNS.flatMap(([name, re]) => {
  const match = re.exec(code);
  return match
    ? [
        `${name}: ${code.slice(Math.max(0, match.index - CONTEXT_BEFORE_CHARS), match.index + CONTEXT_AFTER_CHARS)}`,
      ]
    : [];
});
if (found.length > 0) {
  console.error(`${files[0]} に読み込みがある。Worker のビルドでチャンクを分けない設定を確認する`);
  for (const line of found) console.error(`  ${line}`);
  process.exit(1);
}
console.log(`${files[0]} は、ほかのスクリプトを読まない 1 つのファイルである`);
