import type { DatabaseStatus } from "@fukuemon/sql-runtime";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { fakeRuntime, fakeShellTerminal } from "../features/ide/session/fake-session.adapter";
import type { WorkspaceState } from "../features/ide/session/session-state.logic";
import { NOT_TYPING, typingStore } from "../shared/layout/typing";
import { createStore } from "../shared/store/store";
import {
  nodeSession,
  noisyNodeSession,
  noisySqlSession,
  renderNode,
  renderSql,
} from "./notices-harness";

afterEach(cleanup);

const byId = (id: string) => screen.getByTestId(`playground-code-${id}`);

const overlap = (a: Element, b: Element) => {
  const [first, second] = [a.getBoundingClientRect(), b.getBoundingClientRect()];
  const width = Math.min(first.right, second.right) - Math.max(first.left, second.left);
  const height = Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top);
  return Math.max(0, width) * Math.max(0, height);
};

const covered = (buttons: Element[]) =>
  buttons.filter((button) => !hitsItself(button)).map((b) => b.textContent);

/** 件数のボタンを中心に、上下と左右へ 1px ずつ調べて、ボタンに当たる点が続く長さを返す。 */
const hitSize = (button: Element) => {
  const { left, top, width, height } = button.getBoundingClientRect();
  const [x, y] = [left + width / 2, top + height / 2];
  const reach = (dx: number, dy: number) => {
    let step = 0;
    while (
      step < 100 &&
      button.contains(document.elementFromPoint(x + dx * (step + 1), y + dy * (step + 1)))
    ) {
      step += 1;
    }
    return step;
  };
  return { width: reach(-1, 0) + reach(1, 0) + 1, height: reach(0, -1) + reach(0, 1) + 1 };
};

const statusBarHeight = () => Math.round(byId("status-bar").getBoundingClientRect().height);

const targetSize = () => {
  const button = byId("notice-count");
  const size = hitSize(button);
  return {
    visualHeight: Math.round(button.getBoundingClientRect().height),
    wide: size.width >= 44,
    tall: size.height >= 44,
  };
};

const FULL_TARGET = { visualHeight: 24, wide: true, tall: true };

const statusBar = () => screen.queryByTestId("playground-code-status-bar");

/** 件数のボタンが、縦も横も 44px 以上を押せるか。 */
const expectTarget = () => {
  expect(targetSize()).toStrictEqual(FULL_TARGET);
};

/** Toast の下端から、すぐ下の要素の上端までの空き。 */
const toastGapAbove = (below: Element) =>
  Math.round(below.getBoundingClientRect().top - byId("toast").getBoundingClientRect().bottom);

/** 下の操作の行、浮かべた件数のボタン、Toast の並び。Toast はボタンの上に出るので、間隔はボタンの上端から測る。 */
const stackAbove = (row: Element) => {
  const button = byId("notice-count");
  return {
    gap: toastGapAbove(button),
    toastRow: overlap(byId("toast"), row),
    toastButton: overlap(byId("toast"), button),
    buttonRow: overlap(button, row),
  };
};

const STACKED = { gap: 10, toastRow: 0, toastButton: 0, buttonRow: 0 };

/** 件数のボタンの押せる領域が、行のすぐ上の要素に重ならないか。 */
const expectAboveClear = () => {
  const button = byId("notice-count");
  const bar = byId("status-bar").getBoundingClientRect();
  const { left, width } = button.getBoundingClientRect();
  expect(button.contains(document.elementFromPoint(left + width / 2, bar.top - 1))).toBe(false);
};

/** 要素の中央を押すと、その要素に当たるか。 */
const hitsItself = (element: Element) => {
  const { left, top, width, height } = element.getBoundingClientRect();
  return element.contains(document.elementFromPoint(left + width / 2, top + height / 2));
};

describe("触る端末の件数のボタン", () => {
  it.each([
    [1280, 800, false],
    [768, 900, false],
    [1280, 800, true],
    [640, 560, true],
    [320, 700, true],
    [844, 360, true],
    [844, 360, false],
  ])(
    "Node の %d×%d（埋め込み %s）は、縦も横も 44px 以上を押せて、幅 48rem 以上は行を 44px にする",
    async (w, h, embedded) => {
      await page.viewport(w, h);
      await renderNode({
        session: noisyNodeSession({ reloadNotice: createStore(undefined) }),
        embedded,
      });
      await screen.findByTestId("playground-code-notice-count");
      expect(matchMedia("(pointer: coarse)").matches).toBe(true);
      await waitFor(expectTarget);
      // constraint: 幅 48rem 未満は状態の行が無く、件数のボタンが浮かぶ
      if (w < 768) {
        expect(statusBar()).toBeNull();
        return;
      }
      expect(statusBarHeight()).toBe(44);
      expectAboveClear();
    },
  );

  it.each([
    [1280, 800, false],
    [768, 900, false],
    [640, 560, true],
    [320, 700, true],
    [844, 360, true],
    [844, 360, false],
  ])(
    "SQL の %d×%d（埋め込み %s）は、縦も横も 44px 以上を押せて、幅 48rem 以上は行を 44px にする",
    async (w, h, embedded) => {
      await page.viewport(w, h);
      await renderSql({ session: noisySqlSession(), embedded });
      await screen.findByTestId("playground-code-notice-count");
      await waitFor(expectTarget);
      // constraint: 幅 48rem 未満は状態の行が無く、件数のボタンが浮かぶ
      if (w < 768) {
        expect(statusBar()).toBeNull();
        return;
      }
      expect(statusBarHeight()).toBe(44);
      expectAboveClear();
    },
  );

  it.each([
    [390, 844],
    [320, 700],
  ])(
    "下にタブがある単独のページの %d×%d は、状態の行を置かず、ボタンが端末の補助のキーを覆わない",
    async (w, h) => {
      await page.viewport(w, h);
      await renderNode({
        session: noisyNodeSession({ reloadNotice: createStore(undefined) }),
      });
      await screen.findByTestId("playground-code-notice-count");
      expect(statusBar()).toBeNull();
      await waitFor(expectTarget);
      fireEvent.click(screen.getByRole("tab", { name: "ターミナル" }));
      const keys = await screen.findByTestId("playground-code-terminal-keys");
      await waitFor(() => {
        const buttons = [...keys.querySelectorAll("button")].filter((button) => {
          const { left, right, width } = button.getBoundingClientRect();
          return width > 0 && left >= 0 && right <= w;
        });
        expect(buttons.length).toBeGreaterThan(0);
        expect(covered(buttons)).toStrictEqual([]);
        expect(overlap(byId("notice-count"), keys)).toBe(0);
      });
    },
  );

  it.each([
    [390, 844],
    [320, 700],
  ])("下にタブがある単独の SQL の %d×%d で、ページ送りの中央を押せる", async (w, h) => {
    await page.viewport(w, h);
    const rows = Array.from({ length: 120 }, (_, index) => [String(index + 1)]);
    await renderSql({
      session: noisySqlSession({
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
                rows,
                affectedRows: 0,
                truncated: false,
                totalRows: rows.length,
              },
            ],
          },
        }),
      }),
      embedded: false,
    });
    await screen.findByTestId("playground-code-notice-count");
    fireEvent.click(screen.getByRole("tab", { name: "結果" }));
    const pager = await screen.findByTestId("playground-code-sql-pager");
    const scroller = byId("sql-result").parentElement;
    await screen.findAllByTestId("playground-code-toast");
    await waitFor(() => {
      if (!scroller) throw new Error("送る要素が無い");
      scroller.scrollTop = scroller.scrollHeight;
      const buttons = [...pager.querySelectorAll("button")];
      expect({
        atBottom: Math.abs(scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop) <= 1,
        hasButtons: buttons.length > 0,
        covered: covered(buttons),
        overlapped: buttons.filter((button) => overlap(button, byId("notice-count")) > 0).length,
        target: targetSize(),
      }).toStrictEqual({
        atBottom: true,
        hasButtons: true,
        covered: [],
        overlapped: 0,
        target: FULL_TARGET,
      });
    });
  });

  it.each([
    [390, 844],
    [320, 700],
  ])(
    "SQL の埋め込みの %d×%d で、件数のボタンは「初期の状態に戻す」と実行の行を覆わない",
    async (w, h) => {
      await page.viewport(w, h);
      await renderSql({ session: noisySqlSession(), embedded: true });
      await screen.findByTestId("playground-code-notice-count");
      const reset = await screen.findByTestId("playground-code-reset");
      const row = byId("sql-run").parentElement;
      if (!row) throw new Error("実行の行が無い");
      await waitFor(() => {
        expect({
          reset: hitsItself(reset),
          resetOverlap: overlap(byId("notice-count"), reset),
          rowOverlap: overlap(byId("notice-count"), row),
          target: targetSize(),
        }).toStrictEqual({ reset: true, resetOverlap: 0, rowOverlap: 0, target: FULL_TARGET });
      });
    },
  );

  it("広い配置の端末のペインで、件数のボタンは補助のキーに重ならない", async () => {
    await page.viewport(1280, 800);
    await renderNode({ session: noisyNodeSession() });
    fireEvent.click(await screen.findByRole("tab", { name: "ターミナル" }));
    const keys = await screen.findByTestId("playground-code-terminal-keys");
    const button = byId("notice-count");
    const { left, width } = button.getBoundingClientRect();
    const x = left + width / 2;
    const { bottom } = keys.getBoundingClientRect();
    expect({
      buttonOnKeys: button.contains(document.elementFromPoint(x, bottom - 1)),
      barBelowKeys: byId("status-bar").getBoundingClientRect().top >= bottom,
    }).toStrictEqual({ buttonOnKeys: false, barBelowKeys: true });
  });

  it("SQL の埋め込みで、Toast は件数のボタンに重ならない", async () => {
    await page.viewport(640, 560);
    await renderSql({
      session: noisySqlSession({ reset: () => Promise.reject(new Error("reset")) }),
      embedded: true,
    });
    fireEvent.click(await screen.findByTestId("playground-code-reset"));
    fireEvent.click(byId("reset-dialog-submit"));
    await screen.findByTestId("playground-code-toast");
    // constraint: ボタンと Toast は次のフレームで置き直すので、置き終えるのを待つ
    await waitFor(() => {
      expect({
        shown: byId("toast").checkVisibility(),
        gap: toastGapAbove(byId("notice-count")),
      }).toStrictEqual({ shown: true, gap: 10 });
    });
  });

  it.each([
    [1280, 800],
    [390, 844],
  ])("%d×%d の「取り消す」は、縦も横も 44px 以上を押せる", async (w, h) => {
    await page.viewport(w, h);
    await renderSql({
      session: noisySqlSession({
        saveFailed: createStore(false),
        status: createStore({ kind: "ready" } as const),
        shown: createStore(undefined),
        inTransaction: createStore(false),
      }),
      embedded: true,
    });
    fireEvent.click(await screen.findByTestId("playground-code-reset"));
    const undo = await screen.findByTestId("playground-code-undo");
    await waitFor(() => {
      const size = hitSize(undo);
      expect({ wide: size.width >= 44, tall: size.height >= 44 }).toStrictEqual({
        wide: true,
        tall: true,
      });
    });
  });
});

it("触る端末の 320px でも、続く通知が出た Node のヘッダは 48px で折り返さない", async () => {
  await page.viewport(320, 700);
  await renderNode({ session: nodeSession() });
  const height = () =>
    Math.round(
      screen.getByRole("main").querySelector("header")?.getBoundingClientRect().height ?? 0,
    );
  expect(height()).toBe(48);
  cleanup();

  await renderNode({ session: noisyNodeSession() });
  expect(height()).toBe(48);
});

describe("触る端末の 320px の帯", () => {
  const rect = (element: Element | null | undefined) => {
    const { width, height, left, right } = element?.getBoundingClientRect() ?? new DOMRect();
    return { width: Math.round(width), height: Math.round(height), left, right };
  };

  it.each([
    ["Node", () => renderNode({ session: nodeSession() })],
    ["SQL", () => renderSql({ session: noisySqlSession(), embedded: false })],
  ])(
    "%s の画面は、戻る、実行、「…」、明るさを 44×44px 以上にして、横にはみ出さない",
    async (_, open) => {
      await page.viewport(320, 700);
      await open();
      const theme = await screen.findByTestId("playground-code-theme");
      const header = theme.closest("header");
      const buttons = [byId("header-list"), byId("run"), byId("menu"), theme].map((button) => ({
        ...rect(button),
        ...hitSize(button),
      }));
      const actions = header?.lastElementChild;
      console.log(
        JSON.stringify({
          buttons,
          course: rect(actions?.previousElementSibling),
          header: rect(header),
        }),
      );
      for (const { width, height, left, right } of buttons) {
        expect(width).toBeGreaterThanOrEqual(44);
        expect(height).toBeGreaterThanOrEqual(44);
        expect(left).toBeGreaterThanOrEqual(0);
        expect(right).toBeLessThanOrEqual(320);
      }
      expect(header?.scrollWidth).toBeLessThanOrEqual(320);
    },
  );
});

it("触る端末の狭い SQL 結果タブで、DB が停止しても見出しの帯の高さは 44px のまま", async () => {
  await page.viewport(390, 844);
  const status = createStore<DatabaseStatus>({ kind: "ready" });
  await renderSql({
    session: noisySqlSession({ status, shown: createStore(undefined) }),
    embedded: true,
  });
  fireEvent.click(screen.getByRole("tab", { name: "結果" }));
  const header = document.querySelector("[data-sql-result-header]");
  const height = () => Math.round(header?.getBoundingClientRect().height ?? 0);
  expect(height()).toBe(44);
  act(() => status.set({ kind: "stopped", reason: "Web Worker が異常終了しました" }));
  expect(byId("sql-result").textContent).toContain("DB が停止しました");
  expect(height()).toBe(44);
});

it.each([
  [390, 844],
  [844, 360],
])("触る端末の %d×%d で、install の前の注意の Toast は補助のキーに重ならない", async (w, h) => {
  await page.viewport(w, h);
  const shown = createStore(false);
  await renderNode({
    session: nodeSession({ installWarning: { shown, read: () => {} } }),
  });
  fireEvent.click(await screen.findByRole("tab", { name: "ターミナル" }));
  await screen.findByTestId("playground-code-terminal-keys");
  act(() => shown.set(true));
  await screen.findByTestId("playground-code-install-warning");
  const toast = byId("toast");
  const { top, bottom } = toast.getBoundingClientRect();
  expect({
    overlap: overlap(toast, byId("terminal-keys")),
    inView: top >= 0 && bottom <= h,
  }).toStrictEqual({ overlap: 0, inView: true });
});

describe("触る端末の Toast は、下の操作の上に出る", () => {
  const help = () => screen.getByRole("button", { name: "SQL の入力欄の操作のヘルプ" });

  it.each([
    [390, 844],
    [844, 360],
  ])("SQL の単独の画面の %d×%d で、帯の「実行」と入力欄の「?」を押せる", async (w, h) => {
    await page.viewport(w, h);
    await renderSql({ session: noisySqlSession(), embedded: false });
    await screen.findAllByTestId("playground-code-toast");
    const run = byId("run");
    await waitFor(() => {
      expect({
        overlap: overlap(byId("toast"), run),
        run: hitsItself(run),
        help: hitsItself(help()),
      }).toStrictEqual({ overlap: 0, run: true, help: true });
    });
  });

  it.each([
    [640, 560],
    [320, 700],
  ])("SQL の埋め込みの %d×%d で、実行の行の 10px 上に出て、入力欄の「?」も押せる", async (w, h) => {
    await page.viewport(w, h);
    await renderSql({ session: noisySqlSession(), embedded: true });
    await screen.findAllByTestId("playground-code-toast");
    const run = byId("sql-run");
    await waitFor(() => {
      const row = run.parentElement;
      if (!row) throw new Error("実行の行が無い");
      expect({
        ...stackAbove(row),
        run: hitsItself(run),
        help: hitsItself(help()),
      }).toStrictEqual({ ...STACKED, run: true, help: true });
    });
  });

  it("Node の 1280×800 で、下のパネルのタブの 10px 上に出て、タブを押せる", async () => {
    await page.viewport(1280, 800);
    // constraint: カーソルの行が端末の上の方にあると、Toast がその上へ押し上げられてタブの列に来る
    const runtime = fakeRuntime();
    const terminal = fakeShellTerminal({
      output: { read: () => "3000 番で待ち受けています\r\n", subscribe: () => () => {} },
    });
    await renderNode({
      session: noisyNodeSession({
        runtime: createStore(
          Promise.resolve({ kind: "running" as const, runtime, log: createStore([]), terminal }),
        ),
        workspace: createStore<WorkspaceState>({
          runtime,
          files: runtime.files,
          editorFiles: runtime.files,
          log: createStore([]),
          terminal,
        }),
      }),
    });
    fireEvent.click(await screen.findByRole("tab", { name: "ターミナル" }));
    await screen.findAllByTestId("playground-code-toast");
    await waitFor(() => {
      const cursor = document.querySelector(".xterm-helper-textarea");
      if (!cursor) throw new Error("端末のカーソルが無い");
      const logTab = screen.getByRole("tab", { name: "ログ" });
      const tabList = logTab.closest('[role="tablist"]');
      if (!tabList) throw new Error("タブの列が無い");
      const buttons = [logTab, screen.getByRole("tab", { name: "ターミナル" })];
      expect({
        gap: toastGapAbove(tabList),
        aboveCursor:
          byId("toast").getBoundingClientRect().bottom <= cursor.getBoundingClientRect().top,
        covered: covered(buttons),
      }).toStrictEqual({ gap: 10, aboveCursor: true, covered: [] });
    });
  });

  it.each([
    [390, 844],
    [844, 360],
    [1280, 800],
  ])(
    "Node の %d×%d の文字の面で、「ターミナルに戻る」の行の 10px 上に出て、押せる",
    async (w, h) => {
      await page.viewport(w, h);
      await renderNode({ session: noisyNodeSession() });
      fireEvent.click(await screen.findByRole("tab", { name: "ターミナル" }));
      fireEvent.click(await screen.findByTestId("playground-code-terminal-key-select"));
      const back = await screen.findByTestId("playground-code-terminal-text-close");
      await screen.findAllByTestId("playground-code-toast");
      await waitFor(() => {
        const bar = back.parentElement;
        if (!bar) throw new Error("文字の面の下の行が無い");
        // constraint: 幅 48rem 以上は状態の行に件数のボタンがあり、行の上に浮かない
        const stack =
          w < 768
            ? stackAbove(bar)
            : { gap: toastGapAbove(bar), toastRow: overlap(byId("toast"), bar) };
        expect({ ...stack, back: hitsItself(back) }).toStrictEqual({
          ...(w < 768 ? STACKED : { gap: 10, toastRow: 0 }),
          back: true,
        });
      });
    },
  );
});

/** 出力が下端まで埋まった端末を開く。返す store で、知らせを 1 件出し入れする。 */
const openFilledTerminal = async (embedded: boolean) => {
  let push: ((chunk: string) => void) | undefined;
  const runtime = fakeRuntime();
  const log = createStore([]);
  const terminal = fakeShellTerminal({
    output: {
      read: () => "$ ",
      subscribe: (listener) => {
        push = listener;
        return () => {};
      },
    },
  });
  const versionChanged = createStore(true);
  await renderNode({
    session: nodeSession({
      versionChanged,
      runtime: createStore(Promise.resolve({ kind: "running" as const, runtime, log, terminal })),
      workspace: createStore<WorkspaceState>({
        runtime,
        files: runtime.files,
        editorFiles: runtime.files,
        log,
        terminal,
      }),
    }),
    embedded,
  });
  fireEvent.click(await screen.findByRole("tab", { name: "ターミナル" }));
  await screen.findByTestId("playground-code-terminal-keys");
  const cursor = await waitFor(() => {
    const input = document.querySelector(".xterm-helper-textarea");
    if (!input) throw new Error("端末のカーソルが無い");
    return input;
  });
  await waitFor(() => expect(push).toBeDefined());
  act(() => push?.(`${Array.from({ length: 80 }, (_, i) => `line ${i}`).join("\r\n")}\r\n$ `));
  await waitFor(() => expect(outputShown(cursor)).toStrictEqual({ printed: true, atEnd: true }));
  return { cursor, versionChanged };
};

/** 画面に描かれた端末の最後の行。最後の出力の後はプロンプトの行なので、ここがカーソルの行になる。 */
const lastRow = (cursor: Element) => {
  const rows = cursor.closest(".xterm")?.querySelector(".xterm-rows");
  const row = rows?.lastElementChild;
  if (!rows || !row) throw new Error("端末の表示が無い");
  return { rows, row };
};

/** 最後の出力の行が画面に出て、カーソルが端末の最後の行にあるか。 */
const outputShown = (cursor: Element) => {
  const { rows, row } = lastRow(cursor);
  const text = (element: Element) => element.textContent?.replaceAll("\u00a0", " ") ?? "";
  return { printed: text(rows).includes("line 79"), atEnd: text(row).startsWith("$") };
};

/** 浮かべた件数のボタンと、今打っている行、端末の表示の下端の関係。 */
const terminalStack = (cursor: Element) => {
  const screenElement = cursor.closest(".xterm")?.querySelector(".xterm-screen");
  if (!screenElement) throw new Error("端末の表示が無い");
  const button = byId("notice-count").getBoundingClientRect();
  // constraint: xterm の隠し入力欄は行の数が変わった後も前の位置に残るので、描かれた行で測る
  const row = lastRow(cursor).row.getBoundingClientRect();
  return {
    ...outputShown(cursor),
    inputRow: Math.max(0, Math.min(button.bottom, row.bottom) - Math.max(button.top, row.top)),
    // constraint: 余白を足した後に行の数を決め直すと、最後の行は端末の表示の中に残る
    lastRowVisible: row.bottom <= screenElement.getBoundingClientRect().bottom + 1,
    keys: overlap(byId("notice-count"), byId("terminal-keys")),
  };
};

const insetOf = (cursor: Element) =>
  cursor.closest("[data-float-inset]")?.getAttribute("style") ?? "";

describe("浮かべた件数のボタンと端末", () => {
  it("画面のキーボードで入力している間は、件数のボタンと端末の余白を消し、閉じると戻す", async () => {
    await page.viewport(390, 844);
    const { cursor } = await openFilledTerminal(true);
    await waitFor(() => expect(insetOf(cursor)).toContain("--float-inset"));

    act(() => typingStore.set({ typing: true, hideFileTabs: false }));
    await waitFor(() => {
      expect(byId("notice-count").checkVisibility()).toBe(false);
      expect(insetOf(cursor)).not.toContain("--float-inset");
    });

    act(() => typingStore.set(NOT_TYPING));
    await waitFor(() => {
      expect(byId("notice-count").checkVisibility()).toBe(true);
      expect(insetOf(cursor)).toContain("--float-inset");
    });
  });

  it.each([
    [390, 844, false],
    [390, 844, true],
    [320, 700, false],
    [320, 700, true],
  ])(
    "%d×%d（埋め込み %s）で、下端まで埋まった入力の行に重ならず、知らせが無くなると余白を戻す",
    async (w, h, embedded) => {
      await page.viewport(w, h);
      const { cursor, versionChanged } = await openFilledTerminal(embedded);
      await waitFor(() => {
        expect(terminalStack(cursor)).toStrictEqual({
          printed: true,
          atEnd: true,
          inputRow: 0,
          lastRowVisible: true,
          keys: 0,
        });
        expect(insetOf(cursor)).toContain("--float-inset");
      });

      act(() => versionChanged.set(false));

      await waitFor(() => {
        expect(screen.queryByTestId("playground-code-notice-count")).toBeNull();
        expect(insetOf(cursor)).not.toContain("--float-inset");
      });
    },
  );

  it.each([
    [390, 844],
    [320, 700],
  ])("%d×%d の文字の面で、文字の面と「ターミナルに戻る」の行に重ならない", async (w, h) => {
    await page.viewport(w, h);
    await openFilledTerminal(false);
    fireEvent.click(byId("terminal-key-select"));
    const back = await screen.findByTestId("playground-code-terminal-text-close");
    await waitFor(() => {
      const bar = back.parentElement;
      if (!bar) throw new Error("文字の面の下の行が無い");
      expect({
        text: overlap(byId("notice-count"), byId("terminal-text")),
        bar: overlap(byId("notice-count"), bar),
      }).toStrictEqual({ text: 0, bar: 0 });
    });
  });
});
