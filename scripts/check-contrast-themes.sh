#!/usr/bin/env bash
# packages/ui のセマンティックトークンのコントラストを、ライト、OS の設定のダーク、Storybook のダークの 3 つの条件で確かめる。
# 手書きのトークン（--fd-color-…）と、JSON から作ったトークン（--app-color-…）の 2 系統を同じ条件で読む。
# ダークの値は semantic-dark.css と app-dark.css の 2 つのブロックにあり、check-contrast.mts は --root で渡したブロックだけを画面に効く値として読む。
set -euo pipefail
tokens=./packages/ui/src/tokens
dark_sources=("$tokens/primitive.css" "$tokens/semantic.css" "$tokens/semantic-dark.css")
app_sources=("$tokens/app.gen.css")
app_dark_sources=("$tokens/app.gen.css" "$tokens/app-dark.css")
media_dark='@media (prefers-color-scheme: dark) :root:not([data-theme="light"])'

node scripts/check-contrast.mts
node scripts/check-contrast.mts --root "$media_dark" "${dark_sources[@]}"
node scripts/check-contrast.mts --root '[data-theme="dark"]' "${dark_sources[@]}"

# build-tokens-css.mts は :root 以外のブロックを作らないので、app-dark.css の 2 つのダークブロックそれぞれが --app-dark-… の全てを同じ名前の --app-… に割り当てているかを先に見る
node --input-type=module -e '
import { readFileSync } from "node:fs";

const [genPath, darkPath] = process.argv.slice(1);
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");

const genCss = stripComments(readFileSync(genPath, "utf8"));
const expected = new Set(
  [...genCss.matchAll(/--app-dark-([a-z0-9-]+)\s*:/g)].map((m) => m[1]),
);
if (expected.size === 0) {
  console.error(`${genPath} から --app-dark-… が見つからない`);
  process.exit(1);
}

const darkCss = stripComments(readFileSync(darkPath, "utf8"));

function extractBlocks(src, headerPattern) {
  const blocks = [];
  let cursor = 0;
  while (cursor < src.length) {
    headerPattern.lastIndex = cursor;
    const match = headerPattern.exec(src);
    if (!match) break;
    const open = match.index + match[0].length - 1;
    let depth = 0;
    let close = -1;
    for (let i = open; i < src.length; i++) {
      if (src[i] === "{") depth++;
      else if (src[i] === "}") {
        depth--;
        if (depth === 0) {
          close = i;
          break;
        }
      }
    }
    if (close === -1) {
      console.error(`${darkPath} のブロックが閉じていない: ${match[0].trim()}`);
      process.exit(1);
    }
    blocks.push({ start: match.index, end: close + 1, body: src.slice(open + 1, close) });
    cursor = close + 1;
  }
  return blocks;
}

const mediaMatches = extractBlocks(darkCss, /@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)\s*\{/g);
const themeMatches = extractBlocks(darkCss, /\[data-theme\s*=\s*"dark"\]\s*\{/g);

const errors = [];
if (mediaMatches.length !== 1) {
  errors.push(`@media (prefers-color-scheme: dark) ブロックは 1 つ必要（実際: ${mediaMatches.length}）`);
}
if (themeMatches.length !== 1) {
  errors.push(`[data-theme="dark"] ブロックは 1 つ必要（実際: ${themeMatches.length}）`);
}

let leftover = darkCss;
for (const b of [...mediaMatches, ...themeMatches].sort((a, b) => b.start - a.start)) {
  leftover = leftover.slice(0, b.start) + leftover.slice(b.end);
}
if (/--app-/.test(leftover)) {
  errors.push(`2 つのダークブロックの外に --app- の宣言がある`);
}

function checkBlock(label, body) {
  const seen = new Set();
  for (const raw of body.split(";")) {
    const stmt = raw.trim();
    if (!stmt || stmt === "color-scheme: dark") continue;
    const m = /^--app-([a-z0-9-]+)\s*:\s*var\(\s*--app-dark-([a-z0-9-]+)\s*\)$/.exec(stmt);
    if (!m) {
      errors.push(`${label}: 不正な宣言: ${stmt}`);
      continue;
    }
    const [, lhs, rhs] = m;
    if (lhs !== rhs) {
      errors.push(`${label}: 左右のトークン名が一致しない: ${stmt}`);
      continue;
    }
    if (seen.has(lhs)) {
      errors.push(`${label}: 重複した宣言: --app-${lhs}`);
      continue;
    }
    seen.add(lhs);
  }
  for (const name of [...expected].sort()) {
    if (!seen.has(name)) errors.push(`${label}: 割り当て漏れ: --app-${name}`);
  }
  for (const name of [...seen].sort()) {
    if (!expected.has(name)) errors.push(`${label}: app.gen.css に無いトークン: --app-${name}`);
  }
}

if (mediaMatches.length === 1) {
  const rootMatches = extractBlocks(
    mediaMatches[0].body,
    /:root:not\(\s*\[data-theme\s*=\s*"light"\]\s*\)\s*\{/g,
  );
  if (rootMatches.length !== 1) {
    errors.push(`@media (prefers-color-scheme: dark) 内の :root:not([data-theme="light"]) ブロックは 1 つ必要（実際: ${rootMatches.length}）`);
  } else {
    const mediaLeftover =
      mediaMatches[0].body.slice(0, rootMatches[0].start) +
      mediaMatches[0].body.slice(rootMatches[0].end);
    if (/--app-/.test(mediaLeftover)) {
      errors.push(`@media (prefers-color-scheme: dark) の :root:not([data-theme="light"]) 外に --app- の宣言がある`);
    }
    checkBlock("@media (prefers-color-scheme: dark)", rootMatches[0].body);
  }
}
if (themeMatches.length === 1) {
  checkBlock("[data-theme=\"dark\"]", themeMatches[0].body);
}

if (errors.length > 0) {
  console.error("app-dark.css の割り当てが app-dark.tokens.json と食い違う");
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}
' "$tokens/app.gen.css" "$tokens/app-dark.css"

node scripts/check-contrast.mts --prefix --app-color- "${app_sources[@]}"
node scripts/check-contrast.mts --prefix --app-color- --root "$media_dark" "${app_dark_sources[@]}"
node scripts/check-contrast.mts --prefix --app-color- --root '[data-theme="dark"]' "${app_dark_sources[@]}"
