import "../../playground.css";

import { ToastProvider } from "@fukuemon/ui";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { StateBadgeGroup, type StateBadgeItem } from "./StateBadgeGroup";

afterEach(cleanup);

const badgeItem = (
  name: string,
  tone: StateBadgeItem["tone"],
  label: string,
  title = `${label} の詳細`,
): StateBadgeItem => ({
  name,
  tone,
  label,
  title,
  children: `${label} の本文`,
});

const TWO_ITEMS: readonly StateBadgeItem[] = [
  badgeItem("a", "danger", "起動失敗"),
  badgeItem("b", "warning", "読込失敗"),
];

const THREE_ITEMS: readonly StateBadgeItem[] = [...TWO_ITEMS, badgeItem("c", "info", "記事の変更")];

const nextFrames = async (count: number) => {
  for (let i = 0; i < count; i += 1) {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }
};

describe("StateBadgeGroup の空き幅判定", () => {
  it("measureAvailableWidth が 0 を返すときは折りたたみ、undefined を返すときは展開する", async () => {
    const { rerender } = render(
      <ToastProvider>
        <StateBadgeGroup items={TWO_ITEMS} measureAvailableWidth={() => 0} summaryName="test" />
      </ToastProvider>,
    );

    await waitFor(() =>
      expect(screen.getByTestId("playground-code-badge-test").textContent).toBe("失敗など 2 件"),
    );

    rerender(
      <ToastProvider>
        <StateBadgeGroup
          items={TWO_ITEMS}
          measureAvailableWidth={() => undefined}
          summaryName="test"
        />
      </ToastProvider>,
    );

    await waitFor(() => expect(screen.getByTestId("playground-code-badge-a")).toBeTruthy());
    expect(screen.getByTestId("playground-code-badge-b")).toBeTruthy();
    expect(screen.queryByTestId("playground-code-badge-test")).toBeNull();
  });

  it("まとめたバッジの詳細を開いたまま件数が増減しても、詳細が開いたままでフォーカスが残り、中身と件数が新しくなる", async () => {
    const narrow = () => 10;
    const { rerender } = render(
      <ToastProvider>
        <StateBadgeGroup items={TWO_ITEMS} measureAvailableWidth={narrow} summaryName="test" />
      </ToastProvider>,
    );

    const summary = await screen.findByTestId("playground-code-badge-test");
    expect(summary.textContent).toBe("失敗など 2 件");
    fireEvent.click(summary);
    const closeButton = screen.getByRole("button", { name: "詳細を閉じる" });
    closeButton.focus();
    expect(document.activeElement).toBe(closeButton);

    rerender(
      <ToastProvider>
        <StateBadgeGroup items={THREE_ITEMS} measureAvailableWidth={narrow} summaryName="test" />
      </ToastProvider>,
    );

    await nextFrames(3);
    expect({
      expanded: screen.getByTestId("playground-code-badge-test").getAttribute("aria-expanded"),
      label: screen.getByTestId("playground-code-badge-test").textContent,
      focused: document.activeElement === closeButton,
      hasAdded: screen
        .getByTestId("playground-code-detail-test")
        .textContent?.includes("記事の変更 の詳細"),
    }).toStrictEqual({
      expanded: "true",
      label: "失敗など 3 件",
      focused: true,
      hasAdded: true,
    });

    rerender(
      <ToastProvider>
        <StateBadgeGroup items={TWO_ITEMS} measureAvailableWidth={narrow} summaryName="test" />
      </ToastProvider>,
    );

    await nextFrames(3);
    expect({
      expanded: screen.getByTestId("playground-code-badge-test").getAttribute("aria-expanded"),
      label: screen.getByTestId("playground-code-badge-test").textContent,
      focused: document.activeElement === closeButton,
      hasRemoved: screen
        .getByTestId("playground-code-detail-test")
        .textContent?.includes("記事の変更 の詳細"),
    }).toStrictEqual({
      expanded: "true",
      label: "失敗など 2 件",
      focused: true,
      hasRemoved: false,
    });
  });
});
