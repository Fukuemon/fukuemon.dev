import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";

import {
  fakeRuntime,
  fakeRuntimeFiles,
  fakeShellTerminal,
  fakeWorkerSqlDatabase,
} from "../features/ide/session/fake-session.adapter";
import { fakeSqlSession } from "../features/sql-client/fake-session.adapter";
import { articleLink } from "../infrastructure/article-link/article-connection";
import { createStore } from "../shared/store/store";
import { nodeSession, renderNode, renderSql } from "./notices-harness";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const connect = (controlsPanes: boolean) =>
  act(async () => {
    articleLink.receive({ type: "connect", version: 1, controlsPanes });
  });
const show = (pane: "editor" | "sql") =>
  act(async () => {
    articleLink.receive({ type: "show-pane", version: 1, pane, focus: false });
  });
const nextFrames = () =>
  act(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );

const content = (id: string) =>
  screen.getByTestId(`playground-code-${id}`).querySelector<HTMLElement>(".cm-content");
const focusInput = async (id: string) => {
  await waitFor(() => expect(content(id)).not.toBeNull());
  act(() => content(id)?.focus());
  expect(document.activeElement).toBe(content(id));
};

/** index.ts を開ける Node のセッション。 */
const fileSession = () => {
  const files = fakeRuntimeFiles({
    tree: createStore([{ path: "index.ts", kind: "file" as const }]),
    read: async () => "const a = 1;",
  });
  return nodeSession({
    database: fakeWorkerSqlDatabase(),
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

const openNode = async () => {
  await page.viewport(666, 700);
  await renderNode({
    session: fileSession(),
    embedded: true,
    sql: true,
    projectId: "intro/db",
  });
  await connect(true);
};
const openSql = async () => {
  await page.viewport(666, 700);
  await renderSql({ session: fakeSqlSession(), embedded: true, projectId: "intro/sql" });
  await connect(true);
};

describe("記事がペインを切り替えるかが替わるときの、入力欄のフォーカス", () => {
  it.each([
    { name: "Node の教材のエディタ", open: openNode, pane: "editor" as const, id: "editor" },
    { name: "Node の教材の SQL の入力欄", open: openNode, pane: "sql" as const, id: "sql-query" },
    { name: "SQL だけの教材の入力欄", open: openSql, pane: "editor" as const, id: "sql-query" },
  ])("$name のフォーカスを、true、false、true の往復で保つ", async ({ open, pane, id }) => {
    await open();
    await show(pane);
    await focusInput(id);

    for (const controlsPanes of [false, true]) {
      await connect(controlsPanes);
      await waitFor(() => expect(document.activeElement).toBe(content(id)));
    }
  });

  it("替わった後に同じ入力欄が見えないときは、選んでいるペインに移す", async () => {
    await openSql();
    await connect(false);
    fireEvent.click(await screen.findByRole("tab", { name: "テーブル" }));
    await focusInput("sql-query");

    await connect(true);

    await waitFor(() => {
      expect(document.activeElement?.getAttribute("data-pane")).toBe("result");
    });
  });

  it("入力欄の外にあるときは、フォーカスを動かさない", async () => {
    await openNode();
    await show("editor");
    await waitFor(() => expect(content("editor")).not.toBeNull());

    await connect(false);
    await nextFrames();

    expect(document.activeElement).toBe(document.body);
  });

  it("記事の側にフォーカスがあるときは、動かさない", async () => {
    await openNode();
    await show("editor");
    await focusInput("editor");
    vi.spyOn(document, "hasFocus").mockReturnValue(false);

    await connect(false);
    await nextFrames();

    expect(document.activeElement).toBe(document.body);
  });

  it("記事の側にフォーカスがあるときは、SQL の入力欄にも移さない", async () => {
    await openSql();
    await focusInput("sql-query");
    vi.spyOn(document, "hasFocus").mockReturnValue(false);

    await connect(false);
    await nextFrames();

    expect(document.activeElement).toBe(document.body);
  });
});
