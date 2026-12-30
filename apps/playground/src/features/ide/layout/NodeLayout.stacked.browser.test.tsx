import "../../../playground.css";

import type { NodeRuntime, OpenPort } from "@fukuemon/node-runtime";
import { ToastProvider } from "@fukuemon/ui";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { nodeDefaultProject } from "../../../domain/project/defaults";
import { parseRuntimes } from "../../../domain/runtime/runtimes";
import { articleLink } from "../../../infrastructure/article-link/article-connection";
import { NoticeSurfaces } from "../../../shared/notices/NoticeSurfaces";
import { createStore } from "../../../shared/store/store";
import {
  fakeNodeSession,
  fakeRuntime,
  fakeShellTerminal,
  fakeWorkerSqlDatabase,
} from "../session/fake-session.adapter";
import { NodeLayout } from "./NodeLayout.container";
import type { Startup } from "../session/session-state.logic";

afterEach(cleanup);

const TABS = ["ログ", "コンソール", "ネットワーク", "ターミナル", "SQL", "ER 図", "プレビュー"];

const open = async (
  width: number,
  height: number,
  overrides: Parameters<typeof fakeNodeSession>[0] = {},
) => {
  await page.viewport(width, height);
  const detach = vi.fn();
  const attachPreview = vi.fn(() => detach);
  const port: OpenPort = {
    port: 3000,
    url: `${location.origin}/preview`,
    relayUrl: `${location.origin}/relay`,
    sandbox: "allow-scripts allow-same-origin",
    allow: "",
  };
  const ports: NodeRuntime["ports"] = Object.assign(createStore<readonly OpenPort[]>([port]), {
    attachPreview,
  });
  const session = fakeNodeSession({
    project: { ...nodeDefaultProject, database: true },
    database: fakeWorkerSqlDatabase(),
    workspace: createStore({
      runtime: fakeRuntime({ ports }),
      log: createStore([]),
      terminal: fakeShellTerminal(),
    }),
    ...overrides,
  });
  // constraint: ペインは実行環境の Promise を待って中断するので、await しない act では passive effect が流れない
  await act(async () =>
    render(
      <ToastProvider>
        <main style={{ display: "flex", flexDirection: "column", blockSize: "100dvh" }}>
          <NodeLayout
            embedded
            panes={{ node: true, sql: true }}
            projectId="intro/db"
            selection={parseRuntimes("?runtimes=node,sql")}
            session={session}
          />
        </main>
        <NoticeSurfaces />
      </ToastProvider>,
    ),
  );
  await act(async () => {
    articleLink.receive({ type: "connect", version: 1, controlsPanes: false });
  });
  return { attachPreview, detach };
};

const bottomTabList = () => {
  const [list] = within(screen.getByTestId("playground-code-panel-tabs")).getAllByRole("tablist");
  if (!list) throw new Error("下のタブの並びが無い");
  return list;
};
const bottomTab = (label: string) => within(bottomTabList()).getByRole("tab", { name: label });
const press = (element: Element) => act(async () => userEvent.click(element));
const rect = (element: Element) => element.getBoundingClientRect();
const overlaps = (a: DOMRect, b: DOMRect) =>
  a.left < b.right - 0.5 &&
  b.left < a.right - 0.5 &&
  a.top < b.bottom - 0.5 &&
  b.top < a.bottom - 0.5;

describe("NodeLayout の記事の上下の配置の実寸", () => {
  // constraint: articleLink の接続はファイルの中で残るので、広い配置で開いてから接続する確認を先に置く
  it("広い配置で開いた枠が接続で上下の配置に替わっても、下のパネルに高さがある", async () => {
    await open(1000, 700);

    expect(rect(screen.getByTestId("playground-code-panel-tabs")).height).toBeGreaterThan(100);
  });

  it.each([360, 420, 666, 1000])(
    "幅 %d で、エディタの下に「プレビュー」を置き、帯と下のタブを押せる",
    async (width) => {
      await open(width, 700);
      const editor = screen.getByTestId("playground-code-editor");
      const preview = await screen.findByTestId("playground-code-preview");

      expect(rect(preview).top).toBeGreaterThanOrEqual(rect(editor).bottom);
      expect(rect(editor).height).toBeGreaterThan(0);
      expect(rect(preview).height).toBeGreaterThan(0);

      const buttons = within(screen.getByTestId("playground-code-toolbar")).getAllByRole("button");
      const overlapped = buttons.some((button, index) =>
        buttons.slice(index + 1).some((other) => overlaps(rect(button), rect(other))),
      );
      expect(overlapped).toBe(false);
      await press(screen.getByTestId("playground-code-run"));
      await press(screen.getByTestId("playground-code-menu"));
      await press(screen.getByTestId("playground-code-menu"));

      for (const label of TABS) {
        await press(bottomTab(label));
        expect(bottomTab(label).getAttribute("aria-selected")).toBe("true");
      }
    },
  );

  it("下のタブを替えても、プレビューの iframe と中継の登録を残す", async () => {
    const { attachPreview, detach } = await open(666, 700);
    const frame = () => screen.getByTitle("3000 番のプレビュー");
    const before = frame();
    await vi.waitFor(() => expect(attachPreview).toHaveBeenCalled());
    const attached = attachPreview.mock.calls.length;

    for (const label of TABS) await press(bottomTab(label));

    expect(frame()).toBe(before);
    expect(attachPreview).toHaveBeenCalledTimes(attached);
    expect(detach).not.toHaveBeenCalled();
  });

  const stripOf = () => {
    const list = bottomTabList();
    return { list, tabs: within(list).getAllByRole("tab") };
  };
  const visibleInStrip = (label: string) => {
    const strip = rect(bottomTabList());
    const tab = rect(bottomTab(label));
    return tab.left >= strip.left - 0.5 && tab.right <= strip.right + 0.5;
  };
  const scrolledPositions = () => ({
    page: [window.scrollX, window.scrollY],
    document: [document.documentElement.scrollLeft, document.documentElement.scrollTop],
    main: [document.querySelector("main")?.scrollLeft, document.querySelector("main")?.scrollTop],
  });
  const still = { page: [0, 0], document: [0, 0], main: [0, 0] };

  it("幅 420 では、タブを 1 行のまま横に送り、キーで移った隠れたタブを段だけを送って見せる", async () => {
    await open(420, 700);
    const { list, tabs } = stripOf();

    expect(new Set(tabs.map((tab) => rect(tab).top)).size).toBe(1);
    expect(list.scrollWidth).toBeGreaterThan(list.clientWidth);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(420);
    expect(visibleInStrip("ER 図")).toBe(false);

    await press(bottomTab("プレビュー"));
    for (const [key, label] of [
      ["{End}", "ER 図"],
      ["{Home}", "プレビュー"],
      ["{ArrowLeft}", "ER 図"],
      ["{ArrowRight}", "プレビュー"],
    ] as const) {
      await act(async () => userEvent.keyboard(key));
      expect(document.activeElement).toBe(bottomTab(label));
      expect(visibleInStrip(label)).toBe(true);
    }
    expect(scrolledPositions()).toStrictEqual(still);
  });

  it("幅 420 で段を右に送った後に「ログを見る」で選んだままの「ログ」を見える位置へ送る", async () => {
    await open(420, 700, { startup: createStore<Startup>({ kind: "install-failed" }) });
    await press(bottomTab("ログ"));
    const { list } = stripOf();
    list.scrollLeft = list.scrollWidth;
    expect(visibleInStrip("ログ")).toBe(false);

    await press(screen.getByTestId("playground-code-notice-count"));
    await press(
      within(screen.getByTestId("playground-code-notice-panel")).getByRole("button", {
        name: "ログを見る",
      }),
    );

    await vi.waitFor(() => expect(visibleInStrip("ログ")).toBe(true));
    expect(scrolledPositions()).toStrictEqual(still);
  });

  it("幅 420 で右端の「ER 図」を選び、配置を替えて段を作り直すと、「ER 図」が見える", async () => {
    await open(420, 700);
    await press(bottomTab("ER 図"));
    await act(async () => {
      articleLink.receive({ type: "connect", version: 1, controlsPanes: true });
    });
    await act(async () => {
      articleLink.receive({ type: "connect", version: 1, controlsPanes: false });
    });

    expect(bottomTab("ER 図").getAttribute("aria-selected")).toBe("true");
    expect(visibleInStrip("ER 図")).toBe(true);
    expect(scrolledPositions()).toStrictEqual(still);
  });

  it("高さ 499px では、下のパネルを置かず、枠のタブの配置にする", async () => {
    await open(666, 499);

    expect(screen.queryByTestId("playground-code-panel-tabs")).toBeNull();
    expect(screen.getByTestId("playground-code-mobile-tabs")).toBeTruthy();
  });
});
