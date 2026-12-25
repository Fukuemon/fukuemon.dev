import "../../playground.css";

import { ToastProvider } from "@fukuemon/ui";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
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
});
