import type { DatabaseStatus } from "@fukuemon/sql-runtime";
import type { ToastApi } from "@fukuemon/ui";
import { EditorSelection } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, onTestFinished } from "vitest";
import { page } from "vitest/browser";

import {
  fakeShellTerminal,
  fakeRuntime,
  fakeRuntimeFiles,
  fakeWorkerSqlDatabase,
} from "../features/ide/session/fake-session.adapter";
import {
  bootFailureMessage,
  SAVE_CANNOT_DETAIL,
  SUPPORTED_BROWSERS,
} from "../features/ide/session/messages.logic";
import type { NodeSession } from "../features/ide/session/session.adapter";
import type {
  ReloadNotice,
  Startup,
  WorkspaceState,
} from "../features/ide/session/session-state.logic";
import { articleLink } from "../infrastructure/article-link/article-connection";
import { NOT_TYPING, typingStore } from "../shared/layout/typing";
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

const noHorizontalOverflow = () =>
  document.documentElement.scrollWidth <= document.documentElement.clientWidth;

/** 下か左のタブの帯。 */
const tabBar = () => {
  const root = byId("mobile-tabs");
  return found(root.matches('[role="tablist"]') ? root : root.querySelector('[role="tablist"]'));
};

const found = <T,>(value: T | null | undefined): T => {
  if (value === null || value === undefined) throw new Error("要素が無い");
  return value;
};

/** 書体の読み込みによる測り直しが終わってから、測り直す。 */
const nextFrames = async () => {
  for (let frame = 0; frame < 4; frame += 1) {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }
};

const openNode = async (width: number, height: number, session = noisyNodeSession()) => {
  await page.viewport(width, height);
  await renderNode({ session });
  await screen.findByTestId("playground-code-toast");
};

const countButton = () => byId("notice-count");

/** 幅 48rem 未満は状態の行が無く、件数のボタンが浮かぶ。 */
const isNarrow = (width: number) => width < 768;

const statusBar = () => screen.queryByTestId("playground-code-status-bar");

/** Toast と浮かべた件数のボタンが、ページ送りの行の上に並ぶ位置に決まるまで待つ。 */
const expectAbovePager = (toast: Element, pager: Element) =>
  waitFor(() => {
    const footer = found(pager.parentElement);
    expect({
      pagerOverlap: overlap(toast, pager),
      footerOverlap: overlap(toast, footer),
      buttonOverlap: overlap(toast, countButton()),
      buttonOnFooter: overlap(countButton(), footer),
      gapAboveButton: Math.round(rect(countButton()).top - rect(toast).bottom),
      inViewport: rect(toast).top >= 0 && rect(toast).bottom <= window.innerHeight,
    }).toStrictEqual({
      pagerOverlap: 0,
      footerOverlap: 0,
      buttonOverlap: 0,
      buttonOnFooter: 0,
      gapAboveButton: 10,
      inViewport: true,
    });
  });

const panel = () => byId("notice-panel");

const openPanel = () => {
  fireEvent.click(countButton());
  return panel();
};

/** 面が画面の中に切れずに出て、横にはみ出さないか。 */
const panelFits = () => {
  const { left, right, top, bottom } = rect(panel());
  return (
    left >= 0 &&
    right <= window.innerWidth &&
    top >= 0 &&
    bottom <= window.innerHeight &&
    noHorizontalOverflow()
  );
};

describe("実行環境を動かせないブラウザで開いたとき", () => {
  const unsupportedSession = (state: Partial<NodeSession> = {}) =>
    nodeSession({
      runtime: createStore(
        Promise.resolve({ kind: "unavailable" as const, reason: "unsupported-engine" as const }),
      ),
      workspace: createStore<WorkspaceState>({
        log: createStore([]),
        terminal: fakeShellTerminal(),
        reason: "unsupported-engine",
      }),
      bootFailed: createStore(true),
      ...state,
    });
  const toasts = () => document.querySelectorAll<HTMLElement>("[data-toast-tone]");

  it.each([
    ["単独のページ", 320, false],
    ["記事の枠", 320, true],
    ["単独のページ", 375, false],
  ])(
    "%sの幅 %d では理由の Toast が収まり、閉じた後も件数のボタンから読める（埋め込み: %s）",
    async (_, width, embedded) => {
      await page.viewport(width, 700);
      await renderNode({ session: unsupportedSession(), embedded });
      await waitFor(() => expect(toasts()).toHaveLength(1));
      const toast = found(toasts()[0]);
      expect(toast.textContent).toContain(SUPPORTED_BROWSERS);
      expect(rect(toast).left).toBeGreaterThanOrEqual(0);
      expect(rect(toast).right).toBeLessThanOrEqual(width);
      expect(toast.scrollWidth).toBeLessThanOrEqual(toast.clientWidth);
      fireEvent.click(within(toast).getByRole("button"));
      await waitFor(() => expect(toasts()).toHaveLength(0));
      expect(countButton().textContent).toContain("このブラウザでは実行できません");
      expect(countButton().scrollWidth).toBeLessThanOrEqual(countButton().clientWidth);
      expect(openPanel().textContent).toContain(SUPPORTED_BROWSERS);
      expect(rect(panel()).left).toBeGreaterThanOrEqual(0);
      expect(rect(panel()).right).toBeLessThanOrEqual(width);
    },
  );

  it("PC の幅では Toast を出さず、状態の行に短い名前を出す", async () => {
    await page.viewport(1280, 800);
    await renderNode({ session: unsupportedSession() });
    await screen.findByTestId("playground-code-notice-count");
    expect(statusBar()?.textContent).toContain("このブラウザでは実行できません");
    expect(toasts()).toHaveLength(0);
  });

  const openArticleFrame = async (width: number, controlsPanes: boolean) => {
    await page.viewport(width, 700);
    onTestFinished(() => articleLink.connection.set(undefined));
    await renderNode({ session: unsupportedSession(), embedded: true, projectId: "intro/node" });
    await act(async () => {
      articleLink.receive({ type: "connect", version: 1, controlsPanes });
    });
  };

  it("PC の記事の枠（上下の配置）では Toast を出さず、下の「プレビュー」に理由を出す", async () => {
    await openArticleFrame(666, false);
    await screen.findByTestId("playground-code-notice-count");

    expect(countButton().textContent).toContain("このブラウザでは実行できません");
    expect(toasts()).toHaveLength(0);
    const tabs = screen.getByTestId("playground-code-panel-tabs");
    expect(
      within(tabs).getByRole("tab", { name: "プレビュー" }).getAttribute("aria-selected"),
    ).toBe("true");
    await waitFor(() =>
      expect(tabs.textContent).toContain(bootFailureMessage("unsupported-engine")),
    );
  });

  it("スマホの記事の枠では、接続の後に Toast を 1 件出す", async () => {
    await openArticleFrame(375, true);

    await waitFor(() => expect(toasts()).toHaveLength(1));
    expect(found(toasts()[0]).textContent).toContain(SUPPORTED_BROWSERS);
  });

  it("保存もできないときは、失敗を 2 件数え、面で両方を読める", async () => {
    await page.viewport(320, 700);
    await renderNode({ session: unsupportedSession({ canSave: false }), embedded: true });
    await waitFor(() => expect(countButton().textContent).toBe("失敗 2"));
    const text = openPanel().textContent;
    expect(text).toContain(SAVE_CANNOT_DETAIL);
    expect(text).toContain(SUPPORTED_BROWSERS);
  });
});

describe("観点 1: 続く通知は状態の行の件数にする", () => {
  it.each([
    [1280, 800],
    [390, 844],
    [320, 700],
    [844, 360],
  ])(
    "%d×%d で、上の帯に通知を出さず、状態の行の件数のボタンから 5 件を全て読める",
    async (w, h) => {
      await page.viewport(w, h);
      await renderNode({
        session: noisyNodeSession({
          reloadNotice: createStore<ReloadNotice | undefined>(undefined),
        }),
      });
      await screen.findByTestId("playground-code-notice-count");
      const header = found(document.querySelector("header"));
      expect(header.contains(countButton())).toBe(false);
      expect(statusBar()?.contains(countButton()) ?? false).toBe(!isNarrow(w));
      expect(countButton().textContent).toBe("失敗 2 注意 2 お知らせ 1");
      expect(noHorizontalOverflow()).toBe(true);
      expect(rect(countButton()).bottom).toBeLessThanOrEqual(window.innerHeight);
      const text = openPanel().textContent ?? "";
      for (const title of [
        "npm install が失敗しました",
        "起動コマンドを実行できませんでした",
        "作業ディレクトリを読み込めませんでした",
        "インストールしたパッケージはタブを閉じると消えます",
        "記事のコードが新しくなりました",
      ]) {
        expect(text).toContain(title);
      }
      expect(panelFits()).toBe(true);
    },
  );

  it("面を開いている間は Toast を隠す", async () => {
    await page.viewport(390, 844);
    await renderNode({ session: noisyNodeSession() });
    await screen.findByTestId("playground-code-toast");
    openPanel();
    const toast = screen.queryByTestId("playground-code-toast");
    expect(toast === null || !visible(toast)).toBe(true);
  });

  it.each([
    [320, 700, false],
    [390, 844, false],
    [640, 560, true],
    [768, 900, false],
    [844, 499, false],
    [1280, 800, false],
  ])("%d×%d（埋め込み %s）で、通知が増えてもペインと状態の行は動かない", async (w, h, embedded) => {
    const versionChanged = createStore(false);
    await page.viewport(w, h);
    await renderNode({
      session: nodeSession({ versionChanged }),
      embedded,
    });
    await screen.findAllByRole("tab");
    const positions = () => [
      rect(found(screen.getAllByRole("tabpanel")[0])).top,
      isNarrow(w) ? rect(tabBar()).top : rect(byId("status-bar")).top,
    ];
    const before = positions();
    act(() => versionChanged.set(true));
    expect(countButton()).toBeTruthy();
    expect(positions()).toStrictEqual(before);
  });

  it("配置を替えても件数は残る", async () => {
    await page.viewport(1280, 800);
    await renderNode({
      session: nodeSession({ versionChanged: createStore(true) }),
    });
    await screen.findByTestId("playground-code-notice-count");
    await act(async () => page.viewport(390, 844));
    await screen.findByTestId("playground-code-mobile-tabs");
    expect(countButton().textContent).toContain("記事のコードが更新されました");
  });
});

describe("状態の行の位置", () => {
  it.each([
    [320, 700],
    [390, 844],
  ])(
    "Node の %d×%d は状態の行を置かず、下のタブの並びの 12px 上の右端にボタンを浮かべる",
    async (w, h) => {
      await page.viewport(w, h);
      await renderNode({ session: noisyNodeSession() });
      await screen.findByTestId("playground-code-notice-count");
      const button = rect(countButton());
      expect({
        row: statusBar() !== null,
        above: Math.round(rect(tabBar()).top - button.bottom),
        right: Math.round(window.innerWidth - button.right),
      }).toStrictEqual({ row: false, above: 12, right: 12 });
    },
  );

  it("読み込みを待つ間は、「読み込み中」を見えない大きさに切り取り、「保存」の説明にする", async () => {
    await page.viewport(390, 844);
    await renderNode({
      session: nodeSession({
        startup: createStore<Startup>({ kind: "installing", autoStart: false }),
      }),
      embedded: true,
    });
    const save = await screen.findByTestId("playground-code-save");
    const description = found(document.getElementById(save.getAttribute("aria-describedby") ?? ""));
    const { width, height } = rect(description);
    const { overflow, clipPath } = getComputedStyle(description);

    expect({
      text: description.textContent,
      box: { width, height, overflow, clipPath },
    }).toStrictEqual({
      text: "読み込み中",
      box: { width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)" },
    });
  });

  it("状態の行が無い配置では、面を閉じると浮かぶボタンにフォーカスを戻す", async () => {
    await page.viewport(390, 844);
    await renderNode({ session: noisyNodeSession() });
    await screen.findByTestId("playground-code-notice-count");
    openPanel();
    fireEvent.click(byId("notice-panel-close"));
    await waitFor(() => expect(document.activeElement).toBe(countButton()));
  });

  it.each([
    [1280, 800, false, 12],
    [844, 360, false, 0],
  ])("Node の %d×%d（埋め込み %s）で、画面の下端から %dpx に置く", async (w, h, embedded, gap) => {
    await page.viewport(w, h);
    await renderNode({ session: nodeSession(), embedded });
    await screen.findAllByRole("tab");
    // constraint: PC の配置の単独のページは、ペインを 12px の余白の枠で囲むので、下端にも余白が付く
    expect(Math.round(window.innerHeight - rect(byId("status-bar")).bottom)).toBe(gap);
  });

  it.each([
    [1280, 800, false],
    [390, 844, false],
    [320, 640, true],
    [844, 360, false],
  ])("SQL の %d×%d（埋め込み %s）で、画面の中に置き、横にはみ出さない", async (w, h, embedded) => {
    await page.viewport(w, h);
    await renderSql({ session: noisySqlSession(), embedded });
    await screen.findByTestId("playground-code-notice-count");
    expect(statusBar() !== null).toBe(!isNarrow(w));
    const bar = rect(isNarrow(w) ? countButton() : byId("status-bar"));
    expect({
      top: bar.top >= 0,
      bottom: Math.round(bar.bottom) <= window.innerHeight,
      noOverflow: noHorizontalOverflow(),
    }).toStrictEqual({ top: true, bottom: true, noOverflow: true });
    openPanel();
    expect(panelFits()).toBe(true);
  });
});

describe("SQL の広い配置の状態の行", () => {
  it.each([
    [false, 12],
    [true, 0],
  ])(
    "埋め込み %s で、中身が画面より低くても下端から %dpx に置き、ページを送れるようにしない",
    async (embedded, gap) => {
      await page.viewport(1280, 800);
      await renderSql({
        session: noisySqlSession({ shown: createStore(undefined) }),
        embedded,
      });
      await screen.findByTestId("playground-code-notice-count");
      const root = found(document.scrollingElement);
      expect({
        gap: Math.round(window.innerHeight - rect(byId("status-bar")).bottom),
        pageBottom: Math.round(rect(screen.getByRole("main")).bottom),
        // constraint: ToastProvider が main の後に置く 1px の LiveRegion（絶対配置）の分だけ、ページが長くなる
        notScrollable: root.scrollHeight - window.innerHeight <= 1,
      }).toStrictEqual({ gap, pageBottom: window.innerHeight - gap, notScrollable: true });
    },
  );
});

describe("マウスの画面の状態の行", () => {
  it.each([
    [1280, 800, false],
    [844, 360, false],
  ])("Node の %d×%d（埋め込み %s）で、高さは 26px のまま", async (w, h, embedded) => {
    await page.viewport(w, h);
    await renderNode({ session: noisyNodeSession(), embedded });
    await screen.findByTestId("playground-code-notice-count");
    expect(matchMedia("(pointer: fine)").matches).toBe(true);
    expect(Math.round(rect(byId("status-bar")).height)).toBe(26);
  });
});

describe("SQL の結果の見出しの帯", () => {
  it("DB が停止すると結果の本文を知らせに替え、見出しの帯の高さは変わらない", async () => {
    await page.viewport(320, 640);
    const status = createStore<DatabaseStatus>({ kind: "ready" });
    await renderSql({ session: noisySqlSession({ status }), embedded: true });
    fireEvent.click(screen.getByRole("tab", { name: "結果" }));
    const header = found(document.querySelector("[data-sql-result-header]"));
    expect(header.textContent).toContain("先頭の 2 行を表示（全 5,000 行）");
    const height = rect(header).height;
    act(() => status.set({ kind: "stopped", reason: "Web Worker が異常終了しました" }));
    expect(byId("sql-result").textContent).toContain("DB が停止しました");
    expect(rect(header).height).toBe(height);
    expect(noHorizontalOverflow()).toBe(true);
  });
});

describe("SQL の長い表と見出しの帯", () => {
  const resultWith = (rows: string[][]) =>
    createStore({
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
            totalRows: rows.length,
          },
        ],
      },
    });
  const openResult = async (session: Parameters<typeof renderSql>[0]["session"]) => {
    await page.viewport(320, 640);
    await renderSql({ session, embedded: true });
    fireEvent.click(screen.getByRole("tab", { name: "結果" }));
    return found(document.querySelector("[data-sql-result-header]"));
  };

  it("320px の埋め込みで表を下まで送っても、見出しはスクロールの外に残り、「次のページ」を押せる", async () => {
    const rows = Array.from({ length: 120 }, (_, index) => [
      String(index + 1),
      `row-value-with-long-text-${index + 1}`,
    ]);
    await openResult(
      noisySqlSession({
        status: createStore({ kind: "ready" } as const),
        shown: resultWith(rows),
      }),
    );
    const scroller = found(byId("sql-result").parentElement);
    expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight);
    scroller.scrollTop = scroller.scrollHeight;
    await nextFrames();

    const heading = found(document.querySelector("[data-sql-result-summary]"));
    const nextButton = screen.getByRole("button", { name: "次のページ" });
    const { left, top, width, height } = rect(nextButton);
    const hit = document.elementFromPoint(left + width / 2, top + height / 2);
    expect({
      headingVisible: rect(heading).top >= 0 && rect(heading).bottom <= rect(scroller).top + 1,
      nextButtonClickable: hit !== null && nextButton.contains(hit),
      noOverflow: noHorizontalOverflow(),
    }).toStrictEqual({ headingVisible: true, nextButtonClickable: true, noOverflow: true });
  });

  it("エラー、未実行、行を省略しない結果で、見出しの帯の高さは変わらない", async () => {
    const heights: number[] = [];
    for (const shown of [
      createStore({
        id: 1,
        response: { ms: 3, error: { message: 'relation "users" does not exist', code: "42P01" } },
      }),
      createStore(undefined),
      resultWith([["1", "a"]]),
    ]) {
      const header = await openResult(
        noisySqlSession({ status: createStore({ kind: "ready" } as const), shown }),
      );
      heights.push(Math.round(rect(header).height));
      cleanup();
    }
    expect(heights).toStrictEqual([40, 40, 40]);
  });
});

describe("記事の枠で起動に失敗したとき", () => {
  const failedBootSession = (state: Partial<NodeSession>) =>
    nodeSession({
      runtime: createStore(
        Promise.resolve({ kind: "unavailable" as const, reason: "failed" as const }),
      ),
      workspace: createStore<WorkspaceState>({
        log: createStore([]),
        terminal: fakeShellTerminal(),
        reason: "failed",
      }),
      startup: createStore<Startup>({ kind: "installing", autoStart: false }),
      bootFailed: createStore(true),
      versionChanged: createStore(true),
      restartWarning: createStore("read-failed" as const),
      commandFailed: createStore(true),
      bootNotice: createStore("not-persisted" as const),
      ...state,
    });

  it.each([
    [320, 700],
    [375, 812],
  ])("%d×%d で、状態の行の件数と面が画面に収まる", async (width, height) => {
    await page.viewport(width, height);
    await renderNode({ session: failedBootSession({}), embedded: true });
    await screen.findByTestId("playground-code-notice-count");
    const { left, right, top, bottom } = rect(openPanel());
    expect(left >= 0 && right <= width && top >= 0 && bottom <= height).toBe(true);
    const name = screen.getByText("todo-app");
    expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
  });

  it("保存できないブラウザで開いた記事の枠は、面に保存の知らせを出す", async () => {
    await page.viewport(320, 700);
    await renderNode({
      session: failedBootSession({ canSave: false }),
      embedded: true,
    });
    await screen.findByTestId("playground-code-notice-count");
    expect(openPanel().textContent).toContain(SAVE_CANNOT_DETAIL);
  });

  it("単独のページは、面にもメニューにも保存の知らせを出さない", async () => {
    await page.viewport(320, 700);
    await renderNode({ session: failedBootSession({ canSave: false }) });
    await screen.findByTestId("playground-code-notice-count");
    const panelText = openPanel().textContent ?? "";
    fireEvent.click(byId("notice-panel-close"));
    fireEvent.click(byId("menu"));
    const menuText = (await screen.findByRole("menu")).textContent ?? "";
    expect({
      panel: panelText.includes(SAVE_CANNOT_DETAIL),
      menu: /保存できません|保存していません/u.test(menuText),
    }).toStrictEqual({ panel: false, menu: false });
  });
});

describe("Node のヘッダは通知が出ても高さが変わらない", () => {
  it.each([
    [320, 700, false, 48],
    [390, 844, false, 48],
    [640, 560, true, 48],
    [768, 900, false, 54],
    [844, 499, false, 56],
    [1280, 800, false, 54],
  ])(
    "%d×%d（埋め込み %s）で、続く通知と Toast が出てもヘッダは %dpx で折り返さない",
    async (w, h, embedded, expectedHeight) => {
      await page.viewport(w, h);
      await renderNode({
        session: noisyNodeSession({ hasSaved: createStore(true), saveFailed: createStore(true) }),
        embedded,
      });
      await screen.findByTestId("playground-code-toast");
      const header = found(document.querySelector("header"));
      expect({
        height: Math.round(rect(header).height),
        overflow: !noHorizontalOverflow(),
      }).toStrictEqual({ height: expectedHeight, overflow: false });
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
              log: createStore([]),
              terminal: fakeShellTerminal({
                output: { read: () => terminalOutput(lines), subscribe: () => () => {} },
              }),
            }),
          ),
        }),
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
                log: createStore([]),
                terminal: fakeShellTerminal({
                  output: { read: () => terminalOutput(lines), subscribe: () => () => {} },
                }),
              }),
            ),
          }),
          embedded,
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
            log: createStore([]),
            terminal: fakeShellTerminal({
              output: { read: () => terminalOutput(8), subscribe: () => () => {} },
            }),
          }),
        ),
      }),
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
            log: createStore([]),
            terminal: fakeShellTerminal({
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
            log: createStore([]),
            terminal: fakeShellTerminal({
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
            log: createStore([]),
            terminal: fakeShellTerminal({
              output: { read: () => terminalOutput(8), subscribe: () => () => {} },
            }),
          }),
        ),
      }),
      embedded: true,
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
        status: createStore({ kind: "ready" } as const),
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

    fireEvent.click(await screen.findByTestId("playground-code-reset"));
    fireEvent.click(byId("reset-dialog-submit"));
    const toast = await screen.findByTestId("playground-code-toast");

    await expectAbovePager(toast, pager);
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
        status: createStore({ kind: "ready" } as const),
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

    // constraint: 出した直後は測り直しが予約されたままで、この時点で送ると scroll を見なくても通る。置き終えてから送る
    await waitFor(() => {
      expect({
        pagerBelowView: rect(pager).top >= rect(scroller).bottom,
        gapAboveButton: Math.round(rect(countButton()).top - rect(toast).bottom),
      }).toStrictEqual({ pagerBelowView: true, gapAboveButton: 10 });
    });
    const before = { toast: rect(toast).top, button: rect(countButton()).top };

    scroller.scrollTop = scroller.scrollHeight;

    await expectAbovePager(toast, pager);
    expect({
      toastRose: rect(toast).top < before.toast,
      buttonRose: rect(countButton()).top < before.button,
    }).toStrictEqual({ toastRose: true, buttonRose: true });

    // constraint: Toast がある間は、Toast の置き直しが書く style でボタンも測り直す。ボタンの scroll の監視は、Toast を閉じて確かめる
    fireEvent.click(byId("toast-close"));
    await waitFor(() => expect(screen.queryByTestId("playground-code-toast")).toBeNull());
    await nextFrames();
    const raised = rect(countButton()).top;
    scroller.scrollTop = 0;
    await waitFor(() => expect(rect(countButton()).top).toBeGreaterThan(raised));
  });
});

describe("SQL の広い配置の「結果、ER 図」のタブと Toast", () => {
  it.each(["初期化の失敗", "保存の失敗"])(
    "768×500 で下の領域を最小にしても、%sの Toast はタブの列に重ならない",
    async (failure) => {
      await page.viewport(768, 500);
      await renderSql({
        session: noisySqlSession({
          reset: () => Promise.reject(new Error("reset")),
          status: createStore({ kind: "ready" } as const),
        }),
        embedded: false,
      });
      const separator = screen.getByRole("separator", { name: "エディタと結果の高さ" });
      act(() => separator.focus());
      fireEvent.keyDown(separator, { key: "End" });
      // constraint: 保存の失敗の Toast は開いた時点で出ている。初期化の失敗の Toast は背が高く、実行の行を避けるだけでタブの列より上に出る
      if (failure === "初期化の失敗") {
        fireEvent.click(await screen.findByTestId("playground-code-menu"));
        fireEvent.click(byId("menu-reset"));
        fireEvent.click(byId("reset-dialog-submit"));
      }
      const toast = await screen.findByTestId("playground-code-toast");
      await nextFrames();
      expect(toast.textContent).toContain(
        failure === "初期化の失敗" ? "初期の状態に戻せませんでした" : "保存できませんでした",
      );
      expect(overlap(toast, screen.getByRole("tablist", { name: "結果、ER 図" }))).toBe(0);
    },
  );
});

describe("入力中の Toast とカーソルの行", () => {
  it("カーソルが複数あるときは、主のカーソルの行に重ならない", async () => {
    onTestFinished(() => act(() => typingStore.set(NOT_TYPING)));
    await page.viewport(390, 664);
    let toastApi: ToastApi | undefined;
    const files = fakeRuntimeFiles({
      tree: createStore([{ path: "index.js", kind: "file" as const }]),
      read: async () => "const row = 0;\n".repeat(100),
    });
    await renderNode({
      session: nodeSession({
        runtime: createStore(
          Promise.resolve({
            kind: "running" as const,
            runtime: fakeRuntime({ files }),
            log: createStore([]),
            terminal: fakeShellTerminal({
              output: { read: () => "$ ", subscribe: () => () => {} },
            }),
          }),
        ),
      }),
      onToast: (value) => {
        toastApi = value;
      },
    });
    const content = await waitFor(() => found(document.querySelector<HTMLElement>(".cm-content")));
    const view = found(EditorView.findFromDOM(content));
    act(() => typingStore.set({ typing: true, hideFileTabs: false }));
    await nextFrames();
    act(() => {
      view.focus();
      const main = view.state.doc.length;
      view.dispatch({
        selection: EditorSelection.create(
          [EditorSelection.cursor(0), EditorSelection.cursor(main)],
          1,
        ),
        scrollIntoView: true,
      });
    });
    await nextFrames();
    act(() => {
      found(toastApi).show({ tone: "success", title: "保存", urgency: "status" });
    });
    const toast = await screen.findByTestId("playground-code-toast");
    await waitFor(() => {
      const line = found(view.coordsAtPos(view.state.selection.main.head));
      const box = rect(toast);
      expect(box.bottom <= line.top || box.top >= line.bottom).toBe(true);
    });
  });
});

describe("ファイルの一覧を閉じた後のフォーカス", () => {
  const openDrawerWhileHidden = async () => {
    onTestFinished(() => act(() => typingStore.set(NOT_TYPING)));
    await page.viewport(390, 664);
    await renderNode({ session: nodeSession() });
    fireEvent.click(await screen.findByTestId("playground-code-file-picker"));
    act(() => typingStore.set({ typing: true, hideFileTabs: true }));
    fireEvent.click(screen.getByTestId("playground-code-file-drawer-close"));
    await nextFrames();
  };

  it("ファイルのボタンの帯が隠れている間は、帯が戻ってから移す", async () => {
    await openDrawerWhileHidden();
    expect(document.activeElement).toBe(document.body);
    act(() => typingStore.set(NOT_TYPING));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByTestId("playground-code-file-picker")),
    );
  });

  it("帯が戻る前にほかの要素へフォーカスを移したら、移さない", async () => {
    await openDrawerWhileHidden();
    const other = document.body.appendChild(document.createElement("button"));
    act(() => other.focus());
    other.remove();
    act(() => typingStore.set(NOT_TYPING));
    await nextFrames();
    expect(document.activeElement).toBe(document.body);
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
    });
    const [tab] = await screen.findAllByRole("tab", { name: w < 768 ? "エディタ" : "ログ" });
    if (!tab) throw new Error("タブが無い");
    const before = rect(tab).top;
    act(() => shown.set(true));
    await screen.findByTestId("playground-code-toast");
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
    });
    await screen.findAllByRole("tab", { name: "ログ" });
    const alerts = record("alert");
    act(() => commandFailed.set(true));
    await waitFor(() => expect(alerts.length).toBe(1));
    expect(alerts[0]).toContain("起動コマンドを実行できませんでした");
    const statuses = record("status");
    act(() => reloadNotice.set("restored"));
    await waitFor(() => expect(statuses.length).toBe(1));
    expect(statuses[0]).toContain("メモリ不足で再読み込みしました");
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

  it("ドロワーの中に失敗の題と理由を出し、長い一覧を送っても見え、閉じて開いても残り、次の操作で消える", async () => {
    await page.viewport(390, 844);
    let attempts = 0;
    const files = fakeRuntimeFiles({
      tree: createStore(
        Array.from({ length: 60 }, (_, index) => ({
          path: `file-${index}.js`,
          kind: "file" as const,
        })),
      ),
      write: () => {
        attempts += 1;
        return attempts === 1
          ? Promise.reject(new Error("書けない理由"))
          : new Promise<void>(() => {});
      },
    });
    await renderNode({
      session: nodeSession({
        runtime: createStore(
          Promise.resolve({
            kind: "running" as const,
            runtime: fakeRuntime({ files }),
            log: createStore([]),
            terminal: fakeShellTerminal(),
          }),
        ),
      }),
    });
    fireEvent.click(await screen.findByTestId("playground-code-file-picker"));
    const drawer = byId("file-drawer");
    await triggerCreateFile("a.txt");
    const reason = await waitFor(() => within(drawer).getByText("書けない理由"));
    for (const element of drawer.querySelectorAll("*")) element.scrollTop = element.scrollHeight;
    await nextFrames();
    const box = rect(reason);
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    expect({
      title: within(drawer).getByText("ファイルを操作できませんでした").checkVisibility(),
      onTop: reason.contains(hit),
      role: reason.closest("[role=alert], [role=status]"),
      alerts: nonEmptyAlertCount(),
    }).toStrictEqual({ title: true, onTop: true, role: null, alerts: 1 });
    fireEvent.click(byId("file-drawer-close"));
    fireEvent.click(byId("file-picker"));
    expect(within(drawer).getByText("書けない理由").checkVisibility()).toBe(true);
    await triggerCreateFile("b.txt");
    await waitFor(() => expect(within(drawer).queryByText("書けない理由")).toBeNull());
  });

  it("広い配置の左の一覧には、失敗の文を出さない", async () => {
    await page.viewport(1280, 800);
    const files = fakeRuntimeFiles({ write: () => Promise.reject(new Error("書けない理由")) });
    await renderNode({
      session: nodeSession({
        runtime: createStore(
          Promise.resolve({
            kind: "running" as const,
            runtime: fakeRuntime({ files }),
            log: createStore([]),
            terminal: fakeShellTerminal(),
          }),
        ),
      }),
    });
    await triggerCreateFile("a.txt");
    await waitFor(() => expect(countButton().textContent).toContain("ファイルを操作できません"));
    expect(byId("files").textContent).not.toContain("書けない理由");
  });

  it("ドロワーを開いたまま同じ文のファイル操作失敗が続くと、ドロワー内の LiveRegion が 2 回目も入れ替わり、他は空である", async () => {
    await page.viewport(390, 844);
    const writeFail = fakeRuntimeFiles({ write: () => Promise.reject(new Error("同じエラー")) });
    await renderNode({
      session: nodeSession({
        runtime: createStore(
          Promise.resolve({
            kind: "running" as const,
            runtime: fakeRuntime({ files: writeFail }),
            log: createStore([]),
            terminal: fakeShellTerminal(),
          }),
        ),
      }),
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
      "失敗: ファイルを操作できませんでした 同じエラー",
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
            log: createStore([]),
            terminal: fakeShellTerminal(),
          }),
        ),
      }),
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
            log: createStore([]),
            terminal: fakeShellTerminal(),
          }),
        ),
      }),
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
            log: createStore([]),
            terminal: fakeShellTerminal(),
          }),
        ),
      }),
    });
    const wideAlerts = record("alert");
    await triggerCreateFile("d.txt");
    await waitFor(() => expect(wideAlerts.length).toBe(1));
    expect([wideAlerts[0], nonEmptyAlertCount()]).toStrictEqual([
      "失敗: ファイルを操作できませんでした 同じエラー",
      1,
    ]);
  });
});

describe("通知はペインを切り替えても残る", () => {
  it("Node の SQL のペインの「トランザクション中」は、タブを替えても残り、隠したまま初期の状態に戻すと消える", async () => {
    await page.viewport(1280, 800);
    const sqlResets = createStore(0);
    await renderNode({
      session: nodeSession({
        sqlResets,
        sqlQuery: createStore("begin;"),
        database: fakeWorkerSqlDatabase({
          run: async () => ({ results: [], ms: 1, inTransaction: true }),
        }),
      }),
      sql: true,
    });
    fireEvent.click(await screen.findByRole("tab", { name: "SQL" }));
    fireEvent.click(await screen.findByTestId("playground-code-sql-run"));
    await waitFor(() => expect(countButton().textContent).toContain("トランザクション中"));
    expect(openPanel().textContent).toContain(
      "確定するまで、Node のコードからの DB 接続は待機します。",
    );
    fireEvent.click(byId("notice-panel-close"));
    fireEvent.click(found(screen.getAllByRole("tab", { name: "ログ" })[0]));
    expect(countButton().textContent).toContain("トランザクション中");
    act(() => sqlResets.set(1));
    await waitFor(() => expect(screen.queryByTestId("playground-code-notice-count")).toBeNull());
  });

  it("ファイル操作の失敗は状態の行に残り、次の操作で消える", async () => {
    await page.viewport(1280, 800);
    let fail = true;
    const files = fakeRuntimeFiles({
      write: async () => {
        if (fail) throw new Error("書き込めません");
      },
    });
    await renderNode({
      session: nodeSession({
        runtime: createStore(
          Promise.resolve({
            kind: "running" as const,
            runtime: fakeRuntime({ files }),
            log: createStore([]),
            terminal: fakeShellTerminal(),
          }),
        ),
      }),
    });
    const create = async (name: string) => {
      fireEvent.click(await screen.findByRole("button", { name: "新しいファイル" }));
      const input = screen.getByRole("textbox", { name: /ファイル/ });
      fireEvent.change(input, { target: { value: name } });
      fireEvent.keyDown(input, { key: "Enter" });
    };
    await create("a.txt");
    await waitFor(() =>
      expect(countButton().textContent).toContain("ファイルを操作できませんでした"),
    );
    expect(byId("toast").textContent).toContain("書き込めません");
    fail = false;
    await create("b.txt");
    await waitFor(() => expect(screen.queryByTestId("playground-code-notice-count")).toBeNull());
  });
});

describe("プレビューの案内の位置", () => {
  const center = (element: Element) => {
    const { left, right, top, bottom } = rect(element);
    return { x: (left + right) / 2, y: (top + bottom) / 2 };
  };

  it.each([
    ["起動の失敗", "プレビューを開けません"],
    ["サーバーの待ち受けを待つ状態", "開発サーバーを起動しています。"],
  ])("%sは、ペインの中央に置く", async (kind, text) => {
    await page.viewport(1280, 800);
    const session =
      kind === "起動の失敗"
        ? nodeSession({
            runtime: createStore(
              Promise.resolve({ kind: "unavailable" as const, reason: "unsupported-engine" }),
            ),
          })
        : nodeSession();
    await renderNode({ session });
    const section = found(screen.getByRole("heading", { name: "プレビュー" }).closest("section"));
    await waitFor(() => expect(section.textContent).toContain(text));
    await document.fonts.ready;
    await nextFrames();

    const body = found(section.lastElementChild);
    const content = found(body.firstElementChild?.firstElementChild);
    // constraint: 起動の段階は題と段階の 2 つを並べるので、中の要素を囲む矩形の中央を見る
    const booting = screen.queryByTestId("playground-code-booting");
    const parts = [...(booting?.children ?? [content])].map((element) => rect(element));
    const middle = {
      x: (Math.min(...parts.map((p) => p.left)) + Math.max(...parts.map((p) => p.right))) / 2,
      y: (Math.min(...parts.map((p) => p.top)) + Math.max(...parts.map((p) => p.bottom))) / 2,
    };
    expect(Math.abs(middle.x - center(body).x)).toBeLessThanOrEqual(2);
    expect(Math.abs(middle.y - center(body).y)).toBeLessThanOrEqual(2);
  });
});

describe("幅 320px の下の帯", () => {
  it("DB を使う教材の 5 項目が、横に送らず帯の中に収まる", async () => {
    await page.viewport(320, 700);
    await renderNode({
      session: nodeSession({ database: fakeWorkerSqlDatabase() }),
      sql: true,
    });
    await screen.findByTestId("playground-code-mobile-tabs");
    await document.fonts.ready;
    await nextFrames();

    const list = tabBar();
    const scroller = found(list.parentElement);
    const bar = rect(byId("mobile-tabs"));
    const tabs = list.querySelectorAll('[role="tab"]');
    expect(tabs).toHaveLength(5);
    expect(scroller.scrollWidth).toBeLessThanOrEqual(scroller.clientWidth);
    for (const tab of tabs) {
      const { left, right } = rect(tab);
      expect(left).toBeGreaterThanOrEqual(bar.left);
      expect(right).toBeLessThanOrEqual(bar.right);
    }
  });
});
