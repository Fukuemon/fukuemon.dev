import { afterEach, describe, expect, it, vi } from "vitest";

import { bootWithBackend } from "../runtime";
import { createFakeLocks, createFakePage, createFakeVm } from "../test/fake-vm";
import { createBackend, type LaunchOptions, type UnkernelDependencies } from "./backend";
import { COMMIT_TIMEOUT_MS, type DiskId, type DiskRecord } from "./disk";
import type { Manifest } from "./manifest";
import type { VmDataDisk } from "./vm";

const manifest = (osId: string): Manifest => ({
  osId,
  nmId: "nm1",
  unkernelVersion: "0.3.0",
  os: { path: "os.erofs" },
  nm: { path: "nm.erofs" },
  kernel: { path: "kernel.wasm" },
  notice: { os: "n", nm: "n", kernel: "n" },
  sbom: { os: "s", nm: "s", kernel: "s" },
});

const options = { previewOrigin: "https://preview.example/", materialId: "m" };

function setup(
  overrides: {
    reply?: Parameters<typeof createFakeVm>[0];
    record?: DiskRecord | undefined;
    /** 起動ごとのデータディスクの状態。足りない起動は、永続にする。 */
    dataDisks?: VmDataDisk[];
    /** 1 回の起動にかかる時間。 */
    launchMs?: number;
    osId?: string;
    isolated?: boolean;
    supported?: boolean;
    writeRecord?: (
      materialId: string,
      value: DiskRecord,
      save: (next: DiskRecord) => void,
    ) => Promise<void>;
    removeDisk?: (disk: DiskId) => Promise<void>;
  } = {},
) {
  const calls: string[] = [];
  const fake = createFakeVm({ ...overrides.reply, calls });
  const page = createFakePage();
  const { held, locks } = createFakeLocks(calls);
  const launched: LaunchOptions[] = [];
  const dataDisks = [...(overrides.dataDisks ?? [])];
  let record = overrides.record;
  const dependencies: UnkernelDependencies = {
    checkSupport: async () => ({ ok: overrides.supported ?? true }),
    isIsolated: () => overrides.isolated ?? true,
    fetchManifest: async () => manifest(overrides.osId ?? "os1"),
    launch: async (launch) => {
      launched.push(launch);
      const { launchMs } = overrides;
      if (launchMs) await new Promise((resolve) => setTimeout(resolve, launchMs));
      calls.push("launched");
      const dataDisk = launch.disk && (dataDisks.shift() ?? { persistent: true });
      return { ...fake.vm, dataDisk };
    },
    removeDisk: async (disk) => {
      if (overrides.removeDisk) {
        await overrides.removeDisk(disk);
        return;
      }
      calls.push(`remove ${disk.name}`);
    },
    diskStore: {
      read: async () => record,
      write: async (id, value) => {
        if (overrides.writeRecord) {
          await overrides.writeRecord(id, value, (next) => {
            record = next;
          });
          return;
        }
        record = value;
      },
    },
    locks,
    page,
  };
  const backend = createBackend(dependencies, options);
  const notices: string[] = [];
  const stages: string[] = [];
  const boot = async () => {
    const instance = await backend.boot({
      files: { "src/app.js": "a", "package.json": "{}" },
      previewScript: "",
      database: false,
      onStage: (stage) => stages.push(stage),
      onNotice: (notice) => {
        calls.push(`notice ${notice}`);
        notices.push(notice);
      },
    });
    await instance.commit?.();
    return instance;
  };
  return {
    ...fake,
    backend,
    boot,
    calls,
    page,
    held,
    launched,
    notices,
    stages,
    record: () => record,
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("起動できるかの判定", () => {
  it.each([
    [{ isolated: false }, { supported: false, reason: "not-isolated" }],
    [{ supported: false }, { supported: false, reason: "unsupported-engine" }],
    [{}, { supported: true }],
  ])("%o", async (overrides, expected) => {
    expect(await setup(overrides).backend.isSupported()).toStrictEqual(expected);
  });

  it("起動できないときは、BootError の理由にする", async () => {
    const { backend, launched } = setup({ supported: false });
    await expect(bootWithBackend(backend, { files: {} })).rejects.toMatchObject({
      reason: "unsupported-engine",
    });
    expect(launched).toStrictEqual([]);
  });
});

describe("ディスクと知らせ", () => {
  it("ロックを取れたときは、1 世代目を開いて記録し、知らせを出さない", async () => {
    const context = setup();
    await context.boot();
    expect(context.launched[0]?.disk).toStrictEqual({ name: "node-m~1", version: "os1.nm1" });
    expect(context.record()).toMatchObject({ name: "node-m~1", stale: [] });
    expect(context.notices).toStrictEqual([]);
    expect(context.stages).toStrictEqual(["disk", "kernel"]);
  });

  it("別のタブがロックを持つときは、ディスクを付けず、overlay を tmpfs に置いて知らせる", async () => {
    const context = setup();
    context.held.add("fukuemon-node-disk:m");
    await context.boot();
    expect(context.launched[0]?.disk).toBeUndefined();
    expect(context.execs[0]?.args[1]).toContain("upperdir=/run/nm-upper");
    expect(context.notices).toStrictEqual(["not-persisted"]);
    expect(context.record()).toBeUndefined();
  });

  it("版が変わったときは、新しい世代を開き、起動の後に 1 回知らせてから古いディスクを消す", async () => {
    const context = setup({
      osId: "os2",
      record: { name: "node-m~3", version: "os1.nm1", stale: [] },
    });
    const instance = await context.boot();
    expect(context.launched[0]?.disk).toStrictEqual({ name: "node-m~4", version: "os2.nm1" });
    expect(context.calls).toStrictEqual(["launched", "notice packages-reset", "remove node-m~3"]);
    await instance.teardown();
    await context.boot();
    expect(context.notices).toStrictEqual(["packages-reset"]);
    expect(context.launched[1]?.disk?.name).toBe("node-m~5");
  });

  it("ディスクを付けない起動の後の再起動も、世代を進める", async () => {
    const context = setup({ record: { name: "node-m~3", version: "os1.nm1", stale: [] } });
    context.held.add("fukuemon-node-disk:m");
    const instance = await context.boot();
    await instance.teardown();
    context.held.clear();
    await context.boot();
    expect(context.launched[1]?.disk?.name).toBe("node-m~4");
  });

  it("別のタブが使用中だった後に起動し直して古いディスクを消すときは、packages-reset-after-failure を知らせる", async () => {
    const context = setup({ record: { name: "node-m~3", version: "os1.nm1", stale: [] } });
    context.held.add("fukuemon-node-disk:m");
    const first = await context.boot();
    expect(context.notices).toStrictEqual(["not-persisted"]);
    await first.teardown();
    context.held.clear();
    const second = await context.boot();
    expect(context.launched[1]?.disk).toStrictEqual({ name: "node-m~4", version: "os1.nm1" });
    expect(context.calls).toContain("remove node-m~3");
    expect(context.notices).toStrictEqual(["not-persisted", "packages-reset-after-failure"]);
    await second.teardown();
  });

  it("起動に失敗したときは、ロックを放し、記録を書き換えない", async () => {
    const context = setup({ reply: { reply: () => ({ exitCode: 1, stderr: "mount" }) } });
    await expect(context.boot()).rejects.toThrow("mount");
    await vi.waitFor(() => expect(context.held.size).toBe(0));
    expect(context.calls).toContain("stop");
    expect(context.record()).toBeUndefined();
    context.calls.length = 0;
    context.page.target.dispatchEvent(new Event("pagehide"));
    expect(context.calls).toStrictEqual([]);
  });
});

const inUse: VmDataDisk = {
  persistent: false,
  notice:
    "disk: open elsewhere; this tab's /data is a fresh disk in memory (changes are not saved)",
};

const refused: VmDataDisk = { persistent: false, notice: "the browser refused OPFS" };

/** 使用中の起動は、約 5.1 秒かかる。 */
const LAUNCH_MS = 5100;

describe("永続にできないデータディスク", () => {
  const run = async (overrides: Parameters<typeof setup>[0], ms: number) => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const context = setup(overrides);
    const booting = context.boot();
    await vi.advanceTimersByTimeAsync(ms);
    await booting;
    return { ...context, warn };
  };

  it("使用中のカーネルは止めてから起動し直し、開けたら記録して時間を残す", async () => {
    const context = await run({ dataDisks: [inUse], launchMs: LAUNCH_MS }, 2 * LAUNCH_MS + 10);
    expect(context.calls.slice(0, 4)).toStrictEqual(["launched", "stop", "exited", "launched"]);
    expect(context.launched.map(({ disk }) => disk?.name)).toStrictEqual(["node-m~1", "node-m~1"]);
    expect(context.record()).toMatchObject({ name: "node-m~1" });
    expect(context.notices).toStrictEqual([]);
    expect(context.warn).toHaveBeenCalledWith(expect.stringContaining("retry=10210ms attempts=1"));
  });

  it("次の起動が 15 秒を超えるときは、起動し直さず、記録を書かずに知らせる", async () => {
    const context = await run(
      { dataDisks: [inUse, inUse, inUse], launchMs: LAUNCH_MS },
      2 * LAUNCH_MS + 10,
    );
    expect(context.launched).toHaveLength(2);
    expect(context.record()).toBeUndefined();
    expect(context.notices).toStrictEqual(["not-persisted"]);
    expect(context.execs[0]?.args[1]).toContain("upperdir=/run/nm-upper");
    expect(context.warn).toHaveBeenCalledWith(expect.stringContaining("attempts=1"));
  });

  it("起動が速くても、起動し直すのは 2 回までである", async () => {
    const context = await run({ dataDisks: [inUse, inUse, inUse, inUse] }, 100);
    expect(context.launched).toHaveLength(3);
    expect(context.warn).toHaveBeenCalledWith(expect.stringContaining("attempts=2"));
  });

  it("ブラウザの制限では、起動し直さず、記録を書かずに知らせる", async () => {
    const context = await run({ dataDisks: [refused] }, 100);
    expect(context.launched).toHaveLength(1);
    expect(context.record()).toBeUndefined();
    expect(context.notices).toStrictEqual(["not-persisted-browser"]);
    expect(context.warn).not.toHaveBeenCalled();
  });

  it("版が変わっても、記録と古いディスクはそのままにする", async () => {
    const record = { name: "node-m~3", version: "os1.nm1", stale: [] };
    const context = await run({ osId: "os2", record, dataDisks: [refused] }, 100);
    expect(context.record()).toStrictEqual(record);
    expect(context.calls).toStrictEqual(["launched", "notice not-persisted-browser"]);
  });
});

describe("起動の中止", () => {
  const aborted = new Error("aborted");

  const bootWith = (context: ReturnType<typeof setup>, signal: AbortSignal) =>
    context.backend.boot({
      files: {},
      previewScript: "",
      database: false,
      onStage: (stage) => context.stages.push(stage),
      signal,
    });

  it("中止した後は、段階を知らせず、起動しない", async () => {
    const context = setup();
    const abort = new AbortController();
    abort.abort(aborted);
    await expect(bootWith(context, abort.signal)).rejects.toBe(aborted);
    expect([context.stages, context.launched, context.held.size]).toStrictEqual([[], [], 0]);
  });

  it("起点の JSON を読む間に中止したときは、ロックを取らない", async () => {
    const context = setup();
    const abort = new AbortController();
    const booting = bootWith(context, abort.signal);
    abort.abort(aborted);
    await expect(booting).rejects.toBe(aborted);
    expect([context.launched, context.calls]).toStrictEqual([[], []]);
  });

  it("使用中のカーネルを止める間に中止したときは、起動し直さずにロックを放す", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const context = setup({ dataDisks: [inUse] });
    const abort = new AbortController();
    const result = expect(bootWith(context, abort.signal)).rejects.toBe(aborted);
    await vi.waitFor(() => expect(context.calls).toContain("stop"));
    abort.abort(aborted);
    await vi.advanceTimersByTimeAsync(10);
    await result;
    expect(context.launched).toHaveLength(1);
    expect(context.held.size).toBe(0);
  });

  it("起動の上限を過ぎた後に仮想マシンが起動したときは、停止を待ってロックを放す", async () => {
    vi.useFakeTimers();
    const context = setup();
    let started!: () => void;
    const gate = new Promise<void>((resolve) => (started = resolve));
    const launched = vi.fn();
    const fake = createFakeVm({ calls: context.calls });
    const locks = createFakeLocks(context.calls);
    const backend = createBackend(
      {
        checkSupport: async () => ({ ok: true }),
        isIsolated: () => true,
        fetchManifest: async () => manifest("os1"),
        launch: async () => {
          launched();
          await gate;
          return fake.vm;
        },
        removeDisk: async () => undefined,
        diskStore: { read: async () => undefined, write: async () => undefined },
        locks: locks.locks,
        page: createFakePage(),
      },
      options,
    );
    const result = expect(bootWithBackend(backend, { files: {} }, 1000)).rejects.toMatchObject({
      reason: "timeout",
    });
    await vi.advanceTimersByTimeAsync(1000);
    await result;
    expect(launched).toHaveBeenCalled();
    started();
    await vi.advanceTimersByTimeAsync(10);
    expect(context.calls).toStrictEqual(["stop", "exited", "released"]);
    expect(fake.execs).toStrictEqual([]);
  });
});

describe("失敗した起動のディスク", () => {
  const mountFailsOnce = () => {
    let failed = false;
    return (file: string, args: readonly string[]) => {
      if (failed || file !== "sh" || !args[1]?.includes("mount -t tmpfs")) return undefined;
      failed = true;
      return { exitCode: 1, stderr: "mount" };
    };
  };

  it.each([
    ["記録が無いとき", undefined, ["node-m~1", "node-m~2"], []],
    [
      "記録があるとき",
      { name: "node-m~3", version: "os1.nm1", stale: [] },
      ["node-m~3", "node-m~4"],
      ["packages-reset-after-failure"],
    ],
  ])("%s は、次の世代を開き、失敗した世代を消す", async (_, record, names, notices) => {
    const context = setup({ reply: { reply: mountFailsOnce() }, ...(record && { record }) });
    await expect(context.boot()).rejects.toThrow("mount");
    await context.boot();
    expect(context.launched.map(({ disk }) => disk?.name)).toStrictEqual(names);
    expect(context.calls).toContain(`remove ${names[0]}`);
    expect(context.record()).toMatchObject({ name: names[1], stale: [] });
    expect(context.notices).toStrictEqual(notices);
  });

  const record = { name: "node-m~3", version: "os1.nm1", stale: [] };

  it.each([
    ["版も変わったとき", { osId: "os2" }, ["packages-reset"]],
    ["ディスクが永続でないとき", { dataDisks: [refused, refused] }, ["not-persisted-browser"]],
  ])("%s は、失敗の後の知らせを出さない", async (_, overrides, notices) => {
    const context = setup({ reply: { reply: mountFailsOnce() }, record, ...overrides });
    await expect(context.boot()).rejects.toThrow("mount");
    await context.boot();
    expect(context.notices).toStrictEqual(notices);
  });

  it("起動が完了した後の起動し直しは、失敗を挟んでも知らせない", async () => {
    let fail = false;
    const failsOnce = mountFailsOnce();
    const context = setup({
      record,
      reply: { reply: (file, args) => (fail ? failsOnce(file, args) : undefined) },
    });
    await (await context.boot()).teardown();
    await (await context.boot()).teardown();
    fail = true;
    await expect(context.boot()).rejects.toThrow("mount");
    await context.boot();
    expect(context.notices).toStrictEqual([]);
  });
});

describe("時間切れの後の知らせ", () => {
  const record: DiskRecord = { name: "node-m~3", version: "os1.nm1", stale: [] };

  it("経路 1: ファイル一覧の読み込みで時間切れになった後に同じ backend で起動し直すと、追加のパッケージが消えたことを 1 回知らせる", async () => {
    vi.useFakeTimers();
    let releaseFind!: () => void;
    let blocked = false;
    const context = setup({
      record,
      reply: {
        reply: (file) => {
          if (blocked || file !== "find") return undefined;
          blocked = true;
          return new Promise<undefined>((resolve) => {
            releaseFind = () => resolve(undefined);
          });
        },
      },
    });
    const notices: string[] = [];
    const first = expect(
      bootWithBackend(
        context.backend,
        { files: { "src/app.js": "a" }, onNotice: (notice) => notices.push(notice) },
        1000,
      ),
    ).rejects.toMatchObject({ reason: "timeout" });
    await vi.advanceTimersByTimeAsync(1000);
    await first;
    releaseFind();
    await vi.advanceTimersByTimeAsync(20);
    expect(notices).toStrictEqual([]);
    expect(context.record()).toStrictEqual(record);

    const runtime = await bootWithBackend(
      context.backend,
      { files: { "src/app.js": "a" }, onNotice: (notice) => notices.push(notice) },
      1000,
    );
    expect(notices).toStrictEqual(["packages-reset-after-failure"]);
    expect(context.calls).toContain("remove node-m~3");
    const disposed = runtime.dispose();
    await vi.advanceTimersByTimeAsync(20);
    await disposed;
  });

  it("経路 2: 版が変わった後の初期ファイル書き込みで時間切れになり、書き込みが終わった後に新しい backend で起動すると、1 回知らせる", async () => {
    vi.useFakeTimers();
    let releaseWrite!: () => void;
    let blocked = false;
    const firstContext = setup({
      osId: "os2",
      record,
      reply: {
        reply: (file, args) => {
          if (blocked || file !== "sh" || !args.includes("/work/src/app.js")) return undefined;
          blocked = true;
          return new Promise<undefined>((resolve) => {
            releaseWrite = () => resolve(undefined);
          });
        },
      },
    });
    const firstNotices: string[] = [];
    const first = expect(
      bootWithBackend(
        firstContext.backend,
        { files: { "src/app.js": "a" }, onNotice: (notice) => firstNotices.push(notice) },
        1000,
      ),
    ).rejects.toMatchObject({ reason: "timeout" });
    await vi.advanceTimersByTimeAsync(1000);
    await first;
    releaseWrite();
    await vi.advanceTimersByTimeAsync(20);
    expect(firstNotices).toStrictEqual([]);
    expect(firstContext.record()).toStrictEqual(record);
    expect(firstContext.calls).not.toContain("remove node-m~3");
    expect(firstContext.held.size).toBe(0);

    const secondContext = setup({ osId: "os2", record: firstContext.record() });
    const secondNotices: string[] = [];
    const runtime = await bootWithBackend(
      secondContext.backend,
      { files: { "src/app.js": "a" }, onNotice: (notice) => secondNotices.push(notice) },
      1000,
    );
    expect(secondNotices).toStrictEqual(["packages-reset"]);
    expect(secondContext.calls).toContain("remove node-m~3");
    const disposed = runtime.dispose();
    await vi.advanceTimersByTimeAsync(20);
    await disposed;
  });

  it("経路 1（読み込み直し）: 版が変わった後のファイル一覧の読み込みで時間切れになり、新しい backend で起動すると、1 回知らせる", async () => {
    vi.useFakeTimers();
    let releaseFind!: () => void;
    let blocked = false;
    const firstContext = setup({
      osId: "os2",
      record,
      reply: {
        reply: (file) => {
          if (blocked || file !== "find") return undefined;
          blocked = true;
          return new Promise<undefined>((resolve) => {
            releaseFind = () => resolve(undefined);
          });
        },
      },
    });
    const firstNotices: string[] = [];
    const first = expect(
      bootWithBackend(
        firstContext.backend,
        { files: { "src/app.js": "a" }, onNotice: (notice) => firstNotices.push(notice) },
        1000,
      ),
    ).rejects.toMatchObject({ reason: "timeout" });
    await vi.advanceTimersByTimeAsync(1000);
    await first;
    releaseFind();
    await vi.advanceTimersByTimeAsync(20);
    expect(firstNotices).toStrictEqual([]);
    expect(firstContext.record()).toStrictEqual(record);
    expect(firstContext.calls).not.toContain("remove node-m~3");

    const secondContext = setup({ osId: "os2", record: firstContext.record() });
    const secondNotices: string[] = [];
    const runtime = await bootWithBackend(
      secondContext.backend,
      { files: { "src/app.js": "a" }, onNotice: (notice) => secondNotices.push(notice) },
      1000,
    );
    expect(secondNotices).toStrictEqual(["packages-reset"]);
    expect(secondContext.calls).toContain("remove node-m~3");
    const disposed = runtime.dispose();
    await vi.advanceTimersByTimeAsync(20);
    await disposed;
  });

  it("経路 2（guest の書き込み途中）: 時間切れになった後は残りの書き込みへ進まず、記録と古いディスクをそのままにする", async () => {
    vi.useFakeTimers();
    let releaseGuest!: () => void;
    let blocked = false;
    const context = setup({
      osId: "os2",
      record,
      reply: {
        reply: (file, args) => {
          if (blocked || file !== "sh" || !args.includes("/tmp/fukuemon-playground/http-trace.cjs"))
            return undefined;
          blocked = true;
          return new Promise<undefined>((resolve) => {
            releaseGuest = () => resolve(undefined);
          });
        },
      },
    });
    const notices: string[] = [];
    const first = expect(
      bootWithBackend(
        context.backend,
        { files: { "src/app.js": "a" }, onNotice: (notice) => notices.push(notice) },
        1000,
      ),
    ).rejects.toMatchObject({ reason: "timeout" });
    await vi.advanceTimersByTimeAsync(1000);
    await first;
    releaseGuest();
    await vi.advanceTimersByTimeAsync(20);
    expect(notices).toStrictEqual([]);
    expect(context.record()).toStrictEqual(record);
    expect(context.calls).not.toContain("remove node-m~3");
    expect(
      context.execs.some((exec) => exec.args.includes("/tmp/fukuemon-playground/ports.json")),
    ).toBe(false);
    expect(context.held.size).toBe(0);
  });

  it("起動が完了した後に起動し直したときは、途中に時間切れを挟んでも知らせを出さない", async () => {
    vi.useFakeTimers();
    let releaseFind: (() => void) | undefined;
    let blockNextFind = false;
    const context = setup({
      record,
      reply: {
        reply: (file) => {
          if (!blockNextFind || file !== "find") return undefined;
          blockNextFind = false;
          return new Promise<undefined>((resolve) => {
            releaseFind = () => resolve(undefined);
          });
        },
      },
    });
    const notices: string[] = [];
    const first = await bootWithBackend(
      context.backend,
      { files: { "src/app.js": "a" }, onNotice: (notice) => notices.push(notice) },
      1000,
    );
    const firstDispose = first.dispose();
    await vi.advanceTimersByTimeAsync(20);
    await firstDispose;

    const second = await bootWithBackend(
      context.backend,
      { files: { "src/app.js": "a" }, onNotice: (notice) => notices.push(notice) },
      1000,
    );
    const secondDispose = second.dispose();
    await vi.advanceTimersByTimeAsync(20);
    await secondDispose;

    blockNextFind = true;
    const third = expect(
      bootWithBackend(
        context.backend,
        { files: { "src/app.js": "a" }, onNotice: (notice) => notices.push(notice) },
        1000,
      ),
    ).rejects.toMatchObject({ reason: "timeout" });
    await vi.advanceTimersByTimeAsync(1000);
    await third;
    releaseFind?.();
    await vi.advanceTimersByTimeAsync(20);

    const fourth = await bootWithBackend(
      context.backend,
      { files: { "src/app.js": "a" }, onNotice: (notice) => notices.push(notice) },
      1000,
    );
    expect(notices).toStrictEqual([]);
    const fourthDispose = fourth.dispose();
    await vi.advanceTimersByTimeAsync(20);
    await fourthDispose;
  });

  it("時間切れの直後にディスクなしで起動し、停止完了後にもう一度起動し直すと、packages-reset-after-failure を知らせる", async () => {
    vi.useFakeTimers();
    let releaseWrite!: () => void;
    let blocked = false;
    const context = setup({
      record,
      reply: {
        reply: (file, args) => {
          if (blocked || file !== "sh" || !args.includes("/work/src/app.js")) return undefined;
          blocked = true;
          return new Promise<undefined>((resolve) => {
            releaseWrite = () => resolve(undefined);
          });
        },
      },
    });
    const firstNotices: string[] = [];
    const first = expect(
      bootWithBackend(
        context.backend,
        { files: { "src/app.js": "a" }, onNotice: (notice) => firstNotices.push(notice) },
        1000,
      ),
    ).rejects.toMatchObject({ reason: "timeout" });
    await vi.advanceTimersByTimeAsync(1000);
    await first;
    expect(firstNotices).toStrictEqual([]);
    expect(context.held.size).toBe(1);

    const secondNotices: string[] = [];
    const second = await bootWithBackend(
      context.backend,
      { files: { "src/app.js": "a" }, onNotice: (notice) => secondNotices.push(notice) },
      1000,
    );
    expect(secondNotices).toStrictEqual(["not-persisted"]);
    expect(context.launched[1]?.disk).toBeUndefined();
    const secondDispose = second.dispose();
    await vi.advanceTimersByTimeAsync(20);
    await secondDispose;

    releaseWrite();
    await vi.advanceTimersByTimeAsync(20);
    expect(context.held.size).toBe(0);

    const thirdNotices: string[] = [];
    const third = await bootWithBackend(
      context.backend,
      { files: { "src/app.js": "a" }, onNotice: (notice) => thirdNotices.push(notice) },
      1000,
    );
    expect(context.launched[2]?.disk).toStrictEqual({ name: "node-m~4", version: "os1.nm1" });
    expect(context.calls).toContain("remove node-m~3");
    expect(thirdNotices).toStrictEqual(["packages-reset-after-failure"]);
    const thirdDispose = third.dispose();
    await vi.advanceTimersByTimeAsync(20);
    await thirdDispose;
  });
});

describe("確定の処理の上限", () => {
  const record: DiskRecord = { name: "node-m~3", version: "os1.nm1", stale: [] };

  it("記録の書き込みが終わらない場合も起動を終え、前のディスクを消さず、次に記録どおりのディスクを開く", async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const firstContext = setup({
      record,
      writeRecord: () => new Promise(() => undefined),
    });
    const booting = bootWithBackend(firstContext.backend, { files: { "src/app.js": "a" } }, 1000);
    await vi.advanceTimersByTimeAsync(COMMIT_TIMEOUT_MS);
    const first = await booting;
    expect(warn).toHaveBeenCalledWith("ディスクの確定が終わらない", expect.any(Error));
    expect(firstContext.record()).toStrictEqual(record);
    expect(firstContext.calls).not.toContain("remove node-m~3");
    const firstDispose = first.dispose();
    await vi.advanceTimersByTimeAsync(20);
    await firstDispose;

    const secondContext = setup({ record: firstContext.record() });
    const second = await bootWithBackend(
      secondContext.backend,
      { files: { "src/app.js": "a" } },
      1000,
    );
    expect(secondContext.launched[0]?.disk).toStrictEqual({
      name: "node-m~3",
      version: "os1.nm1",
    });
    expect(secondContext.record()).toStrictEqual(record);
    const secondDispose = second.dispose();
    await vi.advanceTimersByTimeAsync(20);
    await secondDispose;
  });

  it("版が変わったときに記録の書き込みが終わらない場合も起動を終え、前のディスクを消さず、次の起動で記録と削除を済ませる", async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const firstContext = setup({
      osId: "os2",
      record,
      writeRecord: () => new Promise(() => undefined),
    });
    const firstNotices: string[] = [];
    const booting = bootWithBackend(
      firstContext.backend,
      { files: { "src/app.js": "a" }, onNotice: (notice) => firstNotices.push(notice) },
      1000,
    );
    await vi.advanceTimersByTimeAsync(COMMIT_TIMEOUT_MS);
    const first = await booting;
    expect(warn).toHaveBeenCalledWith("ディスクの確定が終わらない", expect.any(Error));
    expect(firstNotices).toStrictEqual(["packages-reset"]);
    expect(firstContext.record()).toStrictEqual(record);
    expect(firstContext.calls).not.toContain("remove node-m~3");
    const firstDispose = first.dispose();
    await vi.advanceTimersByTimeAsync(20);
    await firstDispose;

    const secondContext = setup({ osId: "os2", record: firstContext.record() });
    const secondNotices: string[] = [];
    const second = await bootWithBackend(
      secondContext.backend,
      { files: { "src/app.js": "a" }, onNotice: (notice) => secondNotices.push(notice) },
      1000,
    );
    expect(secondNotices).toStrictEqual(["packages-reset"]);
    expect(secondContext.launched[0]?.disk).toStrictEqual({
      name: "node-m~4",
      version: "os2.nm1",
    });
    expect(secondContext.record()).toStrictEqual({
      name: "node-m~4",
      version: "os2.nm1",
      stale: [],
    });
    expect(secondContext.calls).toContain("remove node-m~3");
    const secondDispose = second.dispose();
    await vi.advanceTimersByTimeAsync(20);
    await secondDispose;
  });

  it("前のディスクの削除が終わらない場合も起動を終え、次に記録のディスクを開いて古いディスクを消す", async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    let releaseRemove!: () => void;
    const firstContext = setup({
      osId: "os2",
      record,
      removeDisk: (disk) => {
        firstContext.calls.push(`remove-start ${disk.name}`);
        return new Promise<void>((resolve) => {
          releaseRemove = resolve;
        });
      },
    });
    const firstNotices: string[] = [];
    const booting = bootWithBackend(
      firstContext.backend,
      { files: { "src/app.js": "a" }, onNotice: (notice) => firstNotices.push(notice) },
      1000,
    );
    await vi.advanceTimersByTimeAsync(COMMIT_TIMEOUT_MS);
    const first = await booting;
    expect(warn).toHaveBeenCalledWith("ディスクの確定が終わらない", expect.any(Error));
    expect(firstNotices).toStrictEqual(["packages-reset"]);
    expect(firstContext.calls).toContain("remove-start node-m~3");
    expect(firstContext.record()).toStrictEqual({
      name: "node-m~4",
      version: "os2.nm1",
      stale: [{ name: "node-m~3", version: "os1.nm1" }],
    });
    const firstDispose = first.dispose();
    await vi.advanceTimersByTimeAsync(20);
    await firstDispose;

    releaseRemove();
    await vi.advanceTimersByTimeAsync(0);
    expect(firstContext.record()).toStrictEqual({
      name: "node-m~4",
      version: "os2.nm1",
      stale: [{ name: "node-m~3", version: "os1.nm1" }],
    });

    const secondContext = setup({ osId: "os2", record: firstContext.record() });
    const secondNotices: string[] = [];
    const second = await bootWithBackend(
      secondContext.backend,
      { files: { "src/app.js": "a" }, onNotice: (notice) => secondNotices.push(notice) },
      1000,
    );
    expect(secondContext.launched[0]?.disk).toStrictEqual({
      name: "node-m~4",
      version: "os2.nm1",
    });
    expect(secondContext.calls).toContain("remove node-m~3");
    expect(secondContext.record()).toStrictEqual({
      name: "node-m~4",
      version: "os2.nm1",
      stale: [],
    });
    expect(secondNotices).toStrictEqual([]);
    const secondDispose = second.dispose();
    await vi.advanceTimersByTimeAsync(20);
    await secondDispose;
  });

  it("上限を超えた後に記録が書けた場合も、記録を書き終える前には古いディスクを消さず、次に記録のディスクを開く", async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    let finishWrite!: () => void;
    const firstContext = setup({
      osId: "os2",
      record,
      writeRecord: (_, value, save) =>
        new Promise<void>((resolve) => {
          finishWrite = () => {
            save(value);
            firstContext.calls.push(`written ${value.name}`);
            resolve();
          };
        }),
    });
    const booting = bootWithBackend(firstContext.backend, { files: { "src/app.js": "a" } }, 1000);
    await vi.advanceTimersByTimeAsync(COMMIT_TIMEOUT_MS);
    const first = await booting;
    expect(warn).toHaveBeenCalledWith("ディスクの確定が終わらない", expect.any(Error));
    expect(firstContext.record()).toStrictEqual(record);
    expect(firstContext.calls).not.toContain("remove node-m~3");

    finishWrite();
    await vi.advanceTimersByTimeAsync(0);
    expect(firstContext.record()).toStrictEqual({
      name: "node-m~4",
      version: "os2.nm1",
      stale: [{ name: "node-m~3", version: "os1.nm1" }],
    });
    expect(firstContext.calls).not.toContain("remove node-m~3");

    const firstDispose = first.dispose();
    await vi.advanceTimersByTimeAsync(20);
    await firstDispose;

    const secondContext = setup({ osId: "os2", record: firstContext.record() });
    const second = await bootWithBackend(
      secondContext.backend,
      { files: { "src/app.js": "a" } },
      1000,
    );
    expect(secondContext.launched[0]?.disk).toStrictEqual({
      name: "node-m~4",
      version: "os2.nm1",
    });
    expect(secondContext.calls).toContain("remove node-m~3");
    expect(secondContext.record()).toStrictEqual({
      name: "node-m~4",
      version: "os2.nm1",
      stale: [],
    });
    const secondDispose = second.dispose();
    await vi.advanceTimersByTimeAsync(20);
    await secondDispose;
  });

  it("古いディスクを削除した後の 2 回目の記録の書き込みが終わらない場合も起動を終え、stale を残し、読み込み直すと記録のディスクを開く", async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    let writeCount = 0;
    const firstContext = setup({
      osId: "os2",
      record,
      writeRecord: (_, value, save) => {
        writeCount += 1;
        if (writeCount === 1) {
          save(value);
          return Promise.resolve();
        }
        return new Promise(() => undefined);
      },
    });
    const booting = bootWithBackend(firstContext.backend, { files: { "src/app.js": "a" } }, 1000);
    await vi.advanceTimersByTimeAsync(COMMIT_TIMEOUT_MS);
    const first = await booting;
    expect(warn).toHaveBeenCalledWith("ディスクの確定が終わらない", expect.any(Error));
    expect(firstContext.calls).toContain("remove node-m~3");
    expect(firstContext.record()).toStrictEqual({
      name: "node-m~4",
      version: "os2.nm1",
      stale: [{ name: "node-m~3", version: "os1.nm1" }],
    });
    const firstDispose = first.dispose();
    await vi.advanceTimersByTimeAsync(20);
    await firstDispose;

    const secondContext = setup({ osId: "os2", record: firstContext.record() });
    const second = await bootWithBackend(
      secondContext.backend,
      { files: { "src/app.js": "a" } },
      1000,
    );
    expect(secondContext.launched[0]?.disk).toStrictEqual({
      name: "node-m~4",
      version: "os2.nm1",
    });
    expect(secondContext.record()).toStrictEqual({
      name: "node-m~4",
      version: "os2.nm1",
      stale: [],
    });
    const secondDispose = second.dispose();
    await vi.advanceTimersByTimeAsync(20);
    await secondDispose;
  });

  it("2 回目の記録の書き込みが 5 秒を超えた後に終わる場合は、stale が空になり、読み込み直すと記録のディスクを開く", async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    let writeCount = 0;
    let finishSecondWrite!: () => void;
    const firstContext = setup({
      osId: "os2",
      record,
      writeRecord: (_, value, save) => {
        writeCount += 1;
        if (writeCount === 1) {
          save(value);
          return Promise.resolve();
        }
        return new Promise<void>((resolve) => {
          finishSecondWrite = () => {
            save(value);
            resolve();
          };
        });
      },
    });
    const booting = bootWithBackend(firstContext.backend, { files: { "src/app.js": "a" } }, 1000);
    await vi.advanceTimersByTimeAsync(COMMIT_TIMEOUT_MS);
    const first = await booting;
    expect(warn).toHaveBeenCalledWith("ディスクの確定が終わらない", expect.any(Error));
    expect(firstContext.calls).toContain("remove node-m~3");
    expect(firstContext.record()).toStrictEqual({
      name: "node-m~4",
      version: "os2.nm1",
      stale: [{ name: "node-m~3", version: "os1.nm1" }],
    });

    finishSecondWrite();
    await vi.advanceTimersByTimeAsync(0);
    expect(firstContext.record()).toStrictEqual({
      name: "node-m~4",
      version: "os2.nm1",
      stale: [],
    });
    const firstDispose = first.dispose();
    await vi.advanceTimersByTimeAsync(20);
    await firstDispose;

    const secondContext = setup({ osId: "os2", record: firstContext.record() });
    const second = await bootWithBackend(
      secondContext.backend,
      { files: { "src/app.js": "a" } },
      1000,
    );
    expect(secondContext.launched[0]?.disk).toStrictEqual({
      name: "node-m~4",
      version: "os2.nm1",
    });
    expect(secondContext.calls).not.toContain("remove node-m~3");
    expect(secondContext.record()).toStrictEqual({
      name: "node-m~4",
      version: "os2.nm1",
      stale: [],
    });
    const secondDispose = second.dispose();
    await vi.advanceTimersByTimeAsync(20);
    await secondDispose;
  });

  it("1 回目の記録の書き込みが終わらずに上限を超えた後、同じ backend で起動し直すと、新しいディスクを開き記録と前回のディスクの両方を消す", async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    let blockWrite = true;
    const context = setup({
      osId: "os2",
      record,
      writeRecord: (_, value, save) => {
        if (blockWrite) return new Promise(() => undefined);
        save(value);
        return Promise.resolve();
      },
    });
    const booting = bootWithBackend(context.backend, { files: { "src/app.js": "a" } }, 1000);
    await vi.advanceTimersByTimeAsync(COMMIT_TIMEOUT_MS);
    const first = await booting;
    expect(warn).toHaveBeenCalledWith("ディスクの確定が終わらない", expect.any(Error));
    expect(context.launched[0]?.disk).toStrictEqual({ name: "node-m~4", version: "os2.nm1" });
    expect(context.record()).toStrictEqual(record);
    expect(context.calls).not.toContain("remove node-m~3");
    const firstDispose = first.dispose();
    await vi.advanceTimersByTimeAsync(20);
    await firstDispose;

    blockWrite = false;
    const second = await bootWithBackend(context.backend, { files: { "src/app.js": "a" } }, 1000);
    expect(context.launched[1]?.disk).toStrictEqual({ name: "node-m~5", version: "os2.nm1" });
    expect(context.calls).toContain("remove node-m~3");
    expect(context.calls).toContain("remove node-m~4");
    expect(context.record()).toStrictEqual({
      name: "node-m~5",
      version: "os2.nm1",
      stale: [],
    });
    const secondDispose = second.dispose();
    await vi.advanceTimersByTimeAsync(20);
    await secondDispose;
  });

  it("古いディスクの削除を待つ間に、知らせが既に出ている", async () => {
    vi.useFakeTimers();
    let releaseRemove!: () => void;
    let removeStarted = false;
    const context = setup({
      osId: "os2",
      record,
      removeDisk: () => {
        removeStarted = true;
        return new Promise<void>((resolve) => {
          releaseRemove = resolve;
        });
      },
    });
    const notices: string[] = [];
    const booting = bootWithBackend(
      context.backend,
      { files: { "src/app.js": "a" }, onNotice: (notice) => notices.push(notice) },
      1000,
    );
    await vi.waitFor(() => expect(removeStarted).toBe(true));
    expect(notices).toStrictEqual(["packages-reset"]);

    releaseRemove();
    const runtime = await booting;
    expect(notices).toStrictEqual(["packages-reset"]);
    const disposed = runtime.dispose();
    await vi.advanceTimersByTimeAsync(20);
    await disposed;
  });
});

describe("vm.sync() と teardown", () => {
  const syncs = (calls: string[]) => calls.filter((call) => call === "sync").length;

  it("files.writeFile の 2 秒後、隠れたとき、pagehide で呼ぶ", async () => {
    vi.useFakeTimers();
    const context = setup();
    const instance = await context.boot();
    await vi.advanceTimersByTimeAsync(2_000);
    context.calls.length = 0;
    await instance.files.writeFile("a.js", "1");
    await vi.advanceTimersByTimeAsync(1_999);
    expect(syncs(context.calls)).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(syncs(context.calls)).toBe(1);
    context.page.document.dispatchEvent(new Event("visibilitychange"));
    expect(syncs(context.calls)).toBe(1);
    context.page.document.visibilityState = "hidden";
    context.page.document.dispatchEvent(new Event("visibilitychange"));
    context.page.target.dispatchEvent(new Event("pagehide"));
    expect(syncs(context.calls)).toBe(3);
  });

  it("teardown は、sync、stop、exited、ロックの解放の順に進める", async () => {
    const context = setup();
    const instance = await context.boot();
    context.calls.length = 0;
    await instance.teardown();
    await vi.waitFor(() => expect(context.calls).toContain("released"));
    expect(context.calls).toStrictEqual(["sync", "stop", "exited", "released"]);
    expect(context.held.size).toBe(0);
  });
});

describe("起動した実行環境", () => {
  it("マウントだけを root で実行し、ほかは標準の user で実行する", async () => {
    const context = setup();
    await context.boot();
    const asRoot = context.execs.filter((exec) => exec.user !== undefined);
    expect(asRoot.map((exec) => exec.user)).toStrictEqual(["root"]);
    expect(asRoot[0]?.args[1]).toContain("mkdir -p /work\n");
    expect(asRoot[0]?.args[1]).toContain("chown user:user /home/user /work /work/node_modules");
  });

  it("初期のファイルを親のディレクトリを作ってから書く", async () => {
    const context = setup();
    await context.boot();
    const written = context.execs.filter((exec) => exec.input === "a");
    expect(written[0]?.args).toContain("/work/src/app.js");
    expect(context.execs.some((exec) => exec.args.includes("/work/src"))).toBe(true);
  });

  it("内部のプロセスは端末を付けず、訪問者のプロセスには環境変数を渡す", async () => {
    const context = setup();
    const instance = await context.boot();
    await instance.spawn("node", ["relay.mjs"], { internal: true });
    await instance.spawn("node", ["a.js"]);
    await instance.spawnShell({ terminal: { cols: 10, rows: 5 } });
    expect(context.spawned.map(({ file }) => file)).toStrictEqual(["node", "node", "/bin/sh"]);
    expect(context.spawned[0]?.env).toBeUndefined();
    expect(context.spawned[0]?.size).toBeUndefined();
    expect(context.spawned[1]?.env?.["NODE_OPTIONS"]).toContain("--require");
    expect(context.spawned.slice(1).map(({ size }) => size)).toStrictEqual([
      { cols: 80, rows: 24 },
      { cols: 10, rows: 5 },
    ]);
    expect(await instance.writeScript("s.mjs", "x")).toBe("/tmp/fukuemon-playground/scripts/s.mjs");
  });

  it("ファイルの監視は、行の形の出力をパスの配列にする", async () => {
    const context = setup();
    const instance = await context.boot();
    const changes: (readonly string[])[] = [];
    const stop = instance.files.watch((paths) => changes.push(paths));
    await vi.waitFor(() => expect(context.pipes).toHaveLength(1));
    context.pipes[0]?.out('"a.js"\n"b');
    context.pipes[0]?.out('.js"\nnot json\n1\n');
    await vi.waitFor(() => expect(changes).toStrictEqual([["a.js"], ["b.js"]]));
    stop();
  });

  it("監視の開始の行は、作業ディレクトリの変更にして、ツリーを読み直させる", async () => {
    const context = setup();
    const instance = await context.boot();
    const changes: (readonly string[])[] = [];
    const stop = instance.files.watch((paths) => changes.push(paths));
    await vi.waitFor(() => expect(context.pipes).toHaveLength(1));
    context.pipes[0]?.out('{"watching":true}\n');
    await vi.waitFor(() => expect(changes).toStrictEqual([[""]]));
    stop();
  });

  it("待ち受けるポートを、中継のページの URL にして知らせ、ファイルに書く", async () => {
    const context = setup({
      reply: {
        reply: (file) =>
          file === "cat" ? { stdout: "  0: 00000000:1435 00000000:0000 0A" } : undefined,
      },
    });
    const instance = await context.boot();
    const opened: unknown[] = [];
    const unsubscribe = instance.ports.subscribe((ports) => opened.push(...ports));
    await vi.waitFor(() =>
      expect(context.execs.some((exec) => exec.input?.includes("/__uk/5173/"))).toBe(true),
    );
    unsubscribe();
    expect(opened).toMatchObject([
      {
        port: 5173,
        url: "https://preview.example/__uk/5173/",
        relayUrl: "https://preview.example/__relay/5173",
      },
    ]);
  });
});
