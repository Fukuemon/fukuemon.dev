import "../../playground.css";

import { ToastProvider } from "@fukuemon/ui";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { StateBadgeGroup, type StateBadgeItem } from "./StateBadgeGroup";

afterEach(() => {
  document.documentElement.style.fontSize = "";
  cleanup();
});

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

  it("文字の大きさを変えると最新の幅で判定し直し、展開と折りたたみを繰り返さない", async () => {
    document.documentElement.style.fontSize = "16px";
    let available = 1000;
    const { rerender } = render(
      <ToastProvider>
        <StateBadgeGroup
          items={TWO_ITEMS}
          measureAvailableWidth={() => available}
          summaryName="test"
        />
      </ToastProvider>,
    );

    const group = screen.getByTestId("playground-code-badge-a").closest("[data-state-badge-group]");
    if (group === null) throw new Error("グループが無い");
    const initialWidth = Math.ceil(group.getBoundingClientRect().width);
    available = initialWidth + 12;

    rerender(
      <ToastProvider>
        <StateBadgeGroup
          items={TWO_ITEMS}
          measureAvailableWidth={() => available}
          summaryName="test"
        />
      </ToastProvider>,
    );
    await nextFrames(2);
    expect(screen.getByTestId("playground-code-badge-a")).toBeTruthy();

    let mutations = 0;
    const observer = new MutationObserver(() => {
      mutations += 1;
    });
    observer.observe(group, { childList: true });

    document.documentElement.style.fontSize = "24px";
    await waitFor(() =>
      expect(screen.getByTestId("playground-code-badge-test").textContent).toBe("失敗など 2 件"),
    );

    const settledAfterCollapse = mutations;
    await nextFrames(6);
    expect(mutations).toBe(settledAfterCollapse);
    expect(screen.getByTestId("playground-code-badge-test").textContent).toBe("失敗など 2 件");

    document.documentElement.style.fontSize = "16px";
    await waitFor(() => expect(screen.getByTestId("playground-code-badge-a")).toBeTruthy());

    const settledAfterExpand = mutations;
    await nextFrames(6);
    expect(mutations).toBe(settledAfterExpand);
    expect(screen.queryByTestId("playground-code-badge-test")).toBeNull();
    observer.disconnect();
  });

  it("まとめたバッジの詳細を開いたまま 1 件に減ると、開いたまま残り 1 件を表示し、閉じたらふつうの 1 件バッジへ戻してフォーカスを移す", async () => {
    const narrow = () => 10;
    const singleItem = [badgeItem("b", "warning", "読込失敗")];
    const { rerender } = render(
      <ToastProvider>
        <StateBadgeGroup items={TWO_ITEMS} measureAvailableWidth={narrow} summaryName="test" />
      </ToastProvider>,
    );

    const summary = await screen.findByTestId("playground-code-badge-test");
    fireEvent.click(summary);
    const closeButton = screen.getByRole("button", { name: "詳細を閉じる" });
    closeButton.focus();

    rerender(
      <ToastProvider>
        <StateBadgeGroup items={singleItem} measureAvailableWidth={narrow} summaryName="test" />
      </ToastProvider>,
    );

    await nextFrames(3);
    expect({
      expanded: screen.getByTestId("playground-code-badge-test").getAttribute("aria-expanded"),
      label: screen.getByTestId("playground-code-badge-test").textContent,
      focused: document.activeElement === closeButton,
      detail: screen.getByTestId("playground-code-detail-test").textContent,
    }).toStrictEqual({
      expanded: "true",
      label: "読込失敗",
      focused: true,
      detail: "読込失敗 の詳細読込失敗 の本文",
    });

    fireEvent.click(closeButton);
    await waitFor(() => expect(screen.getByTestId("playground-code-badge-b")).toBeTruthy());
    expect({
      summaryGone: screen.queryByTestId("playground-code-badge-test") === null,
      detailGone: screen.queryByTestId("playground-code-detail-test") === null,
      focused: document.activeElement === screen.getByTestId("playground-code-badge-b"),
    }).toStrictEqual({
      summaryGone: true,
      detailGone: true,
      focused: true,
    });
  });

  it("まとめた表示から 1 件に減った後、収まる幅でその詳細を開いたまま知らせが増えても、1 件ずつのまま詳細とフォーカスを残す", async () => {
    const narrow = () => 10;
    const wide = () => 10_000;
    const group = (items: readonly StateBadgeItem[], measure: () => number) => (
      <ToastProvider>
        <StateBadgeGroup items={items} measureAvailableWidth={measure} summaryName="test" />
      </ToastProvider>
    );
    const { rerender } = render(group(TWO_ITEMS, narrow));
    await screen.findByTestId("playground-code-badge-test");
    rerender(group(TWO_ITEMS.slice(0, 1), wide));
    const badge = await screen.findByTestId("playground-code-badge-a");
    fireEvent.click(badge);
    const closeButton = screen.getByRole("button", { name: "詳細を閉じる" });
    closeButton.focus();

    rerender(group(TWO_ITEMS, wide));
    await nextFrames(3);

    expect({
      summary: screen.queryByTestId("playground-code-badge-test"),
      added: screen.queryByTestId("playground-code-badge-b") !== null,
      expanded: badge.getAttribute("aria-expanded"),
      focused: document.activeElement === closeButton,
    }).toStrictEqual({ summary: null, added: true, expanded: "true", focused: true });
  });

  it("フォーカスを移さずにまとめたバッジを開閉した後に測り直しても、バッジへフォーカスを移さない", async () => {
    const narrow = () => 10;
    const group = (items: readonly StateBadgeItem[]) => (
      <ToastProvider>
        <StateBadgeGroup items={items} measureAvailableWidth={narrow} summaryName="test" />
      </ToastProvider>
    );
    const { rerender } = render(group(TWO_ITEMS));
    const summary = await screen.findByTestId("playground-code-badge-test");
    // constraint: fireEvent.click はフォーカスを移さないので、押してもフォーカスが移らない Safari の動きになる
    fireEvent.click(summary);
    fireEvent.click(summary);
    await nextFrames(3);

    rerender(group(THREE_ITEMS));
    await waitFor(() =>
      expect(screen.getByTestId("playground-code-badge-test").textContent).toBe("失敗など 3 件"),
    );
    await nextFrames(3);

    expect(document.activeElement).toBe(document.body);
  });

  const controlled = (collapsed: boolean, items: readonly StateBadgeItem[] = TWO_ITEMS) => (
    <ToastProvider>
      <button type="button">外の操作</button>
      <StateBadgeGroup collapsed={collapsed} items={items} summaryName="test" />
    </ToastProvider>
  );
  const byBadge = (name: string) => screen.getByTestId(`playground-code-badge-${name}`);
  const outside = () => screen.getByRole("button", { name: "外の操作" });

  it("まとめ方が何度替わっても、バッジにあるフォーカスは替わった後のバッジへ移る", async () => {
    const { rerender } = render(controlled(false));
    byBadge("b").focus();
    const focused: (string | null | undefined)[] = [];
    for (const collapsed of [true, false, true]) {
      rerender(controlled(collapsed));
      await nextFrames(3);
      focused.push(document.activeElement?.textContent);
    }
    expect(focused).toStrictEqual(["失敗など 2 件", "起動失敗", "失敗など 2 件"]);
  });

  it.each<[string, () => void, () => Element]>([
    ["外の要素にある", () => outside().focus(), () => outside()],
    ["どこにも無い", () => {}, () => document.body],
    [
      "バッジから外の要素へ移した後",
      () => {
        byBadge("a").focus();
        outside().focus();
      },
      () => outside(),
    ],
    [
      "バッジから外した後",
      () => {
        byBadge("a").focus();
        byBadge("a").blur();
      },
      () => document.body,
    ],
  ])("フォーカスが%sときは、まとめ方が替わっても動かさない", async (_, arrange, expected) => {
    const { rerender } = render(controlled(false));
    arrange();
    const results: { collapsed: boolean; kept: boolean }[] = [];
    for (const collapsed of [true, false]) {
      rerender(controlled(collapsed));
      await nextFrames(3);
      results.push({
        collapsed: screen.queryByTestId("playground-code-badge-test") !== null,
        kept: document.activeElement === expected(),
      });
    }
    expect(results).toStrictEqual([
      { collapsed: true, kept: true },
      { collapsed: false, kept: true },
    ]);
  });

  it.each([
    ["フォーカスのあるバッジだけが消えた", TWO_ITEMS.slice(0, 1)],
    ["知らせが 0 件になった", []],
  ])("%s後にまとめ方が替わっても、フォーカスを移さない", async (_, remaining) => {
    const { rerender } = render(controlled(false));
    byBadge("b").focus();
    rerender(controlled(false, remaining));
    await nextFrames(3);
    rerender(controlled(true, TWO_ITEMS));
    await nextFrames(3);
    expect({
      collapsed: screen.queryByTestId("playground-code-badge-test") !== null,
      onBody: document.activeElement === document.body,
    }).toStrictEqual({ collapsed: true, onBody: true });
  });

  it("1 件の詳細を開いたまま幅が狭くなった後に知らせが増えると、開いたまま、まとめたバッジにする", async () => {
    let available = 10_000;
    const measure = () => available;
    const group = (items: readonly StateBadgeItem[]) => (
      <ToastProvider>
        <StateBadgeGroup items={items} measureAvailableWidth={measure} summaryName="test" />
      </ToastProvider>
    );
    const { rerender } = render(group(TWO_ITEMS));
    const badge = byBadge("a");
    fireEvent.click(badge);
    const closeButton = screen.getByRole("button", { name: "詳細を閉じる" });
    closeButton.focus();
    available = 10;
    window.dispatchEvent(new Event("resize"));
    await nextFrames(3);
    expect(screen.queryByTestId("playground-code-badge-test")).toBeNull();

    rerender(group(THREE_ITEMS));
    await nextFrames(3);
    expect({
      sameButton: screen.queryByTestId("playground-code-badge-test") === badge,
      expanded: badge.getAttribute("aria-expanded"),
      focused: document.activeElement === closeButton,
    }).toStrictEqual({ sameButton: true, expanded: "true", focused: true });
  });

  it("まとめたバッジの詳細を開いたまま 0 件に減ると、詳細ごと消える", async () => {
    const narrow = () => 10;
    const { rerender } = render(
      <ToastProvider>
        <StateBadgeGroup items={TWO_ITEMS} measureAvailableWidth={narrow} summaryName="test" />
      </ToastProvider>,
    );

    fireEvent.click(await screen.findByTestId("playground-code-badge-test"));
    expect(screen.getByTestId("playground-code-detail-test")).toBeTruthy();

    rerender(
      <ToastProvider>
        <StateBadgeGroup items={[]} measureAvailableWidth={narrow} summaryName="test" />
      </ToastProvider>,
    );

    expect(screen.queryByTestId("playground-code-badge-test")).toBeNull();
    expect(screen.queryByTestId("playground-code-detail-test")).toBeNull();
  });

  it("まとめたバッジの詳細を開いたまま外れて展開された後に 1 件へ減っても、ふつうの 1 件バッジに戻る", async () => {
    const singleItem = [badgeItem("b", "warning", "読込失敗")];
    const { rerender } = render(
      <ToastProvider>
        <StateBadgeGroup collapsed items={TWO_ITEMS} summaryName="test" />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByTestId("playground-code-badge-test"));
    expect(screen.getByTestId("playground-code-detail-test")).toBeTruthy();

    rerender(
      <ToastProvider>
        <StateBadgeGroup collapsed={false} items={TWO_ITEMS} summaryName="test" />
      </ToastProvider>,
    );
    expect(screen.getByTestId("playground-code-badge-a")).toBeTruthy();
    expect(screen.getByTestId("playground-code-badge-b")).toBeTruthy();

    rerender(
      <ToastProvider>
        <StateBadgeGroup collapsed={false} items={singleItem} summaryName="test" />
      </ToastProvider>,
    );
    expect(screen.getByTestId("playground-code-badge-b")).toBeTruthy();
    expect(screen.queryByTestId("playground-code-badge-test")).toBeNull();
  });
});
