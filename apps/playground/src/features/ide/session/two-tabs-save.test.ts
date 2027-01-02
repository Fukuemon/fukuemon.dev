import type { DatabaseStatus } from "@fukuemon/sql-runtime";
import type { WorkerSqlDatabase } from "@fukuemon/sql-runtime/worker";
import { IDBFactory } from "fake-indexeddb";
import { assert, describe, expect, it } from "vitest";

import { nodeDefaultProject } from "../../../domain/project/defaults";
import { resetNeedsConfirm } from "../../../shared/store/pending-reset";
import { createStore } from "../../../shared/store/store";
import { fakeRuntime, fakeWorkerSqlDatabase } from "./fake-session.adapter";
import { prepareNodeSwitch } from "./prepare-switch.adapter";
import {
  isNodeRecord,
  type NodeRecord,
} from "../../../infrastructure/persistence/node-record.logic";
import { createWorkspace } from "../../../infrastructure/persistence/workspace";
import { SAVE_DELAY_MS } from "./save/save-watch.adapter";
import { type NodeSession, createNodeSession } from "./session.adapter";

const SCOPE = "article/demo";
const INITIAL = { "a.js": "a", "b.js": "b", "package.json": "{}" };
const project = { ...nodeDefaultProject, version: "v1", files: INITIAL };

/** 同じブラウザの 2 つのタブと同じく、factory を共有して、同じ教材を別のセッションで開く。 */
const openTab = async (factory: IDBFactory, reload?: () => void): Promise<NodeSession> => {
  const storage = createWorkspace<NodeRecord>("node", SCOPE, () => factory);
  return createNodeSession({
    project,
    saved: await storage.load(),
    storage,
    embedded: true,
    embedId: SCOPE,
    boot: () => new Promise(() => undefined),
    ...(reload && { reload }),
  });
};

const edit = async (tab: NodeSession, path: string, text: string) => {
  const { editorFiles } = tab.workspace.getSnapshot();
  assert(editorFiles);
  await editorFiles.write(path, text);
};

const savedFiles = async (factory: IDBFactory) => {
  const saved = await createWorkspace("node", SCOPE, () => factory).load();
  return saved.kind === "saved" && isNodeRecord(saved.record) ? saved.record.files : undefined;
};

const afterAutoSave = () => new Promise((resolve) => setTimeout(resolve, SAVE_DELAY_MS * 2));

describe("同じ教材を 2 つのタブで開いたときの、ファイルの保存", () => {
  it("1 つのタブで続けて保存すると、両方の変更が残る", async () => {
    const factory = new IDBFactory();
    const tab = await openTab(factory);
    await edit(tab, "a.js", "A の変更");
    await tab.save();
    await edit(tab, "b.js", "B の変更");
    await tab.save();

    expect(await savedFiles(factory)).toMatchObject({ "a.js": "A の変更", "b.js": "B の変更" });
  });

  it("別のファイルを変えて手動で保存しても、先のタブの変更が知らせなしに消えない", async () => {
    const factory = new IDBFactory();
    const [first, second] = [await openTab(factory), await openTab(factory)];
    await edit(first, "a.js", "A の変更");
    expect(await first.save()).toMatchObject({ result: "saved" });
    await edit(second, "b.js", "B の変更");
    await second.save();

    expect(await savedFiles(factory)).toMatchObject({ "a.js": "A の変更" });
  });

  it("別のファイルを変えて自動で保存しても、先のタブの変更が知らせなしに消えない", async () => {
    const factory = new IDBFactory();
    const [first, second] = [await openTab(factory), await openTab(factory)];
    await edit(first, "a.js", "A の変更");
    await afterAutoSave();
    expect(await savedFiles(factory)).toMatchObject({ "a.js": "A の変更" });
    await edit(second, "b.js", "B の変更");
    await afterAutoSave();

    expect(await savedFiles(factory)).toMatchObject({ "a.js": "A の変更" });
  });

  it("同じファイルを変えても、先のタブの変更が知らせなしに消えない", async () => {
    const factory = new IDBFactory();
    const [first, second] = [await openTab(factory), await openTab(factory)];
    await edit(first, "a.js", "A の変更");
    expect(await first.save()).toMatchObject({ result: "saved" });
    await edit(second, "a.js", "B の変更");
    await second.save();

    expect(await savedFiles(factory)).toMatchObject({ "a.js": "A の変更" });
  });

  it("同時に保存しても、保存できたと答えたタブの変更は残る", async () => {
    const factory = new IDBFactory();
    const [first, second] = [await openTab(factory), await openTab(factory)];
    await edit(first, "a.js", "A の変更");
    await edit(second, "b.js", "B の変更");
    const [a, b] = await Promise.all([first.save(), second.save()]);
    const files = await savedFiles(factory);

    expect([a.result, b.result]).toContain("saved");
    expect({
      a: a.result !== "saved" || files?.["a.js"] === "A の変更",
      b: b.result !== "saved" || files?.["b.js"] === "B の変更",
    }).toStrictEqual({ a: true, b: true });
  });

  it("先のタブで初期の状態に戻した後に保存しても、戻す前の中身が知らせなしに戻らない", async () => {
    const factory = new IDBFactory();
    const before = await openTab(factory);
    await edit(before, "a.js", "戻す前の中身");
    await before.save();
    const [first, second] = [await openTab(factory), await openTab(factory)];
    await first.reset();
    expect(await savedFiles(factory)).toBeUndefined();
    await edit(second, "b.js", "B の変更");
    await second.save();

    expect((await savedFiles(factory))?.["a.js"]).not.toBe("戻す前の中身");
  });

  it("先のタブの保存を読んでいないタブで初期の状態に戻しても、確認の前に消えない", async () => {
    const factory = new IDBFactory();
    const [first, second] = [await openTab(factory), await openTab(factory)];
    await edit(first, "a.js", "A の変更");
    await first.save();
    second.pendingReset.start();
    await second.pendingReset.commit();

    expect(await savedFiles(factory)).toMatchObject({ "a.js": "A の変更" });
  });
});

/** 先のタブが a.js を保存し、後のタブが b.js を変えて保存しなかった状態を作る。 */
const conflictedTabs = async (reload?: () => void) => {
  const factory = new IDBFactory();
  const [first, second] = [await openTab(factory), await openTab(factory, reload)];
  await edit(first, "a.js", "A の変更");
  await first.save();
  await edit(second, "b.js", "B の変更");
  expect(await second.save()).toMatchObject({ result: "conflict" });
  return { factory, first, second };
};

describe("別のタブの保存を知らせた後", () => {
  it("保存を止め、編集は続けられて、未保存のままになる", async () => {
    const { factory, second } = await conflictedTabs();
    await edit(second, "b.js", "B の次の変更");
    await afterAutoSave();

    expect({
      conflicted: second.conflicted.getSnapshot(),
      pending: second.savePending.getSnapshot(),
      failed: second.saveFailed.getSnapshot(),
    }).toStrictEqual({ conflicted: true, pending: true, failed: false });
    expect(await savedFiles(factory)).toMatchObject({ "a.js": "A の変更", "b.js": "b" });
  });

  it("このタブの変更を残すと置き換え、先のタブの次の保存は知らせる", async () => {
    const { factory, first, second } = await conflictedTabs();
    await second.keepMine();

    expect(second.conflicted.getSnapshot()).toBe(false);
    expect(await savedFiles(factory)).toMatchObject({ "a.js": "a", "b.js": "B の変更" });
    await edit(first, "a.js", "A の次の変更");
    expect(await first.save()).toMatchObject({ result: "conflict" });
  });

  it("選ぶ間に別のタブがもう一度保存していれば、置き換えずにもう一度知らせる", async () => {
    const { factory, first, second } = await conflictedTabs();
    await edit(first, "a.js", "A の次の変更");
    await first.save();
    await second.keepMine();

    expect(second.conflicted.getSnapshot()).toBe(true);
    expect(await savedFiles(factory)).toMatchObject({ "a.js": "A の次の変更", "b.js": "b" });
  });

  it("別のタブの変更を読み込むと、書かずにページを読み込み直す", async () => {
    let reloads = 0;
    const { factory, second } = await conflictedTabs(() => (reloads += 1));
    second.loadOther();
    await afterAutoSave();

    expect(reloads).toBe(1);
    expect(await savedFiles(factory)).toMatchObject({ "a.js": "A の変更", "b.js": "b" });
    const reopened = await openTab(factory);
    const { editorFiles } = reopened.workspace.getSnapshot();
    expect(await editorFiles?.read("a.js")).toBe("A の変更");
  });

  it("教材を切り替える前に、このタブの変更が消えることを確認する", async () => {
    const { second } = await conflictedTabs();

    expect(await prepareNodeSwitch(second)).toStrictEqual({
      result: "confirm",
      reason:
        "別のタブで変更されたため、保存していません。切り替えると、このタブの変更は消えます。",
    });
  });

  it("初期の状態に戻すのは、別のタブの変更も消すと確認した後だけ消す", async () => {
    const { factory, second } = await conflictedTabs();

    await expect(second.reset()).rejects.toBe(resetNeedsConfirm);
    expect(second.otherTabSaved.getSnapshot()).toBe(true);
    expect(await savedFiles(factory)).toMatchObject({ "a.js": "A の変更" });

    await second.reset({ discardOtherTabs: true });
    expect(await savedFiles(factory)).toBeUndefined();
    expect(second.conflicted.getSnapshot()).toBe(false);
  });
});

describe("知らせない場面", () => {
  it("1 つのタブで編集、保存、初期の状態に戻すを続けても知らせない", async () => {
    const factory = new IDBFactory();
    const tab = await openTab(factory);
    for (const round of ["1", "2"]) {
      await edit(tab, "a.js", round);
      expect(await tab.save()).toMatchObject({ result: "saved" });
      await tab.reset();
    }

    expect(tab.conflicted.getSnapshot()).toBe(false);
    expect(tab.otherTabSaved.getSnapshot()).toBe(false);
  });

  it("2 つのタブの中身が同じときは知らせずに保存済みにする", async () => {
    const factory = new IDBFactory();
    const [first, second] = [await openTab(factory), await openTab(factory)];
    await edit(first, "a.js", "同じ変更");
    await first.save();
    await edit(second, "a.js", "同じ変更");

    expect(await second.save()).toMatchObject({ result: "saved" });
  });

  it("保存しないファイルを除く書き直しは、別のタブの保存から除くだけで知らせない", async () => {
    const factory = new IDBFactory();
    const storage = () => createWorkspace<NodeRecord>("node", SCOPE, () => factory);
    const record = { version: "v1", savedAt: 0, files: { ...INITIAL, ".env": "SECRET=1" } };
    await storage().save(record);
    const late = storage();
    const staleLoad = await late.load();
    const other = storage();
    await other.load();
    await other.save({ ...record, files: { ...record.files, "a.js": "別のタブ" } });
    const opened = createNodeSession({
      project,
      saved: staleLoad,
      storage: late,
      embedded: true,
      embedId: SCOPE,
      boot: () => new Promise(() => undefined),
    });
    await afterAutoSave();

    expect(opened.conflicted.getSnapshot()).toBe(false);
    expect(await savedFiles(factory)).toStrictEqual({ ...INITIAL, "a.js": "別のタブ" });
  });
});

/** DB を使う教材のタブを開く。DB の操作は database で差し替え、node のつなぎの登録と解除を events に足す。 */
const openDatabaseTab = async (
  factory: IDBFactory,
  database: Partial<WorkerSqlDatabase>,
  events: string[],
  { booted = false }: { booted?: boolean } = {},
): Promise<NodeSession> => {
  const storage = createWorkspace<NodeRecord>("node", SCOPE, () => factory);
  return createNodeSession({
    project: { ...project, database: true },
    saved: await storage.load(),
    storage,
    embedded: !booted,
    embedId: SCOPE,
    boot: booted ? async () => fakeRuntime() : () => new Promise(() => undefined),
    createDatabase: () => fakeWorkerSqlDatabase(database),
    bridge: {
      register: (kind: string) => {
        events.push(`register ${kind}`);
        return () => events.push(`unregister ${kind}`);
      },
      ready: async () => undefined,
      dispose: () => undefined,
    },
  });
};

/** 「このタブで使う」で、別のタブに DB を渡した後の DB。 */
const switchedDatabase = (clear: () => Promise<void>): Partial<WorkerSqlDatabase> => ({
  status: createStore<DatabaseStatus>({ kind: "switched" }),
  claimed: () => false,
  claim: async () => ({ message: "DB は別のタブで使っています" }),
  clear,
});

describe("DB を別のタブへ渡した後", () => {
  it("ファイルは保存でき、別のタブの保存は知らせる", async () => {
    const factory = new IDBFactory();
    const switched = await openDatabaseTab(
      factory,
      switchedDatabase(async () => undefined),
      [],
    );
    await edit(switched, "a.js", "渡した後の変更");
    expect(await switched.save()).toMatchObject({ result: "saved" });
    const other = await openTab(factory);
    await edit(other, "b.js", "別のタブの変更");
    await other.save();
    await edit(switched, "a.js", "次の変更");

    expect(await switched.save()).toMatchObject({ result: "conflict" });
    expect(await savedFiles(factory)).toMatchObject({ "b.js": "別のタブの変更" });
  });

  it("「初期の状態に戻す」は、別のタブの保存があっても、確認を出さずに失敗し、何も消さない", async () => {
    const factory = new IDBFactory();
    const events: string[] = [];
    let cleared = 0;
    const switched = await openDatabaseTab(
      factory,
      switchedDatabase(async () => {
        cleared += 1;
      }),
      events,
    );
    const other = await openTab(factory);
    await edit(other, "a.js", "別のタブの変更");
    await other.save();
    const from = events.length;

    const error = await switched.reset().catch((thrown: unknown) => thrown);

    expect({
      confirm: error === resetNeedsConfirm,
      failed: error instanceof Error,
      cleared,
      bridge: events.slice(from),
    }).toStrictEqual({ confirm: false, failed: true, cleared: 0, bridge: [] });
    expect(await savedFiles(factory)).toMatchObject({ "a.js": "別のタブの変更" });
  });
});

describe("DB を消している間の、別のタブの保存", () => {
  it("ファイルを残し、node のつなぎを張り直して、確認を出す", async () => {
    const factory = new IDBFactory();
    const events: string[] = [];
    let saveOther: () => Promise<unknown> = async () => undefined;
    const tab = await openDatabaseTab(
      factory,
      {
        clear: async () => {
          await saveOther();
        },
      },
      events,
      { booted: true },
    );
    await tab.runtime.getSnapshot();
    const other = await openTab(factory);
    saveOther = async () => {
      await edit(other, "b.js", "別のタブの変更");
      await other.save();
    };
    const from = events.length;

    await expect(tab.reset()).rejects.toBe(resetNeedsConfirm);

    expect(events.slice(from)).toStrictEqual(["unregister node", "register node"]);
    expect(tab.otherTabSaved.getSnapshot()).toBe(true);
    expect(await savedFiles(factory)).toMatchObject({ "b.js": "別のタブの変更" });
  });
});
