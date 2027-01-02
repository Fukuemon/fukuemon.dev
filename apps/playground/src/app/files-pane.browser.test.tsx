import type { FileEntry } from "@fukuemon/node-runtime";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { nodeDefaultProject } from "../domain/project/defaults";
import {
  fakeRuntime,
  fakeRuntimeFiles,
  fakeShellTerminal,
} from "../features/ide/session/fake-session.adapter";
import { createDraftFiles } from "../features/ide/session/save/draft-files.adapter";
import type { WorkspaceState } from "../features/ide/session/session-state.logic";
import { createStore } from "../shared/store/store";
import { nodeSession, renderNode } from "./notices-harness";

afterEach(cleanup);

const sessionWithTree = (initial: readonly FileEntry[]) => {
  const tree = createStore<readonly FileEntry[]>(initial);
  const runtime = fakeRuntime({
    files: fakeRuntimeFiles({
      tree,
      remove: async (path) => tree.set(tree.getSnapshot().filter((entry) => entry.path !== path)),
    }),
  });
  return {
    tree,
    session: nodeSession({
      runtime: createStore(
        Promise.resolve({
          kind: "running" as const,
          runtime,
          log: createStore([]),
          terminal: fakeShellTerminal(),
        }),
      ),
    }),
  };
};

const INDEX: FileEntry = { path: "index.ts", kind: "file" };
const item = (name: string) => screen.findByRole("treeitem", { name: new RegExp(name) });

describe("ファイルの一覧", () => {
  it("最後のタブのファイルを消して閉じると、「ファイル」のボタンにフォーカスを戻す", async () => {
    await page.viewport(390, 844);
    const { session } = sessionWithTree([INDEX, { path: "package.json", kind: "file" }]);
    await renderNode({ session });
    await userEvent.click(await screen.findByTestId("playground-code-file-picker"));
    (await item("index.ts")).focus();
    await userEvent.keyboard("{Delete}");
    await userEvent.click(await screen.findByRole("button", { name: "削除する" }));
    const drawer = screen.getByTestId("playground-code-file-drawer");
    await waitFor(() =>
      expect(within(drawer).queryByRole("treeitem", { name: /index\.ts/ })).toBeNull(),
    );
    await waitFor(() => expect(screen.queryByRole("button", { name: "削除する" })).toBeNull());
    await userEvent.keyboard("{Escape}");

    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByTestId("playground-code-file-picker")),
    );
  });

  it("ドロワーでファイルを選ぶと閉じ、エディタのタブになる", async () => {
    await page.viewport(390, 844);
    const { session } = sessionWithTree([INDEX, { path: "package.json", kind: "file" }]);
    await renderNode({ session });
    await userEvent.click(await screen.findByTestId("playground-code-file-picker"));
    // constraint: ドロワーが開いている間は後ろのタブをポインタで押せないので、DOM の click で替える
    const tabs = within(screen.getByTestId("playground-code-mobile-tabs"));
    act(() => tabs.getByRole("tab", { name: "ログ", hidden: true }).click());
    await userEvent.click(await item("package.json"));

    await waitFor(() =>
      expect(screen.getByTestId("playground-code-file-drawer").matches(":modal")).toBe(false),
    );
    expect(tabs.getByRole("tab", { name: "エディタ" }).getAttribute("aria-selected")).toBe("true");
  });

  it("ディレクトリのある教材の記事は、幅 200px の一覧を最初から開く", async () => {
    await page.viewport(1280, 800);
    const files = fakeRuntimeFiles({
      tree: createStore<readonly FileEntry[]>([{ path: "src", kind: "directory" }, INDEX]),
    });
    const runtime = fakeRuntime({ files });
    const log = createStore([]);
    const terminal = fakeShellTerminal();
    await renderNode({
      embedded: true,
      session: nodeSession({
        workspace: createStore({ runtime, files, editorFiles: files, log, terminal }),
      }),
    });
    const toggle = await screen.findByTestId("playground-code-files-toggle");
    const pane = document.getElementById(toggle.getAttribute("aria-controls") ?? "");

    expect({
      expanded: toggle.getAttribute("aria-expanded"),
      width: pane?.getBoundingClientRect().width,
    }).toStrictEqual({ expanded: "true", width: 200 });
  });

  it("起動の前も後も、始めに開くファイルのディレクトリを開き、node_modules と package-lock.json を末尾に薄く出す", async () => {
    await page.viewport(1280, 800);
    const project = {
      ...nodeDefaultProject,
      open: "src/routes/books.ts",
      files: {
        "package-lock.json": "{}",
        "package.json": "{}",
        "server/app.js": "",
        "src/routes/books.ts": "",
      },
    };
    const booting = createStore<readonly FileEntry[]>([
      { path: "node_modules", kind: "directory" },
      { path: "node_modules/cookie", kind: "directory" },
      { path: "server", kind: "directory" },
      { path: "server/app.js", kind: "file" },
      { path: "src", kind: "directory" },
      { path: "src/routes", kind: "directory" },
      { path: "src/routes/books.ts", kind: "file" },
      { path: "package-lock.json", kind: "file" },
      { path: "package.json", kind: "file" },
    ]);
    const rows = () =>
      screen.getAllByRole("treeitem").map((row) => ({
        name: (row.querySelector("[class^=_name_]") ?? row.lastChild)?.textContent,
        muted: row.querySelector("[class*=muted]") !== null,
        open: row.getAttribute("aria-expanded"),
      }));
    const before = [
      { name: "server", muted: false, open: "false" },
      { name: "src", muted: false, open: "true" },
      { name: "routes", muted: false, open: "true" },
      { name: "books.ts", muted: false, open: null },
      { name: "package.json", muted: false, open: null },
      { name: "package-lock.json", muted: true, open: null },
    ];
    const workspace = createStore<WorkspaceState>({
      log: createStore([]),
      terminal: fakeShellTerminal(),
    });
    await renderNode({ embedded: true, session: nodeSession({ project, workspace }) });
    await item("books.ts");

    expect(rows()).toStrictEqual(before);

    const files = fakeRuntimeFiles({ tree: booting });
    act(() =>
      workspace.set({
        runtime: fakeRuntime({ files }),
        files,
        editorFiles: files,
        log: createStore([]),
        terminal: fakeShellTerminal(),
      }),
    );
    await item("node_modules");

    expect(rows()).toStrictEqual([
      ...before.slice(0, -1),
      { name: "node_modules", muted: true, open: "false" },
      { name: "package-lock.json", muted: true, open: null },
    ]);
  });

  it("教材のファイルを書き換えると、一覧のそのファイルに変更の印を出す", async () => {
    await page.viewport(1280, 800);
    const { files } = createDraftFiles(nodeDefaultProject.files);
    const workspace = createStore<WorkspaceState>({
      runtime: fakeRuntime({ files }),
      files,
      editorFiles: files,
      log: createStore([]),
      terminal: fakeShellTerminal(),
    });
    await renderNode({ embedded: true, session: nodeSession({ workspace }) });
    fireEvent.click(await screen.findByTestId("playground-code-files-toggle"));
    await screen.findByRole("treeitem", { name: "index.ts" });

    await act(() => files.write("index.ts", "edited"));

    const row = await screen.findByRole("treeitem", { name: "index.ts 、変更あり" });
    expect(within(row).getByText("~").checkVisibility()).toBe(true);
  });

  it("開いているファイルと同じ名前のディレクトリは、開いているファイルとして示さない", async () => {
    await page.viewport(1280, 800);
    const { session, tree } = sessionWithTree([INDEX]);
    await renderNode({ session });
    const toggle = screen.queryByTestId("playground-code-files-toggle");
    if (toggle?.getAttribute("aria-expanded") === "false") fireEvent.click(toggle);
    await waitFor(async () =>
      expect((await item("index.ts")).getAttribute("aria-current")).toBe("true"),
    );
    act(() => tree.set([{ path: "index.ts", kind: "directory" }]));

    expect((await item("index.ts")).getAttribute("aria-current")).toBeNull();
  });
});
