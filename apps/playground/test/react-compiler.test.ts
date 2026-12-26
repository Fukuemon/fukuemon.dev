import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { transformSync } from "@babel/core";
import babelPluginReactCompiler, {
  type LoggerEvent,
  type PluginOptions,
} from "babel-plugin-react-compiler";
import { describe, expect, it } from "vitest";

const TREE_VIEW_PATH = fileURLToPath(
  new URL("../../../packages/ui/src/base/TreeView/TreeView.tsx", import.meta.url),
);

const COMPILER_RUNTIME_IMPORT = /\bimport\b[^;\n]*\bfrom\s+["']react\/compiler-runtime["']/;

type CompileResult = {
  code: string;
  events: LoggerEvent[];
};

function compileWithReactCompiler(filename: string): CompileResult {
  const code = readFileSync(filename, "utf8");
  const events: LoggerEvent[] = [];
  const options: PluginOptions = {
    logger: {
      logEvent(_file, event) {
        events.push(event);
      },
    },
  };
  const result = transformSync(code, {
    filename,
    babelrc: false,
    configFile: false,
    parserOpts: { plugins: ["typescript", "jsx"] },
    plugins: [[babelPluginReactCompiler, options]],
  });
  if (!result?.code) throw new Error(`Babel transform returned empty output for ${filename}`);
  return { code: result.code, events };
}

describe("React Compiler", () => {
  it("TreeView を CompileSuccess でコンパイルし、CompileError が 0 件で runtime を import する", () => {
    const { code, events } = compileWithReactCompiler(TREE_VIEW_PATH);
    const errors = events.filter((event) => event.kind === "CompileError");
    const compiled = events
      .filter((event) => event.kind === "CompileSuccess")
      .map((event) => event.fnName);

    expect(events.length).toBeGreaterThan(0);
    expect(errors).toStrictEqual([]);
    expect(compiled).toContain("TreeView");
    expect(code).toMatch(COMPILER_RUNTIME_IMPORT);
  });
});
