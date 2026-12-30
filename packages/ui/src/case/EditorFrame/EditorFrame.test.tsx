import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser/context";

import { EditorFrame } from "./EditorFrame";
import * as stories from "./EditorFrame.stories";
import { htmlElement } from "../../test/present";

const { Default, Closable, Empty, Error, Pending, Short, WithoutTabs } = composeStories(stories);

describe("EditorFrame", () => {
  it("bodyTestId を、エンジンを置く領域に付ける", () => {
    render(
      <EditorFrame
        bodyTestId="body"
        files={[{ id: "a", label: "a.js" }]}
        onSelect={() => undefined}
        selectedId="a"
      >
        {() => <p>エンジン</p>}
      </EditorFrame>,
    );
    expect(screen.getByTestId("body")).toHaveTextContent("エンジン");
  });

  it("withoutTabs のときは、タブの一覧とタブのパネルを作らず、選んだファイルのエンジンだけを出す", () => {
    render(<WithoutTabs />);
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryByRole("tabpanel")).toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.getByRole("region", { name: "server.js のコード" })).toBeInTheDocument();
  });

  it.each([
    [true, true],
    [false, false],
  ])("keepActions が %s なら、ファイルが無いときの操作の有無は %s である", (keepActions, shown) => {
    render(
      <EditorFrame
        actions={<button type="button">保存</button>}
        files={[]}
        keepActions={keepActions}
        onSelect={() => undefined}
      >
        {() => null}
      </EditorFrame>,
    );
    expect(screen.queryByRole("button", { name: "保存" }) !== null).toBe(shown);
  });

  it("選んだファイルのエンジンに、テーマの名前のテーマとファイルを渡す", () => {
    render(<Default themeName="dark" />);
    const engine = screen.getByRole("region", { name: "server.js のコード" });
    expect(engine).toHaveAttribute("data-code-theme", "dark");
  });

  it("タブの次の Tab のキーで、パネルを飛ばしてエンジンへ移る", async () => {
    render(<Default />);
    await userEvent.click(screen.getByRole("tab", { name: "server.js" }));
    await userEvent.tab();
    expect(screen.getByRole("region", { name: "server.js のコード" })).toHaveFocus();
  });

  it("タブを押すと、そのファイルのエンジンに替わる", async () => {
    render(<Default />);
    await userEvent.click(screen.getByRole("tab", { name: "package.json" }));
    expect(screen.getByRole("region", { name: "package.json のコード" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "server.js のコード" })).toBeNull();
  });

  it("タブは 32 px の高さと 13 px の文字で押せ、閉じられるタブは Delete のキーで閉じる（apps/playground/adr/dense-text-and-targets.md の 28 px 以上）", async () => {
    render(<Closable />);
    const tab = screen.getByRole("tab", { name: "server.js" });
    expect(tab.getBoundingClientRect().height).toBe(32);
    expect(getComputedStyle(tab).fontSize).toBe("13px");
    tab.focus();
    await userEvent.keyboard("{Delete}");
    expect(screen.queryByRole("tab", { name: "server.js" })).toBeNull();
  });

  it("コードの字句を 6 種以上の色で分け、長い行の右に 16px の余白を残す", () => {
    render(<Default />);
    const engine = screen.getByRole("region", { name: "server.js のコード" });
    const colors = new Set(
      [...engine.querySelectorAll("code > span > span:not([data-indent-guide])")].map(
        (span) => getComputedStyle(span).color,
      ),
    );
    expect(colors.size).toBeGreaterThanOrEqual(6);
    const line = engine.querySelector("code > span");
    expect(line && getComputedStyle(line).paddingRight).toBe("16px");
  });

  it("選んだタブの下の罫を引く動きを出し、ファイルの印を出さず、status を下の帯に出す", () => {
    render(<Default status="JavaScript" />);
    const tab = screen.getByRole("tab", { name: "server.js" });
    const underline = tab.parentElement?.querySelector("span[aria-hidden]");
    expect(underline && getComputedStyle(underline).animationName).toBe("fd-draw-stroke");
    expect(tab.querySelector("[data-icon]")).toBeNull();
    expect(screen.getByText("JavaScript")).toBeInTheDocument();
    expect(
      screen
        .getByRole("tab", { name: "package.json" })
        .parentElement?.querySelector("span[aria-hidden]"),
    ).toBeNull();
  });

  it("ファイルが無いときは案内を出し、エラーではエンジンを描かない", () => {
    const { unmount } = render(<Empty />);
    expect(screen.getByText("ファイルを選ぶと、ここに開きます。")).toBeInTheDocument();
    unmount();
    render(<Error />);
    expect(screen.getByRole("alert")).toHaveTextContent("エディタを読み込めませんでした");
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("emptyMessage を渡すと、ファイルが無いときの案内をその文にする", () => {
    render(<Empty emptyMessage="ファイルの一覧からファイルを開いてください。" />);
    expect(screen.getByText("ファイルの一覧からファイルを開いてください。")).toBeInTheDocument();
  });

  it("tabsTestId を、ファイルのタブの並びに付ける", () => {
    render(<Default tabsTestId="file-tabs" />);
    expect(screen.getByTestId("file-tabs")).toHaveAttribute("role", "tablist");
  });

  it("エンジンを置く枠のフォーカスの輪は、枠の内側に引く（packages/ui/adr/inset-focus-ring.md）", () => {
    render(<Default />);
    const engine = screen.getByRole("region", { name: "server.js のコード" });
    const frame = htmlElement(engine.parentElement);
    const before = getComputedStyle(frame, "::after").outlineStyle;
    engine.focus();
    const ring = getComputedStyle(frame, "::after");
    expect({
      before,
      ring: [ring.outlineStyle, ring.outlineOffset],
      own: getComputedStyle(engine).outlineStyle,
    }).toStrictEqual({ before: "none", ring: ["solid", "-2px"], own: "none" });
  });

  it("minBodyHeight が none のときは、枠を置く側の 160px に収め、既定では中身に 192px を取る", () => {
    const { unmount } = render(<Short />);
    const short = screen.getByRole("region", { name: "エディタ" });
    const shortHeight = short.getBoundingClientRect().height;
    unmount();
    render(<Default />);
    const engine = screen.getByRole("region", { name: "server.js のコード" });
    expect({
      shortHeight,
      defaultMinHeight: getComputedStyle(htmlElement(engine.parentElement)).minHeight,
    }).toStrictEqual({ shortHeight: 160, defaultMinHeight: "192px" });
  });

  it("起動を待つ pending のときは、ファイルのタブも、エンジンも、待ちの文も出さない", () => {
    render(<Pending status="UTF-8" />);
    expect({
      region: screen.getByRole("region", { name: "エディタ" }) !== null,
      tabs: screen.queryByRole("tablist"),
      engine: screen.queryByRole("region", { name: "server.js のコード" }),
      footer: screen.queryByText("UTF-8"),
      status: screen.queryByRole("status"),
    }).toStrictEqual({ region: true, tabs: null, engine: null, footer: null, status: null });
  });

  it("tabsMark と bodyMark を渡すとタブと領域に目印を付け、渡さないと付けない", () => {
    const files = [{ id: "a", label: "a.js" }];
    const { container, rerender } = render(
      <EditorFrame
        bodyMark={{ "data-element": "エディタ", "data-kind": "入力" }}
        bodyTestId="editor-body"
        files={files}
        onSelect={() => undefined}
        selectedId="a"
        tabsMark={{ "data-element": "ファイルのタブ", "data-kind": "操作" }}
        tabsTestId="editor-tabs"
      >
        {() => <p>エンジン</p>}
      </EditorFrame>,
    );
    expect(screen.getByTestId("editor-tabs")).toHaveAttribute("data-element", "ファイルのタブ");
    expect(screen.getByTestId("editor-tabs")).toHaveAttribute("data-kind", "操作");
    expect(screen.getByTestId("editor-body")).toHaveAttribute("data-element", "エディタ");
    expect(screen.getByTestId("editor-body")).toHaveAttribute("data-kind", "入力");

    rerender(
      <EditorFrame files={files} onSelect={() => undefined} selectedId="a">
        {() => <p>エンジン</p>}
      </EditorFrame>,
    );
    expect(container.querySelector("[data-element], [data-kind], [data-repeat]")).toBeNull();
  });
});

describe("EditorFrame の帯の左の操作", () => {
  const start = <button type="button">一覧</button>;

  it("ファイルが無いときは、左の操作と keepActions の右の操作を同じ帯に出す", () => {
    render(
      <EditorFrame
        actions={<button type="button">保存</button>}
        files={[]}
        keepActions
        onSelect={() => undefined}
        start={start}
      >
        {() => null}
      </EditorFrame>,
    );
    const left = screen.getByRole("button", { name: "一覧" }).getBoundingClientRect();
    const right = screen.getByRole("button", { name: "保存" }).getBoundingClientRect();
    expect(left.right).toBeLessThan(right.left);
    expect(Math.abs(left.top + left.height / 2 - (right.top + right.height / 2))).toBeLessThan(1);
  });

  it("ファイルが無いときも、左の操作と案内を出し、読み込み中は出さない", () => {
    const { rerender } = render(
      <EditorFrame
        emptyMessage="開いてください"
        files={[]}
        onSelect={() => undefined}
        start={start}
      >
        {() => null}
      </EditorFrame>,
    );
    expect(screen.getByRole("button", { name: "一覧" })).toBeInTheDocument();
    expect(screen.getByText("開いてください")).toBeInTheDocument();
    rerender(
      <EditorFrame
        files={[]}
        onSelect={() => undefined}
        start={start}
        state={{ kind: "loading", label: "読み込み中" }}
      >
        {() => null}
      </EditorFrame>,
    );
    expect(screen.queryByRole("button", { name: "一覧" })).toBeNull();
  });

  it("タブがあるときは、左の操作をタブの前に置く", async () => {
    render(
      <EditorFrame files={[{ id: "a", label: "a.js" }]} onSelect={() => undefined} start={start}>
        {() => null}
      </EditorFrame>,
    );
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "一覧" })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole("tab", { name: "a.js" })).toHaveFocus();
  });
});
