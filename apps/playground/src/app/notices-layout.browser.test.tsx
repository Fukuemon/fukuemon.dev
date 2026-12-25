import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import {
  fakeLogTerminal,
  fakeRuntime,
  fakeRuntimeFiles,
  fakeSqlDatabase,
} from "../features/node-workspace/fake-session.adapter";
import type { ReloadNotice, Startup } from "../features/node-workspace/session-state.logic";
import { createStore } from "../shared/store/store";
import {
  nodeSession,
  noisyNodeSession,
  noisySqlSession,
  renderNode,
  renderSql,
} from "./notices-harness";

afterEach(cleanup);

const rect = (element: Element) => element.getBoundingClientRect();

/** 2 つの要素の矩形が重なる面積。 */
const overlap = (a: Element, b: Element) => {
  const [first, second] = [rect(a), rect(b)];
  const width = Math.min(first.right, second.right) - Math.max(first.left, second.left);
  const height = Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top);
  return Math.max(0, width) * Math.max(0, height);
};

const visible = (element: Element) => rect(element).width > 0 && rect(element).height > 0;

const byId = (id: string) => screen.getByTestId(`playground-code-${id}`);

const badges = () =>
  screen.queryAllByTestId(/^playground-code-badge-/).filter((element) => visible(element));

const panelOf = (badge: Element) =>
  byId(badge.getAttribute("data-testid")?.replace("playground-code-badge-", "detail-") ?? "");

const noHorizontalOverflow = () =>
  document.documentElement.scrollWidth <= document.documentElement.clientWidth;

/** 詳細が、画面の中にあり、切れずに最前面に描かれているか。 */
const isShown = (panel: Element) => {
  const { left, right, top, width } = rect(panel);
  const hit = document.elementFromPoint(left + width / 2, top + 8);
  return left >= 0 && right <= window.innerWidth && hit !== null && panel.contains(hit);
};

/** 下か左のタブの帯。 */
const tabBar = () => {
  const root = byId("mobile-tabs");
  return found(root.matches('[role="tablist"]') ? root : root.querySelector('[role="tablist"]'));
};

const found = <T,>(value: T | null | undefined): T => {
  if (value === null || value === undefined) throw new Error("要素が無い");
  return value;
};

const narrowOf = (width: number, height: number) => width < 768 || height < 500;

const openNode = async (width: number, height: number, session = noisyNodeSession()) => {
  await page.viewport(width, height);
  await renderNode({ session, narrow: narrowOf(width, height) });
  await screen.findByTestId("playground-code-toast");
};

const openSql = async (width: number, height: number) => {
  await page.viewport(width, height);
  await renderSql({ session: noisySqlSession(), embedded: true });
  await waitFor(() => expect(badges().length).toBeGreaterThan(0));
};

/** 見えているバッジを順に開き、それぞれの詳細の状態を返す。 */
const openEachDetail = () =>
  badges().map((badge) => {
    fireEvent.click(badge);
    const panel = panelOf(badge);
    const toast = screen.queryByTestId("playground-code-toast");
    const result = {
      badge: badge.textContent,
      shown: isShown(panel),
      toastOverlap: toast === null ? 0 : overlap(toast, panel),
      noOverflow: noHorizontalOverflow(),
    };
    fireEvent.click(badge);
    return result;
  });

const expectOk = (results: ReturnType<typeof openEachDetail>) => {
  expect(results.length).toBeGreaterThan(0);
  for (const result of results) {
    expect(result).toStrictEqual({
      badge: result.badge,
      shown: true,
      toastOverlap: 0,
      noOverflow: true,
    });
  }
};

describe("観点 1: Toast と詳細は重ならない", () => {
  it.each([
    [390, 844],
    [320, 700],
  ])("Node の %d×%d で、詳細は自動で開かず、開いている間は Toast と重ならない", async (w, h) => {
    await openNode(w, h);
    expect(screen.queryAllByTestId(/^playground-code-detail-/)).toStrictEqual([]);
    expectOk(openEachDetail());
    expect(byId("toast")).toBeTruthy();
  });

  it("SQL の埋め込みの 640px で、Toast と詳細は重ならない", async () => {
    await page.viewport(640, 560);
    await renderSql({
      session: noisySqlSession({ reset: () => Promise.reject(new Error("reset")) }),
      embedded: true,
    });
    fireEvent.click(await screen.findByTestId("playground-code-reset"));
    fireEvent.click(byId("reset-dialog-submit"));
    const toast = await screen.findByTestId("playground-code-toast");
    for (const badge of badges()) {
      expect(overlap(toast, badge)).toBe(0);
    }
    expectOk(openEachDetail());
    expect(byId("toast")).toBeTruthy();
  });
});

describe("観点 2: 320px で横にはみ出さない", () => {
  it("Node のヘッダのバッジと詳細が収まり、名前が潰れない", async () => {
    await openNode(320, 700);
    expect(noHorizontalOverflow()).toBe(true);
    const name = screen.getByText("todo-app");
    expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
    expectOk(openEachDetail());
  });

  it("SQL の上のタブの入力と結果の見出しで、バッジと詳細が収まる", async () => {
    await openSql(320, 640);
    expect(noHorizontalOverflow()).toBe(true);
    await waitFor(() => expect(byId("badge-sql-input-summary").textContent).toBe("失敗など 3 件"));
    expectOk(openEachDetail());
    fireEvent.click(byId("badge-sql-input-summary"));
    const inputDetail = byId("detail-sql-input-summary").textContent ?? "";
    expect(inputDetail).toContain("DB が止まりました");
    expect(inputDetail).toContain("トランザクションを開いています");
    expect(inputDetail).toContain("SQL を保存できませんでした");
    fireEvent.click(byId("badge-sql-input-summary"));

    fireEvent.click(screen.getByRole("tab", { name: "結果" }));
    await waitFor(() => expect(visible(byId("badge-sql-result-summary"))).toBe(true));
    expect(byId("badge-sql-result-summary").textContent).toBe("失敗など 4 件");
    expect(noHorizontalOverflow()).toBe(true);
    expectOk(openEachDetail());
    fireEvent.click(byId("badge-sql-result-summary"));
    const resultDetail = byId("detail-sql-result-summary").textContent ?? "";
    expect(resultDetail).toContain("結果の行を切りました");
    expect(resultDetail).toContain("DB が止まりました");
    fireEvent.click(byId("badge-sql-result-summary"));
  });

  it("SQL の結果のタブで、行の省略だけが起きているときは 1 つのバッジが右上に重なり、見出しが無いときもペインを押し下げない", async () => {
    await page.viewport(320, 640);
    const status = createStore({ kind: "ready" } as const);
    await renderSql({
      session: noisySqlSession({
        saveFailed: createStore(false),
        status,
        shown: createStore(undefined),
      }),
      embedded: true,
    });
    fireEvent.click(screen.getByRole("tab", { name: "結果" }));
    const resultSection = byId("sql-result");
    const beforeTop = rect(resultSection).top;
    act(() => status.set({ kind: "stopped", reason: "Web Worker が異常終了しました" }));
    await waitFor(() => expect(visible(byId("badge-stopped"))).toBe(true));
    expect(rect(resultSection).top).toBe(beforeTop);
    expectOk(openEachDetail());
    cleanup();

    await renderSql({
      session: noisySqlSession({
        saveFailed: createStore(false),
        status: createStore({ kind: "ready" } as const),
        shown: createStore({
          id: 1,
          response: {
            ms: 3,
            inTransaction: false,
            results: [
              {
                fields: ["id"],
                fieldTypes: [23],
                rows: [["a"], ["b"]],
                affectedRows: 0,
                truncated: true,
                totalRows: 5000,
              },
            ],
          },
        }),
      }),
      embedded: true,
    });
    fireEvent.click(screen.getByRole("tab", { name: "結果" }));
    await waitFor(() => expect(visible(byId("badge-truncated"))).toBe(true));
    expect(noHorizontalOverflow()).toBe(true);
    expectOk(openEachDetail());
  });

  it("SQL の結果の欄で、warning と info だけの 2 件が収まらないときは注意 2 件（warning）にまとまる", async () => {
    await page.viewport(320, 640);
    await renderSql({
      session: noisySqlSession({
        status: createStore({ kind: "ready" } as const),
        shown: createStore({
          id: 1,
          response: {
            ms: 3,
            inTransaction: true,
            results: [
              {
                fields: ["id"],
                fieldTypes: [23],
                rows: [["a"]],
                affectedRows: 0,
                truncated: false,
                totalRows: 1,
              },
            ],
          },
        }),
      }),
      embedded: true,
    });
    fireEvent.click(screen.getByRole("tab", { name: "結果" }));
    const summary = await screen.findByTestId("playground-code-badge-sql-result-summary");
    expect(summary.textContent).toBe("注意 2 件");
    expect(summary.className).toContain("_warning_");
    expect(noHorizontalOverflow()).toBe(true);
    expectOk(openEachDetail());
  });
});

describe("観点 3: 768px の分割ペイン", () => {
  it("Toast は縦の仕切りをまたがず、プレビューのペインの中に収まる", async () => {
    await openNode(768, 900);
    const toast = byId("toast");
    const pane = toast.closest("[data-toast-viewport]")?.parentElement?.parentElement;
    expect(rect(toast).left).toBeGreaterThanOrEqual(rect(found(pane)).left);
    expect(rect(toast).right).toBeLessThanOrEqual(rect(found(pane)).right);
    const separators = screen.getAllByRole("separator");
    expect(separators.map((separator) => overlap(separator, toast))).toStrictEqual(
      separators.map(() => 0),
    );
  });
});

describe("観点 4: 844×499 の詳細", () => {
  it("左の縦のタブの帯と、ヘッダの操作と、直下の操作のボタンを覆わない", async () => {
    await openNode(844, 499);
    const rail = tabBar();
    for (const badge of badges()) {
      fireEvent.click(badge);
      const panel = panelOf(badge);
      const covered = [...document.querySelectorAll("button")]
        .filter((button) => !panel.contains(button) && visible(button))
        .filter((button) => overlap(panel, button) > 0)
        .map((button) => button.textContent || button.getAttribute("aria-label"));
      expect({ badge: badge.textContent, rail: overlap(panel, rail), covered }).toStrictEqual({
        badge: badge.textContent,
        rail: 0,
        covered: [],
      });
      fireEvent.click(badge);
    }
  });
});

describe("観点 5: 端末を開いた狭い幅の Toast", () => {
  it.each([
    [390, 844],
    [320, 700],
  ])("%d×%d で、入力の行と下のタブに重ならず、閉じるボタンで消える", async (w, h) => {
    const shown = createStore(false);
    await openNode(
      w,
      h,
      nodeSession({
        installWarning: { shown, read: () => {} },
        reloadNotice: createStore<ReloadNotice | undefined>("restored"),
      }),
    );
    fireEvent.click(screen.getByRole("tab", { name: "ターミナル" }));
    act(() => shown.set(true));
    const cursor = await waitFor(() => {
      const input = found(document.querySelector(".xterm-helper-textarea"));
      expect(rect(input).top).toBeGreaterThan(0);
      return input;
    });
    await waitFor(() => expect(byId("install-warning")).toBeTruthy());
    const toast = byId("toast");
    const tabs = tabBar();
    expect(rect(toast).bottom).toBeLessThanOrEqual(rect(cursor).top);
    expect(overlap(toast, tabs)).toBe(0);
    fireEvent.click(byId("toast-close"));
    expect(screen.queryByTestId("playground-code-toast")).toBeNull();
  });

  const terminalOutput = (lines: number) =>
    lines === 0
      ? "$ "
      : `${Array.from({ length: lines }, (_, index) => `line ${index}`).join("\r\n")}\r\n$ `;

  it.each([
    [390, 844, false],
    [320, 700, false],
    [640, 560, true],
    [844, 499, false],
  ])(
    "%d×%d（埋め込み %s）で、出力 0・8 行は入力の行の下 +8px にずらし、10 行はそのまま重ならない",
    async (w, h, embedded) => {
      for (const lines of [0, 8, 10]) {
        const shown = createStore(false);
        await page.viewport(w, h);
        await renderNode({
          session: nodeSession({
            installWarning: { shown, read: () => {} },
            runtime: createStore(
              Promise.resolve({
                kind: "running" as const,
                runtime: fakeRuntime(),
                log: fakeLogTerminal({
                  output: { read: () => terminalOutput(lines), subscribe: () => () => {} },
                }),
              }),
            ),
          }),
          embedded,
          narrow: true,
        });
        fireEvent.click(await screen.findByRole("tab", { name: "ターミナル" }));
        act(() => shown.set(true));
        const cursor = await waitFor(() => {
          const input = found(document.querySelector(".xterm-helper-textarea"));
          expect(rect(input).height).toBeGreaterThan(0);
          return input;
        });
        await waitFor(() => expect(byId("install-warning")).toBeTruthy());
        const toast = byId("toast");
        const tabs = tabBar();
        if (lines === 10) {
          await waitFor(() => expect(rect(toast).bottom).toBeLessThanOrEqual(rect(cursor).top));
        } else {
          await waitFor(() =>
            expect(rect(toast).top).toBeGreaterThanOrEqual(Math.floor(rect(cursor).bottom + 8)),
          );
        }
        expect({
          lines,
          inView: rect(toast).bottom <= window.innerHeight,
          tabsOverlap: overlap(toast, tabs),
        }).toStrictEqual({
          lines,
          inView: true,
          tabsOverlap: 0,
        });
        fireEvent.click(byId("toast-close"));
        expect(screen.queryByTestId("playground-code-toast")).toBeNull();
        cleanup();
      }
    },
  );
});

describe("ペインの位置", () => {
  it.each([
    [1280, 800],
    [390, 844],
  ])("%d×%d で、Toast が出てもペインは下がらない", async (w, h) => {
    const shown = createStore(false);
    await page.viewport(w, h);
    await renderNode({
      session: nodeSession({ installWarning: { shown, read: () => {} } }),
      narrow: narrowOf(w, h),
    });
    const tab = await screen.findByRole("tab", { name: w < 768 ? "エディタ" : "ログ" });
    const before = rect(tab).top;
    act(() => shown.set(true));
    await screen.findByTestId("playground-code-toast");
    expect(rect(tab).top).toBe(before);
  });

  it("広い配置で、バッジが出てもペインは下がらない", async () => {
    const versionChanged = createStore(false);
    await page.viewport(1280, 800);
    await renderNode({ session: nodeSession({ versionChanged }), narrow: false });
    const tab = await screen.findByRole("tab", { name: "ログ" });
    const before = rect(tab).top;
    act(() => versionChanged.set(true));
    expect(byId("badge-version-changed")).toBeTruthy();
    expect(rect(tab).top).toBe(before);
  });
});

describe("読み上げ", () => {
  /** role の要素の文が、書き換わった順の文を記録する。 */
  const record = (role: "alert" | "status") => {
    const region = found(
      [...document.querySelectorAll(role === "alert" ? "[role=alert]" : "output")].at(-1),
    );
    const texts: string[] = [];
    new MutationObserver(() => {
      if (region.textContent) texts.push(region.textContent);
    }).observe(region, { childList: true, subtree: true, characterData: true });
    return texts;
  };

  it("失敗は alert に、注意は status に、それぞれ 1 回だけ書く", async () => {
    const commandFailed = createStore(false);
    const reloadNotice = createStore<ReloadNotice | undefined>(undefined);
    const startup = createStore<Startup>({ kind: "started" });
    await page.viewport(1280, 800);
    await renderNode({
      session: nodeSession({ commandFailed, reloadNotice, startup }),
      narrow: false,
    });
    await screen.findByRole("tab", { name: "ログ" });
    const alerts = record("alert");
    act(() => commandFailed.set(true));
    await waitFor(() => expect(alerts.length).toBe(1));
    expect(alerts[0]).toContain("起動のコマンドを実行できませんでした");
    const statuses = record("status");
    act(() => reloadNotice.set("restored"));
    await waitFor(() => expect(statuses.length).toBe(1));
    expect(statuses[0]).toContain("メモリが足りなくなり、ページを読み込み直しました");
    act(() => startup.set({ kind: "waiting-run" }));
    expect([alerts.length, statuses.length]).toStrictEqual([1, 1]);
  });
  const nonEmptyAlertCount = () =>
    [...document.querySelectorAll("[role=alert]")].filter(
      (element) => (element.textContent ?? "") !== "",
    ).length;

  const triggerCreateFile = async (name: string) => {
    fireEvent.click(await screen.findByRole("button", { name: "新しいファイル" }));
    const input = screen.getByRole("textbox", { name: /ファイル/ });
    fireEvent.change(input, { target: { value: name } });
    fireEvent.keyDown(input, { key: "Enter" });
  };

  it("ドロワーを開いたまま同じ文のファイル操作失敗が続くと、ドロワー内の LiveRegion が 2 回目も入れ替わり、他は空である", async () => {
    await page.viewport(390, 844);
    const writeFail = fakeRuntimeFiles({ write: () => Promise.reject(new Error("同じエラー")) });
    await renderNode({
      session: nodeSession({
        runtime: createStore(
          Promise.resolve({
            kind: "running" as const,
            runtime: fakeRuntime({ files: writeFail }),
            log: fakeLogTerminal(),
          }),
        ),
      }),
      narrow: true,
    });
    fireEvent.click(await screen.findByTestId("playground-code-file-picker"));
    const drawer = byId("file-drawer");
    const drawerAlert = found(drawer.querySelector(":scope > div:last-child [role=alert]"));
    const outerAlert = found([...document.querySelectorAll("[role=alert]")].at(-1));
    await triggerCreateFile("a.txt");
    await waitFor(() => expect(drawerAlert.textContent).toContain("同じエラー"));
    const firstSpan = drawerAlert.firstElementChild;
    expect([outerAlert.textContent, nonEmptyAlertCount()]).toStrictEqual(["", 1]);
    await triggerCreateFile("b.txt");
    await waitFor(() => expect(drawerAlert.firstElementChild).not.toBe(firstSpan));
    expect([drawerAlert.textContent, outerAlert.textContent, nonEmptyAlertCount()]).toStrictEqual([
      "ファイルを操作できませんでした 同じエラー",
      "",
      1,
    ]);
  });

  it("ファイル操作の失敗が確定する前にドロワーを閉じると、外の LiveRegion にだけ流れる", async () => {
    await page.viewport(390, 844);
    let rejectWrite: ((reason: Error) => void) | undefined;
    const delayedFail = fakeRuntimeFiles({
      write: () =>
        new Promise<void>((_, reject) => {
          rejectWrite = reject;
        }),
    });
    await renderNode({
      session: nodeSession({
        runtime: createStore(
          Promise.resolve({
            kind: "running" as const,
            runtime: fakeRuntime({ files: delayedFail }),
            log: fakeLogTerminal(),
          }),
        ),
      }),
      narrow: true,
    });
    fireEvent.click(await screen.findByTestId("playground-code-file-picker"));
    const drawer = byId("file-drawer");
    const drawerAlert = found(drawer.querySelector(":scope > div:last-child [role=alert]"));
    const outerAlert = found([...document.querySelectorAll("[role=alert]")].at(-1));
    await triggerCreateFile("c.txt");
    await waitFor(() => expect(rejectWrite).toBeDefined());
    fireEvent.click(byId("file-drawer-close"));
    await act(async () => {
      rejectWrite?.(new Error("閉じた後の失敗"));
    });
    await waitFor(() => expect(outerAlert.textContent).toContain("閉じた後の失敗"));
    expect([drawerAlert.textContent, nonEmptyAlertCount()]).toStrictEqual(["", 1]);
  });

  it("ドロワーの中の確認のダイアログで削除して失敗すると、ドロワー内の LiveRegion にだけ流れる", async () => {
    await page.viewport(390, 844);
    const removeFail = fakeRuntimeFiles({
      tree: createStore([{ path: "index.js", kind: "file" as const }]),
      remove: () => Promise.reject(new Error("削除できません")),
    });
    await renderNode({
      session: nodeSession({
        runtime: createStore(
          Promise.resolve({
            kind: "running" as const,
            runtime: fakeRuntime({ files: removeFail }),
            log: fakeLogTerminal(),
          }),
        ),
      }),
      narrow: true,
    });
    fireEvent.click(await screen.findByTestId("playground-code-file-picker"));
    const drawer = byId("file-drawer");
    const drawerAlert = found(drawer.querySelector(":scope > div:last-child [role=alert]"));
    const outerAlert = found([...document.querySelectorAll("[role=alert]")].at(-1));
    const treeItem = await waitFor(() => found(drawer.querySelector('[role="treeitem"]')));
    fireEvent.keyDown(treeItem, { key: "Delete" });
    fireEvent.click(await screen.findByRole("button", { name: "削除する" }));
    await waitFor(() => expect(drawerAlert.textContent).toContain("削除できません"));
    expect([outerAlert.textContent, nonEmptyAlertCount()]).toStrictEqual(["", 1]);
  });

  it("広い配置でファイル操作が失敗すると、外の LiveRegion に 1 回だけ流れる", async () => {
    await page.viewport(1280, 800);
    const writeFail = fakeRuntimeFiles({ write: () => Promise.reject(new Error("同じエラー")) });
    await renderNode({
      session: nodeSession({
        runtime: createStore(
          Promise.resolve({
            kind: "running" as const,
            runtime: fakeRuntime({ files: writeFail }),
            log: fakeLogTerminal(),
          }),
        ),
      }),
      narrow: false,
    });
    const wideAlerts = record("alert");
    await triggerCreateFile("d.txt");
    await waitFor(() => expect(wideAlerts.length).toBe(1));
    expect([wideAlerts[0], nonEmptyAlertCount()]).toStrictEqual([
      "ファイルを操作できませんでした 同じエラー",
      1,
    ]);
  });
});

/** 詳細を開いて、画面の中に切れずに出ることを確かめる。 */
const expectDetailShown = (name: string) => {
  fireEvent.click(byId(`badge-${name}`));
  expect({
    shown: isShown(byId(`detail-${name}`)),
    noOverflow: noHorizontalOverflow(),
  }).toStrictEqual({
    shown: true,
    noOverflow: true,
  });
};

describe("ファイル操作の失敗のバッジ", () => {
  it.each([
    [1280, 800],
    [390, 844],
  ])("%d×%d で、詳細が画面の中に出て、木の操作のボタンに重ならない", async (w, h) => {
    await page.viewport(w, h);
    const files = fakeRuntimeFiles({ write: () => Promise.reject(new Error("書き込めません")) });
    await renderNode({
      session: nodeSession({
        runtime: createStore(
          Promise.resolve({
            kind: "running" as const,
            runtime: fakeRuntime({ files }),
            log: fakeLogTerminal(),
          }),
        ),
      }),
      narrow: narrowOf(w, h),
    });
    if (narrowOf(w, h)) fireEvent.click(await screen.findByTestId("playground-code-file-picker"));
    fireEvent.click(await screen.findByRole("button", { name: "新しいファイル" }));
    const input = screen.getByRole("textbox", { name: /ファイル/ });
    fireEvent.change(input, { target: { value: "a.txt" } });
    fireEvent.keyDown(input, { key: "Enter" });
    const badge = await screen.findByTestId("playground-code-badge-file-failed");
    const create = screen.getByRole("button", { name: "新しいファイル" });
    expect(overlap(badge, create)).toBe(0);
    expectDetailShown("file-failed");
  });
});

describe("SQL の実行の行のバッジ", () => {
  const stopped = createStore({
    kind: "stopped",
    reason: "Web Worker が異常終了しました",
  } as const);

  it("Node の SQL のペインで、詳細が切れずに出る", async () => {
    await page.viewport(1280, 800);
    await renderNode({
      session: nodeSession({ database: fakeSqlDatabase({ status: stopped }) }),
      narrow: false,
      sql: true,
    });
    fireEvent.click(await screen.findByRole("tab", { name: "SQL" }));
    await screen.findByTestId("playground-code-badge-stopped");
    expectDetailShown("stopped");
  });

  it("埋め込まない広い配置で、詳細が切れずに出て、バッジは実行のボタンと同じ高さである", async () => {
    await page.viewport(1280, 800);
    await renderSql({ session: noisySqlSession(), embedded: false });
    const badge = await screen.findByTestId("playground-code-badge-stopped");
    expect(matchMedia("(pointer: fine)").matches).toBe(true);
    expect([rect(badge).height, rect(byId("sql-run")).height]).toStrictEqual([28, 28]);
    expectDetailShown("stopped");
  });
});

describe("バッジ 1 つではペインは下がらない", () => {
  it.each([
    [390, 844, false],
    [640, 560, true],
    [768, 900, false],
    [844, 499, false],
  ])("%d×%d（埋め込み %s）", async (w, h, embedded) => {
    const versionChanged = createStore(false);
    await page.viewport(w, h);
    await renderNode({
      session: nodeSession({ versionChanged }),
      embedded,
      narrow: narrowOf(w, h),
    });
    await screen.findAllByRole("tab");
    const panel = () => rect(found(screen.getAllByRole("tabpanel")[0])).top;
    const before = panel();
    act(() => versionChanged.set(true));
    expect(byId("badge-version-changed")).toBeTruthy();
    expect(panel()).toBe(before);
  });
});
