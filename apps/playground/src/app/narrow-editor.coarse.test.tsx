import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import {
  fakeRuntime,
  fakeRuntimeFiles,
  fakeShellTerminal,
} from "../features/ide/session/fake-session.adapter";
import { createStore } from "../shared/store/store";
import { nodeSession, noisySqlSession, renderNode, renderSql } from "./notices-harness";

afterEach(cleanup);

const byId = (id: string) => screen.getByTestId(`playground-code-${id}`);

/** 開いたファイルが最初の中身と違い、「差分」が出るセッション。 */
const editedSession = () => {
  const files = fakeRuntimeFiles({
    tree: createStore([{ path: "index.ts", kind: "file" as const }]),
    read: async () => "// edited\n",
  });
  return nodeSession({
    runtime: createStore(
      Promise.resolve({
        kind: "running" as const,
        runtime: fakeRuntime({ files }),
        log: createStore([]),
        terminal: fakeShellTerminal(),
      }),
    ),
  });
};

const rect = (element: Element) => element.getBoundingClientRect();

/** 要素の中心を押すと、その要素に当たるか。 */
const isReachable = (element: Element) => {
  const { left, top, width, height } = rect(element);
  return element.contains(document.elementFromPoint(left + width / 2, top + height / 2));
};

/** タブの並びだけを横に送って、要素を並びの中へ出す。 */
const scrollWithin = (list: Element, element: Element) => {
  list.scrollLeft += rect(element).left - rect(list).left;
};

/** 右の操作が、タブの並びと同じ行にあるか。 */
const isOneRow = (list: Element) => {
  const end = list.nextElementSibling;
  return (
    end !== null && rect(end).top < rect(list).bottom && rect(end).left >= rect(list).right - 1
  );
};

describe("狭いエディタのペインのファイルのタブ", () => {
  it("768×900 で仕切りを一番狭くしても、タブを選んで閉じられ、「保存」「差分」に届く", async () => {
    await page.viewport(768, 900);
    await renderNode({ session: editedSession() });
    await waitFor(() => byId("diff"));
    await document.fonts.ready;
    const separator = screen.getByRole("separator", { name: "エディタとプレビューの幅" });
    act(() => separator.focus());
    fireEvent.keyDown(separator, { key: "Home" });

    const list = byId("file-tabs");
    const tab = screen.getByRole("tab", { name: "index.ts" });
    const close = screen.getByLabelText("index.ts を閉じる");
    scrollWithin(list, tab);
    const tabReachable = isReachable(tab);
    scrollWithin(list, close);
    expect({
      tab: tabReachable,
      close: isReachable(close),
      save: isReachable(byId("save")),
      diff: isReachable(byId("diff")),
    }).toStrictEqual({ tab: true, close: true, save: true, diff: true });

    fireEvent.click(close);
    await waitFor(() => expect(screen.queryByRole("tab", { name: "index.ts" })).toBeNull());
  });

  it.each([
    [320, 700],
    [390, 844],
    [1280, 800],
  ])("%d×%d の普段の表示は、タブの帯を 1 行にする", async (width, height) => {
    await page.viewport(width, height);
    await renderNode({ session: editedSession() });
    await waitFor(() => byId("diff"));
    await document.fonts.ready;

    expect(isOneRow(byId("file-tabs"))).toBe(true);
  });

  it("広い配置の SQL の「結果、ER 図」の帯は、1 行にする", async () => {
    await page.viewport(1280, 800);
    await renderSql({
      session: noisySqlSession({ status: createStore({ kind: "ready" } as const) }),
      embedded: false,
    });
    await screen.findByRole("tablist", { name: "結果、ER 図" });
    await document.fonts.ready;

    expect(isOneRow(screen.getByRole("tablist", { name: "結果、ER 図" }))).toBe(true);
  });
});

describe("狭いエディタの高さの下限", () => {
  it.each([
    { name: "単独の画面", embedded: false, minHeight: "192px" },
    { name: "記事に埋め込んだ枠", embedded: true, minHeight: "0px" },
  ])("$name は $minHeight にする", async ({ embedded, minHeight }) => {
    await page.viewport(320, 568);
    await renderNode({ session: editedSession(), embedded });
    const editor = await waitFor(() => byId("editor"));

    expect(getComputedStyle(editor).minHeight).toBe(minHeight);
  });
});
