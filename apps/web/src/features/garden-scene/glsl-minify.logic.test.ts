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
