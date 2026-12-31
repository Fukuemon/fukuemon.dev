import "../playground.css";

import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import type { SqlResponse } from "@fukuemon/sql-runtime";
import { EditorFrame, ToastProvider } from "@fukuemon/ui";
import { cleanup, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { nodeHttpSample } from "../domain/samples/samples";
import { Breadcrumbs } from "../features/ide/editor/Breadcrumbs.view";
import { codeEditorExtensions } from "../shared/code-editor/extensions";
import { ResultView } from "../shared/sql/result/ResultView";
import { SqlConsoleTabs } from "../shared/sql/SqlConsoleTabs";
import { nodeSession, renderNode } from "./notices-harness";

afterEach(cleanup);

const RESPONSE: SqlResponse = {
  ms: 1,
  results: [
    {
      fields: ["name"],
      fieldTypes: [25],
      rows: [["user-1"], ["user-2"], [null], ["日本語のセル"]],
      affectedRows: 0,
      totalRows: 4,
      truncated: false,
    },
  ],
};

describe("プレイグラウンドの文字と行の高さ", () => {
  it("部品の書体は system-ui を先にする", () => {
    expect(getComputedStyle(document.body).fontFamily.startsWith("system-ui,")).toBe(true);
    render(<Breadcrumbs path="src/server.js" />);
    const breadcrumbs = screen.getByRole("list", { name: "ファイルのパス" });
    expect(getComputedStyle(breadcrumbs).fontFamily.startsWith("system-ui,")).toBe(true);
  });

  it("コードの行は 21px で、行番号と上端がそろう", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: "const a = 1;\nconst b = 2;\nconst c = 3;",
        extensions: codeEditorExtensions({ label: "コード" }),
      }),
    });
    await document.fonts.ready;
    const lines = [...host.querySelectorAll(".cm-line")].map((el) => el.getBoundingClientRect());
    // constraint: CodeMirror の行番号の列の 1 つ目の要素は、列の幅を決めるための見えない要素である
    const gutters = [...host.querySelectorAll(".cm-lineNumbers .cm-gutterElement")]
      .slice(1)
      .map((el) => el.getBoundingClientRect());
    expect(lines).toHaveLength(3);
    for (const [index, line] of lines.entries()) {
      expect(line.height).toBeCloseTo(21.06, 1);
      expect(Math.abs((gutters[index]?.top ?? Number.NaN) - line.top)).toBeLessThan(1);
    }
    view.destroy();
    host.remove();
  });

  it("ファイルのタブは 13px の標準の太さの等幅にする", () => {
    render(
      <EditorFrame files={[{ id: "a", label: "index.js" }]} onSelect={() => undefined}>
        {() => null}
      </EditorFrame>,
    );
    const style = getComputedStyle(screen.getByRole("tab", { name: "index.js" }));
    expect(style.fontFamily).toContain("Noto Sans Mono");
    expect(style.fontWeight).toBe("400");
    expect(style.fontSize).toBe("13px");
  });

  it("結果の表の行は 28.5px で、結果の見出しは 12px の行高 1.4 にする", async () => {
    render(<ResultView response={RESPONSE} />);
    await document.fonts.ready;
    for (const row of screen.getAllByRole("row")) {
      expect(row.getBoundingClientRect().height).toBeCloseTo(28.5, 1);
    }
    const summary = getComputedStyle(screen.getByText(/実行しました/));
    expect(summary.fontSize).toBe("12px");
    expect(summary.lineHeight).toBe("16.8px");
  });

  it("狭い配置の結果の見出しの帯も 12px の行高 1.4 にする", () => {
    render(
      <ToastProvider>
        <SqlConsoleTabs
          embedded={false}
          input={null}
          mode="narrow"
          panes={{ selected: "result", onSelect: () => undefined }}
          resultSummary="8.4 ms で実行しました"
          results={null}
          rootRef={createRef<HTMLDivElement>()}
        />
      </ToastProvider>,
    );
    const summary = getComputedStyle(screen.getByText("8.4 ms で実行しました"));
    expect(summary.fontSize).toBe("12px");
    expect(summary.lineHeight).toBe("16.8px");
  });

  it.each([
    [1280, 800, "18px", "13px"],
    [390, 844, "17px", "13px"],
  ])(
    "%d×%d の教材の名前は %s の太字、「実行」は %s にする",
    async (width, height, nameSize, runSize) => {
      await page.viewport(width, height);
      await renderNode({ session: nodeSession() });
      const name = getComputedStyle(await screen.findByTestId("playground-code-project-name"));
      expect([name.fontSize, name.fontWeight]).toStrictEqual([nameSize, "700"]);
      expect(getComputedStyle(screen.getByTestId("playground-code-run")).fontSize).toBe(runSize);
    },
  );

  it.each([
    [1280, 800, "18px"],
    [390, 844, "17px"],
  ])("%d×%d のサンプルのメニューは %s の字で、高さ 44px にする", async (width, height, size) => {
    await page.viewport(width, height);
    await renderNode({ session: nodeSession({ sample: nodeHttpSample }) });
    const trigger = await screen.findByTestId("playground-code-sample-menu");
    expect(getComputedStyle(trigger).fontSize).toBe(size);
    expect(trigger.getBoundingClientRect().height).toBe(44);
  });
});
