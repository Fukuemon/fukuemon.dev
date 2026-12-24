import { ShaderChunk } from "three";
import { describe, expect, it } from "vitest";
import { minifyGlsl } from "./glsl-minify.logic";

describe("minifyGlsl", () => {
  it("行頭の字下げ、改行、演算子の前後の空白を除く", () => {
    expect(minifyGlsl("void main() {\n  float a = 1.0 + 2.0;\n  return;\n}")).toBe(
      "void main(){float a=1.0+2.0;return;}",
    );
  });

  it("改行で区切った字句はつなげない", () => {
    expect(minifyGlsl("uniform\nfloat\nuA;")).toBe("uniform float uA;");
  });

  it("# で始まる行は、行の中を変えず、前後の改行を残す", () => {
    expect(minifyGlsl("float a;\n#define TWICE(x) ((x) * 2.0)\n#include <common>\nfloat b;")).toBe(
      "float a;\n#define TWICE(x) ((x) * 2.0)\n#include <common>\nfloat b;",
    );
  });

  it("行のコメントを除き、続きの行は残す", () => {
    expect(minifyGlsl("float a; // 説明\nfloat b; /* 複数\n行 */ float c;")).toBe(
      "float a;float b;float c;",
    );
  });

  it("端の空白は、つなげる文字列と字句がくっつかないように 1 文字残す", () => {
    expect(minifyGlsl("\n  precision highp float;\n")).toBe("\nprecision highp float;\n");
    expect(minifyGlsl(" uniform float a; ")).toBe(" uniform float a; ");
    expect(minifyGlsl("")).toBe("");
  });

  it("詰めると別の字句になる空白は残す", () => {
    expect(minifyGlsl("a = b - -c + +d;")).toBe("a=b- -c+ +d;");
  });
});

/** コメントを除いた字句の並び。2 文字の演算子は 1 つの字句にする */
const tokens = (source: string): string[] =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\/\/[^\n]*/g, "")
    .match(/[\w.]+|\+\+|--|==|!=|<=|>=|&&|\|\||\S/g) ?? [];

const directives = (source: string): string[] =>
  source
    .split("\n")
    .map((line) => line.replace(/\/\/.*$/, "").trim())
    .filter((line) => line.startsWith("#"));

// constraint: three の WebGLProgram がループを展開する正規表現と同じにする。詰めた後も当たることを確かめるため
const UNROLL_LOOP =
  /#pragma unroll_loop_start\s+for\s*\(\s*int\s+i\s*=\s*(\d+)\s*;\s*i\s*<\s*(\d+)\s*;\s*i\s*\+\+\s*\)\s*{([\s\S]+?)}\s+#pragma unroll_loop_end/g;

describe("minifyGlsl と three のシェーダー", () => {
  const chunks = Object.entries(ShaderChunk);

  it.each(chunks)("%s は、字句と # の行が変わらない", (_name, source) => {
    const squeezed = minifyGlsl(source);
    expect(tokens(squeezed)).toEqual(tokens(source));
    expect(directives(squeezed)).toEqual(directives(source));
  });

  it("展開するループは、詰めた後も three の正規表現に当たる", () => {
    const count = (source: string) => [...source.matchAll(UNROLL_LOOP)].length;
    const resolve = (source: string) => source.replace(/\b(NUM|UNION)_\w+/g, "2");
    const before = chunks.map(([, source]) => count(resolve(source)));
    expect(before.some((n) => n > 0)).toBe(true);
    expect(chunks.map(([, source]) => count(resolve(minifyGlsl(source))))).toEqual(before);
  });
});
