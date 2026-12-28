import { composeStories } from "@storybook/react-vite";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import {
  type ReactElement,
  type RefObject,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser/context";

import { Dialog } from "../../base/Dialog/Dialog";
import { present } from "../../test/present";
import { FileDrawer } from "../FileDrawer/FileDrawer";
import { NoticeCountButton } from "../NoticeCountButton/NoticeCountButton";
import { NoticePanel } from "../NoticePanel/NoticePanel";
import { type NoticeHistoryItem, prependNoticeHistory } from "./notice-types";
import {
  type NoticeCenterState,
  type ToastApi,
  ToastProvider,
  ToastViewport,
  useNoticeCenter,
  useToast,
} from "./ToastProvider";
import * as stories from "./ToastProvider.stories";

const { Embedded, Narrow, Shown } = composeStories(stories);

const FAILURE = { tone: "danger", title: "初期状態に戻せませんでした", urgency: "alert" } as const;
const SUCCESS = { tone: "success", title: "保存しました", urgency: "status" } as const;

/** 知らせを出すボタンと、知らせの置き場を並べる。テストから useToast と useNoticeCenter の状態を受け取る。 */
function Harness({
  onApi,
  onCenter,
  hasPanel = false,
}: {
  onApi: (api: ToastApi) => void;
  onCenter?: ((center: NoticeCenterState) => void) | undefined;
  hasPanel?: boolean | undefined;
}): ReactElement {
  const api = useToast();
  const center = useNoticeCenter();
  useLayoutEffect(() => {
    onApi(api);
    if (center !== undefined) onCenter?.(center);
  }, [api, center, onApi, onCenter]);
  return (
    <div>
      <button onClick={() => api.show(FAILURE)} type="button">
        戻す
      </button>
      <button type="button">別の操作</button>
      {hasPanel && (
        <>
          <NoticeCountButton />
          <NoticePanel />
        </>
      )}
      <ToastViewport />
    </div>
  );
}

const renderHarness = (hasPanel = false) => {
  let api: ToastApi | undefined;
  let center: NoticeCenterState | undefined;
  render(
    <ToastProvider formatTimestamp={() => "12:34"}>
      <Harness
        hasPanel={hasPanel}
        onApi={(value) => {
          api = value;
        }}
        onCenter={(value) => {
          center = value;
        }}
      />
    </ToastProvider>,
  );
  return {
    api: () => present(api),
    center: () => present(center),
  };
};

const toastRegions = () => screen.queryAllByRole("region");

const toastTitles = () =>
  toastRegions().map((region) => {
    const first = region.querySelector("p");
    const clone = first?.cloneNode(true);
    if (clone instanceof HTMLElement) {
      for (const hidden of clone.querySelectorAll("span")) hidden.remove();
      return clone.textContent;
    }
    return undefined;
  });

describe("ToastProvider", () => {
  it("show が返す関数は、その知らせがまだ出ているときだけ消す", () => {
    const { api } = renderHarness();
    let closeFirst: (() => void) | undefined;
    act(() => {
      closeFirst = api().show({ title: "1 件目", urgency: "status" });
    });
    let closeSecond: (() => void) | undefined;
    act(() => {
      closeSecond = api().show({ title: "2 件目", urgency: "status" });
    });
    act(() => closeFirst?.());
    expect(toastTitles()).toStrictEqual(["2 件目"]);
    act(() => closeSecond?.());
    expect(toastTitles()).toStrictEqual([]);
  });

  it("alert の知らせは alert の要素で、status の知らせは status の要素で読み上げ、知らせの枠には role を付けない", () => {
    const { api } = renderHarness();
    act(() => {
      api().show(FAILURE);
    });
    expect(screen.getByRole("alert")).toHaveTextContent("失敗: 初期状態に戻せませんでした");
    act(() => {
      api().show({
        tone: "warning",
        title: "読み込み直します",
        message: "保存していない変更は消えます。",
        urgency: "status",
      });
    });
    expect({
      alert: screen.getByRole("alert").textContent,
      status: screen.getByRole("status").textContent,
      toastAlert: within(screen.getByRole("region")).queryByRole("alert"),
      toastStatus: within(screen.getByRole("region")).queryByRole("status"),
    }).toStrictEqual({
      alert: "",
      status: "注意: 読み込み直します 保存していない変更は消えます。",
      toastAlert: null,
      toastStatus: null,
    });
  });

  it("完了の Toast を出して 4 秒待ったとき消える（観点 1）", () => {
    vi.useFakeTimers();
    try {
      const { api } = renderHarness();
      act(() => {
        api().show(SUCCESS);
      });
      act(() => {
        vi.advanceTimersByTime(3900);
      });
      expect(toastTitles()).toStrictEqual(["保存しました"]);
      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(toastTitles()).toStrictEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("「取り消す」の付いた Toast は 5 秒で消え、フォーカスがある間は 5 秒を超えても残る（観点 2）", () => {
    vi.useFakeTimers();
    try {
      const onExpire = vi.fn();
      const { api } = renderHarness();
      act(() => {
        api().show({
          tone: "success",
          title: "初期の状態に戻しました",
          urgency: "status",
          undo: { onAction: vi.fn() },
          onExpire,
        });
      });

      const undoButton = screen.getByRole("button", { name: "取り消す" });
      act(() => {
        vi.advanceTimersByTime(4000);
      });
      expect(toastTitles()).toStrictEqual(["初期の状態に戻しました"]);

      act(() => {
        undoButton.focus();
      });
      act(() => {
        vi.advanceTimersByTime(6000);
      });
      expect(toastTitles()).toStrictEqual(["初期の状態に戻しました"]);
      expect(onExpire).not.toHaveBeenCalled();

      act(() => {
        undoButton.blur();
      });
      act(() => {
        vi.advanceTimersByTime(1400);
      });
      expect(toastTitles()).toStrictEqual(["初期の状態に戻しました"]);

      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(toastTitles()).toStrictEqual([]);
      expect(onExpire).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("「取り消す」の付いた Toast は操作しないとき 5 秒で消える", () => {
    vi.useFakeTimers();
    try {
      const { api } = renderHarness();
      act(() => {
        api().show({
          tone: "success",
          title: "初期の状態に戻しました",
          urgency: "status",
          undo: { onAction: vi.fn() },
        });
      });
      act(() => {
        vi.advanceTimersByTime(4900);
      });
      expect(toastTitles()).toStrictEqual(["初期の状態に戻しました"]);
      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(toastTitles()).toStrictEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("ポインタが Toast にある間は時間の計測を止め、離れた後は残り時間を 1.5 秒以上にして数え直す", () => {
    vi.useFakeTimers();
    try {
      const { api } = renderHarness();
      act(() => {
        api().show(SUCCESS);
      });
      act(() => {
        vi.advanceTimersByTime(3500);
      });
      const region = screen.getByRole("region");
      fireEvent.pointerEnter(region);
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(toastTitles()).toStrictEqual(["保存しました"]);

      fireEvent.pointerLeave(region);
      act(() => {
        vi.advanceTimersByTime(1400);
      });
      expect(toastTitles()).toStrictEqual(["保存しました"]);
      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(toastTitles()).toStrictEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("失敗の Toast を出して 10 秒と 10 分待っても残り、閉じるボタンで消せる（観点 3）", () => {
    vi.useFakeTimers();
    try {
      const { api } = renderHarness();
      act(() => {
        api().show(FAILURE);
      });
      act(() => {
        vi.advanceTimersByTime(10_000);
      });
      expect(toastTitles()).toStrictEqual(["初期状態に戻せませんでした"]);
      act(() => {
        vi.advanceTimersByTime(10 * 60 * 1000);
      });
      expect(toastTitles()).toStrictEqual(["初期状態に戻せませんでした"]);
      fireEvent.click(screen.getByRole("button", { name: "知らせを閉じる" }));
      expect(toastTitles()).toStrictEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("失敗・注意・お知らせの Toast が出ている間に完了の Toast が出たら、完了が消えた後に前の Toast へ戻す", () => {
    vi.useFakeTimers();
    try {
      const { api } = renderHarness();
      act(() => {
        api().show(FAILURE);
      });
      act(() => {
        api().show(SUCCESS);
      });
      expect(toastTitles()).toStrictEqual(["保存しました"]);
      act(() => {
        vi.advanceTimersByTime(4000);
      });
      expect(toastTitles()).toStrictEqual(["初期状態に戻せませんでした"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("「取り消す」の付いた Toast が出ている間に失敗の通知が出たとき、件数がすぐ増え、消えた後に失敗の Toast が出る（観点 8）", () => {
    vi.useFakeTimers();
    try {
      const { api, center } = renderHarness();
      act(() => {
        api().show({
          tone: "success",
          title: "初期の状態に戻しました",
          urgency: "status",
          undo: { onAction: vi.fn() },
        });
      });

      act(() => {
        api().setNotice(
          {
            id: "save-failed",
            kind: "danger",
            label: "保存失敗",
            title: "保存できませんでした",
            message: "もう一度試してください。",
          },
          { toast: true },
        );
      });

      expect({
        count: center().items.length,
        alert: screen.getByRole("alert").textContent,
        shown: toastTitles(),
      }).toStrictEqual({
        count: 1,
        alert: "失敗: 保存できませんでした もう一度試してください。",
        shown: ["初期の状態に戻しました"],
      });

      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(toastTitles()).toStrictEqual(["保存できませんでした"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("「取り消す」の付いた Toast が出ている間に「お知らせ」の面を開いて 5 秒を超えて待ってから閉じたとき、もう一度出て押せる（観点 9）", () => {
    vi.useFakeTimers();
    try {
      const onUndo = vi.fn();
      const { api } = renderHarness();
      act(() => {
        api().show({
          tone: "success",
          title: "初期の状態に戻しました",
          urgency: "status",
          undo: { onAction: onUndo },
        });
      });

      act(() => {
        vi.advanceTimersByTime(2000);
        api().openNoticePanel();
      });
      expect(toastTitles()).toStrictEqual([]);

      act(() => {
        vi.advanceTimersByTime(6000);
      });
      expect(toastTitles()).toStrictEqual([]);

      act(() => {
        api().closeNoticePanel(false);
      });
      expect(toastTitles()).toStrictEqual(["初期の状態に戻しました"]);

      fireEvent.click(screen.getByRole("button", { name: "取り消す" }));
      expect(onUndo).toHaveBeenCalledOnce();
      expect(toastTitles()).toStrictEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("閉じた失敗・注意・お知らせだけを新しい順に 20 件まで履歴に残し、完了と「取り消す」付きは残さない", () => {
    vi.useFakeTimers();
    try {
      const { api, center } = renderHarness();
      act(() => {
        api().show(SUCCESS);
        vi.advanceTimersByTime(4000);
        api().show({
          tone: "success",
          title: "戻しました",
          urgency: "status",
          undo: { onAction: vi.fn() },
        });
        vi.advanceTimersByTime(5000);
      });
      expect(center().history).toStrictEqual([]);

      for (let index = 1; index <= 22; index += 1) {
        act(() => {
          api().show({
            id: `n-${index}`,
            tone: index % 3 === 0 ? "info" : index % 2 === 0 ? "warning" : "danger",
            title: `通知 ${index}`,
            urgency: index % 2 === 1 ? "alert" : "status",
          });
        });
        fireEvent.click(screen.getByRole("button", { name: "知らせを閉じる" }));
      }
      expect(center().history.length).toBe(20);
      expect(center().history[0]?.title).toBe("通知 22");
      expect(center().history[19]?.title).toBe("通知 3");
    } finally {
      vi.useRealTimers();
    }
  });

  it("今の状態にある通知を除いたうえで「これまでの通知」を 20 件まで残す", () => {
    const { api, center } = renderHarness();
    act(() => {
      api().setNotice({
        id: "hist-21",
        kind: "danger",
        label: "履歴 21",
        title: "履歴 21",
      });
    });
    for (let index = 1; index <= 21; index += 1) {
      act(() => {
        api().show({
          id: `hist-${index}`,
          tone: "danger",
          title: `履歴 ${index}`,
          urgency: "alert",
        });
      });
      fireEvent.click(screen.getByRole("button", { name: "知らせを閉じる" }));
    }
    expect({
      length: center().history.length,
      first: center().history[0]?.id,
      last: center().history[19]?.id,
      includesActive: center().history.some((entry) => entry.id === "hist-21"),
    }).toStrictEqual({
      length: 20,
      first: "hist-20",
      last: "hist-1",
      includesActive: false,
    });
  });

  it("「取り消す」付き、失敗、完了の順に出したとき、完了が消えた後に失敗が帯に出る", () => {
    vi.useFakeTimers();
    try {
      const { api } = renderHarness();
      act(() => {
        api().show({
          tone: "success",
          title: "初期の状態に戻しました",
          urgency: "status",
          undo: { onAction: vi.fn() },
        });
        api().show(FAILURE);
        api().show(SUCCESS);
      });
      expect(toastTitles()).toStrictEqual(["初期の状態に戻しました"]);

      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(toastTitles()).toStrictEqual(["保存しました"]);

      act(() => {
        vi.advanceTimersByTime(4000);
      });
      expect(toastTitles()).toStrictEqual(["初期状態に戻せませんでした"]);

      act(() => {
        vi.advanceTimersByTime(10_000);
      });
      expect(toastTitles()).toStrictEqual(["初期状態に戻せませんでした"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("失敗・注意・お知らせが出ている間に別の失敗・注意・お知らせが出たら置き換え、前の通知は履歴に入れて帯へ戻さない（A1）", () => {
    const { api, center } = renderHarness();
    act(() => {
      api().show({
        id: "first-failure",
        tone: "danger",
        title: "1 件目の失敗",
        urgency: "alert",
      });
    });
    act(() => {
      api().show({
        id: "second-warning",
        tone: "warning",
        title: "2 件目の注意",
        urgency: "status",
      });
    });
    expect({
      shown: toastTitles(),
      historyIds: center().history.map((item) => item.id),
      historyTitles: center().history.map((item) => item.title),
    }).toStrictEqual({
      shown: ["2 件目の注意"],
      historyIds: ["first-failure"],
      historyTitles: ["1 件目の失敗"],
    });

    fireEvent.click(screen.getByRole("button", { name: "知らせを閉じる" }));
    expect({
      shown: toastTitles(),
      historyIds: center().history.map((item) => item.id),
    }).toStrictEqual({
      shown: [],
      historyIds: ["second-warning", "first-failure"],
    });
  });

  it("「取り消す」付きが出ている間に完了、失敗の順で来たら、完了は読み上げだけを行い消えた後に失敗だけを出す（U1）", () => {
    vi.useFakeTimers();
    try {
      const { api } = renderHarness();
      act(() => {
        api().show({
          tone: "success",
          title: "初期の状態に戻しました",
          urgency: "status",
          undo: { onAction: vi.fn() },
        });
      });
      act(() => {
        api().show(SUCCESS);
      });
      expect(screen.getByRole("status")).toHaveTextContent("完了: 保存しました");
      act(() => {
        api().show(FAILURE);
      });
      expect(screen.getByRole("alert")).toHaveTextContent("失敗: 初期状態に戻せませんでした");
      expect(toastTitles()).toStrictEqual(["初期の状態に戻しました"]);

      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(toastTitles()).toStrictEqual(["初期状態に戻せませんでした"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("「取り消す」付きが出ている間に完了が 2 件続いたら後の 1 件だけを出し、完了の後に 2 件目の「取り消す」付きが来たら 2 件目を出す（U2）", () => {
    vi.useFakeTimers();
    try {
      const { api } = renderHarness();
      act(() => {
        api().show({
          tone: "success",
          title: "1 件目の取り消し",
          urgency: "status",
          undo: { onAction: vi.fn() },
        });
      });
      act(() => {
        api().show({ tone: "success", title: "先の完了", urgency: "status" });
      });
      expect(screen.getByRole("status")).toHaveTextContent("完了: 先の完了");
      act(() => {
        api().show({ tone: "success", title: "後の完了", urgency: "status" });
      });
      expect(screen.getByRole("status")).toHaveTextContent("完了: 後の完了");

      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(toastTitles()).toStrictEqual(["後の完了"]);
      act(() => {
        vi.advanceTimersByTime(4000);
      });
      expect(toastTitles()).toStrictEqual([]);

      const secondUndo = vi.fn();
      act(() => {
        api().show({
          tone: "success",
          title: "先頭の取り消し",
          urgency: "status",
          undo: { onAction: vi.fn() },
        });
        api().show({ tone: "success", title: "間の完了", urgency: "status" });
        api().show({
          tone: "success",
          title: "後の取り消し",
          urgency: "status",
          undo: { onAction: secondUndo },
        });
      });
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(toastTitles()).toStrictEqual(["後の取り消し"]);
      fireEvent.click(screen.getByRole("button", { name: "取り消す" }));
      expect(secondUndo).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("「取り消す」付きが 2 件続いたとき、2 件目も帯に出て押せる", () => {
    vi.useFakeTimers();
    try {
      const firstUndo = vi.fn();
      const secondUndo = vi.fn();
      const { api } = renderHarness();
      act(() => {
        api().show({
          tone: "success",
          title: "1 件目の操作",
          urgency: "status",
          undo: { onAction: firstUndo },
        });
        api().show({
          tone: "success",
          title: "2 件目の操作",
          urgency: "status",
          undo: { onAction: secondUndo },
        });
        api().show(FAILURE);
      });
      expect(toastTitles()).toStrictEqual(["1 件目の操作"]);

      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(toastTitles()).toStrictEqual(["2 件目の操作"]);

      fireEvent.click(screen.getByRole("button", { name: "取り消す" }));
      expect({
        firstCalls: firstUndo.mock.calls.length,
        secondCalls: secondUndo.mock.calls.length,
        toasts: toastTitles(),
      }).toStrictEqual({
        firstCalls: 0,
        secondCalls: 1,
        toasts: ["初期状態に戻せませんでした"],
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("onAction の中で show を呼んだとき、出した通知も待っていた通知も失われない", () => {
    vi.useFakeTimers();
    try {
      const { api } = renderHarness();
      act(() => {
        api().show({
          tone: "success",
          title: "初期の状態に戻しました",
          urgency: "status",
          undo: {
            onAction: () => {
              api().show({ tone: "success", title: "取り消しました", urgency: "status" });
            },
          },
        });
        api().show(FAILURE);
      });

      fireEvent.click(screen.getByRole("button", { name: "取り消す" }));
      expect(toastTitles()).toStrictEqual(["取り消しました"]);

      act(() => {
        vi.advanceTimersByTime(4000);
      });
      expect(toastTitles()).toStrictEqual(["初期状態に戻せませんでした"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("onExpire の中で show を呼んだとき、戻る先の Toast がある場合も無い場合も通知が失われない", () => {
    vi.useFakeTimers();
    try {
      const { api } = renderHarness();

      act(() => {
        api().show({
          tone: "success",
          title: "1 件目の完了",
          urgency: "status",
          onExpire: () => {
            api().show({ tone: "success", title: "期限後の完了", urgency: "status" });
          },
        });
      });
      act(() => {
        vi.advanceTimersByTime(4000);
      });
      expect(toastTitles()).toStrictEqual(["期限後の完了"]);
      act(() => {
        vi.advanceTimersByTime(4000);
      });
      expect(toastTitles()).toStrictEqual([]);

      act(() => {
        api().show(FAILURE);
        api().show({
          tone: "success",
          title: "戻る先ありの完了",
          urgency: "status",
          onExpire: () => {
            api().show({ tone: "success", title: "期限後の追加完了", urgency: "status" });
          },
        });
      });
      act(() => {
        vi.advanceTimersByTime(4000);
      });
      expect(toastTitles()).toStrictEqual(["期限後の追加完了"]);
      act(() => {
        vi.advanceTimersByTime(4000);
      });
      expect(toastTitles()).toStrictEqual(["初期状態に戻せませんでした"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("失敗、「取り消す」付き、別の失敗の順に出し「取り消す」付きを返す関数で消しても、古い失敗が後から戻らない", () => {
    vi.useFakeTimers();
    try {
      const { api } = renderHarness();
      let removeUndo: (() => void) | undefined;
      act(() => {
        api().show({ tone: "danger", title: "古い失敗", urgency: "alert" });
        removeUndo = api().show({
          tone: "success",
          title: "戻しました",
          urgency: "status",
          undo: { onAction: vi.fn() },
        });
        api().show({ tone: "danger", title: "新しい失敗", urgency: "alert" });
      });

      act(() => {
        removeUndo?.();
      });
      expect(toastTitles()).toStrictEqual(["新しい失敗"]);

      fireEvent.click(screen.getByRole("button", { name: "知らせを閉じる" }));
      expect(toastTitles()).toStrictEqual([]);

      act(() => {
        api().show(SUCCESS);
      });
      act(() => {
        vi.advanceTimersByTime(4000);
      });
      expect(toastTitles()).toStrictEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("「取り消す」や返す関数で次の完了 Toast に移るときもフォーカスを件数のボタンへ戻し、完了 Toast が自動で消える", () => {
    vi.useFakeTimers();
    try {
      let api: ToastApi | undefined;
      function QueueFocusHarness({ onApi }: { onApi: (value: ToastApi) => void }): ReactElement {
        const toast = useToast();
        const center = useNoticeCenter();
        useLayoutEffect(() => {
          onApi(toast);
        }, [onApi, toast]);
        return (
          <div>
            <button ref={(node) => center?.registerCountButton(node)} type="button">
              失敗 1
            </button>
            <ToastViewport />
          </div>
        );
      }
      render(
        <ToastProvider>
          <QueueFocusHarness
            onApi={(value) => {
              api = value;
            }}
          />
        </ToastProvider>,
      );
      const countButton = screen.getByRole("button", { name: "失敗 1" });

      act(() => {
        present(api).setNotice({
          id: "active-count",
          kind: "danger",
          label: "失敗",
          title: "保存できませんでした",
        });
      });

      act(() => {
        present(api).show({
          tone: "success",
          title: "1 件目の操作",
          urgency: "status",
          undo: { onAction: vi.fn() },
        });
        present(api).show(SUCCESS);
      });
      const undoButton = screen.getByRole("button", { name: "取り消す" });
      act(() => {
        undoButton.focus();
      });
      expect(undoButton).toHaveFocus();

      fireEvent.click(undoButton);
      expect({
        focusedCount: document.activeElement === countButton,
        toasts: toastTitles(),
      }).toStrictEqual({
        focusedCount: true,
        toasts: ["保存しました"],
      });

      act(() => {
        vi.advanceTimersByTime(4000);
      });
      expect(toastTitles()).toStrictEqual([]);

      let removeUndo: (() => void) | undefined;
      act(() => {
        removeUndo = present(api).show({
          tone: "success",
          title: "2 件目の操作",
          urgency: "status",
          undo: { onAction: vi.fn() },
        });
        present(api).show(SUCCESS);
      });
      const secondUndoButton = screen.getByRole("button", { name: "取り消す" });
      act(() => {
        secondUndoButton.focus();
      });
      act(() => {
        removeUndo?.();
      });
      expect({
        focusedCount: document.activeElement === countButton,
        toasts: toastTitles(),
      }).toStrictEqual({
        focusedCount: true,
        toasts: ["保存しました"],
      });
      act(() => {
        vi.advanceTimersByTime(4000);
      });
      expect(toastTitles()).toStrictEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("Toast が切り替わる間もポインタが乗ったままなら計測を止め続ける", () => {
    vi.useFakeTimers();
    try {
      const { api } = renderHarness();
      act(() => {
        api().show({
          tone: "success",
          title: "初期の状態に戻しました",
          urgency: "status",
          undo: { onAction: vi.fn() },
        });
        api().show(SUCCESS);
      });
      const region = screen.getByRole("region");
      fireEvent.pointerEnter(region);
      fireEvent.click(screen.getByRole("button", { name: "取り消す" }));
      expect(toastTitles()).toStrictEqual(["保存しました"]);

      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(toastTitles()).toStrictEqual(["保存しました"]);

      fireEvent.pointerLeave(screen.getByRole("region"));
      act(() => {
        vi.advanceTimersByTime(3900);
      });
      expect(toastTitles()).toStrictEqual(["保存しました"]);
      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(toastTitles()).toStrictEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("同じ文言の知らせを続けて出しても、読み上げの文言を入れ直す", () => {
    const { api } = renderHarness();
    act(() => {
      api().show(FAILURE);
    });
    const first = screen.getByRole("alert").firstElementChild;
    act(() => {
      api().show(FAILURE);
    });
    expect({
      replaced: screen.getByRole("alert").firstElementChild !== first,
      text: screen.getByRole("alert").textContent,
    }).toStrictEqual({ replaced: true, text: "失敗: 初期状態に戻せませんでした" });
  });

  it("F6 で Toast へフォーカスを移し、閉じると件数のボタンまたはフォールバック先へ移す", async () => {
    let api: ToastApi | undefined;
    function FocusHarness({ onApi }: { onApi: (value: ToastApi) => void }): ReactElement {
      const toast = useToast();
      const center = useNoticeCenter();
      const moreRef = useRef<HTMLButtonElement>(null);
      useLayoutEffect(() => {
        onApi(toast);
      }, [onApi, toast]);
      return (
        <div>
          <button onClick={() => toast.show(FAILURE)} type="button">
            戻す
          </button>
          <button ref={(node) => center?.registerCountButton(node)} type="button">
            失敗 1
          </button>
          <button ref={moreRef} type="button">
            メニュー
          </button>
          <ToastViewport />
        </div>
      );
    }
    render(
      <ToastProvider>
        <FocusHarness
          onApi={(value) => {
            api = value;
          }}
        />
      </ToastProvider>,
    );
    act(() => {
      present(api).setNotice({
        id: "active-count",
        kind: "danger",
        label: "失敗",
        title: "保存できませんでした",
      });
    });
    const origin = screen.getByRole("button", { name: "戻す" });
    await userEvent.click(origin);
    expect(origin).toHaveFocus();

    await userEvent.keyboard("{F6}");
    expect(screen.getByRole("button", { name: "知らせを閉じる" })).toHaveFocus();

    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "失敗 1" })).toHaveFocus();
  });

  it("件数のボタンが無いときは fallbackFocusRef へフォーカスを移す", async () => {
    function FallbackHarness(): ReactElement {
      const moreRef = useRef<HTMLButtonElement>(null);
      return (
        <ToastProvider fallbackFocusRef={moreRef}>
          <FallbackBody moreRef={moreRef} />
        </ToastProvider>
      );
    }
    function FallbackBody({ moreRef }: { moreRef: React.RefObject<HTMLButtonElement | null> }) {
      const api = useToast();
      return (
        <div>
          <button onClick={() => api.show(FAILURE)} type="button">
            戻す
          </button>
          <button ref={moreRef} type="button">
            メニュー
          </button>
          <ToastViewport />
        </div>
      );
    }
    render(<FallbackHarness />);
    await userEvent.click(screen.getByRole("button", { name: "戻す" }));
    await userEvent.keyboard("{F6}");
    expect(screen.getByRole("button", { name: "知らせを閉じる" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "メニュー" })).toHaveFocus();
  });

  it("伝播を止める要素にフォーカスがあっても F6 で Toast へ移り、表示中だけ伝播を止める", async () => {
    const innerKeyDown = vi.fn((event: React.KeyboardEvent<HTMLInputElement>) => {
      event.stopPropagation();
    });
    let api: ToastApi | undefined;
    function CaptureHarness({ onApi }: { onApi: (value: ToastApi) => void }): ReactElement {
      const toast = useToast();
      useLayoutEffect(() => {
        onApi(toast);
      }, [onApi, toast]);
      return (
        <div>
          <input aria-label="端末入力" onKeyDown={innerKeyDown} type="text" />
          <ToastViewport />
        </div>
      );
    }
    render(
      <ToastProvider>
        <CaptureHarness
          onApi={(value) => {
            api = value;
          }}
        />
      </ToastProvider>,
    );
    const input = screen.getByRole("textbox", { name: "端末入力" });
    input.focus();
    await userEvent.keyboard("{F6}");
    expect(innerKeyDown).toHaveBeenCalledOnce();

    innerKeyDown.mockClear();
    act(() => {
      present(api).show(FAILURE);
    });
    input.focus();
    await userEvent.keyboard("{F6}");
    expect({
      focusedClose:
        document.activeElement === screen.getByRole("button", { name: "知らせを閉じる" }),
      innerCalls: innerKeyDown.mock.calls.length,
    }).toStrictEqual({
      focusedClose: true,
      innerCalls: 0,
    });
  });

  it("知らせを出してもフォーカスを移さず、件数ボタンもフォールバック先も無いときは閉じるボタンで元の要素へ戻す", async () => {
    renderHarness();
    const origin = screen.getByRole("button", { name: "戻す" });
    await userEvent.click(origin);
    expect(origin).toHaveFocus();
    await userEvent.keyboard("{F6}");
    expect(screen.getByRole("button", { name: "知らせを閉じる" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect({ toasts: toastTitles(), focused: document.activeElement === origin }).toStrictEqual({
      toasts: [],
      focused: true,
    });
  });

  it("閉じるボタンにフォーカスがあるときに別の残す通知へ替われば閉じるボタンに留まり、ボタンの無い完了へ替われば件数ボタン・フォールバック先・元の要素の順へ移す（U3）", async () => {
    let api: ToastApi | undefined;
    function ReplaceFocusHarness({
      showCount,
      useFallback,
    }: {
      showCount: boolean;
      useFallback: boolean;
    }): ReactElement {
      const moreRef = useRef<HTMLButtonElement>(null);
      return (
        <ToastProvider fallbackFocusRef={useFallback ? moreRef : undefined}>
          <ReplaceFocusBody
            moreRef={moreRef}
            onApi={(value) => {
              api = value;
            }}
            showCount={showCount}
          />
        </ToastProvider>
      );
    }
    function ReplaceFocusBody({
      showCount,
      moreRef,
      onApi,
    }: {
      showCount: boolean;
      moreRef: React.RefObject<HTMLButtonElement | null>;
      onApi: (value: ToastApi) => void;
    }): ReactElement {
      const toast = useToast();
      const center = useNoticeCenter();
      useLayoutEffect(() => {
        onApi(toast);
      }, [onApi, toast]);
      return (
        <div>
          <button onClick={() => toast.show(FAILURE)} type="button">
            戻す
          </button>
          {showCount && (
            <button ref={(node) => center?.registerCountButton(node)} type="button">
              失敗 1
            </button>
          )}
          <button ref={moreRef} type="button">
            メニュー
          </button>
          <ToastViewport />
        </div>
      );
    }

    const withCount = render(<ReplaceFocusHarness showCount useFallback />);
    act(() => {
      present(api).setNotice({
        id: "active-count",
        kind: "danger",
        label: "失敗",
        title: "保存できませんでした",
      });
    });
    await userEvent.click(screen.getByRole("button", { name: "戻す" }));
    await userEvent.keyboard("{F6}");
    expect(screen.getByRole("button", { name: "知らせを閉じる" })).toHaveFocus();
    act(() => {
      present(api).show({ tone: "warning", title: "別の注意", urgency: "status" });
    });
    expect(screen.getByRole("button", { name: "知らせを閉じる" })).toHaveFocus();
    act(() => {
      present(api).show(SUCCESS);
    });
    expect(screen.getByRole("button", { name: "失敗 1" })).toHaveFocus();
    withCount.unmount();

    const withFallback = render(<ReplaceFocusHarness showCount={false} useFallback />);
    await userEvent.click(screen.getByRole("button", { name: "戻す" }));
    await userEvent.keyboard("{F6}");
    act(() => {
      present(api).show(SUCCESS);
    });
    expect(screen.getByRole("button", { name: "メニュー" })).toHaveFocus();
    withFallback.unmount();

    render(<ReplaceFocusHarness showCount={false} useFallback={false} />);
    const origin = screen.getByRole("button", { name: "戻す" });
    await userEvent.click(origin);
    await userEvent.keyboard("{F6}");
    act(() => {
      present(api).show(SUCCESS);
    });
    expect({ toasts: toastTitles(), focused: document.activeElement === origin }).toStrictEqual({
      toasts: ["保存しました"],
      focused: true,
    });
  });

  it("閉じるボタンにフォーカスがあるときに dismiss を呼ぶと、件数のボタン、フォールバック先、元の要素の順へ戻す", async () => {
    let api: ToastApi | undefined;
    function DismissFocusHarness({
      showCount,
      useFallback,
    }: {
      showCount: boolean;
      useFallback: boolean;
    }): ReactElement {
      const moreRef = useRef<HTMLButtonElement>(null);
      return (
        <ToastProvider fallbackFocusRef={useFallback ? moreRef : undefined}>
          <DismissFocusBody
            moreRef={moreRef}
            onApi={(value) => {
              api = value;
            }}
            showCount={showCount}
          />
        </ToastProvider>
      );
    }
    function DismissFocusBody({
      showCount,
      moreRef,
      onApi,
    }: {
      showCount: boolean;
      moreRef: React.RefObject<HTMLButtonElement | null>;
      onApi: (value: ToastApi) => void;
    }): ReactElement {
      const toast = useToast();
      const center = useNoticeCenter();
      useLayoutEffect(() => {
        onApi(toast);
      }, [onApi, toast]);
      return (
        <div>
          <button onClick={() => toast.show(FAILURE)} type="button">
            戻す
          </button>
          {showCount && (
            <button ref={(node) => center?.registerCountButton(node)} type="button">
              失敗 1
            </button>
          )}
          <button ref={moreRef} type="button">
            メニュー
          </button>
          <ToastViewport />
        </div>
      );
    }

    const withCount = render(<DismissFocusHarness showCount useFallback />);
    act(() => {
      present(api).setNotice({
        id: "active-count",
        kind: "danger",
        label: "失敗",
        title: "保存できませんでした",
      });
    });
    await userEvent.click(screen.getByRole("button", { name: "戻す" }));
    await userEvent.keyboard("{F6}");
    act(() => present(api).dismiss());
    expect(screen.getByRole("button", { name: "失敗 1" })).toHaveFocus();
    withCount.unmount();

    const withFallback = render(<DismissFocusHarness showCount={false} useFallback />);
    await userEvent.click(screen.getByRole("button", { name: "戻す" }));
    await userEvent.keyboard("{F6}");
    act(() => present(api).dismiss());
    expect(screen.getByRole("button", { name: "メニュー" })).toHaveFocus();
    withFallback.unmount();

    render(<DismissFocusHarness showCount={false} useFallback={false} />);
    const origin = screen.getByRole("button", { name: "戻す" });
    await userEvent.click(origin);
    await userEvent.keyboard("{F6}");
    act(() => present(api).dismiss());
    expect({ toasts: toastTitles(), focused: document.activeElement === origin }).toStrictEqual({
      toasts: [],
      focused: true,
    });
  });

  it("ほかの要素にフォーカスがあるときに dismiss を呼んでも、フォーカスを移さない", async () => {
    const { api } = renderHarness();
    await userEvent.click(screen.getByRole("button", { name: "戻す" }));
    const other = screen.getByRole("button", { name: "別の操作" });
    other.focus();
    act(() => api().dismiss());
    expect(document.activeElement).toBe(other);
  });

  it.each([
    ["画面から消えていた", (target: HTMLElement) => target.remove()],
    ["disabled になっていた", (target: HTMLElement) => target.setAttribute("disabled", "")],
    [
      "aria-disabled が true だった",
      (target: HTMLElement) => target.setAttribute("aria-disabled", "true"),
    ],
  ])(
    "元の要素が%sときは、戻し先が無ければフォーカスを移さず、件数ボタンかフォールバック先があればそこへ移す",
    async (_, change) => {
      const { api } = renderHarness();
      const target = document.createElement("button");
      target.textContent = "外の操作";
      document.body.append(target);
      try {
        const focus = vi.spyOn(target, "focus");
        const calls: number[] = [];
        for (const close of [
          () => fireEvent.click(screen.getByRole("button", { name: "知らせを閉じる" })),
          () => act(() => api().dismiss()),
        ]) {
          if (!target.isConnected) document.body.append(target);
          target.removeAttribute("disabled");
          target.removeAttribute("aria-disabled");
          target.focus();
          act(() => {
            api().show(FAILURE);
          });
          screen.getByRole("button", { name: "知らせを閉じる" }).focus();
          focus.mockClear();
          change(target);
          close();
          calls.push(focus.mock.calls.length);
        }
        expect(calls).toStrictEqual([0, 0]);
      } finally {
        target.remove();
      }

      let fallbackApi: ToastApi | undefined;
      function WithFallbackHarness(): ReactElement {
        const moreRef = useRef<HTMLButtonElement>(null);
        return (
          <ToastProvider fallbackFocusRef={moreRef}>
            <WithFallbackBody
              moreRef={moreRef}
              onApi={(value) => {
                fallbackApi = value;
              }}
            />
          </ToastProvider>
        );
      }
      function WithFallbackBody({
        moreRef,
        onApi,
      }: {
        moreRef: React.RefObject<HTMLButtonElement | null>;
        onApi: (value: ToastApi) => void;
      }): ReactElement {
        const toast = useToast();
        useLayoutEffect(() => {
          onApi(toast);
        }, [onApi, toast]);
        return (
          <div>
            <button ref={moreRef} type="button">
              フォールバック
            </button>
            <ToastViewport />
          </div>
        );
      }
      render(<WithFallbackHarness />);
      const originButton = document.createElement("button");
      originButton.textContent = "一時ボタン";
      document.body.append(originButton);
      try {
        originButton.focus();
        act(() => {
          present(fallbackApi).show(FAILURE);
        });
        screen.getByRole("button", { name: "知らせを閉じる" }).focus();
        change(originButton);
        act(() => present(fallbackApi).dismiss());
        expect(screen.getByRole("button", { name: "フォールバック" })).toHaveFocus();
      } finally {
        originButton.remove();
      }
    },
  );

  it("dismiss で知らせを消し、announce は知らせを出さずに読み上げだけを行う", () => {
    const { api } = renderHarness();
    act(() => {
      api().show(FAILURE);
    });
    act(() => api().dismiss());
    expect(toastTitles()).toStrictEqual([]);

    act(() => api().announce("DB が止まりました", "alert"));
    expect({ alert: screen.getByRole("alert").textContent, toasts: toastTitles() }).toStrictEqual({
      alert: "DB が止まりました",
      toasts: [],
    });
  });

  it("「お知らせ」の面を開いている間に出した知らせは、読み上げだけを先に行い、面を閉じてから出す", async () => {
    const { api } = renderHarness(true);
    act(() => {
      api().setNotice({
        id: "active",
        kind: "warning",
        label: "未保存",
        title: "保存されません",
      });
    });
    await userEvent.click(screen.getByRole("button", { name: /未保存/ }));
    act(() => {
      api().show(FAILURE);
    });
    expect({
      alert: screen.getByRole("alert").textContent,
      toast: screen.queryByRole("button", { name: "知らせを閉じる" }),
      panelOpen: screen.queryByRole("button", { name: "お知らせを閉じる" }) !== null,
    }).toStrictEqual({
      alert: "失敗: 初期状態に戻せませんでした",
      toast: null,
      panelOpen: true,
    });
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "知らせを閉じる" })).toBeInTheDocument();
  });

  it("2 つの「お知らせ」の面を開いて閉じても、全て閉じるまで知らせを隠す", () => {
    function TwoPanels(): ReactElement {
      const [first, setFirst] = useState(false);
      const [second, setSecond] = useState(false);
      const api = useToast();
      return (
        <div>
          <button onClick={() => api.show(FAILURE)} type="button">
            戻す
          </button>
          <button
            onClick={() => {
              setFirst(true);
              setSecond(true);
            }}
            type="button"
          >
            両方開く
          </button>
          <NoticePanel
            isOpen={first}
            onClose={() => setFirst(false)}
            placement="inline"
            testIds={{ close: "first-close" }}
          />
          <NoticePanel
            isOpen={second}
            onClose={() => setSecond(false)}
            placement="inline"
            testIds={{ close: "second-close" }}
          />
          <ToastViewport />
        </div>
      );
    }
    render(
      <ToastProvider>
        <TwoPanels />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "戻す" }));
    fireEvent.click(screen.getByRole("button", { name: "両方開く" }));
    expect(screen.queryByRole("button", { name: "知らせを閉じる" })).toBeNull();
    fireEvent.click(screen.getByTestId("first-close"));
    expect(screen.queryByRole("button", { name: "知らせを閉じる" })).toBeNull();
    fireEvent.click(screen.getByTestId("second-close"));
    expect(screen.getByRole("button", { name: "知らせを閉じる" })).toBeInTheDocument();
  });

  it("「お知らせ」の面を開いたまま、その面が画面から消えても、知らせを出し直す", () => {
    function Removable(): ReactElement {
      const [hasPanel, setPanel] = useState(true);
      const api = useToast();
      return (
        <div>
          <button onClick={() => api.show(FAILURE)} type="button">
            戻す
          </button>
          <button onClick={() => setPanel(false)} type="button">
            解消
          </button>
          {hasPanel && <NoticePanel isOpen placement="inline" />}
          <ToastViewport />
        </div>
      );
    }
    render(
      <ToastProvider>
        <Removable />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "戻す" }));
    expect(screen.queryByRole("button", { name: "知らせを閉じる" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "解消" }));
    expect(screen.getByRole("button", { name: "知らせを閉じる" })).toBeInTheDocument();
  });

  it("広い幅では中央に最大 520px で下端の要素の 10px 上に置き、幅 320px では左右に 10px 空けてはみ出さない（観点 6）", async () => {
    await page.viewport(1280, 900);
    const wide = render(<Shown />);
    await userEvent.click(screen.getByRole("button", { name: "失敗を出す" }));
    const wideToast = screen.getByTestId("toast").getBoundingClientRect();
    const widePane = screen.getByRole("region", { name: "ログ" }).getBoundingClientRect();
    const statusBar = screen.getByText("状態の行").getBoundingClientRect();
    const wideLeftGap = wideToast.left - widePane.left;
    const wideRightGap = widePane.right - wideToast.right;
    expect({
      centered: Math.abs(wideLeftGap - wideRightGap) <= 1,
      maxWidthOk: Math.round(wideToast.width) <= 520,
      gapAboveStatus: Math.round(statusBar.top - wideToast.bottom),
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    }).toStrictEqual({
      centered: true,
      maxWidthOk: true,
      gapAboveStatus: 10,
      overflow: false,
    });
    wide.unmount();

    await page.viewport(320, 700);
    render(<Narrow />);
    await userEvent.click(screen.getByRole("button", { name: "失敗を出す" }));
    const narrowToast = screen.getByTestId("toast").getBoundingClientRect();
    expect({
      left: Math.round(narrowToast.left),
      rightMargin: Math.round(320 - narrowToast.right),
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    }).toStrictEqual({
      left: 10,
      rightMargin: 10,
      overflow: false,
    });
  });

  it("記事に埋め込んだ 640px の枠では、枠の中央に最大 520px で状態の行の 10px 上に置き、枠からはみ出さない", async () => {
    await page.viewport(1280, 900);
    render(<Embedded />);
    await userEvent.click(screen.getByRole("button", { name: "失敗を出す" }));
    const toast = screen.getByTestId("toast").getBoundingClientRect();
    const pane = screen.getByRole("region", { name: "ログ" }).getBoundingClientRect();
    const statusBar = screen.getByText("状態の行").getBoundingClientRect();
    const leftGap = toast.left - pane.left;
    const rightGap = pane.right - toast.right;
    expect({
      centered: Math.abs(leftGap - rightGap) <= 1,
      maxWidthOk: Math.round(toast.width) <= 520,
      inside: toast.left >= pane.left && toast.right <= pane.right,
      gapAboveStatus: Math.round(statusBar.top - toast.bottom),
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    }).toStrictEqual({
      centered: true,
      maxWidthOk: true,
      inside: true,
      gapAboveStatus: 10,
      overflow: false,
    });
  });

  it("下端で操作の要素と重なるときは、上の帯の下へ移す", async () => {
    await page.viewport(1280, 500);
    function OverlapHarness(): ReactElement {
      const api = useToast();
      const topRef = useRef<HTMLDivElement>(null);
      const bottomRef = useRef<HTMLDivElement>(null);
      const buttonRef = useRef<HTMLButtonElement>(null);
      return (
        <div>
          <div ref={topRef} style={{ position: "fixed", top: 0, left: 0, right: 0, height: 40 }}>
            上の帯
          </div>
          <button
            onClick={() => api.show(FAILURE)}
            ref={buttonRef}
            style={{
              position: "fixed",
              bottom: 36,
              left: 400,
              width: 480,
              height: 60,
            }}
            type="button"
          >
            下端近くの操作
          </button>
          <div
            ref={bottomRef}
            style={{ position: "fixed", bottom: 0, left: 0, right: 0, height: 24 }}
          >
            状態の行
          </div>
          <ToastViewport
            avoidBottom={[bottomRef]}
            avoidInteractive={[buttonRef]}
            avoidTop={[topRef]}
            testIds={{ toast: "retreated-toast" }}
          />
        </div>
      );
    }
    render(
      <ToastProvider>
        <OverlapHarness />
      </ToastProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "下端近くの操作" }));
    const toast = screen.getByTestId("retreated-toast").getBoundingClientRect();
    const topBand = screen.getByText("上の帯").getBoundingClientRect();
    expect(Math.round(toast.top)).toBe(Math.round(topBand.bottom + 8));
  });

  it("avoidBottom にセレクタで渡した下端の要素の 10px 上に Toast を置く", async () => {
    await page.viewport(320, 700);
    function SelectorAvoidHarness(): ReactElement {
      const api = useToast();
      return (
        <div>
          <button onClick={() => api.show(FAILURE)} type="button">
            出す
          </button>
          <div
            className="custom-bottom-input"
            style={{ position: "fixed", bottom: 24, left: 0, right: 0, height: 24 }}
          >
            入力の行
          </div>
          <ToastViewport
            avoidBottom={[".custom-bottom-input"]}
            testIds={{ toast: "selector-avoid-toast" }}
          />
        </div>
      );
    }
    render(
      <ToastProvider>
        <SelectorAvoidHarness />
      </ToastProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "出す" }));
    const toast = screen.getByTestId("selector-avoid-toast").getBoundingClientRect();
    const inputLine = screen.getByText("入力の行").getBoundingClientRect();
    expect(Math.round(inputLine.top - toast.bottom)).toBe(10);
  });

  it("上の方にある避ける要素と下のバーの間が空いているとき、間の空きに重ならない位置を選ぶ", async () => {
    await page.viewport(390, 844);
    function GapPlacementHarness(): ReactElement {
      const api = useToast();
      const inputRef = useRef<HTMLDivElement>(null);
      const barRef = useRef<HTMLDivElement>(null);
      return (
        <div>
          <button
            onClick={() =>
              api.show({
                tone: "danger",
                title: "初期状態に戻せませんでした",
                message: "もう一度試すか、ページを読み込み直してください。",
                urgency: "alert",
              })
            }
            type="button"
          >
            出す
          </button>
          <div ref={inputRef} style={{ position: "fixed", top: 95, left: 0, right: 0, height: 24 }}>
            端末の入力の行
          </div>
          <div ref={barRef} style={{ position: "fixed", bottom: 0, left: 0, right: 0, height: 56 }}>
            下のバー
          </div>
          <ToastViewport
            avoidBottom={[inputRef, barRef]}
            testIds={{ toast: "gap-placement-toast" }}
          />
        </div>
      );
    }
    render(
      <ToastProvider>
        <GapPlacementHarness />
      </ToastProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "出す" }));
    const toast = screen.getByTestId("gap-placement-toast").getBoundingClientRect();
    const inputLine = screen.getByText("端末の入力の行").getBoundingClientRect();
    const bottomBar = screen.getByText("下のバー").getBoundingClientRect();
    expect({
      belowInput: toast.top >= inputLine.bottom,
      gapAboveBar: Math.round(bottomBar.top - toast.bottom),
      inView: toast.top >= 0 && toast.bottom <= 844,
    }).toStrictEqual({
      belowInput: true,
      gapAboveBar: 10,
      inView: true,
    });
  });

  it("下のバーが無い配置で入力の行の下が空いているときは、上ではなく下の空きを選ぶ", async () => {
    await page.viewport(640, 560);
    function NoBottomBarHarness(): ReactElement {
      const api = useToast();
      const inputRef = useRef<HTMLDivElement>(null);
      return (
        <div>
          <button
            onClick={() =>
              api.show({
                tone: "warning",
                title: "パッケージの追加は保存されません",
                urgency: "status",
              })
            }
            type="button"
          >
            出す
          </button>
          <div
            ref={inputRef}
            style={{ position: "fixed", top: 180, left: 0, right: 0, height: 24 }}
          >
            端末の入力の行
          </div>
          <ToastViewport avoidBottom={[inputRef]} testIds={{ toast: "no-bottom-bar-toast" }} />
        </div>
      );
    }
    render(
      <ToastProvider>
        <NoBottomBarHarness />
      </ToastProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "出す" }));
    const toast = screen.getByTestId("no-bottom-bar-toast").getBoundingClientRect();
    const inputLine = screen.getByText("端末の入力の行").getBoundingClientRect();
    expect({
      belowInput: toast.top >= inputLine.bottom,
      gapAboveViewportBottom: Math.round(560 - toast.bottom),
      inView: toast.top >= 0 && toast.bottom <= 560,
    }).toStrictEqual({
      belowInput: true,
      gapAboveViewportBottom: 10,
      inView: true,
    });
  });

  it("avoidBottom に矩形を返す指定を渡すと、左端のカーソルでも行全体の幅との重なりを避ける", async () => {
    await page.viewport(844, 499);
    function RowRectResolverHarness(): ReactElement {
      const api = useToast();
      const screenRef = useRef<HTMLDivElement>(null);
      const cursorRef = useRef<HTMLDivElement>(null);
      const avoidTarget = useMemo(
        () => ({
          observe: [cursorRef, screenRef],
          getRects: () => {
            const cursor = cursorRef.current;
            const screenBox = screenRef.current;
            if (cursor === null || screenBox === null) return [];
            const cursorRect = cursor.getBoundingClientRect();
            const screenRect = screenBox.getBoundingClientRect();
            return [
              {
                left: screenRect.left,
                right: screenRect.right,
                top: cursorRect.top,
                bottom: cursorRect.bottom,
              },
            ];
          },
        }),
        [],
      );
      return (
        <div>
          <button onClick={() => api.show(FAILURE)} type="button">
            出す
          </button>
          <div
            ref={screenRef}
            style={{ position: "fixed", top: 44, bottom: 8, left: 64, right: 8 }}
          >
            <div
              ref={cursorRef}
              style={{ position: "fixed", bottom: 32, left: 72, width: 8, height: 18 }}
            />
          </div>
          <ToastViewport
            avoidBottom={[avoidTarget]}
            testIds={{ toast: "row-rect-resolver-toast" }}
          />
        </div>
      );
    }
    render(
      <ToastProvider>
        <RowRectResolverHarness />
      </ToastProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "出す" }));
    const toast = screen.getByTestId("row-rect-resolver-toast").getBoundingClientRect();
    expect({
      cursorLeftOfToast: 80 < toast.left,
      aboveCursorRow: Math.round(499 - 32 - 18 - toast.bottom),
    }).toStrictEqual({
      cursorLeftOfToast: true,
      aboveCursorRow: 10,
    });
  });

  it("prependNoticeHistory は履歴の元の配列を「20 件 + 今の状態の件数」で切り詰める", () => {
    let history: readonly NoticeHistoryItem[] = [];
    const activeCount = 3;
    const maxLength = 20 + activeCount;
    for (let index = 1; index <= 40; index += 1) {
      history = prependNoticeHistory(
        history,
        { id: `toast-${index}`, kind: "info", title: `通知 ${index}` },
        maxLength,
      );
    }
    expect({
      length: history.length,
      newestId: history[0]?.id,
      oldestId: history.at(-1)?.id,
    }).toStrictEqual({
      length: 23,
      newestId: "toast-40",
      oldestId: "toast-18",
    });
  });

  it("setNotice({ toast: true }) の最後の通知に F6 で移った後に解消すると、件数ボタンではなくフォールバック先・元の要素の順へフォーカスを移す", async () => {
    const runCase = async (withFallback: boolean) => {
      let api: ToastApi | undefined;
      function LastNoticeToastHarness({
        onApi,
        moreRef,
      }: {
        onApi: (value: ToastApi) => void;
        moreRef?: RefObject<HTMLButtonElement | null> | undefined;
      }): ReactElement {
        const toast = useToast();
        useLayoutEffect(() => {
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
            <NoticeCountButton testId="last-notice-count" />
            <ToastViewport testIds={{ toast: "last-notice-toast", close: "last-notice-close" }} />
          </div>
        );
      }
      function Wrapper(): ReactElement {
        const moreRef = useRef<HTMLButtonElement>(null);
        return (
          <ToastProvider fallbackFocusRef={withFallback ? moreRef : undefined}>
            <LastNoticeToastHarness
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
        present(api).setNotice(
          {
            id: "only-notice",
            kind: "danger",
            label: "保存失敗",
            title: "保存できませんでした",
          },
          { toast: true },
        );
      });
      expect(screen.getByTestId("last-notice-count")).toBeInTheDocument();
      await userEvent.keyboard("{F6}");
      expect(screen.getByTestId("last-notice-close")).toHaveFocus();

      act(() => {
        present(api).removeNotice("only-notice");
      });
      expect(screen.queryByTestId("last-notice-count")).toBeNull();
      expect(screen.queryByTestId("last-notice-toast")).toBeNull();
      const expected = withFallback ? screen.getByRole("button", { name: "…" }) : origin;
      expect(document.activeElement).toBe(expected);
      rendered.unmount();
    };

    await runCase(true);
    await runCase(false);
  });

  it("最後の通知の removeNotice の直後に完了 Toast へ差し替えても、消える件数ボタンではなくフォールバック先・元の要素の順へフォーカスを移す", async () => {
    const runCase = async (withFallback: boolean) => {
      let api: ToastApi | undefined;
      function RemoveThenShowHarness({
        onApi,
        moreRef,
      }: {
        onApi: (value: ToastApi) => void;
        moreRef?: RefObject<HTMLButtonElement | null> | undefined;
      }): ReactElement {
        const toast = useToast();
        useLayoutEffect(() => {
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
            <NoticeCountButton testId="remove-show-count" />
            <ToastViewport testIds={{ toast: "remove-show-toast", close: "remove-show-close" }} />
          </div>
        );
      }
      function Wrapper(): ReactElement {
        const moreRef = useRef<HTMLButtonElement>(null);
        return (
          <ToastProvider fallbackFocusRef={withFallback ? moreRef : undefined}>
            <RemoveThenShowHarness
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
          id: "active-a",
          kind: "warning",
          label: "依存の注意",
          title: "パッケージの追加は保存されません",
        });
        present(api).show(FAILURE);
      });
      expect(screen.getByTestId("remove-show-count")).toBeInTheDocument();
      await userEvent.keyboard("{F6}");
      expect(screen.getByTestId("remove-show-close")).toHaveFocus();

      act(() => {
        present(api).removeNotice("active-a");
        present(api).show(SUCCESS);
      });
      expect(screen.queryByTestId("remove-show-count")).toBeNull();
      expect(toastTitles()).toStrictEqual(["保存しました"]);
      const expected = withFallback ? screen.getByRole("button", { name: "…" }) : origin;
      expect(document.activeElement).toBe(expected);
      rendered.unmount();
    };

    await runCase(true);
    await runCase(false);
  });

  it("最後の通知の removeNotice の直後に dismiss を呼んでも、消える件数ボタンではなくフォールバック先・元の要素の順へフォーカスを移す", async () => {
    const runCase = async (withFallback: boolean) => {
      let api: ToastApi | undefined;
      function RemoveThenDismissHarness({
        onApi,
        moreRef,
      }: {
        onApi: (value: ToastApi) => void;
        moreRef?: RefObject<HTMLButtonElement | null> | undefined;
      }): ReactElement {
        const toast = useToast();
        useLayoutEffect(() => {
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
            <NoticeCountButton testId="remove-dismiss-count" />
            <ToastViewport
              testIds={{ toast: "remove-dismiss-toast", close: "remove-dismiss-close" }}
            />
          </div>
        );
      }
      function Wrapper(): ReactElement {
        const moreRef = useRef<HTMLButtonElement>(null);
        return (
          <ToastProvider fallbackFocusRef={withFallback ? moreRef : undefined}>
            <RemoveThenDismissHarness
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
          id: "active-a",
          kind: "warning",
          label: "依存の注意",
          title: "パッケージの追加は保存されません",
        });
        present(api).show(FAILURE);
      });
      expect(screen.getByTestId("remove-dismiss-count")).toBeInTheDocument();
      await userEvent.keyboard("{F6}");
      expect(screen.getByTestId("remove-dismiss-close")).toHaveFocus();

      act(() => {
        present(api).removeNotice("active-a");
        present(api).dismiss();
      });
      expect(screen.queryByTestId("remove-dismiss-count")).toBeNull();
      expect(screen.queryByTestId("remove-dismiss-toast")).toBeNull();
      const expected = withFallback ? screen.getByRole("button", { name: "…" }) : origin;
      expect(document.activeElement).toBe(expected);
      rendered.unmount();
    };

    await runCase(true);
    await runCase(false);
  });

  it("モーダルを開いている間に F6 を押しても、Toast へ移らず伝播も止めず、モーダルを閉じた後の戻し先を失わない", async () => {
    const dialogKeyDown = vi.fn();
    let api: ToastApi | undefined;
    function ModalF6Harness({
      dialogOpen,
      onApi,
    }: {
      dialogOpen: boolean;
      onApi: (value: ToastApi) => void;
    }): ReactElement {
      const toast = useToast();
      useLayoutEffect(() => {
        onApi(toast);
      }, [onApi, toast]);
      return (
        <div>
          <button onClick={() => toast.show(FAILURE)} type="button">
            元の操作
          </button>
          <Dialog isOpen={dialogOpen} onClose={() => undefined} testId="f6-dialog" title="確認">
            <button
              onKeyDown={(event) => {
                dialogKeyDown({ key: event.key, defaultPrevented: event.defaultPrevented });
              }}
              type="button"
            >
              モーダル内ボタン
            </button>
          </Dialog>
          <ToastViewport testIds={{ toast: "modal-f6-toast", close: "modal-f6-close" }} />
        </div>
      );
    }

    const setApi = (value: ToastApi) => {
      api = value;
    };
    const { rerender } = render(
      <ToastProvider>
        <ModalF6Harness dialogOpen={false} onApi={setApi} />
      </ToastProvider>,
    );
    const origin = screen.getByRole("button", { name: "元の操作" });
    await userEvent.click(origin);
    expect(screen.getByTestId("modal-f6-toast")).toBeInTheDocument();

    rerender(
      <ToastProvider>
        <ModalF6Harness dialogOpen onApi={setApi} />
      </ToastProvider>,
    );
    const modalButton = screen.getByRole("button", { name: "モーダル内ボタン" });
    modalButton.focus();
    expect(modalButton).toHaveFocus();

    await userEvent.keyboard("{F6}");
    expect({
      focusedModalButton: document.activeElement === modalButton,
      dialogKeyDownCalls: dialogKeyDown.mock.calls,
    }).toStrictEqual({
      focusedModalButton: true,
      dialogKeyDownCalls: [[{ key: "F6", defaultPrevented: false }]],
    });

    rerender(
      <ToastProvider>
        <ModalF6Harness dialogOpen={false} onApi={setApi} />
      </ToastProvider>,
    );
    const closeButton = screen.getByTestId("modal-f6-close");
    closeButton.focus();
    act(() => {
      present(api).dismiss();
    });
    expect(document.activeElement).toBe(origin);
  });

  it("避ける要素の高さの変化、追加、枠の変化に追従して Toast の位置を測り直す", async () => {
    await page.viewport(1280, 700);
    function DynamicObstacleHarness(): ReactElement {
      const api = useToast();
      const [barHeight, setBarHeight] = useState(24);
      const [showExtraBar, setShowExtraBar] = useState(false);
      const [boundsHeight, setBoundsHeight] = useState(700);
      const boundsRef = useRef<HTMLDivElement>(null);
      return (
        <div
          ref={boundsRef}
          style={{ position: "fixed", top: 0, left: 0, width: 1280, height: boundsHeight }}
        >
          <button onClick={() => api.show(FAILURE)} type="button">
            出す
          </button>
          <button onClick={() => setBarHeight(80)} type="button">
            帯を高くする
          </button>
          <button onClick={() => setShowExtraBar(true)} type="button">
            補助キーを出す
          </button>
          <button onClick={() => setBoundsHeight(500)} type="button">
            枠を縮める
          </button>
          {showExtraBar && (
            <div
              data-toast-avoid="bottom"
              style={{ position: "fixed", bottom: barHeight, left: 0, right: 0, height: 44 }}
            >
              補助キーの帯
            </div>
          )}
          <div
            data-toast-avoid="bottom"
            style={{ position: "fixed", bottom: 0, left: 0, right: 0, height: barHeight }}
          >
            状態の行
          </div>
          <ToastViewport boundsRef={boundsRef} testIds={{ toast: "dynamic-toast" }} />
        </div>
      );
    }
    const waitFrames = async () => {
      for (let count = 0; count < 3; count += 1) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      }
    };
    render(
      <ToastProvider>
        <DynamicObstacleHarness />
      </ToastProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "出す" }));
    await waitFrames();
    const statusBar = screen.getByText("状態の行");
    expect(
      Math.round(
        statusBar.getBoundingClientRect().top -
          screen.getByTestId("dynamic-toast").getBoundingClientRect().bottom,
      ),
    ).toBe(10);

    await userEvent.click(screen.getByRole("button", { name: "帯を高くする" }));
    await waitFrames();
    expect(
      Math.round(
        statusBar.getBoundingClientRect().top -
          screen.getByTestId("dynamic-toast").getBoundingClientRect().bottom,
      ),
    ).toBe(10);

    await userEvent.click(screen.getByRole("button", { name: "補助キーを出す" }));
    await waitFrames();
    const keyBar = screen.getByText("補助キーの帯");
    expect(
      Math.round(
        keyBar.getBoundingClientRect().top -
          screen.getByTestId("dynamic-toast").getBoundingClientRect().bottom,
      ),
    ).toBe(10);

    await userEvent.click(screen.getByRole("button", { name: "枠を縮める" }));
    await waitFrames();
    expect(screen.getByTestId("dynamic-toast").getBoundingClientRect().bottom).toBeLessThanOrEqual(
      500 - 10 + 1,
    );

    const removeWindowSpy = vi.spyOn(window, "removeEventListener");
    const removeVisualViewportSpy =
      window.visualViewport !== null
        ? vi.spyOn(window.visualViewport, "removeEventListener")
        : undefined;
    const resizeDisconnectSpy = vi.spyOn(ResizeObserver.prototype, "disconnect");
    const mutationDisconnectSpy = vi.spyOn(MutationObserver.prototype, "disconnect");
    try {
      window.visualViewport?.dispatchEvent(new Event("resize"));
      await waitFrames();
      await userEvent.click(screen.getByRole("button", { name: "知らせを閉じる" }));
      expect({
        removedWindowResize: removeWindowSpy.mock.calls.some(([type]) => type === "resize"),
        removedVisualViewport:
          removeVisualViewportSpy === undefined
            ? true
            : removeVisualViewportSpy.mock.calls.some(([type]) => type === "resize"),
        disconnectedResize: resizeDisconnectSpy.mock.calls.length > 0,
        disconnectedMutation: mutationDisconnectSpy.mock.calls.length > 0,
      }).toStrictEqual({
        removedWindowResize: true,
        removedVisualViewport: true,
        disconnectedResize: true,
        disconnectedMutation: true,
      });
    } finally {
      removeWindowSpy.mockRestore();
      removeVisualViewportSpy?.mockRestore();
      resizeDisconnectSpy.mockRestore();
      mutationDisconnectSpy.mockRestore();
    }
  });

  it("狭い画面で短い完了 Toast から長い完了 Toast に替わっても、前の left に縛られず幅を測り直す", async () => {
    await page.viewport(320, 700);
    let api: ToastApi | undefined;
    function ShortToLongHarness({ onApi }: { onApi: (value: ToastApi) => void }): ReactElement {
      const toast = useToast();
      useLayoutEffect(() => {
        onApi(toast);
      }, [onApi, toast]);
      return <ToastViewport testIds={{ toast: "resize-width-toast" }} />;
    }
    render(
      <ToastProvider>
        <ShortToLongHarness
          onApi={(value) => {
            api = value;
          }}
        />
      </ToastProvider>,
    );
    act(() => {
      present(api).show({ tone: "success", title: "OK", urgency: "status" });
    });
    const shortRect = screen.getByTestId("resize-width-toast").getBoundingClientRect();

    act(() => {
      present(api).show({
        tone: "success",
        title: "すべてのファイルを保存して反映しました",
        urgency: "status",
      });
    });
    const longRect = screen.getByTestId("resize-width-toast").getBoundingClientRect();
    expect({
      widerThanShort: longRect.width > 320 - shortRect.left,
      centered: Math.abs(longRect.left - (320 - longRect.right)) <= 1,
      rightOk: longRect.right <= 310 + 1,
    }).toStrictEqual({
      widerThanShort: true,
      centered: true,
      rightOk: true,
    });
  });

  it("モーダルが開いている間は一番手前のモーダル内の常設 LiveRegion にだけ流し、開閉だけでは再送しない", () => {
    let api: ToastApi | undefined;
    function ModalHarness({
      drawerOpen,
      dialogOpen,
      mountDialog = true,
      onApi,
    }: {
      drawerOpen: boolean;
      dialogOpen: boolean;
      mountDialog?: boolean;
      onApi: (value: ToastApi) => void;
    }): ReactElement {
      onApi(useToast());
      return (
        <div>
          <FileDrawer
            isOpen={drawerOpen}
            onClose={() => undefined}
            testIds={{ drawer: "drawer", close: "drawer-close" }}
            title="ファイル"
          >
            {mountDialog && (
              <Dialog
                isOpen={dialogOpen}
                onClose={() => undefined}
                testId="confirm"
                title="削除の確認"
              >
                <p>削除しますか</p>
              </Dialog>
            )}
          </FileDrawer>
        </div>
      );
    }

    const nonEmptyAlerts = () =>
      [...document.querySelectorAll("[role=alert]")].filter(
        (element) => (element.textContent ?? "") !== "",
      );

    const setApi = (value: ToastApi) => {
      api = value;
    };

    const { rerender } = render(
      <ToastProvider>
        <ModalHarness dialogOpen={false} drawerOpen={false} onApi={setApi} />
      </ToastProvider>,
    );

    const drawer = screen.getByTestId("drawer");
    const confirm = screen.getByTestId("confirm");
    const drawerAlert = present(drawer.querySelector(":scope > div:last-child [role=alert]"));
    const confirmAlert = present(confirm.querySelector(":scope > div:last-child [role=alert]"));
    const outerAlert = present([...document.querySelectorAll("[role=alert]")].at(-1));

    expect([
      outerAlert.textContent,
      drawerAlert.textContent,
      confirmAlert.textContent,
    ]).toStrictEqual(["", "", ""]);

    act(() => api?.announce("外の失敗", "alert"));
    expect({
      outer: outerAlert.textContent,
      drawer: drawerAlert.textContent,
      confirm: confirmAlert.textContent,
      activeCount: nonEmptyAlerts().length,
    }).toStrictEqual({ outer: "外の失敗", drawer: "", confirm: "", activeCount: 1 });

    rerender(
      <ToastProvider>
        <ModalHarness dialogOpen={false} drawerOpen onApi={setApi} />
      </ToastProvider>,
    );
    expect({
      outer: outerAlert.textContent,
      drawer: drawerAlert.textContent,
      activeCount: nonEmptyAlerts().length,
    }).toStrictEqual({ outer: "外の失敗", drawer: "", activeCount: 1 });

    act(() => api?.announce("ドロワーの失敗", "alert"));
    expect({
      outer: outerAlert.textContent,
      drawer: drawerAlert.textContent,
      confirm: confirmAlert.textContent,
      activeCount: nonEmptyAlerts().length,
    }).toStrictEqual({ outer: "", drawer: "ドロワーの失敗", confirm: "", activeCount: 1 });

    rerender(
      <ToastProvider>
        <ModalHarness dialogOpen drawerOpen onApi={setApi} />
      </ToastProvider>,
    );
    expect({
      drawer: drawerAlert.textContent,
      confirm: confirmAlert.textContent,
      activeCount: nonEmptyAlerts().length,
    }).toStrictEqual({ drawer: "ドロワーの失敗", confirm: "", activeCount: 1 });

    act(() => api?.announce("確認ダイアログの失敗", "alert"));
    expect({
      outer: outerAlert.textContent,
      drawer: drawerAlert.textContent,
      confirm: confirmAlert.textContent,
      activeCount: nonEmptyAlerts().length,
    }).toStrictEqual({ outer: "", drawer: "", confirm: "確認ダイアログの失敗", activeCount: 1 });

    rerender(
      <ToastProvider>
        <ModalHarness dialogOpen drawerOpen mountDialog={false} onApi={setApi} />
      </ToastProvider>,
    );
    act(() => api?.announce("外れた後のドロワー失敗", "alert"));
    expect({
      outer: outerAlert.textContent,
      drawer: drawerAlert.textContent,
      activeCount: nonEmptyAlerts().length,
    }).toStrictEqual({ outer: "", drawer: "外れた後のドロワー失敗", activeCount: 1 });

    rerender(
      <ToastProvider>
        <ModalHarness dialogOpen={false} drawerOpen={false} mountDialog={false} onApi={setApi} />
      </ToastProvider>,
    );
    expect(outerAlert.textContent).toBe("");
    act(() => api?.announce("閉じた後の失敗", "alert"));
    expect({
      outer: outerAlert.textContent,
      drawer: drawerAlert.textContent,
      activeCount: nonEmptyAlerts().length,
    }).toStrictEqual({ outer: "閉じた後の失敗", drawer: "", activeCount: 1 });
  });

  it("モーダルが 2 つ開いている間に 2 回 announce しても、2 件目も一番手前のモーダルだけに流れる", () => {
    let api: ToastApi | undefined;
    function TwoStepHarness({
      dialogOpen,
      onApi,
    }: {
      dialogOpen: boolean;
      onApi: (value: ToastApi) => void;
    }): ReactElement {
      onApi(useToast());
      return (
        <FileDrawer
          isOpen
          onClose={() => undefined}
          testIds={{ drawer: "stacked-drawer", close: "stacked-drawer-close" }}
          title="ファイル"
        >
          <Dialog
            isOpen={dialogOpen}
            onClose={() => undefined}
            testId="stacked-confirm"
            title="削除の確認"
          >
            <p>削除しますか</p>
          </Dialog>
        </FileDrawer>
      );
    }

    const setApi = (value: ToastApi) => {
      api = value;
    };
    const { rerender } = render(
      <ToastProvider>
        <TwoStepHarness dialogOpen={false} onApi={setApi} />
      </ToastProvider>,
    );
    rerender(
      <ToastProvider>
        <TwoStepHarness dialogOpen onApi={setApi} />
      </ToastProvider>,
    );

    const drawer = screen.getByTestId("stacked-drawer");
    const confirm = screen.getByTestId("stacked-confirm");
    const drawerAlert = present(drawer.querySelector(":scope > div:last-child [role=alert]"));
    const confirmAlert = present(confirm.querySelector(":scope > div:last-child [role=alert]"));
    const outerAlert = present([...document.querySelectorAll("[role=alert]")].at(-1));

    act(() => api?.announce("1 件目の失敗", "alert"));
    expect({
      outer: outerAlert.textContent,
      drawer: drawerAlert.textContent,
      confirm: confirmAlert.textContent,
    }).toStrictEqual({ outer: "", drawer: "", confirm: "1 件目の失敗" });

    act(() => api?.announce("2 件目の失敗", "alert"));
    expect({
      outer: outerAlert.textContent,
      drawer: drawerAlert.textContent,
      confirm: confirmAlert.textContent,
    }).toStrictEqual({ outer: "", drawer: "", confirm: "2 件目の失敗" });
  });

  it("ToastProvider の外で使う Dialog と FileDrawer は例外を出さず LiveRegion を置かない", () => {
    render(
      <>
        <Dialog isOpen={false} onClose={() => undefined} testId="standalone-dialog" title="確認">
          <p>本文</p>
        </Dialog>
        <FileDrawer
          isOpen={false}
          onClose={() => undefined}
          testIds={{ drawer: "standalone-drawer", close: "standalone-drawer-close" }}
          title="ファイル"
        >
          <p>一覧</p>
        </FileDrawer>
      </>,
    );
    expect(document.querySelectorAll("[role=alert], output").length).toBe(0);
  });

  it("mark を渡すと testId と同じ要素に目印を付け、渡さないと付けない", () => {
    const { api } = renderHarness();
    act(() => {
      api().show({ ...FAILURE, testId: "notice", mark: { "data-element": "知らせ" } });
    });
    expect(screen.getByTestId("notice")).toHaveAttribute("data-element", "知らせ");

    act(() => {
      api().show({ ...FAILURE, testId: "notice" });
    });
    expect(document.querySelector("[data-element], [data-kind], [data-repeat]")).toBeNull();
  });

  it("面を開いている間に show が呼ばれた後、件数が 0 のまま面を閉じても、フォーカスが body に落ちない", async () => {
    const runCase = async (withFallback: boolean) => {
      let api: ToastApi | undefined;
      function ShowInPanelHarness({
        onApi,
        moreRef,
      }: {
        onApi: (value: ToastApi) => void;
        moreRef?: RefObject<HTMLButtonElement | null> | undefined;
      }): ReactElement {
        const toast = useToast();
        useLayoutEffect(() => {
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
            <NoticeCountButton testId="panel-show-count" />
            <NoticePanel testIds={{ panel: "panel-show-panel" }} />
            <ToastViewport />
          </div>
        );
      }
      function Wrapper(): ReactElement {
        const moreRef = useRef<HTMLButtonElement>(null);
        return (
          <ToastProvider fallbackFocusRef={withFallback ? moreRef : undefined}>
            <ShowInPanelHarness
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
      act(() => {
        present(api).setNotice({
          id: "only-notice",
          kind: "danger",
          label: "保存失敗",
          title: "保存できませんでした",
        });
      });
      origin.focus();
      await userEvent.click(screen.getByTestId("panel-show-count"));
      expect(screen.getByRole("button", { name: "お知らせを閉じる" })).toHaveFocus();

      act(() => {
        present(api).removeNotice("only-notice");
        present(api).show(SUCCESS);
      });
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByTestId("panel-show-panel")).toBeNull();
      const expected = withFallback ? screen.getByRole("button", { name: "…" }) : origin;
      expect(document.activeElement).toBe(expected);
      rendered.unmount();
    };

    await runCase(true);
    await runCase(false);
  });

  it("items を渡した件数のボタンは、ToastProvider の件数が 0 でも、Toast を閉じた後の戻し先になる", async () => {
    let api: ToastApi | undefined;
    function ItemsButtonHarness({ onApi }: { onApi: (value: ToastApi) => void }): ReactElement {
      const toast = useToast();
      useLayoutEffect(() => {
        onApi(toast);
      }, [onApi, toast]);
      return (
        <div>
          <NoticeCountButton
            items={[{ id: "external", kind: "warning", label: "注意", title: "注意があります" }]}
            onClick={() => undefined}
            testId="items-count"
          />
          <ToastViewport testIds={{ toast: "items-toast", close: "items-close" }} />
        </div>
      );
    }
    render(
      <ToastProvider>
        <ItemsButtonHarness
          onApi={(value) => {
            api = value;
          }}
        />
      </ToastProvider>,
    );
    screen.getByTestId("items-count").focus();
    act(() => {
      present(api).show(FAILURE);
    });
    await userEvent.keyboard("{F6}");
    expect(screen.getByTestId("items-close")).toHaveFocus();

    await userEvent.click(screen.getByTestId("items-close"));
    expect(screen.getByTestId("items-count")).toHaveFocus();
  });
});

describe("ToastProvider の失敗の Toast の操作", () => {
  const SAVE_FAILED = { id: "save", kind: "danger", label: "保存できませんでした" } as const;
  const notice = (onAction: () => void) => ({
    ...SAVE_FAILED,
    title: "保存できませんでした",
    action: { label: "保存", onAction },
  });
  const actionButton = () => screen.queryByRole("button", { name: "保存" });

  it("toastAction を渡さないとき、通知の action があっても Toast にボタンを置かない", () => {
    const { api } = renderHarness(true);
    act(() => {
      api().setNotice(notice(vi.fn()), { toast: true });
    });
    expect({ toasts: toastTitles(), action: actionButton() }).toStrictEqual({
      toasts: ["保存できませんでした"],
      action: null,
    });
  });

  it("toastAction の Toast のボタンは、押しても Toast を残して閉じるまで消えない", () => {
    vi.useFakeTimers();
    const onAction = vi.fn();
    const { api } = renderHarness(true);
    act(() => {
      api().setNotice(notice(onAction), { toast: true, toastAction: true });
    });
    fireEvent.click(present(actionButton()));
    act(() => {
      vi.advanceTimersByTime(600_000);
    });
    expect({ calls: onAction.mock.calls.length, toasts: toastTitles() }).toStrictEqual({
      calls: 1,
      toasts: ["保存できませんでした"],
    });
    vi.useRealTimers();
  });

  it("ボタンにフォーカスがあるときに通知が解除されたら、件数のボタンが消える場合は元の要素へ戻す", () => {
    const { api } = renderHarness(true);
    const origin = screen.getByRole("button", { name: "別の操作" });
    act(() => {
      origin.focus();
      api().setNotice(notice(vi.fn()), { toast: true, toastAction: true });
    });
    act(() => {
      present(actionButton()).focus();
    });
    act(() => {
      api().removeNotice("save");
    });
    expect(origin).toHaveFocus();
  });

  it("ボタンにフォーカスがあるときにボタンの無い失敗へ替わったら、件数のボタンへ移す", () => {
    const { api, center } = renderHarness(true);
    act(() => {
      api().setNotice(notice(vi.fn()), { toast: true, toastAction: true });
    });
    act(() => {
      present(actionButton()).focus();
    });
    act(() => {
      api().show(FAILURE);
    });
    expect(document.activeElement?.closest("[data-toast-viewport]")).toBeNull();
    expect(document.activeElement).not.toBe(document.body);
    expect(center().items.map((item) => item.id)).toStrictEqual(["save"]);
  });
});
