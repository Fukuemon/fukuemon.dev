import { ShaderChunk } from "three";
import { describe, expect, it } from "vitest";
import { minifyGlsl, minifyGlslPieces } from "./glsl-minify.logic";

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

  it.each([
    [
      "行のコメントの中の /* は、ブロックのコメントを始めない",
      "void main() { // /* old\n  gl_Position = vec4(1.0); /* keep */\n}",
      "void main(){gl_Position=vec4(1.0);}",
    ],
    [
      "行のコメントの中の /* は、後ろの */ までを消さない",
      "// x /* y\nfloat a;\n/* z */float b;",
      "float a;float b;",
    ],
    [
      "\\ で続く # の行があれば、元のまま返す",
      "#define TWICE(x) \\\n  ((x) * 2.0)\nfloat a;",
      "#define TWICE(x) \\\n  ((x) * 2.0)\nfloat a;",
    ],
    [
      "\\ で続く行の後ろがコメントでも、元のまま返す",
      "#define A 1 \\\n// c\nfloat a;",
      "#define A 1 \\\n// c\nfloat a;",
    ],
    [
      "CRLF の \\ で続く行があれば、元のまま返す",
      "#define A 1 \\\r\n + 2\r\nfloat a;",
      "#define A 1 \\\r\n + 2\r\nfloat a;",
    ],
    ["CRLF があれば、元のまま返す", "float  a;\r\nfloat  b;", "float  a;\r\nfloat  b;"],
    ["# の行の後ろの空白は、改行にしない", "#define N ", "#define N "],
    ["# の行の後の改行は、後ろがコメントでも残す", "#define A 1\n// c", "#define A 1\n"],
    ["\\ で終わる # の行は、元のまま返す", "#define A \\\n", "#define A \\\n"],
    ["閉じないブロックのコメントがあれば、元のまま返す", "float  a; /* b", "float  a; /* b"],
    ["# でない行が \\ で続けば、元のまま返す", "float  a = \\\n 1.0;", "float  a = \\\n 1.0;"],
  ])("%s", (_name, source, expected) => {
    expect(minifyGlsl(source)).toBe(expected);
  });

  it.each([
    [
      "改行を含む端は、改行を 1 つ残す",
      "\n  precision highp float;\n",
      "\nprecision highp float;\n",
    ],
    ["空白の端は、空白を 1 つ残す", " uniform float a; ", " uniform float a; "],
    ["空の文字列は、空のまま返す", "", ""],
  ])("つなげる文字列と字句がくっつかないように、%s", (_name, source, expected) => {
    expect(minifyGlsl(source)).toBe(expected);
  });

  it("詰めると別の字句になる空白は残す", () => {
    expect(minifyGlsl("a = b - -c + +d;")).toBe("a=b- -c+ +d;");
  });
});

describe("minifyGlslPieces", () => {
  it.each([
    ["# の行の後ろに埋め込みが続く", ["#define N ", "\nfloat a;"]],
    ["埋め込みの後ろに # の行が続く", ["#define TWO ", " .0 * 2.0\nfloat a;"]],
    ["行のコメントが埋め込みをまたぐ", ["float a; // ", "\nfloat b;"]],
    ["ブロックのコメントが埋め込みをまたぐ", ["float a; /* ", " */"]],
    ["断片の境目で行のコメントができる", ["void main(){ ", "/", "/ note\ngl_Position=vec4(1.);"]],
    ["断片の端が * の", ["a *", "b"]],
    ["断片の端にコメントがあり、改行を挟む", ["float a;\n/* c */", " // note\n float b;"]],
    ["断片の後ろの端にコメントがある", ["uniform /* t */", "float uA;"]],
    ["断片の前の端にコメントがある", ["float", "/* t */uA;"]],
    ["コメントだけの断片がある", ["a", "/* t */", "b"]],
    ["\\ を含む断片がある", ["#define A \\\n", "1"]],
  ])("%s ときは、詰めない", (_name, pieces) => {
    expect(minifyGlslPieces(pieces)).toBeNull();
  });

  it("コメントが端に無い断片は、端の空白と改行を残して詰める", () => {
    expect(minifyGlslPieces(["uniform ", "float  a;\n"])).toStrictEqual(["uniform ", "float a;\n"]);
  });
});

/** 1 文字ずつ読んで、コメントを除く */
function withoutComments(source: string): string {
  let result = "";
  let state: "code" | "line" | "block" = "code";
  for (let i = 0; i < source.length; i++) {
    const pair = source.slice(i, i + 2);
    if (state === "code") {
      if (pair === "//") state = "line";
      else if (pair === "/*") state = "block";
      if (state === "code") result += source.charAt(i);
      else i++;
    } else if (state === "line") {
      if (source.charAt(i) === "\n") {
        state = "code";
        result += "\n";
      }
    } else if (pair === "*/") {
      state = "code";
      result += " ";
      i++;
    }
  }
  return result;
}

/** コメントを除いた字句の並び。2 文字の演算子は 1 つの字句にする */
const tokens = (source: string): string[] =>
  withoutComments(source).match(/[\w.]+|\+\+|--|==|!=|<=|>=|&&|\|\||\S/g) ?? [];

const directives = (source: string): string[] =>
  withoutComments(source)
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("#"));

// constraint: three の WebGLProgram がループを展開する正規表現と同じにする。詰めた後も当たることを確かめるため
const UNROLL_LOOP =
  /#pragma unroll_loop_start\s+for\s*\(\s*int\s+i\s*=\s*(\d+)\s*;\s*i\s*<\s*(\d+)\s*;\s*i\s*\+\+\s*\)\s*{([\s\S]+?)}\s+#pragma unroll_loop_end/g;

describe("minifyGlsl と three のシェーダー", () => {
  const chunks = Object.entries(ShaderChunk);
  const count = (source: string) => [...source.matchAll(UNROLL_LOOP)].length;
  const resolve = (source: string) => source.replace(/\b(NUM|UNION)_\w+/g, "2");
  const loops = chunks.map(([, source]) => count(resolve(source)));

  it.each(chunks)("%s は、字句と # の行が変わらない", (_name, source) => {
    const squeezed = minifyGlsl(source);
    expect({ tokens: tokens(squeezed), directives: directives(squeezed) }).toStrictEqual({
      tokens: tokens(source),
      directives: directives(source),
    });
  });

  it("three のシェーダーには、展開するループがある", () => {
    expect(loops.some((n) => n > 0)).toBe(true);
  });

  it("展開するループは、詰めた後も three の正規表現に当たる", () => {
    expect(chunks.map(([, source]) => count(resolve(minifyGlsl(source))))).toStrictEqual(loops);
  });
});
