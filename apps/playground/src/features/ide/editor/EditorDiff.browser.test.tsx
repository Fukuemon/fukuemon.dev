import "../../../playground.css";

import { SearchQuery, openSearchPanel, setSearchQuery } from "@codemirror/search";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cdp } from "vitest/browser";

import { codeEditorExtensions } from "../../../shared/code-editor/extensions";
import { lineDiffExtension } from "../../../shared/code-editor/line-diff-extension";

describe("差分のあるエディタの検索の一致", () => {
  let view: EditorView | undefined;

  afterEach(() => {
    view?.destroy();
    view?.dom.remove();
  });

  it("変更した行の上の一致にも下線を引く", () => {
    view = new EditorView({
      parent: document.body,
      state: EditorState.create({
        doc: "const port = 4000;",
        extensions: [
          codeEditorExtensions({ label: "エディタ" }),
          lineDiffExtension("const port = 3000;", () => undefined),
        ],
      }),
    });
    openSearchPanel(view);
    view.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search: "port" })) });

    const match = view.dom.querySelector(".cm-diffLine-change .cm-searchMatch");
    if (!match) throw new Error("変更した行の上の一致が無い");
    expect(getComputedStyle(match).textDecorationLine).toBe("underline");
  });
});

// constraint: cdp() の型に send() が付くのはプロバイダの型を読み込んだときだけで、このプロジェクトの tsc では付かない
type CdpSend = { send: (method: string, params: object) => Promise<unknown> };

const isCdpSend = (session: unknown): session is CdpSend =>
  typeof session === "object" && session !== null && "send" in session;

const setForcedColors = (value: "active" | "none") => {
  const session: unknown = cdp();
  if (!isCdpSend(session)) throw new Error("CDP のセッションが send を持たない");
  return session.send("Emulation.setEmulatedMedia", {
    features: [{ name: "forced-colors", value }],
  });
};

describe("差分のあるエディタの forced-colors: active", () => {
  let view: EditorView | undefined;

  beforeEach(async () => {
    await setForcedColors("active");
  });

  afterEach(async () => {
    view?.destroy();
    view?.dom.remove();
    await setForcedColors("none");
  });

  it("左端の追加と変更の印を文字で出し、地の色と違う色にする", () => {
    view = new EditorView({
      parent: document.body,
      state: EditorState.create({
        doc: "const port = 4000;\nconst host = 1;\nconst added = 2;",
        extensions: [
          codeEditorExtensions({ label: "エディタ" }),
          lineDiffExtension("const port = 3000;\nconst host = 1;", () => undefined),
        ],
      }),
    });
    const canvas = getComputedStyle(document.body).backgroundColor;
    const signOf = (kind: string) => {
      const sign = view?.dom.querySelector(`.cm-diffSign-${kind}-text`);
      if (!sign) throw new Error(`${kind} の印が無い`);
      return { text: sign.textContent, shown: getComputedStyle(sign).color !== canvas };
    };

    expect({ add: signOf("add"), change: signOf("change") }).toStrictEqual({
      add: { text: "+", shown: true },
      change: { text: "~", shown: true },
    });
  });
});
