import { composeStories } from "@storybook/react-vite";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser/context";

import { HttpExchangeList } from "./HttpExchangeList";
import { tokenColor } from "../../test/token-color";
import * as stories from "./HttpExchangeList.stories";

const { Default, Empty, Loading, Error } = composeStories(stories);

const rows = () => screen.getAllByRole("button");

const borderColorOf = (className: string) => {
  const probe = document.createElement("span");
  probe.className = `border ${className}`;
  document.body.append(probe);
  const color = getComputedStyle(probe).borderTopColor;
  probe.remove();
  return color;
};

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
      expect(getComputedStyle(badge).borderTopColor).toBe(borderColorOf(className ?? ""));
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
    const first = rows()[0] as HTMLElement;
    expect(getComputedStyle(first.querySelector('[class*="method"]') as Element).fontSize).toBe(
      "13px",
    );
    expect(getComputedStyle(first.firstElementChild as Element).fontSize).toBe("12px");
    expect(rows()[2]).toHaveAttribute("aria-current", "true");
    await userEvent.click(rows()[0] as HTMLElement);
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
    expect(getComputedStyle(screen.getByText("101")).borderTopColor).toBe(
      borderColorOf("border-border"),
    );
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
      document.documentElement.dataset.theme = theme;
      try {
        render(
          <div className="bg-surface-pane">
            <span className="bg-surface-pane-subtle" data-testid="expected" />
            <Default />
          </div>,
        );
        const expected = getComputedStyle(screen.getByTestId("expected")).backgroundColor;
        const row = rows()[0] as HTMLElement;
        await userEvent.hover(row);
        await expect.poll(() => getComputedStyle(row).backgroundColor).toBe(expected);
      } finally {
        delete document.documentElement.dataset.theme;
      }
    },
  );

  it("行のフォーカスの輪は、行の内側に引く（packages/ui/adr/inset-focus-ring.md）", async () => {
    render(<Default />);
    await userEvent.tab();
    const focused = document.activeElement as Element;
    expect(focused.tagName).toBe("BUTTON");
    expect(getComputedStyle(focused).outlineOffset).toBe("-2px");
  });
});
