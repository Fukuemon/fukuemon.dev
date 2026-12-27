import type { DatabaseStatus } from "@fukuemon/sql-runtime";
import type { ToastApi } from "@fukuemon/ui";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, onTestFinished } from "vitest";
import { page } from "vitest/browser";

import {
  fakeLogTerminal,
  fakeRuntime,
  fakeRuntimeFiles,
  fakeSqlDatabase,
} from "../features/node-workspace/fake-session.adapter";
import {
  SAVE_CANNOT_DETAIL,
  SAVE_OVER_LIMIT_DETAIL,
} from "../features/node-workspace/messages.logic";
import type { NodeSession } from "../features/node-workspace/session.adapter";
import type {
  ReloadNotice,
  Startup,
  WorkspaceState,
} from "../features/node-workspace/session-state.logic";
import { createStore } from "../shared/store/store";
import {
  nodeSession,
  noisyNodeSession,
  noisySqlSession,
  renderNode,
  renderSql,
} from "./notices-harness";

afterEach(() => {
  document.documentElement.style.fontSize = "";
  cleanup();
});

const rect = (element: Element) => element.getBoundingClientRect();

type BoxRect = { left: number; right: number; top: number; bottom: number };

const rectOverlap = (first: BoxRect, second: BoxRect) => {
  const width = Math.min(first.right, second.right) - Math.max(first.left, second.left);
  const height = Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top);
  return Math.max(0, width) * Math.max(0, height);
};

/** 2 つの要素の矩形が重なる面積。 */
const overlap = (a: Element, b: Element) => rectOverlap(rect(a), rect(b));

/** 端末の入力の行全体の矩形（縦はカーソル、横は端末の表示の幅）。 */
const terminalInputRowRect = (cursor: Element): BoxRect => {
  const cursorRect = rect(cursor);
  const terminal = cursor.closest(".xterm");
  const screenElement = terminal?.querySelector(".xterm-screen") ?? terminal;
  const horizontal =
    screenElement !== null && screenElement !== undefined ? rect(screenElement) : cursorRect;
  return {
    left: horizontal.left,
    right: horizontal.right,
    top: cursorRect.top,
    bottom: cursorRect.bottom,
  };
};

/** Toast と端末の入力の行全体が重なる面積。 */
const inputRowOverlap = (toast: Element, cursor: Element) =>
  rectOverlap(rect(toast), terminalInputRowRect(cursor));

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

/** 書体の読み込みによる測り直しが終わってから、バッジを取り直す。 */
const nextFrames = async () => {
  for (let frame = 0; frame < 4; frame += 1) {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }
};

const settledBadge = async (id: string) => {
  await screen.findByTestId(`playground-code-badge-${id}`);
  await document.fonts.ready;
  await nextFrames();
  return byId(`badge-${id}`);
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
    await waitFor(() => expect(badges().length).toBe(3));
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

  it("SQL の結果のタブで、行の省略だけが起きているときは 1 つのバッジを見出しの帯の右端に置き、見出しが無いときもペインを押し下げない", async () => {
    await page.viewport(320, 640);
    const status = createStore<DatabaseStatus>({ kind: "ready" });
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

  it("SQL の結果のタブで見出しがあるときは、見出しの行をスクロールの外に固定して右端にバッジを置き、表を下まで送っても表とページ送りに重ならない", async () => {
    await page.viewport(320, 640);
    const rows = Array.from({ length: 120 }, (_, index) => [
      String(index + 1),
      `row-value-with-long-text-${index + 1}`,
    ]);
    await renderSql({
      session: noisySqlSession({
        shown: createStore({
          id: 1,
          response: {
            ms: 12,
            inTransaction: true,
            results: [
              {
                fields: ["id", "name"],
                fieldTypes: [23, 25],
                rows,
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
    const badge = await screen.findByTestId("playground-code-badge-sql-result-summary");
    expect(badge.textContent).toBe("失敗など 4 件");

    const scroller = found(byId("sql-result").parentElement);
    expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight);
    scroller.scrollTop = scroller.scrollHeight;

    const heading = found(document.querySelector("[data-sql-result-summary]"));
    const table = found(scroller.querySelector("table"));
    const pager = byId("sql-pager");
    const scrollerRect = rect(scroller);
    const badgeRect = rect(badge);
    const tableRect = rect(table);
    const visibleTableTop = Math.max(tableRect.top, scrollerRect.top);
    const visibleTableBottom = Math.min(tableRect.bottom, scrollerRect.bottom);
    const visibleTableOverlap =
      Math.max(
        0,
        Math.min(badgeRect.right, tableRect.right) - Math.max(badgeRect.left, tableRect.left),
      ) *
      Math.max(
        0,
        Math.min(badgeRect.bottom, visibleTableBottom) - Math.max(badgeRect.top, visibleTableTop),
      );

    const nextButton = screen.getByRole("button", { name: "次のページ" });
    const nextRect = rect(nextButton);
    const nextHit = document.elementFromPoint(
      nextRect.left + nextRect.width / 2,
      nextRect.top + nextRect.height / 2,
    );

    const lastRow = found(table.querySelector("tbody tr:last-child td:last-child"));
    const lastCellRect = rect(lastRow);
    const cellHit = document.elementFromPoint(
      Math.min(lastCellRect.right - 4, scrollerRect.right - 4),
      lastCellRect.top + lastCellRect.height / 2,
    );

    const topVisibleCellHit = document.elementFromPoint(
      Math.min(tableRect.right - 4, scrollerRect.right - 4),
      scrollerRect.top + 12,
    );

    expect({
      badgeAboveScroller: badgeRect.bottom <= scrollerRect.top + 1,
      headingVisible: rect(heading).top >= 0 && rect(heading).bottom <= scrollerRect.top + 1,
      visibleTableOverlap,
      pagerOverlap: overlap(badge, pager),
      nextButtonClickable: nextHit !== null && nextButton.contains(nextHit),
      cellNotCoveredByBadge: cellHit !== null && !badge.contains(cellHit),
      topRowNotCoveredByBadge: topVisibleCellHit !== null && !badge.contains(topVisibleCellHit),
      noOverflow: noHorizontalOverflow(),
    }).toStrictEqual({
      badgeAboveScroller: true,
      headingVisible: true,
      visibleTableOverlap: 0,
      pagerOverlap: 0,
      nextButtonClickable: true,
      cellNotCoveredByBadge: true,
      topRowNotCoveredByBadge: true,
      noOverflow: true,
    });
    expectOk(openEachDetail());
  });

  it("SQL の結果のタブはエラー・未実行・結果ありのいずれでも 40px の見出し帯を固定表示し、バッジの出入りで下の中身が動かず Notice にも重ならない", async () => {
    await page.viewport(320, 640);

    const errorStatus = createStore<DatabaseStatus>({ kind: "ready" });
    await renderSql({
      session: noisySqlSession({
        saveFailed: createStore(false),
        status: errorStatus,
        shown: createStore({
          id: 1,
          response: {
            ms: 3,
            error: { message: 'relation "users" does not exist', code: "42P01", position: 15 },
          },
        }),
      }),
      embedded: true,
    });
    fireEvent.click(screen.getByRole("tab", { name: "結果" }));
    const errorHeader = found(document.querySelector("[data-sql-result-header]"));
    const errorNotice = found(byId("sql-result").querySelector("[role=alert]"));
    const errorNoticeTopBefore = rect(errorNotice).top;
    expect(Math.round(rect(errorHeader).height)).toBe(40);

    act(() => errorStatus.set({ kind: "stopped", reason: "Web Worker が異常終了しました" }));
    const errorBadge = await screen.findByTestId("playground-code-badge-stopped");
    expect({
      headerHeight: Math.round(rect(errorHeader).height),
      noticeMoved: rect(errorNotice).top !== errorNoticeTopBefore,
      noticeOverlap: overlap(errorBadge, errorNotice),
      badgeAtRight: rect(errorHeader).right - rect(errorBadge).right <= 12,
    }).toStrictEqual({
      headerHeight: 40,
      noticeMoved: false,
      noticeOverlap: 0,
      badgeAtRight: true,
    });
    cleanup();

    const emptyStatus = createStore<DatabaseStatus>({ kind: "ready" });
    await renderSql({
      session: noisySqlSession({
        saveFailed: createStore(false),
        status: emptyStatus,
        shown: createStore(undefined),
      }),
      embedded: true,
    });
    fireEvent.click(screen.getByRole("tab", { name: "結果" }));
    const emptyHeader = found(document.querySelector("[data-sql-result-header]"));
    const emptyBodyTopBefore = rect(byId("sql-result")).top;
    expect(Math.round(rect(emptyHeader).height)).toBe(40);

    act(() => emptyStatus.set({ kind: "stopped", reason: "Web Worker が異常終了しました" }));
    const emptyBadge = await screen.findByTestId("playground-code-badge-stopped");
    expect({
      headerHeight: Math.round(rect(emptyHeader).height),
      bodyMoved: rect(byId("sql-result")).top !== emptyBodyTopBefore,
      badgeAtRight: rect(emptyHeader).right - rect(emptyBadge).right <= 12,
    }).toStrictEqual({
      headerHeight: 40,
      bodyMoved: false,
      badgeAtRight: true,
    });
    cleanup();

    const okStatus = createStore<DatabaseStatus>({ kind: "ready" });
    await renderSql({
      session: noisySqlSession({
        saveFailed: createStore(false),
        status: okStatus,
        shown: createStore({
          id: 1,
          response: {
            ms: 3,
            inTransaction: false,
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
    const okHeader = found(document.querySelector("[data-sql-result-header]"));
    const okTable = found(byId("sql-result").querySelector("table"));
    const okTableTopBefore = rect(okTable).top;
    expect(Math.round(rect(okHeader).height)).toBe(40);

    act(() => okStatus.set({ kind: "stopped", reason: "Web Worker が異常終了しました" }));
    await screen.findByTestId("playground-code-badge-stopped");
    expect({
      headerHeight: Math.round(rect(okHeader).height),
      tableMoved: rect(okTable).top !== okTableTopBefore,
    }).toStrictEqual({
      headerHeight: 40,
      tableMoved: false,
    });
  });
});

describe("記事の枠で起動に失敗したとき", () => {
  it.each([
    [320, 700],
    [375, 812],
  ])("%d×%d で、起動の失敗と保存の失敗の知らせが帯に収まる", async (width, height) => {
    await page.viewport(width, height);
    const session = nodeSession({
      workspace: createStore<WorkspaceState>({ log: fakeLogTerminal(), reason: "failed" }),
      startup: createStore<Startup>({ kind: "installing", autoStart: false }),
      bootFailed: createStore(true),
      hasSaved: createStore(true),
      saveFailed: createStore(true),
      versionChanged: createStore(true),
      bootNotice: createStore("not-persisted" as const),
    });
    await renderNode({ session, embedded: true, narrow: true });
    const badge = await settledBadge("toolbar-summary");
    fireEvent.click(badge);
    const header = byId("toolbar");
    const name = screen.getByText("todo-app");

    expect({
      bandFits: header.scrollWidth <= header.clientWidth,
      nameFits: name.scrollWidth <= name.clientWidth,
      saveAlert: panelOf(badge).textContent?.includes("保存できません"),
    }).toStrictEqual({ bandFits: true, nameFits: true, saveAlert: true });
  });

  const saveFailureCases = () => [
    ["保存できないブラウザで開いた", { canSave: false }, SAVE_CANNOT_DETAIL] as const,
    ["上限を超えた", { overLimit: createStore(true) }, SAVE_OVER_LIMIT_DETAIL] as const,
    ["保存に失敗した", { saveFailed: createStore(true) }, SAVE_CANNOT_DETAIL] as const,
  ];

  const failedBootSession = (state: Partial<NodeSession>) =>
    nodeSession({
      runtime: createStore(
        Promise.resolve({ kind: "unavailable" as const, reason: "failed" as const }),
      ),
      workspace: createStore<WorkspaceState>({ log: fakeLogTerminal(), reason: "failed" }),
      startup: createStore<Startup>({ kind: "installing", autoStart: false }),
      bootFailed: createStore(true),
      versionChanged: createStore(true),
      restartReadFailed: createStore(true),
      commandFailed: createStore(true),
      bootNotice: createStore("not-persisted" as const),
      ...state,
    });

  it.each(saveFailureCases())(
    "記事の枠で%sときは、まとめた知らせの詳細に保存の知らせを出す",
    async (_, state, detail) => {
      await page.viewport(320, 700);
      await renderNode({ session: failedBootSession(state), embedded: true, narrow: true });
      const badge = await settledBadge("toolbar-summary");
      fireEvent.click(badge);
      expect(panelOf(badge).textContent).toContain(detail);
    },
  );

  it.each(saveFailureCases())(
    "単独のページで%sときは、まとめた知らせの詳細にもメニューにも保存の知らせを出さない",
    async (_, state, detail) => {
      await page.viewport(320, 700);
      await renderNode({ session: failedBootSession(state), narrow: true });
      const badge = await settledBadge("toolbar-summary");
      fireEvent.click(badge);
      const summaryText = panelOf(badge).textContent ?? "";
      fireEvent.click(badge);
      fireEvent.click(byId("menu"));
      const menuText = (await screen.findByRole("menu")).textContent ?? "";
      expect({
        summary: summaryText.includes(detail),
        menu: /保存できません|保存していません/u.test(menuText),
      }).toStrictEqual({ summary: false, menu: false });
    },
  );
});

describe("観点 3: 768px の分割ペイン", () => {
  it("Toast は画面下端の中央に最大 520px で状態の行と重ならず収まり、横にはみ出さない", async () => {
    await openNode(768, 900);
    const toast = byId("toast");
    const statusBar = byId("status-bar");
    const box = rect(toast);
    expect({
      leftOk: box.left >= 10,
      rightOk: box.right <= 768 - 10,
      maxWidthOk: Math.round(box.width) <= 520,
      bottomOk: box.bottom <= 900 - 10,
      statusBarOverlap: overlap(toast, statusBar),
      noOverflow: noHorizontalOverflow(),
    }).toStrictEqual({
      leftOk: true,
      rightOk: true,
      maxWidthOk: true,
      bottomOk: true,
      statusBarOverlap: 0,
      noOverflow: true,
    });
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
    expect({
      inView: rect(toast).top >= 0 && rect(toast).bottom <= window.innerHeight,
      noOverflow: noHorizontalOverflow(),
      tabsOverlap: overlap(toast, tabs),
      cursorOverlap: inputRowOverlap(toast, cursor),
    }).toStrictEqual({
      inView: true,
      noOverflow: true,
      tabsOverlap: 0,
      cursorOverlap: 0,
    });
    fireEvent.click(byId("toast-close"));
    expect(screen.queryByTestId("playground-code-toast")).toBeNull();
  });

  const terminalOutput = (lines: number) =>
    lines === 0
      ? "$ "
      : `${Array.from({ length: lines }, (_, index) => `line ${index}`).join("\r\n")}\r\n$ `;

  it.each([0, 8])(
    "出力 %d 行で、表示直後に resize が届いても入力の行と重ならず画面に収まる",
    async (lines) => {
      const shown = createStore(false);
      await page.viewport(844, 499);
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
        narrow: true,
      });
      fireEvent.click(await screen.findByRole("tab", { name: "ターミナル" }));
      const cursor = await waitFor(() => {
        const input = found(document.querySelector(".xterm-helper-textarea"));
        expect(rect(input).height).toBeGreaterThan(0);
        return input;
      });
      await nextFrames();
      let dispatched = false;
      const observer = new MutationObserver(() => {
        if (dispatched || !screen.queryByTestId("playground-code-install-warning")) return;
        dispatched = true;
        window.dispatchEvent(new Event("resize"));
      });
      observer.observe(document.body, { childList: true, subtree: true });
      onTestFinished(() => observer.disconnect());
      act(() => shown.set(true));
      await nextFrames();
      await nextFrames();
      const toast = byId("toast");
      expect({
        dispatched,
        cursorOverlap: inputRowOverlap(toast, cursor),
        inView: rect(toast).top >= 0 && rect(toast).bottom <= window.innerHeight,
      }).toStrictEqual({
        dispatched: true,
        cursorOverlap: 0,
        inView: true,
      });
    },
  );

  it.each([
    [390, 844, false],
    [320, 700, false],
    [640, 560, true],
    [844, 499, false],
  ])(
    "%d×%d（埋め込み %s）で、出力 0・8・10 行のいずれでも入力の行と下のタブに重ならず画面に収まる",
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
        expect({
          lines,
          cursorOverlap: inputRowOverlap(toast, cursor),
          inView: rect(toast).top >= 0 && rect(toast).bottom <= window.innerHeight,
          tabsOverlap: overlap(toast, tabs),
        }).toStrictEqual({
          lines,
          cursorOverlap: 0,
          inView: true,
          tabsOverlap: 0,
        });
        fireEvent.click(byId("toast-close"));
        expect(screen.queryByTestId("playground-code-toast")).toBeNull();
        cleanup();
      }
    },
  );

  /** 844×499 で Toast を出してから画面を w×h に変えて測り直しを待つ。 */
  const resizeToast = async (w: number, h: number) => {
    const shown = createStore(false);
    await page.viewport(844, 499);
    await renderNode({
      session: nodeSession({
        installWarning: { shown, read: () => {} },
        runtime: createStore(
          Promise.resolve({
            kind: "running" as const,
            runtime: fakeRuntime(),
            log: fakeLogTerminal({
              output: { read: () => terminalOutput(8), subscribe: () => () => {} },
            }),
          }),
        ),
      }),
      narrow: true,
    });
    fireEvent.click(await screen.findByRole("tab", { name: "ターミナル" }));
    act(() => shown.set(true));
    await waitFor(() => {
      const input = found(document.querySelector(".xterm-helper-textarea"));
      expect(rect(input).height).toBeGreaterThan(0);
    });
    await waitFor(() => expect(byId("install-warning")).toBeTruthy());
    await page.viewport(w, h);
    await nextFrames();
    return byId("toast");
  };

  it("844×360 の低い横向きへ変えても画面内に収まり閉じるボタンで消える", async () => {
    const toast = await resizeToast(844, 360);
    expect({
      inViewport: rect(toast).top >= 0 && rect(toast).bottom <= window.innerHeight,
      noOverflow: noHorizontalOverflow(),
    }).toStrictEqual({ inViewport: true, noOverflow: true });
    fireEvent.click(byId("toast-close"));
    expect(screen.queryByTestId("playground-code-toast")).toBeNull();
  });

  it("667×375 の低い横向きへ変えても入力の行に重ならず画面内に収まる", async () => {
    const toast = await resizeToast(667, 375);
    const cursor = found(document.querySelector(".xterm-helper-textarea"));
    expect({
      cursorOverlap: inputRowOverlap(toast, cursor),
      inViewport: rect(toast).top >= 0 && rect(toast).bottom <= window.innerHeight,
      noOverflow: noHorizontalOverflow(),
    }).toStrictEqual({ cursorOverlap: 0, inViewport: true, noOverflow: true });
    fireEvent.click(byId("toast-close"));
    expect(screen.queryByTestId("playground-code-toast")).toBeNull();
  });

  it("844×499 で出力が端末の下端まで届きカーソルが左端にあっても、中央の Toast が入力の行全体の幅と重ならない", async () => {
    const shown = createStore(false);
    let pushChunk: ((chunk: string) => void) | undefined;
    await page.viewport(844, 499);
    await renderNode({
      session: nodeSession({
        installWarning: { shown, read: () => {} },
        runtime: createStore(
          Promise.resolve({
            kind: "running" as const,
            runtime: fakeRuntime(),
            log: fakeLogTerminal({
              output: {
                read: () => "$ ",
                subscribe: (listener) => {
                  pushChunk = listener;
                  return () => {};
                },
              },
            }),
          }),
        ),
      }),
      narrow: true,
    });
    fireEvent.click(await screen.findByRole("tab", { name: "ターミナル" }));
    const cursor = await waitFor(() => {
      const input = found(document.querySelector(".xterm-helper-textarea"));
      expect(rect(input).height).toBeGreaterThan(0);
      return input;
    });
    await nextFrames();
    act(() => pushChunk?.(terminalOutput(60)));
    await waitFor(() => {
      expect(rect(cursor).bottom).toBeGreaterThan(420);
    });
    act(() => shown.set(true));
    await waitFor(() => expect(byId("install-warning")).toBeTruthy());
    await nextFrames();
    const toast = byId("toast");
    expect({
      cursorLeftOfToast: rect(cursor).right < rect(toast).left,
      inputRowOverlap: inputRowOverlap(toast, cursor),
      inViewport: rect(toast).top >= 0 && rect(toast).bottom <= window.innerHeight,
    }).toStrictEqual({
      cursorLeftOfToast: true,
      inputRowOverlap: 0,
      inViewport: true,
    });
  });

  it("390×844 で短い完了の Toast も出力の下端にある入力の行全体の幅と重ならない", async () => {
    let toastApi: ToastApi | undefined;
    let pushChunk: ((chunk: string) => void) | undefined;
    await page.viewport(390, 844);
    await renderNode({
      session: nodeSession({
        runtime: createStore(
          Promise.resolve({
            kind: "running" as const,
            runtime: fakeRuntime(),
            log: fakeLogTerminal({
              output: {
                read: () => "$ ",
                subscribe: (listener) => {
                  pushChunk = listener;
                  return () => {};
                },
              },
            }),
          }),
        ),
      }),
      narrow: true,
      onToast: (value) => {
        toastApi = value;
      },
    });
    fireEvent.click(await screen.findByRole("tab", { name: "ターミナル" }));
    const cursor = await waitFor(() => {
      const input = found(document.querySelector(".xterm-helper-textarea"));
      expect(rect(input).height).toBeGreaterThan(0);
      return input;
    });
    await nextFrames();
    act(() => pushChunk?.(terminalOutput(60)));
    const tabs = tabBar();
    await waitFor(() => {
      expect(rect(cursor).bottom).toBeGreaterThan(rect(tabs).top - 60);
    });
    act(() => {
      found(toastApi).show({ tone: "success", title: "保存", urgency: "status" });
    });
    const toast = await screen.findByTestId("playground-code-toast");
    await nextFrames();
    expect({
      cursorLeftOfToast: rect(cursor).right < rect(toast).left,
      inputRowOverlap: inputRowOverlap(toast, cursor),
      tabsOverlap: overlap(toast, tabs),
      inViewport: rect(toast).top >= 0 && rect(toast).bottom <= window.innerHeight,
    }).toStrictEqual({
      cursorLeftOfToast: true,
      inputRowOverlap: 0,
      tabsOverlap: 0,
      inViewport: true,
    });
  });

  it("640×560 の埋め込み配置で下のバーが無く入力の行の下が空いているときは、入力の行の上ではなく下の空きに Toast を置く", async () => {
    const shown = createStore(false);
    await page.viewport(640, 560);
    await renderNode({
      session: nodeSession({
        installWarning: { shown, read: () => {} },
        runtime: createStore(
          Promise.resolve({
            kind: "running" as const,
            runtime: fakeRuntime(),
            log: fakeLogTerminal({
              output: { read: () => terminalOutput(8), subscribe: () => () => {} },
            }),
          }),
        ),
      }),
      embedded: true,
      narrow: true,
    });
    fireEvent.click(await screen.findByRole("tab", { name: "ターミナル" }));
    const cursor = await waitFor(() => {
      const input = found(document.querySelector(".xterm-helper-textarea"));
      expect(rect(input).height).toBeGreaterThan(0);
      return input;
    });
    await nextFrames();
    act(() => shown.set(true));
    await waitFor(() => expect(byId("install-warning")).toBeTruthy());
    await nextFrames();
    const toast = byId("toast");
    const row = terminalInputRowRect(cursor);
    expect({
      belowInputRow: rect(toast).top >= row.bottom,
      inputRowOverlap: inputRowOverlap(toast, cursor),
      inViewport: rect(toast).top >= 0 && rect(toast).bottom <= window.innerHeight,
    }).toStrictEqual({
      belowInputRow: true,
      inputRowOverlap: 0,
      inViewport: true,
    });
  });

  it("SQL の結果のタブでページ送りが下端にあるとき、Toast はページ送りと重ならず 10px 上に置く", async () => {
    await page.viewport(640, 560);
    const rows = Array.from({ length: 120 }, (_, index) => [
      String(index + 1),
      `row-value-${index + 1}`,
    ]);
    await renderSql({
      session: noisySqlSession({
        reset: () => Promise.reject(new Error("reset")),
        shown: createStore({
          id: 1,
          response: {
            ms: 12,
            inTransaction: false,
            results: [
              {
                fields: ["id", "name"],
                fieldTypes: [23, 25],
                rows,
                affectedRows: 0,
                truncated: false,
                totalRows: 120,
              },
            ],
          },
        }),
      }),
      embedded: true,
    });
    fireEvent.click(screen.getByRole("tab", { name: "結果" }));
    const pager = await screen.findByTestId("playground-code-sql-pager");
    const scroller = found(byId("sql-result").parentElement);
    scroller.scrollTop = scroller.scrollHeight;
    await nextFrames();

    fireEvent.click(await screen.findByTestId("playground-code-reset"));
    fireEvent.click(byId("reset-dialog-submit"));
    const toast = await screen.findByTestId("playground-code-toast");
    await nextFrames();

    const footer = found(pager.parentElement);
    expect({
      pagerOverlap: overlap(toast, pager),
      footerOverlap: overlap(toast, footer),
      gapAboveFooter: Math.round(rect(footer).top - rect(toast).bottom),
      inViewport: rect(toast).top >= 0 && rect(toast).bottom <= window.innerHeight,
    }).toStrictEqual({
      pagerOverlap: 0,
      footerOverlap: 0,
      gapAboveFooter: 10,
      inViewport: true,
    });
  });

  it("SQL の結果のタブで Toast を出した後に結果を下まで送っても、ページ送りと重ならず 10px 上に移る", async () => {
    await page.viewport(640, 560);
    const rows = Array.from({ length: 120 }, (_, index) => [
      String(index + 1),
      `row-value-${index + 1}`,
    ]);
    await renderSql({
      session: noisySqlSession({
        reset: () => Promise.reject(new Error("reset")),
        shown: createStore({
          id: 1,
          response: {
            ms: 12,
            inTransaction: false,
            results: [
              {
                fields: ["id", "name"],
                fieldTypes: [23, 25],
                rows,
                affectedRows: 0,
                truncated: false,
                totalRows: 120,
              },
            ],
          },
        }),
      }),
      embedded: true,
    });
    fireEvent.click(screen.getByRole("tab", { name: "結果" }));
    const pager = await screen.findByTestId("playground-code-sql-pager");
    const scroller = found(byId("sql-result").parentElement);
    expect(scroller.scrollTop).toBe(0);

    fireEvent.click(await screen.findByTestId("playground-code-reset"));
    fireEvent.click(byId("reset-dialog-submit"));
    const toast = await screen.findByTestId("playground-code-toast");
    await nextFrames();

    scroller.scrollTop = scroller.scrollHeight;
    await nextFrames();

    const footer = found(pager.parentElement);
    expect({
      pagerOverlap: overlap(toast, pager),
      footerOverlap: overlap(toast, footer),
      gapAboveFooter: Math.round(rect(footer).top - rect(toast).bottom),
      inViewport: rect(toast).top >= 0 && rect(toast).bottom <= window.innerHeight,
    }).toStrictEqual({
      pagerOverlap: 0,
      footerOverlap: 0,
      gapAboveFooter: 10,
      inViewport: true,
    });
  });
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
    [320, 700, false],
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

describe("Node のヘッダの折り返しと保存の状態の移設", () => {
  it.each([
    [320, 700, false, true, 44],
    [390, 844, false, true, 44],
    [640, 560, true, true, 44],
    [768, 900, false, false, 40],
    [768, 900, false, true, 40],
    [844, 499, false, true, 44],
    [1280, 800, false, true, 40],
  ])(
    "%d×%d（埋め込み %s, hasSaved=%s）で、最も多い状態バッジが出てもヘッダは %dpx のままで折り返さない",
    async (w, h, embedded, hasSaved, expectedHeight) => {
      await page.viewport(w, h);
      await renderNode({
        session: noisyNodeSession({ hasSaved: createStore(hasSaved) }),
        embedded,
        narrow: narrowOf(w, h),
      });
      await screen.findByTestId("playground-code-toast");
      const header = found(document.querySelector("header"));
      expect({
        height: Math.round(rect(header).height),
        overflow: !noHorizontalOverflow(),
      }).toStrictEqual({
        height: expectedHeight,
        overflow: false,
      });
      expectOk(openEachDetail());
    },
  );

  it("320px でバッジ 1 つが出ると、正常な保存の状態を「…」メニューへ移し、output を 1 つ残してヘッダを 44px に保つ", async () => {
    const versionChanged = createStore(false);
    await page.viewport(320, 700);
    await renderNode({
      session: nodeSession({ versionChanged }),
      narrow: true,
    });
    const header = found(document.querySelector("header"));
    expect(Math.round(rect(header).height)).toBe(44);
    act(() => versionChanged.set(true));
    await waitFor(() => expect(Math.round(rect(header).height)).toBe(44));
    expect(byId("badge-version-changed")).toBeTruthy();
    expect(noHorizontalOverflow()).toBe(true);
    const outputs = screen.getAllByTestId("playground-code-save-status");
    expect(outputs.length).toBe(1);
    expect(outputs[0]?.textContent).toBe("保存しました");

    fireEvent.click(byId("menu"));
    const menuItems = [...document.querySelectorAll("[data-testid^=playground-code-menu-]")].map(
      (element) => ({
        id: element.getAttribute("data-testid"),
        text: element.textContent,
        disabled: element.getAttribute("aria-disabled"),
      }),
    );
    const saveIndex = menuItems.findIndex((item) => item.id === "playground-code-menu-save-status");
    const helpIndex = menuItems.findIndex((item) => item.id === "playground-code-menu-help");
    expect(saveIndex).toBe(helpIndex - 1);
    expect(menuItems[saveIndex]).toStrictEqual({
      id: "playground-code-menu-save-status",
      text: "保存の状態: 保存しました",
      disabled: "true",
    });
  });

  it.each([
    [
      "保存できません",
      { saveFailed: createStore(true) },
      "このブラウザでは保存できないか、保存に失敗しました。ファイルを変えると、もう一度保存します。",
    ],
    ["保存していません", { overLimit: createStore(true) }, SAVE_OVER_LIMIT_DETAIL],
  ])(
    "320px で「%s」とバッジ 1 つが重なるときは、まとめたバッジ（失敗）の詳細に含め、output を 1 つ残して二重に読み上げない",
    async (label, overrides, detailText) => {
      await page.viewport(320, 700);
      await renderNode({
        session: nodeSession({
          versionChanged: createStore(true),
          ...overrides,
        }),
        narrow: true,
      });
      const header = found(document.querySelector("header"));
      const summary = await screen.findByTestId("playground-code-badge-toolbar-summary");
      expect({
        height: Math.round(rect(header).height),
        label: summary.textContent,
        danger: summary.className.includes("_danger_"),
        noOverflow: noHorizontalOverflow(),
      }).toStrictEqual({
        height: 44,
        label: "失敗など 2 件",
        danger: true,
        noOverflow: true,
      });
      fireEvent.click(summary);
      const detail = byId("detail-toolbar-summary");
      expect(detail.textContent).toContain("記事の初期ファイルが変わりました");
      expect(detail.textContent).toContain(label);
      expect(detail.textContent).toContain(detailText);
      expect(detail.textContent).not.toContain(`「${label}」:`);
      expect(isShown(detail)).toBe(true);
      const outputs = screen.getAllByTestId("playground-code-save-status");
      expect(outputs.length).toBe(1);
      expect(outputs[0]?.textContent).toBe(label);
      const alertsText = [...document.querySelectorAll("[role=alert]")]
        .map((element) => element.textContent ?? "")
        .join("");
      expect(alertsText).not.toContain(label);
    },
  );

  it("320px でまとめたバッジの詳細を開いたまま件数が増減しても、詳細が開いたままでフォーカスが残り、中身と件数が新しくなる", async () => {
    const commandFailed = createStore(false);
    const restartReadFailed = createStore(true);
    const versionChanged = createStore(true);
    await page.viewport(320, 700);
    await renderNode({
      session: nodeSession({ commandFailed, restartReadFailed, versionChanged }),
      narrow: true,
    });
    const summary = await screen.findByTestId("playground-code-badge-toolbar-summary");
    expect(summary.textContent).toBe("注意 2 件");
    fireEvent.click(summary);
    const closeButton = screen.getByRole("button", { name: "詳細を閉じる" });
    closeButton.focus();
    expect(document.activeElement).toBe(closeButton);

    act(() => commandFailed.set(true));
    await waitFor(() => expect(byId("badge-toolbar-summary").textContent).toBe("失敗など 3 件"));
    expect({
      expanded: byId("badge-toolbar-summary").getAttribute("aria-expanded"),
      focused: document.activeElement === closeButton,
      hasCommandFailed: byId("detail-toolbar-summary").textContent?.includes(
        "起動のコマンドを実行できませんでした",
      ),
    }).toStrictEqual({
      expanded: "true",
      focused: true,
      hasCommandFailed: true,
    });

    act(() => commandFailed.set(false));
    await waitFor(() => expect(byId("badge-toolbar-summary").textContent).toBe("注意 2 件"));
    expect({
      expanded: byId("badge-toolbar-summary").getAttribute("aria-expanded"),
      focused: document.activeElement === closeButton,
      hasCommandFailed: byId("detail-toolbar-summary").textContent?.includes(
        "起動のコマンドを実行できませんでした",
      ),
    }).toStrictEqual({
      expanded: "true",
      focused: true,
      hasCommandFailed: false,
    });
  });

  it("文字の大きさを大きくすると Node ヘッダの展開中のバッジが折りたたみに切り替わり、展開と折りたたみを繰り返さない", async () => {
    document.documentElement.style.fontSize = "16px";
    await page.viewport(900, 800);
    await renderNode({
      session: nodeSession({
        commandFailed: createStore(true),
        restartReadFailed: createStore(true),
        versionChanged: createStore(true),
      }),
      narrow: false,
    });
    const group = found(byId("badge-command-failed").closest("[data-state-badge-group]"));
    expect(screen.queryByTestId("playground-code-badge-toolbar-summary")).toBeNull();

    let mutations = 0;
    const observer = new MutationObserver(() => {
      mutations += 1;
    });
    observer.observe(group, { childList: true });

    document.documentElement.style.fontSize = "24px";
    await waitFor(() => expect(byId("badge-toolbar-summary").textContent).toBe("失敗など 3 件"));

    const settled = mutations;
    for (let i = 0; i < 6; i += 1) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
    expect(mutations).toBe(settled);
    expect(byId("badge-toolbar-summary").textContent).toBe("失敗など 3 件");
    observer.disconnect();
  });

  it("768×900 で初期の状態に戻すボタンとバッジ 1 つが出ると、保存の文を隠し「?」ヘルプの先頭へ出して 40px を保つ", async () => {
    const versionChanged = createStore(false);
    await page.viewport(768, 900);
    await renderNode({
      session: nodeSession({ hasSaved: createStore(true), versionChanged }),
      narrow: false,
    });
    const header = found(document.querySelector("header"));
    expect(Math.round(rect(header).height)).toBe(40);

    act(() => versionChanged.set(true));
    await waitFor(() => expect(Math.round(rect(header).height)).toBe(40));
    expect(byId("badge-version-changed")).toBeTruthy();
    expect(noHorizontalOverflow()).toBe(true);
    const outputs = screen.getAllByTestId("playground-code-save-status");
    expect(outputs.length).toBe(1);
    expect(outputs[0]?.textContent).toBe("保存しました");

    fireEvent.click(byId("help"));
    const helpItems = [...byId("help-text").querySelectorAll("li")].map((li) => li.textContent);
    expect(helpItems[0]).toBe("保存の状態: 保存しました");
  });

  it.each([
    ["保存できません", { saveFailed: createStore(true) }],
    ["保存していません", { overLimit: createStore(true) }],
  ])(
    "768×900 で初期の状態に戻すボタンと「%s」とバッジ 1 つが重なると、まとめたバッジの詳細に含めて 40px を保つ",
    async (label, overrides) => {
      await page.viewport(768, 900);
      await renderNode({
        session: nodeSession({
          hasSaved: createStore(true),
          versionChanged: createStore(true),
          ...overrides,
        }),
        narrow: false,
      });
      const header = found(document.querySelector("header"));
      const summary = await screen.findByTestId("playground-code-badge-toolbar-summary");
      expect({
        height: Math.round(rect(header).height),
        label: summary.textContent,
        danger: summary.className.includes("_danger_"),
        noOverflow: noHorizontalOverflow(),
      }).toStrictEqual({
        height: 40,
        label: "失敗など 2 件",
        danger: true,
        noOverflow: true,
      });
      fireEvent.click(summary);
      expect(byId("detail-toolbar-summary").textContent).toContain(label);
      expect(screen.getAllByTestId("playground-code-save-status").length).toBe(1);
    },
  );
});

describe("まとめたバッジの測り直しと、詳細を閉じた後", () => {
  const summaryOf = () => byId("badge-toolbar-summary");
  const saveHidden = () => byId("save-status").closest("[class*=srOnly]") !== null;
  const pressEscape = () => {
    const close = screen.getByRole("button", { name: "詳細を閉じる" });
    close.focus();
    fireEvent.keyDown(close, { key: "Escape" });
  };
  const renderCountingNode = async () => {
    const commandFailed = createStore(false);
    await page.viewport(320, 700);
    await renderNode({
      session: nodeSession({
        commandFailed,
        restartReadFailed: createStore(true),
        versionChanged: createStore(true),
      }),
      narrow: true,
    });
    await screen.findByTestId("playground-code-badge-toolbar-summary");
    return commandFailed;
  };

  it("Node で詳細を開いたまま件数が増え、Escape で閉じると、作り直したまとめたバッジにフォーカスを戻す", async () => {
    const commandFailed = await renderCountingNode();
    const before = summaryOf();
    fireEvent.click(before);
    act(() => commandFailed.set(true));
    await waitFor(() => expect(summaryOf().textContent).toBe("失敗など 3 件"));
    pressEscape();
    await waitFor(() => expect(before.isConnected).toBe(false));
    await waitFor(() => expect(document.activeElement).toBe(summaryOf()));
    expect(summaryOf().getAttribute("aria-expanded")).toBe("false");
  });

  it("Node で詳細を閉じたまま、フォーカスのあるまとめたバッジの件数が増えても、フォーカスを残す", async () => {
    const commandFailed = await renderCountingNode();
    const before = summaryOf();
    before.focus();
    act(() => commandFailed.set(true));
    await waitFor(() => expect(before.isConnected).toBe(false));
    await waitFor(() => expect(document.activeElement).toBe(summaryOf()));
    expect(summaryOf().textContent).toBe("失敗など 3 件");
  });

  it("Node で詳細の外へフォーカスを移して閉じたときは、測り直してもフォーカスを奪わない", async () => {
    const commandFailed = await renderCountingNode();
    const before = summaryOf();
    before.focus();
    fireEvent.click(before);
    act(() => commandFailed.set(true));
    await waitFor(() => expect(summaryOf().textContent).toBe("失敗など 3 件"));
    act(() => byId("menu").focus());
    await waitFor(() => expect(before.isConnected).toBe(false));
    await waitFor(() => expect(summaryOf().textContent).toBe("失敗など 3 件"));
    expect(document.activeElement).toBe(byId("menu"));
  });

  it("SQL で詳細を開いたまま件数が増え、Escape で閉じると、作り直したまとめたバッジにフォーカスを戻す", async () => {
    await page.viewport(320, 640);
    const status = createStore<DatabaseStatus>({ kind: "ready" });
    await renderSql({ session: noisySqlSession({ status }), embedded: true });
    fireEvent.click(screen.getByRole("tab", { name: "結果" }));
    const before = await settledBadge("sql-result-summary");
    const label = before.textContent;
    fireEvent.click(before);
    act(() => status.set({ kind: "stopped", reason: "Web Worker が異常終了しました" }));
    await waitFor(() => expect(byId("badge-sql-result-summary").textContent).not.toBe(label));
    pressEscape();
    await waitFor(() => expect(before.isConnected).toBe(false));
    await waitFor(() => expect(document.activeElement).toBe(byId("badge-sql-result-summary")));
  });

  it("詳細を開いたまま残りが保存の失敗だけになると、開いたまま保存の失敗にし、閉じた後はヘッダの文へ戻す", async () => {
    const bootNotice = createStore<"not-persisted" | undefined>("not-persisted");
    await page.viewport(320, 700);
    await renderNode({
      session: nodeSession({ bootNotice, saveFailed: createStore(true) }),
      narrow: true,
    });
    const summary = await screen.findByTestId("playground-code-badge-toolbar-summary");
    fireEvent.click(summary);
    const close = screen.getByRole("button", { name: "詳細を閉じる" });
    close.focus();
    act(() => bootNotice.set(undefined));
    await waitFor(() => expect(summaryOf().textContent).toBe("保存できません"));
    expect({
      expanded: summaryOf().getAttribute("aria-expanded"),
      focused: document.activeElement === close,
      title: byId("detail-toolbar-summary").textContent?.includes("保存に失敗しました"),
    }).toStrictEqual({ expanded: "true", focused: true, title: true });
    fireEvent.click(close);
    await waitFor(() => expect(badges()).toStrictEqual([]));
    expect({ text: byId("save-status").textContent, hidden: saveHidden() }).toStrictEqual({
      text: "保存できません",
      hidden: false,
    });
  });

  it("1 件へ減った詳細を閉じると収まりを測り直し、収まる幅では保存の文を戻す", async () => {
    const versionChanged = createStore(true);
    // constraint: まとめたバッジと残り 1 件のバッジの幅が同じだと、閉じたときに帯の大きさが変わらない。書体で前提の幅が変わらないように、展開した 2 件も同じ幅にする
    const sameWidth = document.createElement("style");
    sameWidth.textContent = "[data-state-badge-group] button[aria-expanded] { width: 140px; }";
    onTestFinished(() => sameWidth.remove());
    document.head.append(sameWidth);
    await page.viewport(445, 844);
    await renderNode({
      session: nodeSession({ bootNotice: createStore("not-persisted" as const), versionChanged }),
      narrow: true,
    });
    await waitFor(() => expect(saveHidden()).toBe(true));
    const summary = byId("badge-toolbar-summary");
    fireEvent.click(summary);
    act(() => versionChanged.set(false));
    // constraint: 件数が減った直後の ResizeObserver の初回の通知が、閉じる操作より後に届くと、直さなくても測り直す
    for (let frame = 0; frame < 4; frame += 1) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
    pressEscape();
    await waitFor(() => expect(byId("badge-not-persisted")).toBeTruthy());
    await waitFor(() => expect(saveHidden()).toBe(false));
  });
});

describe("詳細を開いたまま帯に収まらなくなったときと、閉じた後のフォーカスの移し先", () => {
  const forceBadgeWidth = (width: number) => {
    const style = document.createElement("style");
    // constraint: 書体で収まるかの前提が変わらないように、バッジの幅を固定する
    style.textContent = `[data-state-badge-group] button[aria-expanded] { width: ${width}px; }`;
    onTestFinished(() => style.remove());
    document.head.append(style);
  };
  const closeButton = () => screen.getByRole("button", { name: "詳細を閉じる" });
  const openWithCloseFocused = (badge: HTMLElement) => {
    fireEvent.click(badge);
    const close = closeButton();
    close.focus();
    return close;
  };
  const pressEscape = () => fireEvent.keyDown(closeButton(), { key: "Escape" });
  const expectKeptOpen = async (badge: HTMLElement, close: HTMLElement, summary: string) => {
    await waitFor(() => expect(byId(summary)).toBe(badge));
    expect({
      expanded: badge.getAttribute("aria-expanded"),
      focused: document.activeElement === close,
      count: badges().length,
    }).toStrictEqual({ expanded: "true", focused: true, count: 1 });
  };

  it("Node で 1 件の詳細を開いたまま知らせが増えて収まらないと、開いたまま、まとめたバッジにする", async () => {
    forceBadgeWidth(140);
    const commandFailed = createStore(false);
    await page.viewport(320, 700);
    await renderNode({
      session: nodeSession({ commandFailed, versionChanged: createStore(true) }),
      narrow: true,
    });
    const badge = await screen.findByTestId("playground-code-badge-version-changed");
    const close = openWithCloseFocused(badge);
    act(() => commandFailed.set(true));
    await expectKeptOpen(badge, close, "badge-toolbar-summary");
    const text = byId("detail-toolbar-summary").textContent;
    expect(text).toContain("起動のコマンドを実行できませんでした");
    expect(text).toContain("記事の初期ファイルが変わりました");
    pressEscape();
    await waitFor(() => expect(badge.getAttribute("aria-expanded")).toBe("false"));
    expect(document.activeElement).toBe(byId("badge-toolbar-summary"));
  });

  it("Node で 1 件の詳細を開いたまま保存に失敗して収まらないと、開いたまま、まとめたバッジにする", async () => {
    forceBadgeWidth(140);
    const saveFailed = createStore(false);
    await page.viewport(320, 700);
    await renderNode({
      session: nodeSession({ saveFailed, versionChanged: createStore(true) }),
      narrow: true,
    });
    const badge = await screen.findByTestId("playground-code-badge-version-changed");
    const close = openWithCloseFocused(badge);
    act(() => saveFailed.set(true));
    await expectKeptOpen(badge, close, "badge-toolbar-summary");
    expect(byId("detail-toolbar-summary").textContent).toContain("保存に失敗しました");
  });

  it("SQL で 1 件の詳細を開いたまま知らせが増えて収まらないと、開いたまま、まとめたバッジにする", async () => {
    forceBadgeWidth(140);
    await page.viewport(320, 640);
    const status = createStore<DatabaseStatus>({ kind: "ready" });
    await renderSql({
      session: noisySqlSession({ status, shown: createStore(undefined) }),
      embedded: true,
    });
    const badge = await settledBadge("save-failed");
    const close = openWithCloseFocused(badge);
    act(() => status.set({ kind: "stopped", reason: "Web Worker が異常終了しました" }));
    await expectKeptOpen(badge, close, "badge-sql-input-summary");
    expect(byId("detail-sql-input-summary").textContent).toContain("SQL を保存できませんでした");
    expect(byId("detail-sql-input-summary").querySelectorAll("li").length).toBe(2);
    pressEscape();
    await waitFor(() => expect(badge.getAttribute("aria-expanded")).toBe("false"));
    expect(document.activeElement).toBe(byId("badge-sql-input-summary"));
  });

  it("広い配置で詳細を開いたまま、まとめたバッジに替わるときは、保存の文の出し方を閉じた後と同じにする", async () => {
    forceBadgeWidth(200);
    const saveHidden = () => byId("save-status").closest("[class*=srOnly]") !== null;
    const frames = async () => {
      for (let frame = 0; frame < 8; frame += 1) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      }
    };
    const results: { open: boolean; closed: boolean }[] = [];
    // constraint: まとめたバッジと保存の文が収まる境目の幅は書体で変わるので、前後の幅を順に確かめる
    for (let width = 740; width <= 860; width += 20) {
      const commandFailed = createStore(false);
      await page.viewport(width, 700);
      await renderNode({
        session: nodeSession({ commandFailed, versionChanged: createStore(true) }),
        narrow: false,
      });
      await frames();
      fireEvent.click(found(badges()[0]));
      act(() => commandFailed.set(true));
      await frames();
      const open = saveHidden();
      fireEvent.click(found(badges()[0]));
      await frames();
      results.push({ open, closed: saveHidden() });
      cleanup();
    }
    expect(results.map((result) => result.open)).toStrictEqual(
      results.map((result) => result.closed),
    );
  });

  it("Node で 1 件の詳細を開いたまま画面の幅だけが狭くなったときは、まとめ直さない", async () => {
    forceBadgeWidth(140);
    await page.viewport(700, 900);
    await renderNode({
      session: nodeSession({
        commandFailed: createStore(true),
        versionChanged: createStore(true),
      }),
      narrow: true,
    });
    const badge = await settledBadge("version-changed");
    const close = openWithCloseFocused(badge);
    await page.viewport(320, 900);
    await nextFrames();
    expect({
      connected: badge.isConnected,
      expanded: badge.getAttribute("aria-expanded"),
      focused: document.activeElement === close,
    }).toStrictEqual({ connected: true, expanded: "true", focused: true });
  });

  const openConvertedDetail = async () => {
    forceBadgeWidth(140);
    const commandFailed = createStore(false);
    await page.viewport(320, 900);
    await renderNode({
      session: nodeSession({ commandFailed, versionChanged: createStore(true) }),
      narrow: true,
    });
    const badge = await settledBadge("version-changed");
    const close = openWithCloseFocused(badge);
    act(() => commandFailed.set(true));
    await expectKeptOpen(badge, close, "badge-toolbar-summary");
    await page.viewport(700, 900);
    await nextFrames();
  };

  it("開いたまま、まとめたバッジに替わった詳細を閉じると測り直し、収まる幅では 1 件ずつに戻す", async () => {
    await openConvertedDetail();
    pressEscape();
    await waitFor(() => expect(badges().length).toBe(2));
    await waitFor(() => expect(document.activeElement).toBe(badges()[0]));
    expect(badges().map((badge) => badge.getAttribute("aria-expanded"))).toStrictEqual([
      "false",
      "false",
    ]);
  });

  it("まとめた詳細の外を押して閉じて 1 件ずつに戻るときは、フォーカスを移さない", async () => {
    await openConvertedDetail();
    fireEvent.pointerDown(document.body);
    await waitFor(() => expect(badges().length).toBe(2));
    await nextFrames();
    expect(badges()).not.toContain(document.activeElement);
  });

  it("広い配置で 2 件のうち 1 件の詳細を開いたまま保存に失敗しても、開いた詳細を残す", async () => {
    forceBadgeWidth(200);
    const results: { collapsed: boolean; connected: boolean; expanded: string | null }[] = [];
    // constraint: まとめ直しが起きる幅は書体で変わるので、前後の幅を順に確かめる
    for (let width = 740; width <= 1100; width += 40) {
      const saveFailed = createStore(false);
      await page.viewport(width, 700);
      await renderNode({
        session: nodeSession({
          saveFailed,
          commandFailed: createStore(true),
          versionChanged: createStore(true),
        }),
        narrow: false,
      });
      await nextFrames();
      if (badges().length === 2) {
        const badge = found(badges()[0]);
        fireEvent.click(badge);
        act(() => saveFailed.set(true));
        await nextFrames();
        results.push({
          collapsed: badges().length === 1,
          connected: badge.isConnected,
          expanded: badge.getAttribute("aria-expanded"),
        });
      }
      cleanup();
    }
    expect(results.some((result) => result.collapsed)).toBe(true);
    expect(
      results.filter((result) => !result.connected || result.expanded !== "true"),
    ).toStrictEqual([]);
  });

  it("Node でまとめた詳細を閉じて 1 件ずつに戻ると、先頭のバッジへフォーカスを移す", async () => {
    await page.viewport(320, 700);
    await renderNode({
      session: nodeSession({
        restartReadFailed: createStore(true),
        commandFailed: createStore(true),
        versionChanged: createStore(true),
      }),
      narrow: true,
    });
    openWithCloseFocused(await screen.findByTestId("playground-code-badge-toolbar-summary"));
    await page.viewport(700, 700);
    pressEscape();
    await waitFor(() => expect(badges().length).toBe(3));
    await waitFor(() => expect(document.activeElement).toBe(badges()[0]));
  });

  it("SQL でまとめた詳細を閉じて 1 件ずつに戻ると、先頭のバッジへフォーカスを移す", async () => {
    await page.viewport(320, 640);
    await renderSql({ session: noisySqlSession(), embedded: true });
    fireEvent.click(screen.getByRole("tab", { name: "結果" }));
    openWithCloseFocused(await settledBadge("sql-result-summary"));
    // constraint: 横向きになると SQL の画面の配置が替わって詳細が作り直されるので、縦向きのまま広げる
    await page.viewport(700, 900);
    pressEscape();
    await waitFor(() => expect(badges().length).toBeGreaterThan(1));
    await waitFor(() => expect(document.activeElement).toBe(badges()[0]));
  });

  /** 1 件のバッジの詳細を開いて Escape で閉じ、フォーカスをバッジに残す。 */
  const closeDetailOf = (badge: HTMLElement) => {
    openWithCloseFocused(badge);
    pressEscape();
    expect(document.activeElement).toBe(badge);
  };
  const expectFocusOn = async (target: () => Element | undefined) => {
    await nextFrames();
    await waitFor(() => expect(document.activeElement).toBe(target()));
  };

  it("Node で閉じた詳細のバッジにフォーカスがあるまま知らせが増えて収まらないと、まとめたバッジへフォーカスを移す", async () => {
    forceBadgeWidth(140);
    const commandFailed = createStore(false);
    await page.viewport(320, 700);
    await renderNode({
      session: nodeSession({ commandFailed, versionChanged: createStore(true) }),
      narrow: true,
    });
    closeDetailOf(await settledBadge("version-changed"));
    act(() => commandFailed.set(true));
    await screen.findByTestId("playground-code-badge-toolbar-summary");
    await expectFocusOn(() => byId("badge-toolbar-summary"));
  });

  it("SQL で閉じた詳細のバッジにフォーカスがあるまま知らせが増えて収まらないと、まとめたバッジへフォーカスを移す", async () => {
    forceBadgeWidth(140);
    await page.viewport(320, 640);
    const status = createStore<DatabaseStatus>({ kind: "ready" });
    await renderSql({
      session: noisySqlSession({ status, shown: createStore(undefined) }),
      embedded: true,
    });
    closeDetailOf(await settledBadge("save-failed"));
    act(() => status.set({ kind: "stopped", reason: "Web Worker が異常終了しました" }));
    await screen.findByTestId("playground-code-badge-sql-input-summary");
    await expectFocusOn(() => byId("badge-sql-input-summary"));
  });

  it("Node で閉じたまとめたバッジにフォーカスがあるまま知らせが 1 件に減ると、そのバッジへフォーカスを移す", async () => {
    forceBadgeWidth(140);
    const commandFailed = createStore(true);
    await page.viewport(320, 700);
    await renderNode({
      session: nodeSession({ commandFailed, versionChanged: createStore(true) }),
      narrow: true,
    });
    (await settledBadge("toolbar-summary")).focus();
    act(() => commandFailed.set(false));
    await screen.findByTestId("playground-code-badge-version-changed");
    await expectFocusOn(() => byId("badge-version-changed"));
  });

  it("Node で閉じたまとめたバッジにフォーカスがあるまま幅が広がると、並びの先頭のバッジへフォーカスを移す", async () => {
    forceBadgeWidth(140);
    await page.viewport(320, 900);
    await renderNode({
      session: nodeSession({
        commandFailed: createStore(true),
        versionChanged: createStore(true),
      }),
      narrow: true,
    });
    (await settledBadge("toolbar-summary")).focus();
    await page.viewport(700, 900);
    await waitFor(() => expect(badges().length).toBe(2));
    await expectFocusOn(() => badges()[0]);
  });

  it("Node で 2 つ目のバッジにフォーカスがあるまま幅が狭くなると、まとめたバッジへフォーカスを移す", async () => {
    forceBadgeWidth(140);
    await page.viewport(700, 900);
    await renderNode({
      session: nodeSession({
        commandFailed: createStore(true),
        versionChanged: createStore(true),
      }),
      narrow: true,
    });
    await settledBadge("version-changed");
    found(badges()[1]).focus();
    await page.viewport(320, 900);
    await screen.findByTestId("playground-code-badge-toolbar-summary");
    await expectFocusOn(() => byId("badge-toolbar-summary"));
  });

  const renderStoppedSql = async (width: number) => {
    forceBadgeWidth(140);
    await page.viewport(width, 900);
    const status = createStore<DatabaseStatus>({
      kind: "stopped",
      reason: "Web Worker が異常終了しました",
    });
    await renderSql({
      session: noisySqlSession({ status, shown: createStore(undefined) }),
      embedded: true,
    });
    return status;
  };

  it("SQL で閉じたまとめたバッジにフォーカスがあるまま知らせが 1 件に減ると、そのバッジへフォーカスを移す", async () => {
    const status = await renderStoppedSql(320);
    (await settledBadge("sql-input-summary")).focus();
    act(() => status.set({ kind: "ready" }));
    await screen.findByTestId("playground-code-badge-save-failed");
    await expectFocusOn(() => byId("badge-save-failed"));
  });

  it("SQL で閉じたまとめたバッジにフォーカスがあるまま幅が広がると、並びの先頭のバッジへフォーカスを移す", async () => {
    await renderStoppedSql(320);
    (await settledBadge("sql-input-summary")).focus();
    await page.viewport(700, 900);
    await waitFor(() => expect(badges().length).toBe(2));
    await expectFocusOn(() => badges()[0]);
  });

  it("SQL で 2 つ目のバッジにフォーカスがあるまま幅が狭くなると、まとめたバッジへフォーカスを移す", async () => {
    await renderStoppedSql(700);
    await waitFor(() => expect(badges().length).toBe(2));
    await nextFrames();
    found(badges()[1]).focus();
    await page.viewport(320, 900);
    await screen.findByTestId("playground-code-badge-sql-input-summary");
    await expectFocusOn(() => byId("badge-sql-input-summary"));
  });

  it("SQL で 1 件の詳細を開いたまま幅だけが狭くなると詳細とフォーカスを残し、閉じるとまとめたバッジにする", async () => {
    await renderStoppedSql(700);
    await waitFor(() => expect(badges().length).toBe(2));
    await nextFrames();
    const badge = found(badges()[0]);
    const close = openWithCloseFocused(badge);
    await page.viewport(320, 900);
    await nextFrames();
    expect({
      connected: badge.isConnected,
      expanded: badge.getAttribute("aria-expanded"),
      focused: document.activeElement === close,
    }).toStrictEqual({ connected: true, expanded: "true", focused: true });
    pressEscape();
    await screen.findByTestId("playground-code-badge-sql-input-summary");
    await expectFocusOn(() => byId("badge-sql-input-summary"));
  });

  const openSaveOnlyDetail = async (width: number, narrow: boolean, badgeWidth: number) => {
    forceBadgeWidth(badgeWidth);
    const bootNotice = createStore<"not-persisted" | undefined>("not-persisted");
    await page.viewport(width, 700);
    await renderNode({
      session: nodeSession({ bootNotice, saveFailed: createStore(true) }),
      narrow,
    });
    openWithCloseFocused(await screen.findByTestId("playground-code-badge-toolbar-summary"));
    act(() => bootNotice.set(undefined));
    await waitFor(() => expect(byId("badge-toolbar-summary").textContent).toBe("保存できません"));
  };

  it.each([
    ["狭い配置は「…」のメニュー", 320, true, 140, "menu"],
    ["広い配置は「?」のヘルプ", 768, false, 500, "help"],
  ])(
    "残りが保存の失敗だけの詳細を閉じると、%sのボタンへフォーカスを移す",
    async (_, width, narrow, badgeWidth, target) => {
      await openSaveOnlyDetail(width, narrow, badgeWidth);
      pressEscape();
      await waitFor(() => expect(badges()).toStrictEqual([]));
      expect(document.activeElement).toBe(byId(target));
    },
  );

  it("残りが保存の失敗だけの詳細を、外を押して閉じたときは、フォーカスを移さない", async () => {
    await openSaveOnlyDetail(320, true, 140);
    fireEvent.pointerDown(document.body);
    await waitFor(() => expect(badges()).toStrictEqual([]));
    expect(document.activeElement).not.toBe(byId("menu"));
  });
});
