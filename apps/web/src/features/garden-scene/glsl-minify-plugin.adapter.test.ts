import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { ShaderChunk } from "three";
import { parseAst } from "vite-plus";
import { describe, expect, it } from "vitest";
import { glslMinifyPlugin } from "./glsl-minify-plugin.adapter";
import { minifyGlsl } from "./glsl-minify.logic";

const run = (code: string, id: string) =>
  glslMinifyPlugin().transform.call({ parse: (source) => parseAst(source) }, code, id)?.code;

const THREE_ID = "/repo/node_modules/.pnpm/three@0.187.0/node_modules/three/build/three.module.js";
const ADAPTER_ID = "/repo/src/features/garden-scene/x.adapter.ts";

/** 出力にある文字列を全て集める */
function stringsOf(value: unknown): string[] {
  if (typeof value !== "object" || value === null) return [];
  if ("type" in value && value.type === "Literal" && "value" in value) {
    return typeof value.value === "string" ? [value.value] : [];
  }
  return Object.values(value).flatMap(stringsOf);
}

describe("glslMinifyPlugin", () => {
  it("three の ShaderChunk の文字列だけを詰め、ほかの文字列は変えない", () => {
    const code = [
      'var chunk = "#ifdef USE_A\\n\\tfloat a = 1.0;\\n#endif";',
      'const vertex$a = "void main() {\\n\\tgl_Position = vec4( 0.0 );\\n}";',
      'const message = "see  https://example.com  // note";',
      "const ShaderChunk = { chunk: chunk, meshbasic_vert: vertex$a };",
    ].join("\n");
    expect(run(code, THREE_ID)).toBe(
      [
        'var chunk = "#ifdef USE_A\\nfloat a=1.0;\\n#endif";',
        'const vertex$a = "void main(){gl_Position=vec4(0.0);}";',
        'const message = "see  https://example.com  // note";',
        "const ShaderChunk = { chunk: chunk, meshbasic_vert: vertex$a };",
      ].join("\n"),
    );
  });

  it("実物の three の ShaderChunk の値は、全て詰まる", () => {
    const file = join(dirname(createRequire(import.meta.url).resolve("three")), "three.module.js");
    const output = run(readFileSync(file, "utf8"), file) ?? "";
    const strings = new Set(stringsOf(parseAst(output)));
    const squeezed = Object.values(ShaderChunk).filter((source) => {
      const result = minifyGlsl(source);
      return result !== source && strings.has(result);
    });
    expect(squeezed.length).toBe(Object.keys(ShaderChunk).length);
  });

  it("庭の場面の外のファイルは変えない", () => {
    const code = 'const a = "float  a;"; const b = `void main() {\n  }`;';
    expect(run(code, "/repo/src/features/ink-gate/ink.adapter.ts")).toBeUndefined();
  });

  it.each([
    [
      "GLSL の目印を持つテンプレート文字列を詰め、目印の無いものは変えない",
      "const a = `void main() {\n  float b = 1.0;\n}`; const c = `a  b`;",
      "const a = `void main(){float b=1.0;}`; const c = `a  b`;",
    ],
    [
      "三項演算子の結果の文字列と、入れ子のテンプレートを詰め、条件の文字列は変えない",
      'const a = `void main() {\n  ${mode === "a + b" ? "x = 1.0 + 2.0;" : `y = ${n};`}\n}`;',
      'const a = `void main(){\n${mode === "a + b" ? "x=1.0+2.0;" : `y= ${n};`}\n}`;',
    ],
    [
      "関数の引数の文字列は変えない",
      'const a = `void main() {\n  ${pick("a + b")}\n}`;',
      'const a = `void main(){\n${pick("a + b")}\n}`;',
    ],
    [
      "行のコメントの中に埋め込みがあるテンプレートは詰めない",
      "const a = `void main() {\n  // ${label}\n}`;",
      "const a = `void main() {\n  // ${label}\n}`;",
    ],
    [
      "# の行に埋め込みが続くテンプレートは詰めない",
      "const a = `#define N ${n}\nvoid main() {\n}`;",
      "const a = `#define N ${n}\nvoid main() {\n}`;",
    ],
    [
      "埋め込みの後に # の行が続くテンプレートは詰めない",
      "const a = `#define TWO ${n} .0 * 2.0\nvoid main() {\n}`;",
      "const a = `#define TWO ${n} .0 * 2.0\nvoid main() {\n}`;",
    ],
    [
      "埋め込む文字列が # の行のまま終わるテンプレートは詰めない",
      'const a = `void main() {\n  ${on ? "#define N " : ""}1.0;\n}`;',
      'const a = `void main() {\n  ${on ? "#define N " : ""}1.0;\n}`;',
    ],
  ])("庭の場面の adapter は、%s", (_name, code, expected) => {
    expect(run(code, ADAPTER_ID)).toBe(expected);
  });
});
