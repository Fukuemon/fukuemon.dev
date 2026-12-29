import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { nodeHttpSample } from "../domain/samples/samples";
import { createStore } from "../shared/store/store";
import { nodeSession, renderNode } from "./notices-harness";

afterEach(cleanup);

const byId = (id: string) => screen.getByTestId(`playground-code-${id}`);

const focusedId = () => document.activeElement?.getAttribute("data-testid") ?? undefined;

const openWithBootFailure = async () => {
  await page.viewport(1280, 800);
  const bootFailed = createStore(false);
  await renderNode({ session: nodeSession({ bootFailed }) });
  fireEvent.click(await screen.findByTestId("playground-code-menu"));
  return () => act(() => bootFailed.set(true));
};

describe("起動の失敗で「…」の項目が消えるとき", () => {
  it("消える項目にフォーカスがあると、閉じて「…」へ戻す", async () => {
    const failBoot = await openWithBootFailure();
    expect(focusedId()).toBe("playground-code-menu-save");

    failBoot();

    expect({ menu: screen.queryByRole("menu"), focused: focusedId() }).toStrictEqual({
      menu: null,
      focused: "playground-code-menu",
    });
  });

  it("残る項目にフォーカスがあると、開いたままにする", async () => {
    const failBoot = await openWithBootFailure();
    act(() => byId("menu-restart").focus());

    failBoot();

    expect({ open: screen.queryByRole("menu") !== null, focused: focusedId() }).toStrictEqual({
      open: true,
      focused: "playground-code-menu-restart",
    });
  });

  it("保存の状態の説明にフォーカスがあると、「…」へ戻す", async () => {
    const failBoot = await openWithBootFailure();
    fireEvent.click(byId("menu-help"));
    act(() => byId("help-text").focus());

    failBoot();

    await waitFor(() => expect(focusedId()).toBe("playground-code-menu"));
    expect(screen.queryByTestId("playground-code-help-text")).toBeNull();
  });
});

const typeOf = (element: Element) => {
  const { fontFamily, fontWeight } = getComputedStyle(element);
  return { fontFamily, fontWeight };
};

const dialogType = (dialog: string) =>
  ["body", "cancel", "submit"].map((part) => typeOf(byId(`${dialog}-${part}`)));

describe("教材の切り替えの確認のダイアログ", () => {
  it("本文とボタンの書体と太さは、初期の状態に戻す確認と同じ", async () => {
    await page.viewport(1280, 800);
    await renderNode({
      session: nodeSession({
        sample: nodeHttpSample,
        saveFailed: createStore(true),
        hasSaved: createStore(true),
      }),
    });
    fireEvent.click(await screen.findByTestId("playground-code-sample-menu"));
    fireEvent.click(byId("sample-item-hono"));
    const switching = dialogType("sample-switch-dialog");
    fireEvent.click(byId("sample-switch-dialog-cancel"));
    fireEvent.click(byId("menu"));
    fireEvent.click(byId("menu-reset"));

    expect(switching).toStrictEqual(dialogType("reset-dialog"));
  });
});
