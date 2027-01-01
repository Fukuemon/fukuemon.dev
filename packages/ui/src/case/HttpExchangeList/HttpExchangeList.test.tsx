import { composeStories } from "@storybook/react-vite";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser/context";

import { HttpExchangeList } from "./HttpExchangeList";
import { tokenColor } from "../../test/token-color";
import * as stories from "./HttpExchangeList.stories";
import { htmlElement, present } from "../../test/present";

const { Default, Empty, Loading, Error } = composeStories(stories);

const rows = () => screen.getAllByRole("button");

describe("HttpExchangeList", () => {
  it("2xx、3xx、4xx、5xx と届かなかった行に、状態コードの文字と状態の色を出す", () => {
    render(<Default />);
    const expected = [
      ["302", "border-info"],
      ["200", "border-success"],
      ["400", "border-warning"],
      ["503", "border-danger"],
      ["届かなかった", "border-danger"],
    ];
    rows().forEach((row, index) => {
      const [label, className] = expected[index] ?? [];
      const badge = within(row).getByText(label ?? "");
      expect(getComputedStyle(badge).borderTopColor).toBe(
        tokenColor((className ?? "").replace("border-", "")),
      );
    });
  });

  it("行の読み上げる名前に、者の名前、メソッド、URL、状態コードを含める", () => {
    render(<Default />);
    expect(rows()[2]).toHaveAccessibleName(
      "クライアント から 認可サーバー POST https://auth.example/token 400",
    );
  });

  it("行は 24 px 以上の高さで押せ、メソッドと URL を 13 px、者を 12 px で書き、押した行を選ぶ（apps/playground/adr/dense-text-and-targets.md）", async () => {
    render(<Default />);
    for (const row of rows()) {
      expect(row.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
      expect(getComputedStyle(row).paddingTop).toBe("4px");
    }
    const first = htmlElement(rows()[0]);
    expect(getComputedStyle(present(first.querySelector('[class*="method"]'))).fontSize).toBe(
      "13px",
    );
    expect(getComputedStyle(present(first.firstElementChild)).fontSize).toBe("12px");
    expect(rows()[2]).toHaveAttribute("aria-current", "true");
    await userEvent.click(htmlElement(rows()[0]));
    expect(rows()[0]).toHaveAttribute("aria-current", "true");
    expect(rows()[2]).not.toHaveAttribute("aria-current");
  });

  it("200 未満の状態コードは灰の印にし、actors に無い者は id を 1 つ目の区別の色で出す", () => {
    render(
      <HttpExchangeList
        actors={[{ id: "browser", name: "ブラウザ" }]}
        exchanges={[
          { id: "1", fromId: "browser", toId: "worker", method: "GET", url: "/", status: 101 },
        ]}
        onSelect={() => {}}
      />,
    );
    expect(getComputedStyle(screen.getByText("101")).borderTopColor).toBe(tokenColor("border"));
    expect(getComputedStyle(screen.getByText("worker")).color).toBe(tokenColor("categorical-1"));
  });

  it("空、読み込み中、エラーでは、行の代わりに文を出す", () => {
    const { unmount } = render(<Empty />);
    expect(screen.getByText("まだ通信がありません。")).toBeInTheDocument();
    unmount();
    const loading = render(<Loading />);
    expect(screen.getByRole("status")).toHaveTextContent("通信を待っています");
    loading.unmount();
    render(<Error />);
    expect(screen.getByRole("alert")).toHaveTextContent("通信の記録を読めませんでした");
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it.each(["light", "dark"])(
    "%s で行に hover すると、背景がペインの面と違う surface-pane-subtle の色になる",
    async (theme) => {
      document.documentElement.dataset["theme"] = theme;
      try {
        render(
          <div style={{ backgroundColor: "var(--app-color-surface-pane)" }}>
            <Default />
          </div>,
        );
        const expected = tokenColor("surface-pane-subtle");
        const row = htmlElement(rows()[0]);
        await userEvent.hover(row);
        await expect.poll(() => getComputedStyle(row).backgroundColor).toBe(expected);
      } finally {
        delete document.documentElement.dataset["theme"];
      }
    },
  );

  it("行のフォーカスの輪は、行の内側に引く（packages/ui/adr/inset-focus-ring.md）", async () => {
    render(<Default />);
    await userEvent.tab();
    const focused = present(document.activeElement);
    expect(focused.tagName).toBe("BUTTON");
    expect(getComputedStyle(focused).outlineOffset).toBe("-2px");
  });
});

describe("HttpExchangeList のページへのはみ出し", () => {
  it("行が一覧の高さを超えても、ページは送れるようにならない", () => {
    const exchanges = Array.from({ length: 40 }, (_, index) => ({
      id: String(index),
      fromId: "browser",
      toId: "client",
      method: "GET",
      url: `/${index}`,
      status: 200,
    }));
    render(
      <div style={{ display: "flex", flexDirection: "column", height: 200 }}>
        <HttpExchangeList actors={[]} exchanges={exchanges} onSelect={() => {}} />
      </div>,
    );
    const list = screen.getByRole("list");
    expect(list.scrollHeight).toBeGreaterThan(window.innerHeight);
    expect(document.documentElement.scrollHeight).toBeLessThanOrEqual(
      document.documentElement.clientHeight,
    );
  });
});
