import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser/context";

import { Table } from "./Table";
import * as stories from "./Table.stories";

const { Default, Wide, Compact, NumericColumn, Grid } = composeStories(stories);

describe("Table", () => {
  it("captionTestId を表の題に付ける", () => {
    render(
      <Table caption="結果（2 行）" captionTestId="caption">
        <Table.Body>
          <Table.Row>
            <Table.Cell>1</Table.Cell>
          </Table.Row>
        </Table.Body>
      </Table>,
    );
    expect(screen.getByTestId("caption")).toHaveTextContent("結果（2 行）");
  });

  it("静的に描いた HTML に、題と見出しとセルの文字がある", () => {
    const html = renderToStaticMarkup(<Default />);
    expect(html).toContain("<table");
    expect(html).toContain("レスポンスのヘッダ");
    expect(html).toContain("cache-control");
    expect(html).toContain("no-store");
  });

  it("題を表の名前にし、行の見出しのセルを行の見出しとして読む", () => {
    render(<Default />);
    expect(screen.getByRole("table", { name: "レスポンスのヘッダ" })).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "cache-control" })).toBeInTheDocument();
  });

  it("幅に収まらない表は、Tab のキーで枠にフォーカスし、右の矢印のキーで横に送れる", async () => {
    render(<Wide />);
    const region = screen.getByRole("region", { name: "SQL の結果" });
    expect(region.scrollWidth).toBeGreaterThan(region.clientWidth);
    await userEvent.tab();
    expect(region).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    await expect.poll(() => region.scrollLeft).toBeGreaterThan(0);
  });

  describe("右端のぼかし", () => {
    const fadeOpacity = (el: HTMLElement) => Number(getComputedStyle(el, "::after").opacity);

    it("幅に収まる表には出さない", async () => {
      render(<Default />);
      const region = screen.getByRole("region", { name: "レスポンスのヘッダ" });
      await expect.poll(() => fadeOpacity(region)).toBe(0);
    });

    it("幅に収まらない表には、送る前に出す", async () => {
      render(<Wide />);
      const region = screen.getByRole("region", { name: "SQL の結果" });
      await expect.poll(() => fadeOpacity(region)).toBe(1);
    });

    it("幅に収まらない表は、右端まで送ると消す", async () => {
      render(<Wide />);
      const region = screen.getByRole("region", { name: "SQL の結果" });
      region.scrollLeft = region.scrollWidth - region.clientWidth;
      await expect.poll(() => fadeOpacity(region)).toBe(0);
    });
  });

  it("density を compact にすると、セルの余白は上下 2px と左右 8px、文字は 13 px になる（apps/playground/adr/dense-text-and-targets.md）", () => {
    render(<Compact />);
    for (const cell of document.querySelectorAll("th, td")) {
      const style = getComputedStyle(cell);
      expect(style.paddingTop).toBe("2px");
      expect(style.paddingLeft).toBe("8px");
      expect(style.fontSize).toBe("13px");
    }
  });

  describe("variant を grid にした表", () => {
    it("表の幅を中身に合わせ、親の幅まで伸ばさない", () => {
      render(
        <div style={{ width: "800px" }}>
          <Grid />
        </div>,
      );
      expect(screen.getByRole("table").getBoundingClientRect().width).toBeLessThan(800);
    });

    it("セルを縦と横の罫で区切り、列の見出しのセルは、下の罫を文字の色にして面を塗る", () => {
      render(<Grid />);
      const cell = getComputedStyle(screen.getByRole("cell", { name: "pen" }));
      expect(cell.borderRightWidth).toBe("1px");
      expect(cell.borderBottomWidth).toBe("1px");
      const header = getComputedStyle(screen.getByRole("columnheader", { name: "name" }));
      expect(header.borderBottomColor).not.toBe(cell.borderBottomColor);
      expect(header.backgroundColor).not.toBe(cell.backgroundColor);
    });

    it("ポインタを載せた行のセルを、列の見出しと同じ面にする", async () => {
      render(<Grid />);
      const cell = screen.getByRole("cell", { name: "pen" });
      const header = getComputedStyle(screen.getByRole("columnheader", { name: "name" }));
      expect(getComputedStyle(cell).backgroundColor).not.toBe(header.backgroundColor);
      await userEvent.hover(cell);
      await expect.poll(() => getComputedStyle(cell).backgroundColor).toBe(header.backgroundColor);
    });

    it("行の見出しのセルは、太字にせず、列の見出しと同じ面に置く", () => {
      render(<Grid />);
      const row = getComputedStyle(screen.getByRole("rowheader", { name: "1" }));
      const column = getComputedStyle(screen.getByRole("columnheader", { name: "name" }));
      expect(row.fontWeight).toBe("400");
      expect(row.backgroundColor).toBe(column.backgroundColor);
    });
  });

  it("variant を渡さない表は、親の幅まで伸ばし、縦の罫を引かない", () => {
    render(
      <div style={{ width: "800px" }}>
        <NumericColumn />
      </div>,
    );
    expect(screen.getByRole("table").getBoundingClientRect().width).toBe(800);
    expect(getComputedStyle(screen.getByRole("cell", { name: "pen" })).borderRightWidth).toBe(
      "0px",
    );
  });

  it("align を end にした見出しのセルとセルは、文字を右にそろえ、ほかは左にそろえる", () => {
    render(<NumericColumn />);
    expect(getComputedStyle(screen.getByRole("columnheader", { name: "price" })).textAlign).toBe(
      "right",
    );
    expect(getComputedStyle(screen.getByRole("cell", { name: "1980" })).textAlign).toBe("right");
    expect(getComputedStyle(screen.getByRole("cell", { name: "notebook" })).textAlign).toBe("left");
  });

  it("captionMark を渡すと caption に目印を付け、渡さないと付けない", () => {
    const { container, rerender } = render(
      <Table
        caption="結果（2 行）"
        captionMark={{ "data-element": "結果の行数" }}
        captionTestId="caption"
      >
        <Table.Body>
          <Table.Row>
            <Table.Cell>1</Table.Cell>
          </Table.Row>
        </Table.Body>
      </Table>,
    );
    expect(screen.getByTestId("caption")).toHaveAttribute("data-element", "結果の行数");

    rerender(
      <Table caption="結果（2 行）">
        <Table.Body>
          <Table.Row>
            <Table.Cell>1</Table.Cell>
          </Table.Row>
        </Table.Body>
      </Table>,
    );
    expect(container.querySelector("[data-element], [data-kind], [data-repeat]")).toBeNull();
  });
});

describe("Table の外へのはみ出し", () => {
  it("見出しの data-sr-only が送る領域の下にあっても、外の領域は送れるようにならない", () => {
    render(
      <div data-testid="outer" style={{ position: "relative", overflow: "auto", height: 60 }}>
        <div style={{ overflow: "auto", height: 40 }}>
          <div style={{ height: 100 }} />
          <Table caption="結果">
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>
                  <span data-sr-only>行の番号</span>
                </Table.HeaderCell>
              </Table.Row>
            </Table.Header>
          </Table>
        </div>
      </div>,
    );
    const outer = screen.getByTestId("outer");
    expect(outer.scrollHeight).toBeLessThanOrEqual(outer.clientHeight);
  });
});
