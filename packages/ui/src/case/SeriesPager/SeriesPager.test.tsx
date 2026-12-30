import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser/context";

import * as stories from "./SeriesPager.stories";

const { Middle, First, Last, LongTitle, WithSeriesLink } = composeStories(stories);

describe("SeriesPager", () => {
  it("静的に描いた HTML に、シリーズの位置と前後の記事へのリンクがある", () => {
    const html = renderToStaticMarkup(<Middle />);
    expect(html).toContain('aria-label="シリーズ OAuth を手で追う"');
    expect(html).toContain("3 / 5");
    expect(html).toContain('href="#authorize"');
    expect(html).toContain('href="#refresh-token"');
  });

  it("前後の記事へのリンクは 44 px 四方以上で押せ、前と次の向きを名前に含む", () => {
    render(<Middle />);
    expect(
      screen.getByRole("navigation", { name: "シリーズ OAuth を手で追う" }),
    ).toBeInTheDocument();
    const prev = screen.getByRole("link", { name: /前の記事.*認可のリクエストを組み立てる/ });
    const next = screen.getByRole("link", { name: /次の記事.*リフレッシュトークンを回す/ });
    expect(prev).toHaveAttribute("rel", "prev");
    expect(next).toHaveAttribute("rel", "next");
    for (const link of [prev, next]) {
      const rect = link.getBoundingClientRect();
      expect(rect.width).toBeGreaterThanOrEqual(44);
      expect(rect.height).toBeGreaterThanOrEqual(44);
    }
  });

  it("seriesHref を渡すと、シリーズの名前をシリーズのページへのリンクにする", () => {
    render(<WithSeriesLink testIds={{ seriesLink: "series-link" }} />);
    const link = screen.getByRole("link", { name: "OAuth を手で追う" });
    expect(link).toHaveAttribute("href", "#series");
    expect(link).toHaveAttribute("data-testid", "series-link");
  });

  it("シリーズの名前のリンクは、高さ 24 px 以上で押せる", () => {
    render(<WithSeriesLink />);
    const link = screen.getByRole("link", { name: "OAuth を手で追う" });
    expect(link.getClientRects()).toHaveLength(1);
    expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
  });

  it("幅 320 で折り返したシリーズの名前のリンクは、どの行も高さ 24 px 以上で押せ、次の記事のリンクに重ならない", () => {
    const name = "認可と認証の仕組みを最初から手を動かして一つずつ追いかける";
    render(
      <div style={{ width: 320 }}>
        <WithSeriesLink series={name} />
      </div>,
    );
    const rects = [...screen.getByRole("link", { name }).getClientRects()];
    expect(rects.length).toBeGreaterThan(1);
    for (const rect of rects) expect(rect.height).toBeGreaterThanOrEqual(24);
    const below = screen.getByRole("link", { name: /前の記事/ }).getBoundingClientRect();
    expect(Math.max(...rects.map((rect) => rect.bottom))).toBeLessThanOrEqual(below.top);
  });

  it("seriesHref を渡さないと、シリーズの名前を文字だけで描く", () => {
    render(<Middle />);
    expect(screen.queryByRole("link", { name: "OAuth を手で追う" })).toBeNull();
    expect(screen.getByText(/シリーズ「OAuth を手で追う」/)).toBeInTheDocument();
  });

  it("最初の記事では前の記事の側を描かない", () => {
    render(<First />);
    expect(screen.queryByRole("link", { name: /前の記事/ })).toBeNull();
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link", { name: /次の記事/ })).toBeInTheDocument();
  });

  it("最後の記事では次の記事の側を描かない", () => {
    render(<Last />);
    expect(screen.queryByRole("link", { name: /次の記事/ })).toBeNull();
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link", { name: /前の記事/ })).toBeInTheDocument();
  });

  it("前後の記事の面を hover すると、折り返した題のどの行にも 2px の罫を引く", async () => {
    render(<LongTitle />);
    const target = screen.getByRole("link", { name: /次の記事/ });
    const title = screen.getByText(/古いトークンが使われたら/);
    expect(title.getClientRects().length).toBeGreaterThan(1);
    expect(getComputedStyle(title).backgroundSize).toBe("0% 2px");
    await userEvent.hover(target);
    await expect.poll(() => getComputedStyle(title).backgroundSize).toBe("100% 2px");
  });

  it("testIds を渡すと、全体・位置表示・前後の記事リンクに data-testid を付ける", () => {
    render(
      <Middle
        testIds={{
          root: "series-root",
          progress: "series-progress",
          prev: "series-prev",
          next: "series-next",
        }}
      />,
    );
    expect(screen.getByTestId("series-root")).toBe(
      screen.getByRole("navigation", { name: "シリーズ OAuth を手で追う" }),
    );
    expect(screen.getByTestId("series-progress")).toHaveTextContent("3 / 5");
    expect(screen.getByTestId("series-prev")).toHaveAttribute("href", "#authorize");
    expect(screen.getByTestId("series-next")).toHaveAttribute("href", "#refresh-token");
  });

  it("marks を渡すと、全体・位置表示・前後の記事リンクに目印の属性を付ける", () => {
    const html = renderToStaticMarkup(
      <Middle
        marks={{
          root: { "data-element": "全体" },
          progress: { "data-element": "位置" },
          prev: { "data-element": "前", "data-kind": "操作" },
          next: { "data-element": "次", "data-repeat": "next-{id}" },
        }}
      />,
    );
    expect(html).toMatch(/<nav[^>]* data-element="全体"/);
    expect(html).toMatch(/<p[^>]* data-element="位置"/);
    expect(html).toMatch(/<a[^>]* data-element="前" data-kind="操作"/);
    expect(html).toMatch(/<a[^>]* data-element="次" data-repeat="next-{id}"/);
  });

  it("marks を渡さないと、目印の属性を付けない", () => {
    expect(renderToStaticMarkup(<Middle />)).not.toMatch(/ data-(?:element|kind|repeat)=/);
  });
});
