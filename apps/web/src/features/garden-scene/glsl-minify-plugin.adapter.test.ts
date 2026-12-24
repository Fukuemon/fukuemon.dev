import { parseAst } from "vite-plus";
import { describe, expect, it } from "vitest";
import { glslMinifyPlugin } from "./glsl-minify-plugin.adapter";

const run = (code: string, id: string) =>
  glslMinifyPlugin().transform.call({ parse: (source) => parseAst(source) }, code, id)?.code;

const THREE_ID = "/repo/node_modules/.pnpm/three@0.187.0/node_modules/three/build/three.module.js";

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

  it("庭の場面の外のファイルは変えない", () => {
    const code = 'const a = "float  a;"; const b = `void main() {\n  }`;';
    expect(run(code, "/repo/src/features/ink-gate/ink.adapter.ts")).toBeUndefined();
  });

  it("庭の場面の adapter は、GLSL の目印を持つテンプレート文字列を詰める", () => {
    const code = "const a = `void main() {\n  float b = 1.0;\n}`; const c = `a  b`;";
    expect(run(code, "/repo/src/features/garden-scene/x.adapter.ts")).toBe(
      "const a = `void main(){float b=1.0;}`; const c = `a  b`;",
    );
  });
});
