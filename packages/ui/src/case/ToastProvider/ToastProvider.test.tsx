import { composeStories } from "@storybook/react-vite";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { type ReactElement, useRef, useState } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser/context";

import { Dialog } from "../../base/Dialog/Dialog";
import { present } from "../../test/present";
import { AnchoredStatusBadge } from "../AnchoredStatusBadge/AnchoredStatusBadge";
import { FileDrawer } from "../FileDrawer/FileDrawer";
import {
  type NoticeCenterState,
  type ToastApi,
  ToastProvider,
  ToastViewport,
  useNoticeCenter,
  useToast,
} from "./ToastProvider";
import * as stories from "./ToastProvider.stories";

const { Narrow, Shown } = composeStories(stories);

const FAILURE = { tone: "danger", title: "初期状態に戻せませんでした", urgency: "alert" } as const;
const SUCCESS = { tone: "success", title: "保存しました", urgency: "status" } as const;

/** 知らせを出すボタンと、知らせの置き場を並べる。テストから useToast と useNoticeCenter の状態を受け取る。 */
function Harness({
  onApi,
  onCenter,
  badges = 0,
}: {
  onApi: (api: ToastApi) => void;
  onCenter?: ((center: NoticeCenterState) => void) | undefined;
  badges?: number | undefined;
}): ReactElement {
  const api = useToast();
  const center = useNoticeCenter();
  onApi(api);
  if (center !== undefined) onCenter?.(center);
  return (
    <div>
      <button onClick={() => api.show(FAILURE)} type="button">
        戻す
      </button>
      {Array.from({ length: badges }, (_, index) => (
        <AnchoredStatusBadge
          key={index}
          label={`状態 ${index + 1}`}
          title={`状態 ${index + 1} の詳細`}
          tone="warning"
        >
          詳細
        </AnchoredStatusBadge>
      ))}
      <ToastViewport />
    </div>
  );
}

const renderHarness = (badges = 0) => {
  let api: ToastApi | undefined;
  let center: NoticeCenterState | undefined;
  render(
    <ToastProvider formatTimestamp={() => "12:34"}>
      <Harness
        badges={badges}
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

  it("失敗の Toast を出して 10 秒待ったとき残り、閉じるボタンで消せる（観点 3）", () => {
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
    function FocusHarness(): ReactElement {
      api = useToast();
      const center = useNoticeCenter();
      const moreRef = useRef<HTMLButtonElement>(null);
      return (
        <div>
          <button onClick={() => api?.show(FAILURE)} type="button">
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
        <FocusHarness />
      </ToastProvider>,
    );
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

  it("状態のバッジの詳細を開いている間は知らせを隠し、閉じると出し直す", async () => {
    const { api } = renderHarness(1);
    act(() => {
      api().show(FAILURE);
    });
    await userEvent.click(screen.getByRole("button", { name: "状態 1" }));
    expect(screen.queryByRole("button", { name: "知らせを閉じる" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "詳細を閉じる" }));
    expect(toastTitles()).toStrictEqual(["初期状態に戻せませんでした"]);
  });

  it("詳細を開いたまま、そのバッジが画面から消えても、知らせを出し直す", () => {
    function Removable(): ReactElement {
      const [hasBadge, setBadge] = useState(true);
      const api = useToast();
      return (
        <div>
          <button onClick={() => api.show(FAILURE)} type="button">
            戻す
          </button>
          <button onClick={() => setBadge(false)} type="button">
            解消
          </button>
          {hasBadge && (
            <AnchoredStatusBadge label="状態" title="状態の詳細" tone="danger">
              詳細
            </AnchoredStatusBadge>
          )}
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
    fireEvent.click(screen.getByRole("button", { name: "状態" }));
    expect(screen.queryByRole("button", { name: "知らせを閉じる" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "解消" }));
    expect(screen.getByRole("button", { name: "知らせを閉じる" })).toBeInTheDocument();
  });

  it("広い幅では中央に最大 520px で下端の要素の 10px 上に置き、幅 320px では左右に 10px 空けてはみ出さない（観点 6）", async () => {
    await page.viewport(1280, 900);
    const wide = render(<Shown />);
    await userEvent.click(screen.getByRole("button", { name: "失敗を出す" }));
    const wideToast = screen.getByTestId("toast").getBoundingClientRect();
    const statusBar = screen.getByText("状態の行").getBoundingClientRect();
    expect({
      maxWidthOk: Math.round(wideToast.width) <= 520,
      gapAboveStatus: Math.round(statusBar.top - wideToast.bottom),
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    }).toStrictEqual({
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
            style={{ position: "fixed", bottom: 160, left: 0, right: 0, height: 24 }}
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
    act(() => api?.announce("確認ダイアログの失敗", "alert"));
    expect({
      outer: outerAlert.textContent,
      drawer: drawerAlert.textContent,
      confirm: confirmAlert.textContent,
      activeCount: nonEmptyAlerts().length,
    }).toStrictEqual({ outer: "", drawer: "", confirm: "確認ダイアログの失敗", activeCount: 1 });

    rerender(
      <ToastProvider>
        <ModalHarness dialogOpen={false} drawerOpen={false} mountDialog={false} onApi={setApi} />
      </ToastProvider>,
    );
    act(() => api?.announce("閉じた後の失敗", "alert"));
    expect({
      outer: outerAlert.textContent,
      drawer: drawerAlert.textContent,
      activeCount: nonEmptyAlerts().length,
    }).toStrictEqual({ outer: "閉じた後の失敗", drawer: "", activeCount: 1 });
  });
});
