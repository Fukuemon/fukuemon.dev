import { composeStories } from "@storybook/react-vite";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { type ReactElement, type RefObject, useEffect, useRef } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser/context";

import { present } from "../../test/present";
import { NoticeCountButton } from "../NoticeCountButton/NoticeCountButton";
import type { NoticeItem } from "../ToastProvider/notice-types";
import {
  type ToastApi,
  ToastProvider,
  ToastViewport,
  useToast,
} from "../ToastProvider/ToastProvider";
import { NoticePanel } from "./NoticePanel";
import * as stories from "./NoticePanel.stories";

const { Empty, FiveItems } = composeStories(stories);

const FIVE_NOTICES: readonly NoticeItem[] = [
  {
    id: "info-1",
    kind: "info",
    label: "記事の変更",
    title: "記事の初期ファイルが変わりました",
    message: "前に保存したファイルを開いています。",
  },
  {
    id: "warn-1",
    kind: "warning",
    label: "未保存",
    title: "追加したパッケージは保存されません",
  },
  {
    id: "danger-1",
    kind: "danger",
    label: "保存失敗",
    title: "保存できませんでした",
    message: "「保存」を押して、もう一度試してください。",
  },
  {
    id: "warn-2",
    kind: "warning",
    label: "トランザクション中",
    title: "トランザクションを開いています",
  },
  {
    id: "danger-2",
    kind: "danger",
    label: "install 失敗",
    title: "パッケージを入れられませんでした",
  },
];

function IntegratedHarness({ onApi }: { onApi: (api: ToastApi) => void }): ReactElement {
  const api = useToast();
  useEffect(() => {
    onApi(api);
  }, [api, onApi]);
  return (
    <div>
      <div
        data-toast-avoid="bottom"
        style={{ position: "fixed", bottom: 0, left: 0, right: 0, height: 24, display: "flex" }}
      >
        <NoticeCountButton testId="count-btn" />
      </div>
      <NoticePanel testIds={{ panel: "notice-panel", close: "notice-panel-close" }} />
      <ToastViewport testIds={{ toast: "toast", undo: "toast-undo", close: "toast-close" }} />
    </div>
  );
}

const renderIntegrated = () => {
  let api: ToastApi | undefined;
  render(
    <ToastProvider formatTimestamp={() => "14:20"}>
      <IntegratedHarness
        onApi={(value) => {
          api = value;
        }}
      />
    </ToastProvider>,
  );
  return () => present(api);
};

describe("NoticePanel", () => {
  it("今の状態が無いときは「今、知らせることはありません。」と出す", () => {
    render(<Empty />);
    const dialog = screen.getByRole("dialog", { name: "お知らせ" });
    expect({
      heading: within(dialog).getByRole("heading", { level: 3, name: "今の状態" }).textContent,
      emptyText: dialog.textContent?.includes("今、知らせることはありません。"),
      pastHeading: within(dialog).queryByRole("heading", { level: 3, name: "これまでの通知" }),
    }).toStrictEqual({
      heading: "今の状態",
      emptyText: true,
      pastHeading: null,
    });
  });

  it("失敗 2 件、注意 2 件、お知らせ 1 件が続いているとき、ボタンに「失敗 2 注意 2 お知らせ 1」と出て、押すと 5 件を種類順に読める（観点 4）", async () => {
    await page.viewport(1280, 800);
    const api = renderIntegrated();
    act(() => {
      for (const item of FIVE_NOTICES) api().setNotice(item);
    });
    const button = screen.getByTestId("count-btn");
    expect(button.textContent).toBe("失敗 2 注意 2 お知らせ 1");

    await userEvent.click(button);
    const dialog = screen.getByTestId("notice-panel");
    const items = within(dialog).getAllByRole("listitem");
    expect(items.length).toBe(5);
    const kinds = items.map((item) => item.querySelector("em")?.textContent);
    expect(kinds).toStrictEqual(["失敗", "失敗", "注意", "注意", "お知らせ"]);
    expect(dialog.textContent).toContain("保存できませんでした");
    expect(dialog.textContent).toContain("パッケージを入れられませんでした");
    expect(dialog.textContent).toContain("追加したパッケージは保存されません");
    expect(dialog.textContent).toContain("トランザクションを開いています");
    expect(dialog.textContent).toContain("記事の初期ファイルが変わりました");
  });

  it("キーボードだけで「お知らせ」を開いて Escape を押したとき、面が閉じてフォーカスが元のボタンに戻る（観点 5）", async () => {
    await page.viewport(1280, 800);
    const api = renderIntegrated();
    act(() => {
      api().setNotice(present(FIVE_NOTICES[2]));
    });
    const button = screen.getByTestId("count-btn");
    await userEvent.tab();
    expect(button).toHaveFocus();

    await userEvent.keyboard("{Enter}");
    expect(screen.getByTestId("notice-panel")).toBeInTheDocument();
    expect(screen.getByTestId("notice-panel-close")).toHaveFocus();

    await userEvent.keyboard("{Escape}");
    expect(screen.queryByTestId("notice-panel")).toBeNull();
    expect(button).toHaveFocus();
  });

  it("文字を変換している間の Escape キーでは面を閉じない", async () => {
    await page.viewport(1280, 800);
    const api = renderIntegrated();
    act(() => {
      api().setNotice(present(FIVE_NOTICES[2]));
    });
    await userEvent.click(screen.getByTestId("count-btn"));
    fireEvent.keyDown(screen.getByTestId("notice-panel-close"), {
      key: "Escape",
      isComposing: true,
    });
    expect(screen.getByTestId("notice-panel")).toBeInTheDocument();
  });

  it("面の外を押すと面を閉じ、フォーカスを件数のボタンへ戻さない", async () => {
    await page.viewport(1280, 800);
    const api = renderIntegrated();
    act(() => {
      api().setNotice(present(FIVE_NOTICES[2]));
    });
    const countButton = screen.getByTestId("count-btn");
    await userEvent.click(countButton);
    // constraint: click ではなく pointerdown だけを送る。click は、戻されたフォーカスを mousedown の既定の動きで body へ移し、戻したことを隠す
    fireEvent.pointerDown(document.body);
    expect(screen.queryByTestId("notice-panel")).toBeNull();
    expect(document.activeElement).not.toBe(countButton);
  });

  it("復帰の操作を押すと元のボタンへフォーカスを戻してから操作を呼び、「これまでの通知」には操作ボタンを出さない", async () => {
    let activeDuringAction: Element | null = null;
    const onRetry = vi.fn(() => {
      activeDuringAction = document.activeElement;
    });
    const api = renderIntegrated();
    act(() => {
      api().setNotice({
        id: "save-failed",
        kind: "danger",
        label: "保存失敗",
        title: "保存できませんでした",
        action: { label: "保存", onAction: onRetry },
      });
      api().setNotice({
        id: "old-info",
        kind: "info",
        label: "お知らせ",
        title: "追加したパッケージを元に戻しました",
      });
      api().removeNotice("old-info");
    });

    const countButton = screen.getByTestId("count-btn");
    await userEvent.click(countButton);
    const dialog = screen.getByTestId("notice-panel");
    const lists = within(dialog).getAllByRole("list");
    expect(lists.length).toBe(2);
    expect(within(present(lists[1])).queryByRole("button")).toBeNull();
    expect(present(lists[1]).textContent).toContain("14:20");

    await userEvent.click(within(dialog).getByRole("button", { name: "保存" }));
    expect({
      calls: onRetry.mock.calls.length,
      panelClosed: screen.queryByTestId("notice-panel") === null,
      focusedBeforeAction: activeDuringAction === countButton,
      focusedAfter: document.activeElement === countButton,
    }).toStrictEqual({
      calls: 1,
      panelClosed: true,
      focusedBeforeAction: true,
      focusedAfter: true,
    });
  });

  it("面の文字を押した後に Escape を押しても面が閉じて元のボタンへフォーカスが戻る", async () => {
    await page.viewport(1280, 800);
    const api = renderIntegrated();
    act(() => {
      api().setNotice(present(FIVE_NOTICES[2]));
    });
    const countButton = screen.getByTestId("count-btn");
    await userEvent.click(countButton);
    const dialog = screen.getByTestId("notice-panel");

    await userEvent.click(within(dialog).getByRole("heading", { level: 2, name: "お知らせ" }));
    expect(dialog.contains(document.activeElement)).toBe(true);
    await userEvent.keyboard("{Escape}");
    expect({
      panelClosed: screen.queryByTestId("notice-panel") === null,
      focusedTrigger: document.activeElement === countButton,
    }).toStrictEqual({
      panelClosed: true,
      focusedTrigger: true,
    });

    await userEvent.click(countButton);
    const reopened = screen.getByTestId("notice-panel");
    await userEvent.click(within(reopened).getByText("保存できませんでした"));
    await userEvent.keyboard("{Escape}");
    expect({
      panelClosed: screen.queryByTestId("notice-panel") === null,
      focusedTrigger: document.activeElement === countButton,
    }).toStrictEqual({
      panelClosed: true,
      focusedTrigger: true,
    });
  });

  it("復帰の操作が無い 20 件の履歴でも、スクロール領域へフォーカスしてキーボードで最後まで送れる", async () => {
    await page.viewport(1280, 800);
    const api = renderIntegrated();
    act(() => {
      api().setNotice(present(FIVE_NOTICES[2]));
      for (let index = 1; index <= 20; index += 1) {
        api().setNotice({
          id: `past-${index}`,
          kind: index % 2 === 0 ? "warning" : "info",
          label: `過去 ${index}`,
          title: `これまでの通知 ${index}`,
          message: `通知の本文 ${index}。スクロールして最後まで読めることを確かめる。`,
        });
        api().removeNotice(`past-${index}`);
      }
    });

    await userEvent.click(screen.getByTestId("count-btn"));
    const dialog = screen.getByTestId("notice-panel");
    expect(screen.getByTestId("notice-panel-close")).toHaveFocus();

    await userEvent.tab();
    const scrollRegion = within(dialog).getByRole("region", { name: "お知らせ" });
    expect({
      focused: document.activeElement === scrollRegion,
      tabIndex: scrollRegion.getAttribute("tabindex"),
      hasFocusRing: scrollRegion.hasAttribute("data-focus-ring"),
      scrollable: scrollRegion.scrollHeight > scrollRegion.clientHeight,
    }).toStrictEqual({
      focused: true,
      tabIndex: "0",
      hasFocusRing: true,
      scrollable: true,
    });

    for (let step = 0; step < 30; step += 1) {
      if (scrollRegion.scrollTop + scrollRegion.clientHeight >= scrollRegion.scrollHeight - 2) {
        break;
      }
      const before = scrollRegion.scrollTop;
      await userEvent.keyboard("{PageDown}");
      await expect.poll(() => scrollRegion.scrollTop).toBeGreaterThan(before);
    }
    await expect
      .poll(() => scrollRegion.scrollTop + scrollRegion.clientHeight)
      .toBeGreaterThanOrEqual(scrollRegion.scrollHeight - 2);
    const lastItem = within(scrollRegion).getByText("これまでの通知 1");
    expect(lastItem.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      scrollRegion.getBoundingClientRect().bottom + 1,
    );
  });

  it("PC は幅 400px、スマホは画面幅から左右 10px ずつ引いた幅で、高さ 520px 以下かつ角丸 18px にする", async () => {
    await page.viewport(1280, 800);
    const pc = render(<FiveItems />);
    const pcPanel = screen.getByRole("dialog", { name: "お知らせ" });
    const pcRect = pcPanel.getBoundingClientRect();
    const pcStyle = getComputedStyle(pcPanel);
    expect({
      width: Math.round(pcRect.width),
      maxHeightOk: pcRect.height <= 520,
      radius: pcStyle.borderTopLeftRadius,
      fontSize: pcStyle.fontSize,
    }).toStrictEqual({
      width: 400,
      maxHeightOk: true,
      radius: "18px",
      fontSize: "14px",
    });
    pc.unmount();

    await page.viewport(390, 844);
    render(<FiveItems />);
    const mobilePanel = screen.getByRole("dialog", { name: "お知らせ" });
    const mobileRect = mobilePanel.getBoundingClientRect();
    expect({
      width: Math.round(mobileRect.width),
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    }).toStrictEqual({
      width: 370,
      overflow: false,
    });
  });

  it("「取り消す」付き Toast の表示中に件数のボタンから面を開き 5 秒を超えて待ってから閉じると、Toast が戻って押せる（観点 9）", () => {
    vi.useFakeTimers();
    try {
      const onUndo = vi.fn();
      const api = renderIntegrated();
      act(() => {
        api().setNotice(present(FIVE_NOTICES[2]));
        api().show({
          tone: "success",
          title: "初期の状態に戻しました",
          urgency: "status",
          undo: { onAction: onUndo },
        });
      });
      expect(screen.getByTestId("toast-undo")).toBeInTheDocument();

      fireEvent.click(screen.getByTestId("count-btn"));
      expect(screen.getByTestId("notice-panel")).toBeInTheDocument();
      expect(screen.queryByTestId("toast")).toBeNull();

      act(() => {
        vi.advanceTimersByTime(6000);
      });

      fireEvent.click(screen.getByTestId("notice-panel-close"));
      expect(screen.queryByTestId("notice-panel")).toBeNull();
      const undoButton = screen.getByTestId("toast-undo");
      expect(undoButton).toBeInTheDocument();

      fireEvent.click(undoButton);
      expect(onUndo).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("最後の通知の復帰操作で件数が 0 になると、件数ボタンではなくフォールバック先・元の要素の順へフォーカスを移す", async () => {
    await page.viewport(1280, 800);
    const runCase = async (withFallback: boolean) => {
      let api: ToastApi | undefined;
      function LastNoticePanelHarness({
        onApi,
        moreRef,
      }: {
        onApi: (value: ToastApi) => void;
        moreRef?: RefObject<HTMLButtonElement | null> | undefined;
      }): ReactElement {
        const toast = useToast();
        useEffect(() => {
          onApi(toast);
        }, [onApi, toast]);
        return (
          <div>
            <button type="button">元の操作</button>
            {moreRef !== undefined && (
              <button ref={moreRef} type="button">
                …
              </button>
            )}
            <div
              data-toast-avoid="bottom"
              style={{
                position: "fixed",
                bottom: 0,
                left: 0,
                right: 0,
                height: 24,
                display: "flex",
              }}
            >
              <NoticeCountButton testId="count-btn" />
            </div>
            <NoticePanel testIds={{ panel: "notice-panel", close: "notice-panel-close" }} />
            <ToastViewport testIds={{ toast: "toast", undo: "toast-undo", close: "toast-close" }} />
          </div>
        );
      }
      function Wrapper(): ReactElement {
        const moreRef = useRef<HTMLButtonElement>(null);
        return (
          <ToastProvider fallbackFocusRef={withFallback ? moreRef : undefined}>
            <LastNoticePanelHarness
              moreRef={withFallback ? moreRef : undefined}
              onApi={(value) => {
                api = value;
              }}
            />
          </ToastProvider>
        );
      }

      const rendered = render(<Wrapper />);
      const origin = screen.getByRole("button", { name: "元の操作" });
      origin.focus();
      act(() => {
        present(api).setNotice({
          id: "save-failed",
          kind: "danger",
          label: "保存失敗",
          title: "保存できませんでした",
          action: {
            label: "保存",
            onAction: () => {
              present(api).removeNotice("save-failed");
            },
          },
        });
      });

      const countButton = screen.getByTestId("count-btn");
      await userEvent.click(countButton);
      const dialog = screen.getByTestId("notice-panel");
      await userEvent.click(within(dialog).getByRole("button", { name: "保存" }));

      expect(screen.queryByTestId("notice-panel")).toBeNull();
      expect(screen.queryByTestId("count-btn")).toBeNull();
      const expected = withFallback ? screen.getByRole("button", { name: "…" }) : origin;
      expect(document.activeElement).toBe(expected);
      rendered.unmount();
    };

    await runCase(true);
    await runCase(false);
  });

  it("面を開いたまま中の復帰操作の通知が解消すると、フォーカスを面の閉じるボタンへ移し Escape で閉じられる", async () => {
    await page.viewport(1280, 800);
    let api: ToastApi | undefined;
    function OpenPanelResolveHarness({
      onApi,
      moreRef,
    }: {
      onApi: (value: ToastApi) => void;
      moreRef: RefObject<HTMLButtonElement | null>;
    }): ReactElement {
      const toast = useToast();
      useEffect(() => {
        onApi(toast);
      }, [onApi, toast]);
      return (
        <div>
          <button ref={moreRef} type="button">
            …
          </button>
          <div
            data-toast-avoid="bottom"
            style={{ position: "fixed", bottom: 0, left: 0, right: 0, height: 24, display: "flex" }}
          >
            <NoticeCountButton testId="count-btn" />
          </div>
          <NoticePanel testIds={{ panel: "notice-panel", close: "notice-panel-close" }} />
          <ToastViewport testIds={{ toast: "toast", undo: "toast-undo", close: "toast-close" }} />
        </div>
      );
    }
    function Wrapper(): ReactElement {
      const moreRef = useRef<HTMLButtonElement>(null);
      return (
        <ToastProvider fallbackFocusRef={moreRef}>
          <OpenPanelResolveHarness
            moreRef={moreRef}
            onApi={(value) => {
              api = value;
            }}
          />
        </ToastProvider>
      );
    }

    render(<Wrapper />);
    act(() => {
      present(api).setNotice({
        id: "save-failed",
        kind: "danger",
        label: "保存失敗",
        title: "保存できませんでした",
        action: { label: "保存", onAction: () => undefined },
      });
    });

    await userEvent.click(screen.getByTestId("count-btn"));
    const dialog = screen.getByTestId("notice-panel");
    const actionButton = within(dialog).getByRole("button", { name: "保存" });
    actionButton.focus();
    expect(actionButton).toHaveFocus();

    act(() => {
      present(api).removeNotice("save-failed");
    });

    expect(screen.getByTestId("notice-panel-close")).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByTestId("notice-panel")).toBeNull();
    expect(screen.getByRole("button", { name: "…" })).toHaveFocus();
  });
});
