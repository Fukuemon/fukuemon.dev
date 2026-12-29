import "../../../playground.css";

import type { NodeRuntime, OpenPort } from "@fukuemon/node-runtime";
import { ToastProvider } from "@fukuemon/ui";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { nodeDefaultProject } from "../../../domain/project/defaults";
import { parseRuntimes } from "../../../domain/runtime/runtimes";
import { articleLink } from "../../../infrastructure/article-link/article-connection";
import { createStore } from "../../../shared/store/store";
import {
  fakeNodeSession,
  fakeRuntime,
  fakeShellTerminal,
  fakeWorkerSqlDatabase,
} from "../session/fake-session.adapter";
import { NodeLayout } from "./NodeLayout.container";

afterEach(cleanup);

const TABS = ["ログ", "ターミナル", "SQL", "ER 図", "プレビュー"];

const open = async (width: number, height: number) => {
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

  it("高さ 499px では、下のパネルを置かず、枠のタブの配置にする", async () => {
    await open(666, 499);

    expect(screen.queryByTestId("playground-code-panel-tabs")).toBeNull();
    expect(screen.getByTestId("playground-code-mobile-tabs")).toBeTruthy();
  });
});
