#!/usr/bin/env node
/**
 * トップの庭の場面のバンドルと、後から読み込む鯉と砂のファイルが、gzip で上限以内かを確認する。
 * 場面のバンドルが読むファイルが、dist/ に無いときも失敗する。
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
const size = gzipSync(readFileSync(join(DIR, files[0]))).length;
console.log(`場面のバンドル ${files[0]} は gzip で ${size} バイトで、上限は ${LIMIT} バイトである`);
if (size > LIMIT) {
  console.error(`場面のバンドル ${files[0]} は上限の ${LIMIT} バイトを超えた（${size} バイト）`);
  process.exit(EXIT_OVER_LIMIT);
}

const entry = readFileSync(join(DIR, files[0]), "utf8");
const imported = new Set(
  [...entry.matchAll(/(?:import\(|from)\s*["'`]\.\/([^"'`]+)["'`]/g)].map((m) => m[1]),
);
const built = new Set(readdirSync(DIR));
const missing = [...imported].filter((f) => !built.has(f));
if (missing.length > 0) {
  console.error(`場面のバンドルが読むファイルが ${DIR} に無い: ${missing.join(", ")}`);
  process.exit(EXIT_UNEXPECTED_BUNDLE);
}
const koiFiles = [...imported].filter((f) => /^garden-koi\.adapter-.*\.js$/.test(f));
if (koiFiles.length !== 1) {
  console.error(
    `場面のバンドルが読む鯉と砂のファイルが 1 つだけあるはずが、${koiFiles.length} 個あった`,
  );
  process.exit(EXIT_UNEXPECTED_BUNDLE);
}
const koiSize = gzipSync(readFileSync(join(DIR, koiFiles[0]))).length;
console.log(
  `鯉と砂のファイル ${koiFiles[0]} は gzip で ${koiSize} バイトで、上限は ${KOI_LIMIT} バイトである`,
);
if (koiSize > KOI_LIMIT) {
  console.error(
    `鯉と砂のファイル ${koiFiles[0]} は上限の ${KOI_LIMIT} バイトを超えた（${koiSize} バイト）`,
  );
  process.exit(EXIT_OVER_LIMIT);
}
