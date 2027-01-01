import "../../../playground.css";

import { ToastProvider } from "@fukuemon/ui";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { nodeDefaultProject } from "../../../domain/project/defaults";
import { parseRuntimes } from "../../../domain/runtime/runtimes";
import { articleLink } from "../../../infrastructure/article-link/article-connection";
import { EDITOR_AREA_TEST_ID } from "../../../shared/layout/focus-editor-area";
import { createStore } from "../../../shared/store/store";
import {
  fakeNodeSession,
  fakeRuntime,
  fakeShellTerminal,
  fakeWorkerSqlDatabase,
} from "../session/fake-session.adapter";
import { NodeLayout } from "./NodeLayout.container";

afterEach(cleanup);

const connect = (controlsPanes: boolean) =>
  act(async () => {
    articleLink.receive({ type: "connect", version: 1, controlsPanes });
  });

const showPane = (pane: "editor" | "sql" | "preview", focus = false) =>
  act(async () => {
    articleLink.receive({ type: "show-pane", version: 1, pane, focus });
  });

const open = async (controlsPanes: boolean) => {
  await page.viewport(420, 700);
  const session = fakeNodeSession({
    project: { ...nodeDefaultProject, database: true },
    database: fakeWorkerSqlDatabase(),
    workspace: createStore({
      runtime: fakeRuntime(),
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
  await connect(controlsPanes);
};

const pane = (name: string) => document.querySelector<HTMLElement>(`[data-pane="${name}"]`);

describe("NodeLayout の配置が替わるときのフォーカス", () => {
  it("外れる操作にあったフォーカスは、選んでいるペインへ移す", async () => {
    await open(false);
    const run = await screen.findByTestId("playground-code-run");
    act(() => run.focus());
    expect(document.activeElement).toBe(run);

    await connect(true);

    await vi.waitFor(() =>
      expect(document.activeElement).toBe(document.querySelector("[data-pane]:not([hidden])")),
    );
    expect(run.isConnected).toBe(false);
  });

  it.each([
    { name: "記事のバーの配置から上下の配置", controlsPanes: true },
    { name: "上下の配置から記事のバーの配置", controlsPanes: false },
  ])(
    "キーの列のボタンにフォーカスがあるまま$name に替わって列が消えると、移し先へ移す",
    async ({ controlsPanes }) => {
      await open(controlsPanes);
      await act(async () => {
        articleLink.receive({ type: "set-typing", version: 1, typing: true, hideFileTabs: false });
      });
      if (controlsPanes) await showPane("editor");
      const editor = await vi.waitFor(() => {
        const content = document.querySelector<HTMLElement>(
          '[data-testid="playground-code-editor"] .cm-content',
        );
        if (!content?.checkVisibility()) throw new Error("エディタが無い");
        return content;
      });
      act(() => editor.focus());
      const key = await vi.waitFor(() => {
        const button = screen
          .getByTestId("playground-code-key-bar")
          .querySelector<HTMLButtonElement>("button:not(:disabled)");
        if (!button) throw new Error("キーが無い");
        return button;
      });
      act(() => key.focus());
      expect(document.activeElement).toBe(key);

      await connect(!controlsPanes);

      await vi.waitFor(() => expect(key.isConnected).toBe(false));
      const destination = controlsPanes
        ? `[data-testid="${EDITOR_AREA_TEST_ID}"] section`
        : "[data-pane]:not([hidden])";
      await vi.waitFor(() =>
        expect(document.activeElement).toBe(document.querySelector(destination)),
      );
    },
  );

  it("キーの列にフォーカスがあるまま、幅 48rem 以上の上下の配置に替わると、同じ入力欄へ移す", async () => {
    await open(true);
    await act(async () => {
      articleLink.receive({ type: "set-typing", version: 1, typing: true, hideFileTabs: false });
    });
    await showPane("editor");
    const shownEditor = () =>
      document.querySelector<HTMLElement>('[data-testid="playground-code-editor"] .cm-content');
    const editor = await vi.waitFor(() => {
      const content = shownEditor();
      if (!content?.checkVisibility()) throw new Error("エディタが無い");
      return content;
    });
    act(() => editor.focus());
    const key = await vi.waitFor(() => {
      const button = screen
        .getByTestId("playground-code-key-bar")
        .querySelector<HTMLButtonElement>("button:not(:disabled)");
      if (!button) throw new Error("キーが無い");
      return button;
    });
    act(() => key.focus());

    await page.viewport(800, 700);
    await connect(false);

    await vi.waitFor(() => expect(key.isConnected).toBe(false));
    await vi.waitFor(() => expect(document.activeElement).toBe(shownEditor()));
  });

  it("「ER 図」を選んだ後にキーボードで記事のバーの「SQL」を選ぶと、見えているペインへ移す", async () => {
    await open(true);
    await showPane("sql");
    const erTab = within(await screen.findByTestId("playground-code-sql-switch")).getByRole("tab", {
      name: "ER 図",
    });
    await act(async () => userEvent.click(erTab));
    await showPane("preview");
    act(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });

    await showPane("sql", true);

    await vi.waitFor(() => expect(document.activeElement).toBe(pane("sql")));
  });
});
