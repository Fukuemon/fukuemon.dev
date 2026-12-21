import { describe, expect, it } from "vitest";

import { languageNameOf, languageOf } from "./language.logic";

describe("languageOf", () => {
  it.each([
    ["index.js", { kind: "javascript", jsx: false, typescript: false }],
    ["a.MJS", { kind: "javascript", jsx: false, typescript: false }],
    ["a.cjs", { kind: "javascript", jsx: false, typescript: false }],
    ["App.jsx", { kind: "javascript", jsx: true, typescript: false }],
    ["a.ts", { kind: "javascript", jsx: false, typescript: true }],
    ["a.mts", { kind: "javascript", jsx: false, typescript: true }],
    ["a.cts", { kind: "javascript", jsx: false, typescript: true }],
    ["App.tsx", { kind: "javascript", jsx: true, typescript: true }],
    ["package.json", { kind: "json" }],
    ["README.md", undefined],
    ["Makefile", undefined],
  ])("%s の言語は %o", (path, expected) => {
    expect(languageOf(path)).toStrictEqual(expected);
  });
});

describe("languageNameOf", () => {
  it.each([
    ["src/App.tsx", "TypeScript React"],
    ["a.MTS", "TypeScript"],
    ["index.js", "JavaScript"],
    ["App.jsx", "JavaScript React"],
    ["package.json", "JSON"],
    ["main.go", "Go"],
    ["style.css", "CSS"],
    ["index.html", "HTML"],
    ["README.md", "Markdown"],
    ["db/schema.sql", "SQL"],
    ["go.mod", "プレーンテキスト"],
    ["Makefile", "プレーンテキスト"],
    [".gitignore", "プレーンテキスト"],
    ["v1.2/Dockerfile", "プレーンテキスト"],
  ])("%s の言語の名前は %s", (path, expected) => {
    expect(languageNameOf(path)).toBe(expected);
  });
});
