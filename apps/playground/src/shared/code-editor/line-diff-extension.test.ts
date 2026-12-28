import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";

import { firstDiffPosition, lineDiffExtension } from "./line-diff-extension";

const LINES = "x\n".repeat(200_000);

const position = (base: string | undefined, doc: string) =>
  firstDiffPosition(
    EditorState.create({ doc, extensions: lineDiffExtension(base, () => undefined) }),
  );

describe("firstDiffPosition", () => {
  it("20 万行を足した新しいファイルでも、先頭の位置を返す", () => {
    expect(position(undefined, LINES)).toBe(0);
  });

  it("20 万行を消したファイルでも、先頭の位置を返す", () => {
    expect(position(LINES, "")).toBe(0);
  });
});
