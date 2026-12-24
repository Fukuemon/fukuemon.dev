/**
 * screen-frontmatter.ts の単体テスト。
 *
 * 実行: node --test packages/screens/skills/write-screen-spec/assets/adapters/playwright/screen-frontmatter.test.mts
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseFrontmatterKeyValue,
  readFrontmatterKind,
  unquoteScalar,
} from "./screen-frontmatter.ts";

test("parseFrontmatterKeyValue はコロンの前後の空白を許し、値の引用符を残す", () => {
  assert.deepEqual(parseFrontmatterKeyValue("kind : dialog"), { key: "kind", rawValue: "dialog" });
  assert.deepEqual(parseFrontmatterKeyValue('kind: "dialog"  '), {
    key: "kind",
    rawValue: '"dialog"',
  });
  assert.deepEqual(parseFrontmatterKeyValue("roles:"), { key: "roles", rawValue: "" });
  assert.equal(parseFrontmatterKeyValue("kind：dialog"), undefined);
  assert.equal(parseFrontmatterKeyValue("- admin"), undefined);
});

test("unquoteScalar は両端がそろった引用符だけを外す", () => {
  assert.equal(unquoteScalar(' "dialog" '), "dialog");
  assert.equal(unquoteScalar("'dialog'"), "dialog");
  assert.equal(unquoteScalar('"dialog'), '"dialog');
});

test("readFrontmatterKind は引用符と空白の付いた kind を読み、複数あれば最後の空でない値を使う", () => {
  assert.equal(readFrontmatterKind('---\nid: a\nkind: "dialog"\n---\n# 見出し\n'), "dialog");
  assert.equal(readFrontmatterKind("---\r\nkind : dialog\r\n---\r\n"), "dialog");
  assert.equal(readFrontmatterKind("---\nkind: dialog\nkind:\n---\n"), "dialog");
  assert.equal(readFrontmatterKind("---\nkind: screen\nkind: dialog\n---\n"), "dialog");
});

test("readFrontmatterKind は frontmatter が無いか閉じていないとき、本文の kind を読まない", () => {
  assert.equal(readFrontmatterKind("# 見出し\nkind: dialog\n"), undefined);
  assert.equal(readFrontmatterKind("---\nkind: dialog\n# 見出し\n"), undefined);
  assert.equal(readFrontmatterKind("---\nid: a\n---\nkind: dialog\n"), undefined);
});
