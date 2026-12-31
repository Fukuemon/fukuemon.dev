import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import {
  fakeRuntime,
  fakeShellTerminal,
  fakeWorkerSqlDatabase,
} from "../features/ide/session/fake-session.adapter";
import type { RuntimeResult, Startup } from "../features/ide/session/session-state.logic";
import { nodeDefaultProject } from "../domain/project/defaults";
import { createStore } from "../shared/store/store";
import { nodeSession, renderNode } from "./notices-harness";

afterEach(cleanup);

const byId = (id: string) => screen.getByTestId(`playground-code-${id}`);
const strip = () => within(byId("panel-tabs")).getAllByRole("tablist")[0] ?? byId("panel-tabs");
const labels = () =>
  within(strip())
    .getAllByRole("tab")
    .map((tab) => tab.textContent);
const selected = (testId: string) =>
  byId(testId).querySelector('[role="tab"][aria-selected="true"]')?.textContent;
const panelTab = (name: string) => within(strip()).getByRole("tab", { name });
const mobileTab = (name: string) => within(byId("mobile-tabs")).getByRole("tab", { name });
const logTab = (name: string) => within(byId("log-tabs")).getByRole("tab", { name });
const click = (element: Element) =>
  act(async () => {
    fireEvent.click(element);
  });
const resize = async (width: number) => {
  await act(async () => page.viewport(width, 800));
  await waitFor(() =>
    expect(screen.queryByTestId("playground-code-mobile-tabs") !== null).toBe(width < 768),
  );
};

const sqlSession = () =>
  nodeSession({
    project: { ...nodeDefaultProject, database: true },
    database: fakeWorkerSqlDatabase(),
  });

/** コンソールとネットワークの記録を count 件ずつ持つ、DB を使う教材のセッション。 */
const recordedSqlSession = (count: number) => {
  const ids = Array.from({ length: count }, (_, index) => String(index));
  const runtime = fakeRuntime({
    consoleEntries: createStore(
      ids.map((id) => ({
        id,
        level: "log" as const,
        source: { kind: "process" as const, name: "node" },
        time: 0,
        args: [],
      })),
    ),
    httpExchanges: createStore(
      ids.map((id) => ({
        id,
        from: { id: "browser", name: "ブラウザ" },
        to: { id: "port:3000", name: "サーバー" },
        method: "GET",
        url: "/",
        startedAt: 0,
        durationMs: 1,
        request: { headers: [] },
      })),
    ),
  });
  return nodeSession({
    project: { ...nodeDefaultProject, database: true },
    database: fakeWorkerSqlDatabase(),
    runtime: createStore(
      Promise.resolve({
        kind: "running" as const,
        runtime,
        log: createStore([]),
        terminal: fakeShellTerminal(),
      }),
    ),
  });
};

describe("PC の下の面の段", () => {
  it.each([
    [true, ["ログ", "コンソール", "ネットワーク", "ターミナル", "SQL", "ER 図"]],
    [false, ["ログ", "コンソール", "ネットワーク", "ターミナル"]],
  ])("SQL の有無 %s の教材は、1 つの段に並べる", async (sql, expected) => {
    await page.viewport(1280, 800);
    await renderNode({ session: sql ? sqlSession() : nodeSession(), sql });

    expect({
      labels: labels(),
      name: strip().getAttribute("aria-label"),
      lists: within(byId("panel-tabs")).getAllByRole("tablist").length,
      lower: screen.queryByTestId("playground-code-log-tabs"),
    }).toStrictEqual({ labels: expected, name: expected.join("、"), lists: 1, lower: null });
  });

  it.each([
    ["?runtimes=sql,node", "SQL"],
    ["?runtimes=node,sql", "ログ"],
  ])("%s の教材は、初めに「%s」を選ぶ", async (runtimes, expected) => {
    await page.viewport(1280, 800);
    await renderNode({ session: sqlSession(), sql: true, runtimes });

    expect(selected("panel-tabs")).toBe(expected);
  });

  it("記事と接続できない幅 768px 以上の枠も、1 つの段に並べる", async () => {
    await page.viewport(1000, 700);
    await renderNode({ session: nodeSession(), embedded: true });

    expect(labels()).toStrictEqual(["ログ", "コンソール", "ネットワーク", "ターミナル"]);
  });

  it("ターミナルを開いている間に届いた記録の件数を、タブに添える", async () => {
    await page.viewport(1280, 800);
    let finishBoot: (result: RuntimeResult) => void = () => {};
    const boot = new Promise<RuntimeResult>((resolve) => {
      finishBoot = resolve;
    });
    const startup = createStore<Startup>({ kind: "installing", autoStart: true });
    await renderNode({ session: nodeSession({ runtime: createStore(boot), startup }) });
    await click(panelTab("ターミナル"));

    await act(async () => {
      startup.set({ kind: "started" });
      finishBoot({
        kind: "running",
        runtime: fakeRuntime({
          consoleEntries: createStore([
            {
              id: "1",
              level: "log" as const,
              source: { kind: "process" as const, name: "node" },
              time: 0,
              args: [],
            },
          ]),
          httpExchanges: createStore([
            {
              id: "1",
              from: { id: "browser", name: "ブラウザ" },
              to: { id: "port:3000", name: "サーバー" },
              method: "GET",
              url: "/",
              startedAt: 0,
              durationMs: 1,
              request: { headers: [] },
            },
          ]),
        }),
        log: createStore([]),
        terminal: fakeShellTerminal(),
      });
    });

    await waitFor(() =>
      expect(labels()).toStrictEqual([
        "ログ",
        "コンソール（1）",
        "ネットワーク（1）",
        "ターミナル",
      ]),
    );
  });

  it("「ログ」のタブは、ほかのタブから戻るとログを出す", async () => {
    await page.viewport(1280, 800);
    await renderNode({ session: nodeSession() });
    await click(panelTab("コンソール"));
    await click(panelTab("ターミナル"));
    await click(panelTab("ログ"));

    expect(selected("panel-tabs")).toBe("ログ");
    expect(byId("log").checkVisibility()).toBe(true);
  });

  it("Tab のキーは段で 1 回だけ止まり、次に選んだパネルの中へ移る", async () => {
    await page.viewport(1280, 800);
    await renderNode({ session: nodeSession() });
    act(() => panelTab("ログ").focus());
    await act(async () => userEvent.tab());
    // constraint: 段の次は「畳む」で、ほかのタブには止まらない
    expect(document.activeElement).toBe(byId("panel-fold"));
    await act(async () => userEvent.tab());

    const panel = within(byId("panel-tabs")).getByRole("tabpanel");
    expect(panel.contains(document.activeElement)).toBe(true);
  });

  it("幅 768 では、件数で段があふれても、タブを 1 行のまま横に送り、ページを横にはみ出さない", async () => {
    await page.viewport(768, 800);
    await renderNode({ session: recordedSqlSession(1000), sql: true });
    await waitFor(() => expect(labels()).toContain("ネットワーク（1000）"));
    const list = strip();
    const tabs = within(list).getAllByRole("tab");
    expect(list.scrollWidth).toBeGreaterThan(list.clientWidth);
    list.scrollLeft = list.scrollWidth;
    const outer = list.getBoundingClientRect();
    const last = panelTab("ER 図").getBoundingClientRect();
    expect(last.left).toBeGreaterThanOrEqual(outer.left - 0.5);
    expect(last.right).toBeLessThanOrEqual(outer.right + 0.5);

    expect(new Set(tabs.map((tab) => tab.getBoundingClientRect().top)).size).toBe(1);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(768);
  });
});

describe("PC とスマホで共通の選択", () => {
  it("PC で選んだコンソールを、幅を狭めた後の「ログ」の中で選ぶ", async () => {
    await page.viewport(1280, 800);
    await renderNode({ session: nodeSession() });
    await click(panelTab("コンソール"));
    await resize(390);
    await click(mobileTab("ログ"));

    expect(selected("log-tabs")).toBe("コンソール");
  });

  it("狭い配置の「ログ」の中で選んだネットワークを、幅を戻した下の面で選ぶ", async () => {
    await page.viewport(1280, 800);
    await renderNode({ session: nodeSession() });
    await resize(390);
    await click(mobileTab("ログ"));
    await click(logTab("ネットワーク"));
    await resize(1280);

    expect(selected("panel-tabs")).toBe("ネットワーク");
  });

  it("PC で選んだターミナルは、幅を狭めて戻しても残る", async () => {
    await page.viewport(1280, 800);
    await renderNode({ session: nodeSession() });
    await click(panelTab("ターミナル"));
    await resize(390);
    await resize(1280);

    expect(selected("panel-tabs")).toBe("ターミナル");
  });
});
