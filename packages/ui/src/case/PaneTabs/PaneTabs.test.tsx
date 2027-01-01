import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser/context";

import { ToolPane } from "../ToolPane/ToolPane";
import { PaneTabs } from "./PaneTabs";
import * as stories from "./PaneTabs.stories";
import { htmlElement } from "../../test/present";

const { Bottom, Start, Top } = composeStories(stories);

describe("PaneTabs", () => {
  it("testId をタブの並びに付ける", () => {
    render(
      <PaneTabs
        items={[{ id: "editor", label: "エディタ", icon: null, content: "中身" }]}
        label="ペイン"
        onSelect={() => undefined}
        placement="bottom"
        selectedId="editor"
        testId="tabs"
      />,
    );
    expect(screen.getByTestId("tabs")).toBe(screen.getByRole("tablist", { name: "ペイン" }));
  });

  it("footer は、置き場が下のときはタブの並びの直上に置き、タブを切り替えても作り直さない", () => {
    const view = (selectedId: string) => (
      <div style={{ height: "24rem", width: "22.5rem" }}>
        <PaneTabs
          footer={<div data-testid="footer">状態</div>}
          items={["editor", "log"].map((id) => ({ id, label: id, icon: null, content: id }))}
          label="ペイン"
          onSelect={() => undefined}
          placement="bottom"
          selectedId={selectedId}
        />
      </div>
    );
    const { rerender } = render(view("editor"));
    const footer = screen.getByTestId("footer");
    const bar = screen.getByRole("tablist").getBoundingClientRect();
    expect(footer.getBoundingClientRect().bottom).toBeLessThanOrEqual(bar.top + 1);
    rerender(view("log"));
    expect(screen.getByTestId("footer")).toBe(footer);
  });

  it("下の帯に 5 つのタブを並べても、幅 360 px ではどのラベルも 1 行に収める", () => {
    const labels = ["エディタ", "端末", "プレビュー", "SQL", "通信"];
    render(
      <div style={{ height: "24rem", width: "22.5rem" }}>
        <PaneTabs
          items={labels.map((label) => ({
            id: label,
            label,
            icon: <svg aria-hidden="true" height="20" width="20" />,
            content: <p>{label}</p>,
          }))}
          label="ペイン"
          leading={
            <button
              aria-label="ファイル"
              style={{ width: "2.75rem", height: "2.75rem" }}
              type="button"
            />
          }
          onSelect={() => undefined}
          placement="bottom"
          selectedId="プレビュー"
        />
      </div>,
    );
    const heights = labels.map((label) =>
      Math.round(screen.getByText(label, { selector: "span" }).getBoundingClientRect().height),
    );
    expect(new Set(heights).size).toBe(1);
    for (const label of labels) {
      const tab = screen.getByRole("tab", { name: label });
      expect(tab.scrollWidth).toBeLessThanOrEqual(tab.clientWidth);
    }
  });

  describe("幅 320 px の下の帯", () => {
    const allLabels = ["エディタ", "端末", "コンソール", "プレビュー", "通信", "SQL"];
    const renderNarrow = (count: number) => {
      const labels = allLabels.slice(0, count);
      render(
        <div style={{ height: "24rem", width: "20rem" }}>
          <PaneTabs
            items={labels.map((label) => ({
              id: label,
              label,
              icon: <svg aria-hidden="true" height="20" width="20" />,
              content: <p>{label}</p>,
            }))}
            label="ペイン"
            leading={
              <button
                aria-label="ファイル"
                style={{ width: "2.75rem", height: "2.75rem" }}
                type="button"
              />
            }
            onSelect={() => undefined}
            placement="bottom"
            selectedId="エディタ"
          />
        </div>,
      );
      return labels;
    };

    it.each([5, 6])("%i 個のタブのラベルが、隣のラベルと重ならない", (count) => {
      const labels = renderNarrow(count);
      const rects = labels.map((label) =>
        screen.getByText(label, { selector: "span" }).getBoundingClientRect(),
      );
      const overlaps = rects.filter((rect, index) => {
        const next = rects[index + 1];
        return next !== undefined && rect.right > next.left;
      });
      expect(overlaps).toHaveLength(0);
    });

    it.each([5, 6])("%i 個のタブを並べると、帯を横にスクロールできる", (count) => {
      renderNarrow(count);
      const list = htmlElement(screen.getByRole("tablist").parentElement);
      list.scrollLeft = 10;
      expect(list.scrollLeft).toBeGreaterThan(0);
    });

    it("端のタブへ End で移ると、フォーカスしたタブが帯の中に見える", async () => {
      renderNarrow(6);
      screen.getByRole("tab", { name: "エディタ" }).focus();
      await userEvent.keyboard("{End}");
      const rect = document.activeElement?.getBoundingClientRect();
      const list = htmlElement(screen.getByRole("tablist").parentElement).getBoundingClientRect();
      expect(rect?.right).toBeLessThanOrEqual(list.right + 1);
    });
  });

  it("タブを替えても、隠したペインを描いたまま残し、入力が消えない", async () => {
    render(<Bottom />);
    await userEvent.type(screen.getByRole("textbox", { name: "エディタの中身" }), "abc");
    await userEvent.click(screen.getByRole("tab", { name: "端末" }));
    expect(screen.getByRole("tabpanel")).toHaveTextContent("~/project");
    expect(screen.queryByRole("textbox", { name: "エディタの中身" })).toBeNull();
    await userEvent.click(screen.getByRole("tab", { name: "エディタ" }));
    expect(screen.getByRole("textbox", { name: "エディタの中身" })).toHaveValue("abc");
  });

  it("下の帯では、左右の矢印のキーで隣のタブへ移って選び、端から反対の端へ回る", async () => {
    render(<Bottom />);
    await userEvent.click(screen.getByRole("tab", { name: "エディタ" }));
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "端末" })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "端末" })).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(screen.getByRole("tab", { name: "プレビュー" })).toHaveFocus();
  });

  it("左の縦の帯では、上下の矢印のキーで移り、並びを縦と読み上げる", async () => {
    render(<Start />);
    expect(screen.getByRole("tablist")).toHaveAttribute("aria-orientation", "vertical");
    await userEvent.click(screen.getByRole("tab", { name: "エディタ" }));
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("tab", { name: "端末" })).toHaveFocus();
    await userEvent.keyboard("{End}");
    expect(screen.getByRole("tab", { name: "プレビュー" })).toHaveFocus();
    await userEvent.keyboard("{Home}");
    expect(screen.getByRole("tab", { name: "エディタ" })).toHaveFocus();
  });

  it("どの置き場でも、タブと先頭の操作を 44×44 px 以上で押せる", () => {
    for (const Story of [Bottom, Start, Top]) {
      const { unmount } = render(<Story />);
      for (const target of [
        ...screen.getAllByRole("tab"),
        screen.getByRole("button", { name: "ファイル" }),
      ]) {
        const box = target.getBoundingClientRect();
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
      unmount();
    }
  });

  it("面にフォーカスがあるまま別の面に切り替えて戻ると、帯のある面はフォーカスを受けられない", async () => {
    const view = (selectedId: string) => (
      <PaneTabs
        items={["editor", "log"].map((id) => ({ id, label: id, icon: null, content: id }))}
        label="ペイン"
        onSelect={() => undefined}
        placement="bottom"
        selectedId={selectedId}
      />
    );
    const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    const { rerender } = render(view("editor"));
    const pane = screen.getByRole("tabpanel");
    pane.tabIndex = -1;
    pane.focus();
    expect(pane).toHaveFocus();
    // constraint: フォーカスの状態が描き直される前に切り替えると、呼ぶ側が付けた tabindex が React の管理に入らない
    await nextFrame();

    rerender(view("log"));
    await nextFrame();
    await nextFrame();
    rerender(view("editor"));

    expect(pane).not.toHaveAttribute("tabindex");
  });

  it("帯が無いときは、タブの並びを出さず、パネルを名前の付いた region にする", () => {
    render(
      <PaneTabs
        items={[
          {
            id: "editor",
            label: "エディタ",
            regionLabel: "エディタのペイン",
            icon: null,
            content: 1,
          },
          { id: "log", label: "ログ", icon: null, content: 2 },
        ]}
        label="ペイン"
        onSelect={() => undefined}
        placement="none"
        selectedId="editor"
      />,
    );

    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByRole("region", { name: "エディタのペイン" })).toBeTruthy();
    expect(screen.queryByRole("tabpanel")).toBeNull();
  });

  it("帯が無いときは、パネルの輪をパネルを囲む要素の内側に引く", () => {
    const { container } = render(
      <div style={{ height: "24rem" }}>
        <PaneTabs
          items={[{ id: "editor", label: "エディタ", icon: null, content: "中身" }]}
          label="ペイン"
          onSelect={() => undefined}
          placement="none"
          selectedId="editor"
        />
      </div>,
    );
    const panel = screen.getByRole("region", { name: "エディタ" });
    panel.focus();
    const around = htmlElement(panel.parentElement);
    const ring = getComputedStyle(around, "::after");

    expect({
      focusVisible: panel.matches(":focus-visible"),
      panelOutline: getComputedStyle(panel).outlineStyle,
      ringStyle: ring.outlineStyle,
      ringOffset: ring.outlineOffset,
      ringWidth: ring.width,
      insideFrame:
        around.getBoundingClientRect().right <= container.getBoundingClientRect().right &&
        around.getBoundingClientRect().left >= container.getBoundingClientRect().left,
    }).toStrictEqual({
      focusVisible: true,
      panelOutline: "none",
      ringStyle: "solid",
      ringOffset: "-2px",
      ringWidth: `${around.getBoundingClientRect().width}px`,
      insideFrame: true,
    });
  });

  it("中のペインの題を読み上げだけに残し、面の角を丸めない", () => {
    render(
      <PaneTabs
        items={[
          { id: "a", label: "出力", icon: null, content: <ToolPane title="出力">中身</ToolPane> },
        ]}
        label="ペイン"
        onSelect={() => {}}
        placement="top"
        selectedId="a"
      />,
    );
    const pane = screen.getByRole("region", { name: "出力" });
    expect(getComputedStyle(pane).borderTopLeftRadius).toBe("0px");
    const heading = getComputedStyle(screen.getByRole("heading", { name: "出力" }));
    expect({
      position: heading.position,
      width: heading.width,
      height: heading.height,
    }).toStrictEqual({
      position: "absolute",
      width: "1px",
      height: "1px",
    });
  });

  it("描くものの無い操作を渡すと、操作の行を出さない", () => {
    render(
      <PaneTabs
        items={[
          {
            id: "a",
            label: "出力",
            icon: null,
            content: (
              <ToolPane actions={false} title="出力">
                中身
              </ToolPane>
            ),
          },
        ]}
        label="ペイン"
        onSelect={() => {}}
        placement="bottom"
        selectedId="a"
      />,
    );
    const pane = screen.getByRole("region", { name: "出力" });
    expect(pane.querySelectorAll(":scope > div")).toHaveLength(1);
  });

  it("mark を渡すと testId と同じ要素に目印を付け、渡さないと付けない", () => {
    const props = {
      items: [{ id: "editor", label: "エディタ", icon: null, content: "中身" }],
      label: "ペイン",
      onSelect: () => undefined,
      placement: "bottom",
      selectedId: "editor",
      testId: "tabs",
    } as const;
    const { container, rerender } = render(
      <PaneTabs {...props} mark={{ "data-element": "下のタブ", "data-kind": "操作" }} />,
    );
    expect(screen.getByTestId("tabs")).toHaveAttribute("data-element", "下のタブ");
    expect(screen.getByTestId("tabs")).toHaveAttribute("data-kind", "操作");

    rerender(<PaneTabs {...props} />);
    expect(container.querySelector("[data-element], [data-kind], [data-repeat]")).toBeNull();
  });
});
