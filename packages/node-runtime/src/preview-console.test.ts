import { runInNewContext } from "node:vm";

import { assert, describe, expect, it } from "vitest";

import { PREVIEW_CONSOLE_MESSAGE, parseConsoleRecord } from "./console-records";
import { previewConsoleScript } from "./preview-console";

const TOOL_ORIGIN = "https://play.example";

/** プレビューの iframe に似せた環境でスクリプトを動かし、送ったメッセージと、元の console に渡った引数を返す。 */
function runInPreview(page: string, { framed = true, failing = false } = {}) {
  const posted: { message: unknown; origin: string }[] = [];
  const logged: unknown[][] = [];
  class Node {
    nodeName = "#text";
  }
  class Element extends Node {
    localName = "div";
    id = "app";
    classList = ["a", "b"];
  }
  class Window {
    parent: unknown;
  }
  const window = new Window();
  const postMessage = (message: unknown, origin: string) => {
    if (failing) throw new Error("DataCloneError");
    posted.push({ message: structuredClone(message), origin });
  };
  window.parent = framed ? { postMessage } : window;
  const console = Object.fromEntries(
    ["debug", "log", "info", "warn", "error"].map((level) => [
      level,
      (...args: unknown[]) => {
        const copied: unknown = JSON.parse(JSON.stringify([level, ...args]));
        assert(isList(copied));
        logged.push(copied);
      },
    ]),
  );
  runInNewContext(`${previewConsoleScript(TOOL_ORIGIN)}\n${page}`, {
    window,
    console,
    Node,
    Element,
    Window,
  });
  return { posted, logged };
}

const isList = (value: unknown): value is unknown[] => Array.isArray(value);

describe("previewConsoleScript", () => {
  it("console.* の呼び出しを、記録の形にして、ツールのページの origin に送る", () => {
    const { posted } = runInPreview(`console.warn("w", { a: 1 });`);
    const anyTime: unknown = expect.any(Number);
    expect(
      posted.map(({ message, origin }) => ({
        origin,
        type:
          typeof message === "object" && message !== null && "type" in message
            ? message.type
            : undefined,
        record: parseConsoleRecord(message),
      })),
    ).toStrictEqual([
      {
        origin: TOOL_ORIGIN,
        type: PREVIEW_CONSOLE_MESSAGE,
        record: {
          level: "warn",
          time: anyTime,
          args: [
            { kind: "string", value: "w" },
            { kind: "object", entries: [{ key: "a", value: { kind: "number", value: 1 } }] },
          ],
        },
      },
    ]);
  });

  it("元の console も呼ぶ", () => {
    const { logged } = runInPreview(`console.warn("w", { a: 1 });`);
    expect(logged).toStrictEqual([["warn", "w", { a: 1 }]]);
  });

  it("要素を切った配列も、ツールのページが読める記録にして送る", () => {
    const { posted } = runInPreview(`console.log(Array.from({ length: 150 }, () => 0));`);
    const [array] = parseConsoleRecord(posted[0]?.message)?.args ?? [];
    expect(array?.kind === "array" && array.length).toBe(150);
  });

  it("DOM の要素とウィンドウを、文字にして送る", () => {
    const { posted } = runInPreview(`console.log(new Element(), new Node(), window);`);
    expect(parseConsoleRecord(posted[0]?.message)?.args).toStrictEqual([
      { kind: "text", value: "<div#app.a.b>" },
      { kind: "text", value: "#text" },
      { kind: "text", value: "Window" },
    ]);
  });

  it("iframe の外で開いたページでは、console を包まない", () => {
    const { posted, logged } = runInPreview(`console.log("x");`, { framed: false });
    expect({ posted, logged }).toStrictEqual({ posted: [], logged: [["log", "x"]] });
  });

  it("送るのに失敗しても、元の console を呼ぶ", () => {
    const { logged } = runInPreview(`console.error("e");`, { failing: true });
    expect(logged).toStrictEqual([["error", "e"]]);
  });

  it("埋める origin の < を逃がし、script 要素の中で切れないようにする", () => {
    expect(previewConsoleScript("https://a.example</script>").includes("</script>")).toBe(false);
  });

  it("ページのグローバルに名前を足さない", () => {
    const context = {
      window: { parent: { postMessage: () => undefined } },
      console: { log: () => undefined },
      module: { exports: "page" },
    };
    runInNewContext(previewConsoleScript(TOOL_ORIGIN), context);
    expect({ keys: Object.keys(context), exports: context.module.exports }).toStrictEqual({
      keys: ["window", "console", "module"],
      exports: "page",
    });
  });
});
