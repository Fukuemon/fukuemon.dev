#!/usr/bin/env node
// トップの庭の場面のバンドルが、gzip で上限以内かを確認する。
// ビルドした apps/web/dist/ を読むので、pnpm run build の後に流す。
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const EXIT_OVER_LIMIT = 1;
const EXIT_UNEXPECTED_BUNDLE = 2;

const DIR = "apps/web/dist/_astro";
const LIMIT = 160_000;

const files = readdirSync(DIR).filter((f) => /^scroll-garden-entry\.adapter-.*\.js$/.test(f));
if (readdirSync(DIR).some((f) => /^garden-entry\.adapter-.*\.js$/.test(f))) {
  console.error(`${DIR} に、古い庭の場面のバンドルがある`);
  process.exit(EXIT_UNEXPECTED_BUNDLE);
}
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
