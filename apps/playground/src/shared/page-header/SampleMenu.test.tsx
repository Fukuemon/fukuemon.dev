// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { type SampleOption, SampleMenu } from "./SampleMenu";
import { SAMPLE_SWITCH_DIALOG_TEST_IDS } from "./test-ids";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const options: readonly SampleOption[] = [
  { id: "node-http", name: "Node の HTTP サーバー", url: "/code/?runtimes=node&sample=node-http" },
  { id: "hono", name: "Hono", url: "/code/?runtimes=node&sample=hono" },
];

describe("SampleMenu", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  const stubDialog = () => {
    // constraint: jsdom は <dialog> の showModal と close を持たないので、open の属性だけを替える
    Object.assign(HTMLDialogElement.prototype, {
      showModal(this: HTMLDialogElement) {
        this.setAttribute("open", "");
      },
      close(this: HTMLDialogElement) {
        this.removeAttribute("open");
      },
    });
    onTestFinished(() => {
      Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
      Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
    });
  };

  const dispatchPageShow = (persisted: boolean) => {
    const event = Object.assign(new Event("pageshow"), { persisted });
    act(() => {
      window.dispatchEvent(event);
    });
  };

  it("長い名前のサンプルは、メニューで全文を読める", () => {
    const name = "PostgreSQL のトランザクションの分離レベルと行ロックの挙動を確かめるサンプル";
    act(() =>
      root.render(
        <SampleMenu
          currentId="long"
          needsConfirm={false}
          options={[{ id: "long", name, url: "/code/?sample=long" }]}
          projectName={name}
        />,
      ),
    );
    act(() =>
      container
        .querySelector<HTMLButtonElement>("[data-testid=playground-code-sample-menu]")
        ?.click(),
    );
    expect(
      document.querySelector("[data-testid=playground-code-sample-item-long]")?.textContent,
    ).toContain(name);
  });

  it("bfcache から戻ったとき（pageshow の persisted が true）は、switching と確認のダイアログをリセットする", () => {
    stubDialog();
    const assign = vi.fn();
    vi.stubGlobal("location", { assign });
    act(() =>
      root.render(
        <SampleMenu
          currentId="node-http"
          needsConfirm
          options={options}
          projectName="Node の HTTP サーバー"
        />,
      ),
    );
    const openDialog = () => {
      const trigger = container.querySelector<HTMLButtonElement>(
        "[data-testid=playground-code-sample-menu]",
      );
      act(() => trigger?.click());
      const item = document.querySelector<HTMLButtonElement>(
        "[data-testid=playground-code-sample-item-hono]",
      );
      act(() => item?.click());
    };
    const dialog = () =>
      document.querySelector<HTMLDialogElement>(
        `[data-testid=${SAMPLE_SWITCH_DIALOG_TEST_IDS.dialog}]`,
      );
    const cancel = () =>
      document.querySelector<HTMLButtonElement>(
        `[data-testid=${SAMPLE_SWITCH_DIALOG_TEST_IDS.cancel}]`,
      );
    const confirm = () =>
      document.querySelector<HTMLButtonElement>(
        `[data-testid=${SAMPLE_SWITCH_DIALOG_TEST_IDS.confirm}]`,
      );

    // 別のサンプルを選んで確認ダイアログを開き、「切り替える」を押すと switching 中になる
    openDialog();
    expect(dialog()?.hasAttribute("open")).toBe(true);
    act(() => confirm()?.click());
    expect(assign).toHaveBeenCalledWith("/code/?runtimes=node&sample=hono");
    const cancelDisabledWhileSwitching = cancel()?.getAttribute("aria-disabled");
    const confirmBusyWhileSwitching = confirm()?.getAttribute("aria-busy");

    // persisted が false の pageshow ではダイアログを閉じない
    dispatchPageShow(false);
    const openAfterNonPersisted = dialog()?.hasAttribute("open");

    // persisted が true（bfcache 復帰）でダイアログが閉じ、switching もリセットされる
    dispatchPageShow(true);
    const openAfterPersisted = dialog()?.hasAttribute("open");

    // 再度ダイアログを開いたときにキャンセルボタンと確定ボタンが初期状態に戻っている
    openDialog();
    const cancelDisabledAfterReopen = cancel()?.getAttribute("aria-disabled");
    const confirmBusyAfterReopen = confirm()?.getAttribute("aria-busy");

    expect({
      cancelDisabledWhileSwitching,
      confirmBusyWhileSwitching,
      openAfterNonPersisted,
      openAfterPersisted,
      cancelDisabledAfterReopen,
      confirmBusyAfterReopen,
    }).toStrictEqual({
      cancelDisabledWhileSwitching: "true",
      confirmBusyWhileSwitching: "true",
      openAfterNonPersisted: true,
      openAfterPersisted: false,
      cancelDisabledAfterReopen: null,
      confirmBusyAfterReopen: null,
    });
  });

  it.each([
    { name: "直前の処理が終わって移った", beforeSwitch: async () => true, reloads: 1 },
    { name: "直前の処理が失敗して移らなかった", beforeSwitch: async () => false, reloads: 0 },
    { name: "直前の処理が無く移った", beforeSwitch: () => undefined, reloads: 0 },
  ])(
    "$name 画面に bfcache から戻ったときの読み込み直しは $reloads 回である",
    async ({ beforeSwitch, reloads }) => {
      const reload = vi.fn();
      vi.stubGlobal("location", { assign: vi.fn(), reload });
      act(() =>
        root.render(
          <SampleMenu
            beforeSwitch={beforeSwitch}
            currentId="node-http"
            needsConfirm={false}
            options={options}
            projectName="Node の HTTP サーバー"
          />,
        ),
      );
      act(() =>
        container
          .querySelector<HTMLButtonElement>("[data-testid=playground-code-sample-menu]")
          ?.click(),
      );
      await act(async () =>
        document
          .querySelector<HTMLButtonElement>("[data-testid=playground-code-sample-item-hono]")
          ?.click(),
      );

      dispatchPageShow(false);
      expect(reload).not.toHaveBeenCalled();
      dispatchPageShow(true);

      expect(reload).toHaveBeenCalledTimes(reloads);
    },
  );
});
