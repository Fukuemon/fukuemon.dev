#!/usr/bin/env node
/**
 * トップの庭の場面のバンドルと、後から読み込む鯉と砂のファイルが、gzip で上限以内かを確認する。
 * 場面のバンドルからたどれるファイルが、dist/ に無いときも失敗する。
 * 場面のバンドルが静的に読むファイルは場面のバンドルの上限に、そのほかのファイルは鯉と砂の上限に足す。
 * ビルドした apps/web/dist/ を読むので、pnpm run build の後に流す。
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const EXIT_OVER_LIMIT = 1;
const EXIT_UNEXPECTED_BUNDLE = 2;

const DIR = "apps/web/dist/_astro";
const LIMIT = 160_000;
const KOI_LIMIT = 20_000;

const files = readdirSync(DIR).filter((f) => /^garden-entry\.adapter-.*\.js$/.test(f));
if (files.length !== 1) {
  console.error(`${DIR} に場面のバンドルが 1 つだけあるはずが、${files.length} 個あった`);
  process.exit(EXIT_UNEXPECTED_BUNDLE);
}
const entry = files[0];
const built = new Set(readdirSync(DIR));

/** 静的と動的の import の先を返す。圧縮後は、引用符がバッククォートになり、空白が無い */
const importsOf = (file) =>
  [
    ...readFileSync(join(DIR, file), "utf8").matchAll(
      /(\bimport\s*\(|\bimport|\bfrom)\s*["'`]\.\/([^"'`]+)["'`]/g,
    ),
  ].map(([, keyword, target]) => {
    if (!built.has(target)) {
      console.error(`${file} が読むファイルが ${DIR} に無い: ${target}`);
      process.exit(EXIT_UNEXPECTED_BUNDLE);
    }
    return { target, dynamic: keyword.endsWith("(") };
  });

const initial = new Set([entry]);
// constraint: Set は、走査の途中で足した要素も走査する
for (const file of initial) {
  for (const { target, dynamic } of importsOf(file)) if (!dynamic) initial.add(target);
}
const reached = new Set(initial);
for (const file of reached) {
  for (const { target } of importsOf(file)) reached.add(target);
}
const later = [...reached].filter((f) => !initial.has(f));

const koiFiles = later.filter((f) => /^garden-koi\.adapter-.*\.js$/.test(f));
if (koiFiles.length !== 1) {
  console.error(
    `場面のバンドルが読む鯉と砂のファイルが 1 つだけあるはずが、${koiFiles.length} 個あった`,
  );
  process.exit(EXIT_UNEXPECTED_BUNDLE);
}

const check = (name, targets, limit) => {
  const size = targets.reduce((sum, f) => sum + gzipSync(readFileSync(join(DIR, f))).length, 0);
  const label = `${name} ${targets.join(", ")}`;
  console.log(`${label} は gzip で ${size} バイトで、上限は ${limit} バイトである`);
  if (size > limit) {
    console.error(`${label} は上限の ${limit} バイトを超えた（${size} バイト）`);
    process.exit(EXIT_OVER_LIMIT);
  }
};
check("場面のバンドル", [...initial], LIMIT);
check("鯉と砂のファイル", later, KOI_LIMIT);
