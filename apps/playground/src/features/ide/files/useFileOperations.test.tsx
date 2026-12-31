// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { nodeDefaultProject } from "../../../domain/project/defaults";
import { createStore } from "../../../shared/store/store";
import { fakeRuntimeFiles, fakeSessionState } from "../session/fake-session.adapter";
import { PREVIOUS_EDIT_PENDING_MESSAGE, RESTART_READING_MESSAGE } from "../session/messages.logic";
import type { SelectionAction } from "../state/selection.logic";
import type { Startup } from "../session/session-state.logic";
import { useFileOperations } from "./useFileOperations";
import { forVisitor } from "../session/save/visitor-files.adapter";
import { RuntimeContext } from "../state/useRuntimeContext";
import { createWorkspaceFiles } from "../session/save/workspace-files.adapter";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

type Hook = ReturnType<typeof useFileOperations>;

const fakeFiles = () => ({
  ...fakeRuntimeFiles(),
  write: vi.fn(async (_path: string, _text: string) => undefined),
  createDirectory: vi.fn(async (_path: string) => undefined),
  rename: vi.fn(async (_from: string, _to: string) => undefined),
  remove: vi.fn(async (_path: string) => undefined),
  exists: vi.fn(async (_path: string) => false),
});

let container: HTMLDivElement;
let root: Root;
let hook: Hook;
let dispatch: ReturnType<typeof vi.fn<(action: SelectionAction) => void>>;

const kinds = new Map<string, "file" | "directory">([
  ["src", "directory"],
  ["src/a.js", "file"],
  ["b.js", "file"],
]);

function Probe({ files }: { files: ReturnType<typeof fakeRuntimeFiles> | undefined }) {
  hook = useFileOperations({
    files,
    kinds,
    dispatch,
  });
  return null;
}

const show = async (files: ReturnType<typeof fakeRuntimeFiles> | undefined) => {
  await act(async () => root.render(<Probe files={files} />));
};

const flush = () => act(async () => undefined);

beforeEach(() => {
  container = document.createElement("div");
  root = createRoot(container);
  dispatch = vi.fn<(action: SelectionAction) => void>();
});

afterEach(() => {
  act(() => root.unmount());
});

describe("useFileOperations", () => {
  it("実行環境を起動できなかったときは、操作の関数を返さない", async () => {
    await show(undefined);
    expect(hook.operations).toBeUndefined();
  });

  it("新しいファイルを作り、作ったファイルを選ぶ", async () => {
    const files = fakeFiles();
    await show(files);
    let result: unknown;
    await act(async () => {
      result = await hook.operations?.create("c.js", "src");
    });
    expect(result).toEqual({ id: "src/c.js" });
    expect(files.write).toHaveBeenCalledWith("src/c.js", "");
    expect(dispatch).toHaveBeenCalledWith({ type: "select-item", path: "src/c.js", isFile: true });
  });

  it("新しいディレクトリを作り、作ったディレクトリを選ぶ", async () => {
    const files = fakeFiles();
    await show(files);
    await act(async () => {
      await hook.operations?.createDirectory("lib", undefined);
    });
    expect(files.createDirectory).toHaveBeenCalledWith("lib");
    expect(dispatch).toHaveBeenCalledWith({ type: "select-item", path: "lib", isFile: false });
  });

  it("ツリーにある名前では作らず、理由を返す", async () => {
    const files = fakeFiles();
    await show(files);
    let result: unknown;
    await act(async () => {
      result = await hook.operations?.create("b.js", undefined);
    });
    expect(result).toEqual({ error: "b.js は既にあります。別の名前にしてください。" });
    expect(files.write).not.toHaveBeenCalled();
  });

  it("名前を変えないときは、何もせずに同じパスを返す", async () => {
    const files = fakeFiles();
    await show(files);
    expect(hook.operations?.rename("src/a.js", "a.js")).toEqual({ id: "src/a.js" });
    expect(files.rename).not.toHaveBeenCalled();
  });

  it("名前を変え、選んでいる項目のパスを替える", async () => {
    const files = fakeFiles();
    await show(files);
    let result: unknown;
    await act(async () => {
      result = await hook.operations?.rename("src/a.js", "c.js");
    });
    expect(result).toEqual({ id: "src/c.js" });
    expect(files.rename).toHaveBeenCalledWith("src/a.js", "src/c.js");
    expect(dispatch).toHaveBeenCalledWith({ type: "renamed", from: "src/a.js", to: "src/c.js" });
  });

  it("操作が失敗したときは、理由を知らせ、次の操作で消す", async () => {
    const files = fakeFiles();
    files.write.mockRejectedValueOnce(new Error("EACCES"));
    await show(files);
    await act(async () => {
      await hook.operations?.create("c.js", undefined);
    });
    await flush();
    expect(hook.failure).toBe("EACCES");
    await act(async () => {
      await hook.operations?.create("d.js", undefined);
    });
    expect(hook.failure).toBeUndefined();
  });

  it("Error でない失敗も、文字にして知らせる", async () => {
    const files = fakeFiles();
    files.createDirectory.mockRejectedValueOnce("denied");
    await show(files);
    await act(async () => {
      await hook.operations?.createDirectory("lib", undefined);
    });
    await flush();
    expect(hook.failure).toBe("denied");
  });

  it("移す先が node_modules の下のときは、移さずに元のパスを返す", async () => {
    const files = fakeFiles();
    await show(files);
    let result: unknown;
    await act(async () => {
      result = await hook.operations?.move("b.js", "node_modules/x");
    });
    expect(result).toEqual({ id: "b.js" });
    expect(files.rename).not.toHaveBeenCalled();
  });

  it("ディレクトリへ移し、移した先のパスを返す", async () => {
    const files = fakeFiles();
    await show(files);
    let result: unknown;
    await act(async () => {
      result = await hook.operations?.move("b.js", "src");
    });
    expect(result).toEqual({ id: "src/b.js" });
    expect(dispatch).toHaveBeenCalledWith({ type: "renamed", from: "b.js", to: "src/b.js" });
  });

  it("移す先に同じ名前があるときは、移さずに理由を返す", async () => {
    const files = fakeFiles();
    files.exists.mockResolvedValueOnce(true);
    await show(files);
    let result: unknown;
    await act(async () => {
      result = await hook.operations?.move("b.js", undefined);
    });
    expect(result).toEqual({ error: "b.js は既にあります。別の名前にしてください。" });
    expect(files.rename).not.toHaveBeenCalled();
  });

  it("移せなかったときは、失敗を返す", async () => {
    const files = fakeFiles();
    files.rename.mockRejectedValueOnce(new Error("EBUSY"));
    await show(files);
    await act(async () => {
      await expect(hook.operations?.move("b.js", "src")).rejects.toThrow("EBUSY");
    });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("削除は、確かめてから実行し、選んでいる項目から外す", async () => {
    const files = fakeFiles();
    await show(files);
    await act(async () => hook.operations?.askRemove("b.js"));
    expect(hook.removing).toBe("b.js");
    await act(async () => hook.confirmRemove());
    await flush();
    expect(hook.removing).toBeUndefined();
    expect(files.remove).toHaveBeenCalledWith("b.js");
    expect(dispatch).toHaveBeenCalledWith({ type: "removed", path: "b.js" });
  });

  it("削除をやめたときは、削除しない", async () => {
    const files = fakeFiles();
    await show(files);
    await act(async () => hook.operations?.askRemove("b.js"));
    await act(async () => hook.cancelRemove());
    expect(hook.removing).toBeUndefined();
    expect(files.remove).not.toHaveBeenCalled();
  });

  it("確かめている項目が無いときは、削除しない", async () => {
    const files = fakeFiles();
    await show(files);
    await act(async () => hook.confirmRemove());
    expect(files.remove).not.toHaveBeenCalled();
  });

  it("初期の状態に戻すで破棄した構造変更の Promise が解決しても選択とタブを動かさず、再起動では動かす", async () => {
    const pendingTarget = fakeRuntimeFiles({
      exists: vi.fn(async () => false),
      write: vi.fn(() => new Promise<void>(() => undefined)),
      createDirectory: vi.fn(() => new Promise<void>(() => undefined)),
      rename: vi.fn(() => new Promise<void>(() => undefined)),
      remove: vi.fn(() => new Promise<void>(() => undefined)),
    });
    const workspace = createWorkspaceFiles({ files: pendingTarget, editorFiles: pendingTarget });
    await show(workspace.files);

    let moving: Promise<unknown> | undefined;
    await act(async () => {
      await hook.operations?.create("new.js", undefined);
      await hook.operations?.createDirectory("lib", undefined);
      await hook.operations?.rename("src/a.js", "c.js");
      moving = hook.operations?.move("b.js", "src");
      hook.operations?.askRemove("d.js");
    });
    await act(async () => {
      hook.confirmRemove();
    });

    await act(async () => {
      workspace.discardPendingWrites({ reset: true });
      await moving;
    });
    await flush();

    const observed1 = vi.mocked(dispatch).mock.calls.slice();

    let restartMoving: Promise<unknown> | undefined;
    await act(async () => {
      await hook.operations?.rename("src/a.js", "c.js");
      restartMoving = hook.operations?.move("b.js", "src");
    });
    await act(async () => {
      workspace.discardPendingWrites();
      await restartMoving;
    });
    await flush();
    expect([observed1, vi.mocked(dispatch).mock.calls]).toStrictEqual([
      [],
      expect.arrayContaining([
        [{ type: "renamed", from: "src/a.js", to: "src/c.js" }],
        [{ type: "renamed", from: "b.js", to: "src/b.js" }],
      ]),
    ]);
  });

  it("単独の画面の起動し直しで捨てた作成、名前の変更、移動、削除は、dispatch しない", async () => {
    const target = fakeRuntimeFiles({
      exists: vi.fn(async () => false),
      write: vi.fn(() => new Promise<void>(() => undefined)),
    });
    const state = fakeSessionState();
    const { files } = forVisitor(state, state.current, target);
    await show(files);
    // 前の書き込みが終わらないので、後の操作は始まらずに順番を待つ
    void files.write("src", "").catch(() => undefined);
    void files.write("b.js", "").catch(() => undefined);
    void files.write("new.js", "").catch(() => undefined);
    void files.write("lib", "").catch(() => undefined);

    let moving: Promise<unknown> | undefined;
    await act(async () => {
      await hook.operations?.create("new.js", undefined);
      await hook.operations?.createDirectory("lib", undefined);
      await hook.operations?.rename("src/a.js", "c.js");
      moving = hook.operations?.move("b.js", "src");
      hook.operations?.askRemove("b.js");
    });
    await act(async () => {
      hook.confirmRemove();
    });
    await act(async () => {
      state.current.cancelPendingWrites();
      await moving;
    });
    await flush();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("トップレベルのファイル操作は、待つ間に sqlResets が増えても dispatch を呼ぶ", async () => {
    let finishWrite: () => void = () => undefined;
    let finishMkdir: () => void = () => undefined;
    let finishRename: () => void = () => undefined;
    let finishMove: () => void = () => undefined;
    let finishRemove: () => void = () => undefined;
    let renameCalls = 0;

    const files = fakeRuntimeFiles({
      exists: vi.fn(async () => false),
      write: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finishWrite = resolve;
          }),
      ),
      createDirectory: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finishMkdir = resolve;
          }),
      ),
      rename: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            renameCalls += 1;
            if (renameCalls === 1) {
              finishRename = resolve;
            } else {
              finishMove = resolve;
            }
          }),
      ),
      remove: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finishRemove = resolve;
          }),
      ),
    });

    const sqlResets = createStore(0);
    await act(async () =>
      root.render(
        <RuntimeContext
          value={{
            project: nodeDefaultProject,
            runtime: Promise.resolve({ kind: "idle" }),
            sqlQuery: createStore(""),
            setSqlQuery: () => undefined,
            sqlEditorStates: new Map(),
            sqlResets,
            startup: createStore<Startup>({ kind: "started" }),
            installWarning: { shown: createStore(false), read: () => undefined },
          }}
        >
          <Probe files={files} />
        </RuntimeContext>,
      ),
    );

    let moving: Promise<unknown> | undefined;
    await act(async () => {
      await hook.operations?.create("new.js", undefined);
      await hook.operations?.createDirectory("lib", undefined);
      await hook.operations?.rename("src/a.js", "c.js");
      moving = hook.operations?.move("b.js", "src");
      hook.operations?.askRemove("b.js");
    });
    await act(async () => {
      hook.confirmRemove();
    });

    sqlResets.set(1);

    let moveResult: unknown;
    await act(async () => {
      finishWrite();
      finishMkdir();
      finishRename();
      finishMove();
      finishRemove();
      moveResult = await moving;
    });
    await flush();
    expect([moveResult, vi.mocked(dispatch).mock.calls]).toStrictEqual([
      { id: "src/b.js" },
      expect.arrayContaining([
        [{ type: "select-item", path: "new.js", isFile: true }],
        [{ type: "select-item", path: "lib", isFile: false }],
        [{ type: "renamed", from: "src/a.js", to: "src/c.js" }],
        [{ type: "renamed", from: "b.js", to: "src/b.js" }],
        [{ type: "removed", path: "b.js" }],
      ]),
    ]);
  });

  it("構造操作を断られたとき、名前変更・作成・削除は failure に文を入れて dispatch を呼ばず、移動は error を返す", async () => {
    const pendingTarget = fakeRuntimeFiles({
      exists: vi.fn(async () => false),
      createDirectory: vi.fn(() => new Promise<void>(() => undefined)),
      rename: vi.fn(() => new Promise<void>(() => undefined)),
      remove: vi.fn(() => new Promise<void>(() => undefined)),
    });
    const workspace = createWorkspaceFiles({ files: pendingTarget, editorFiles: pendingTarget });
    await show(workspace.files);

    void workspace.files.rename("src/a.js", "lib/a.js");

    await act(async () => {
      await hook.operations?.rename("src/a.js", "c.js");
    });
    await flush();
    const observed1 = hook.failure;
    const observed2 = vi.mocked(dispatch).mock.calls.slice();

    await act(async () => {
      await hook.operations?.createDirectory("lib", undefined);
    });
    await flush();
    const observed3 = hook.failure;
    const observed4 = vi.mocked(dispatch).mock.calls.slice();

    await act(async () => {
      hook.operations?.askRemove("lib");
    });
    await act(async () => {
      hook.confirmRemove();
    });
    await flush();
    const observed5 = hook.failure;
    const observed6 = vi.mocked(dispatch).mock.calls.slice();

    let moveResult: unknown;
    await act(async () => {
      moveResult = await hook.operations?.move("src/a.js", undefined);
    });
    expect([
      observed1,
      observed2,
      observed3,
      observed4,
      observed5,
      observed6,
      moveResult,
      vi.mocked(dispatch).mock.calls,
    ]).toStrictEqual([
      PREVIOUS_EDIT_PENDING_MESSAGE,
      [],
      PREVIOUS_EDIT_PENDING_MESSAGE,
      [],
      PREVIOUS_EDIT_PENDING_MESSAGE,
      [],
      { error: PREVIOUS_EDIT_PENDING_MESSAGE },
      [],
    ]);
  });

  it("起動し直しの読み込みの間に名前を新しく使う操作を行うと、ディレクトリの作成は failure に、移動は error に理由を入れる", async () => {
    const workspace = createWorkspaceFiles({ files: fakeFiles(), editorFiles: fakeFiles() });
    await show(workspace.files);
    workspace.refuseStructuralEdits();

    await act(async () => {
      await hook.operations?.createDirectory("lib", undefined);
    });
    await flush();
    const createFailure = hook.failure;
    let moveResult: unknown;
    await act(async () => {
      moveResult = await hook.operations?.move("b.js", "src");
    });

    expect([createFailure, moveResult]).toStrictEqual([
      RESTART_READING_MESSAGE,
      { error: RESTART_READING_MESSAGE },
    ]);
  });

  it("前の名前変更・ディレクトリ作成が終わる前の同名ファイル作成と、新規ファイル作成が終わる前の同名ディレクトリ作成は failure に文を入れて dispatch を呼ばない", async () => {
    const pendingTarget = fakeRuntimeFiles({
      exists: vi.fn(async () => false),
      write: vi.fn(() => new Promise<void>(() => undefined)),
      createDirectory: vi.fn(() => new Promise<void>(() => undefined)),
      rename: vi.fn(() => new Promise<void>(() => undefined)),
    });
    const workspace = createWorkspaceFiles({ files: pendingTarget, editorFiles: pendingTarget });
    await show(workspace.files);

    void workspace.files.rename("src/a.js", "renamed.js");
    await act(async () => {
      await hook.operations?.create("renamed.js", undefined);
    });
    await flush();
    const observed1 = hook.failure;
    const observed2 = vi.mocked(dispatch).mock.calls.slice();

    void workspace.files.createDirectory("newdir");
    await act(async () => {
      await hook.operations?.create("newdir", undefined);
    });
    await flush();
    const observed3 = hook.failure;
    const observed4 = vi.mocked(dispatch).mock.calls.slice();

    await act(async () => {
      await hook.operations?.create("fresh", undefined);
    });
    await act(async () => {
      await hook.operations?.createDirectory("fresh", undefined);
    });
    await flush();
    expect([
      observed1,
      observed2,
      observed3,
      observed4,
      hook.failure,
      vi.mocked(dispatch).mock.calls,
    ]).toStrictEqual([
      PREVIOUS_EDIT_PENDING_MESSAGE,
      [],
      PREVIOUS_EDIT_PENDING_MESSAGE,
      [],
      PREVIOUS_EDIT_PENDING_MESSAGE,
      [],
    ]);
  });

  const UNSAFE_NAME =
    "名前に \\ を含めることと、__proto__ という名前にすることはできません。別の名前にしてください。";

  it.each(["a\\b", "a\u0000b", "__proto__"])(
    "使えない名前 %j は、作成、名前の変更、移動で断り、実行環境を呼ばない",
    async (name) => {
      const files = fakeFiles();
      await show(files);
      const results: unknown[] = [];
      await act(async () => {
        results.push(await hook.operations?.create(name, undefined));
        results.push(await hook.operations?.create(name, "src"));
        results.push(await hook.operations?.createDirectory(name, undefined));
        results.push(await hook.operations?.rename("b.js", name));
        results.push(await hook.operations?.move(name, "src"));
      });
      expect([
        results,
        vi.mocked(files.write).mock.calls,
        vi.mocked(files.createDirectory).mock.calls,
        vi.mocked(files.rename).mock.calls,
      ]).toStrictEqual([Array.from({ length: 5 }, () => ({ error: UNSAFE_NAME })), [], [], []]);
    },
  );

  const startChecking = async () => {
    const held = fakeRuntimeFiles({ exists: vi.fn(() => new Promise<boolean>(() => undefined)) });
    const workspace = createWorkspaceFiles({ files: held, editorFiles: held });
    await show(workspace.files);
    let results: Promise<unknown[]> = Promise.resolve([]);
    await act(async () => {
      results = Promise.all([
        hook.operations?.create("new.js", undefined),
        hook.operations?.createDirectory("lib", undefined),
        hook.operations?.rename("src/a.js", "c.js"),
        hook.operations?.move("b.js", "src"),
      ]);
    });
    return { workspace, results };
  };

  const replaceTarget = async (
    workspace: ReturnType<typeof createWorkspaceFiles>,
    exists: boolean,
    reset: boolean,
  ) => {
    const next = fakeFiles();
    next.exists.mockResolvedValue(exists);
    await act(async () => {
      workspace.discardPendingWrites({ reset });
      workspace.switchTo({ files: next, editorFiles: next });
    });
    await flush();
    return next;
  };

  it.each([false, true])(
    "名前を確かめている間に初期の状態へ戻したら、操作も知らせもしない（戻した後に同じ名前がある: %s）",
    async (exists) => {
      const { workspace, results } = await startChecking();
      const next = await replaceTarget(workspace, exists, true);
      let settled: unknown;
      await act(async () => {
        settled = await results;
      });
      expect([
        settled,
        vi.mocked(next.write).mock.calls,
        vi.mocked(next.createDirectory).mock.calls,
        vi.mocked(next.rename).mock.calls,
        vi.mocked(dispatch).mock.calls,
        hook.failure,
      ]).toStrictEqual([
        [{ id: "new.js" }, { id: "lib" }, { id: "src/a.js" }, { id: "b.js" }],
        [],
        [],
        [],
        [],
        undefined,
      ]);
    },
  );

  it("名前を確かめている間の通常の起動し直しでは、確かめ直して操作する", async () => {
    const { workspace, results } = await startChecking();
    const next = await replaceTarget(workspace, false, false);
    await act(async () => {
      await results;
    });
    expect([
      vi.mocked(next.write).mock.calls,
      vi.mocked(next.createDirectory).mock.calls,
      vi.mocked(next.rename).mock.calls.length,
    ]).toStrictEqual([
      expect.arrayContaining([["new.js", ""]]),
      expect.arrayContaining([["lib"]]),
      2,
    ]);
  });
});
