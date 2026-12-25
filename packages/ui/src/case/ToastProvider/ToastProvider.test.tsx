import { present } from "../../test/present";
import { composeStories } from "@storybook/react-vite";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { type ReactElement, useState } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser/context";

import { Dialog } from "../../base/Dialog/Dialog";
import { AnchoredStatusBadge } from "../AnchoredStatusBadge/AnchoredStatusBadge";
import { FileDrawer } from "../FileDrawer/FileDrawer";
import { type ToastApi, ToastProvider, ToastViewport, useToast } from "./ToastProvider";
import * as stories from "./ToastProvider.stories";

const { Embedded, Narrow, Shown } = composeStories(stories);

const FAILURE = { tone: "danger", title: "初期状態に戻せませんでした", urgency: "alert" } as const;

/** 知らせを出すボタンと、知らせの置き場を並べる。テストから useToast の操作を受け取る。 */
function Harness({
  onApi,
  badges = 0,
}: {
  onApi: (api: ToastApi) => void;
  badges?: number;
}): ReactElement {
  const api = useToast();
  onApi(api);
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
      <div style={{ position: "relative", height: "15rem", width: "40rem" }}>
        <ToastViewport />
      </div>
    </div>
  );
}

const renderHarness = (badges = 0) => {
  let api: ToastApi | undefined;
  render(
    <ToastProvider>
      <Harness
        badges={badges}
        onApi={(value) => {
          api = value;
        }}
      />
    </ToastProvider>,
  );
  return () => present(api);
};

const toastTitles = () =>
  screen.queryAllByRole("region").map((region) => region.querySelector("p")?.textContent);

describe("ToastProvider", () => {
  it("show が返す関数は、その知らせがまだ出ているときだけ消す", () => {
    let api: ToastApi | undefined;
    function Probe() {
      api = useToast();
      return null;
    }
    render(
      <ToastProvider>
        <Probe />
        <ToastViewport />
      </ToastProvider>,
    );
    let closeFirst: (() => void) | undefined;
    act(() => {
      closeFirst = api?.show({ title: "1 件目", urgency: "status" });
    });
    let closeSecond: (() => void) | undefined;
    act(() => {
      closeSecond = api?.show({ title: "2 件目", urgency: "status" });
    });
    act(() => closeFirst?.());
    expect(screen.getByRole("region", { name: "2 件目" })).toBeTruthy();
    act(() => closeSecond?.());
    expect(screen.queryByRole("region", { name: "2 件目" })).toBeNull();
  });

  it("alert の知らせは alert の要素で、status の知らせは status の要素で読み上げ、知らせの枠には role を付けない", async () => {
    const api = renderHarness();
    act(() => {
      api().show(FAILURE);
    });
    expect(screen.getByRole("alert")).toHaveTextContent("初期状態に戻せませんでした");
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
      status: "読み込み直します 保存していない変更は消えます。",
      toastAlert: null,
      toastStatus: null,
    });
  });

  it("時間がたっても消さず、閉じるボタンで消す", () => {
    vi.useFakeTimers();
    try {
      const api = renderHarness();
      act(() => {
        api().show(FAILURE);
      });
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

  it("知らせを出している間に次の知らせを出すと、1 件のまま新しい知らせに差し替える", () => {
    const api = renderHarness();
    act(() => {
      api().show(FAILURE);
    });
    act(() => {
      api().show({ title: "初期状態に戻しました", tone: "success", urgency: "status" });
    });
    expect(toastTitles()).toStrictEqual(["初期状態に戻しました"]);
  });

  it("同じ文言の知らせを続けて出しても、読み上げの文言を入れ直す", () => {
    const api = renderHarness();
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
    }).toStrictEqual({ replaced: true, text: "初期状態に戻せませんでした" });
  });

  it("知らせを出してもフォーカスを移さず、閉じるボタンで消すと、知らせを出した操作のボタンへフォーカスを戻す", async () => {
    renderHarness();
    const origin = screen.getByRole("button", { name: "戻す" });
    await userEvent.click(origin);
    expect(origin).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "知らせを閉じる" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect({ toasts: toastTitles(), focused: document.activeElement === origin }).toStrictEqual({
      toasts: [],
      focused: true,
    });
  });

  it("知らせを出した操作のボタンが押せなくなっていたら、フォーカスを戻さない", async () => {
    renderHarness();
    const origin = screen.getByRole("button", { name: "戻す" });
    await userEvent.click(origin);
    origin.setAttribute("disabled", "");
    await userEvent.click(screen.getByRole("button", { name: "知らせを閉じる" }));
    expect(document.activeElement).not.toBe(origin);
  });

  it("閉じるボタンにフォーカスがあるときに知らせを差し替えても、新しい知らせの閉じるボタンにフォーカスを残す", async () => {
    const api = renderHarness();
    await userEvent.click(screen.getByRole("button", { name: "戻す" }));
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "知らせを閉じる" })).toHaveFocus();
    act(() => {
      api().show({ title: "初期状態に戻しました", tone: "success", urgency: "status" });
    });
    expect({
      titles: toastTitles(),
      focused: document.activeElement === screen.getByRole("button", { name: "知らせを閉じる" }),
    }).toStrictEqual({ titles: ["初期状態に戻しました"], focused: true });
  });

  it("閉じるボタンにフォーカスがあるときに dismiss を呼ぶと、知らせを出した操作のボタンへフォーカスを戻す", async () => {
    const api = renderHarness();
    const origin = screen.getByRole("button", { name: "戻す" });
    await userEvent.click(origin);
    await userEvent.tab();
    act(() => api().dismiss());
    expect({ toasts: toastTitles(), focused: document.activeElement === origin }).toStrictEqual({
      toasts: [],
      focused: true,
    });
  });

  it("ほかの要素にフォーカスがあるときに dismiss を呼んでも、フォーカスを移さない", async () => {
    const api = renderHarness(1);
    await userEvent.click(screen.getByRole("button", { name: "戻す" }));
    const other = screen.getByRole("button", { name: "状態 1" });
    other.focus();
    act(() => api().dismiss());
    expect(document.activeElement).toBe(other);
  });

  it.each([
    ["画面から消えていた", (target: HTMLElement) => target.remove()],
    [
      "aria-disabled が true だった",
      (target: HTMLElement) => target.setAttribute("aria-disabled", "true"),
    ],
  ])(
    "知らせを出した操作の要素が%sときは、閉じても dismiss でもフォーカスを移さない",
    async (_, change) => {
      const api = renderHarness();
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
    },
  );

  it("dismiss で知らせを消す", () => {
    const api = renderHarness();
    act(() => {
      api().show(FAILURE);
    });
    act(() => api().dismiss());
    expect(toastTitles()).toStrictEqual([]);
  });

  it("announce は知らせを出さずに読み上げだけを行う", () => {
    const api = renderHarness();
    act(() => api().announce("DB が止まりました", "alert"));
    expect({ alert: screen.getByRole("alert").textContent, toasts: toastTitles() }).toStrictEqual({
      alert: "DB が止まりました",
      toasts: [],
    });
  });

  it("状態のバッジの詳細を開いている間は知らせを隠し、閉じると出し直す", async () => {
    const api = renderHarness(1);
    act(() => {
      api().show(FAILURE);
    });
    await userEvent.click(screen.getByRole("button", { name: "状態 1" }));
    expect(screen.queryByRole("button", { name: "知らせを閉じる" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "詳細を閉じる" }));
    expect(toastTitles()).toStrictEqual(["初期状態に戻せませんでした"]);
  });

  it("詳細を開いている間に出した知らせは、読み上げだけを先に行い、詳細を閉じてから出す", async () => {
    const api = renderHarness(1);
    await userEvent.click(screen.getByRole("button", { name: "状態 1" }));
    act(() => {
      api().show(FAILURE);
    });
    expect({
      alert: screen.getByRole("alert").textContent,
      toast: screen.queryByRole("button", { name: "知らせを閉じる" }),
      detailOpen: screen.getByRole("button", { name: "状態 1" }).getAttribute("aria-expanded"),
    }).toStrictEqual({ alert: "初期状態に戻せませんでした", toast: null, detailOpen: "true" });
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "知らせを閉じる" })).toBeInTheDocument();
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
          <div style={{ position: "relative", height: "15rem", width: "40rem" }}>
            <ToastViewport />
          </div>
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

  it("2 つのバッジの詳細を続けて開いて閉じても、全て閉じるまで知らせを隠す", async () => {
    const api = renderHarness(2);
    act(() => {
      api().show(FAILURE);
    });
    const first = screen.getByRole("button", { name: "状態 1" });
    const second = screen.getByRole("button", { name: "状態 2" });
    fireEvent.click(first, { detail: 0 });
    fireEvent.click(second, { detail: 0 });
    expect({
      open: [first, second].map((badge) => badge.getAttribute("aria-expanded")),
      toast: screen.queryByRole("button", { name: "知らせを閉じる" }),
    }).toStrictEqual({ open: ["true", "true"], toast: null });
    fireEvent.click(first, { detail: 0 });
    expect(screen.queryByRole("button", { name: "知らせを閉じる" })).toBeNull();
    fireEvent.click(second, { detail: 0 });
    expect(screen.getByRole("button", { name: "知らせを閉じる" })).toBeInTheDocument();
  });

  it.each([
    ["広い入れ物", Shown, "end", 1280],
    ["記事に埋め込んだ 640px の枠", Embedded, "end", 1280],
    ["320px の幅", Narrow, "full", 320],
  ] as const)(
    "%s では、知らせを右に寄せるか全幅にし、入れ物からはみ出さない",
    async (_, Story, placement, width) => {
      await page.viewport(width, 900);
      render(<Story />);
      await userEvent.click(screen.getByRole("button", { name: "失敗を出す" }));
      const toast = screen.getByTestId("toast").getBoundingClientRect();
      const pane = screen.getByRole("region", { name: "ログ" }).getBoundingClientRect();
      const right = Math.round(pane.right - toast.right);
      const left = Math.round(toast.left - pane.left);
      expect({
        placement: left === right ? "full" : "end",
        right,
        inside: toast.left >= pane.left && toast.right <= pane.right,
        width: placement === "end" ? Math.round(toast.width) : "全幅",
        pageOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      }).toStrictEqual({
        placement,
        right: 9,
        inside: true,
        width: placement === "end" ? 384 : "全幅",
        pageOverflow: false,
      });
    },
  );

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
});
