import { createKernel, fetchOver, type PtyEnd, resetDataDisk } from "unkernel";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PathNotFoundError } from "../backend";
import { createFakeLocks, createFakeVm } from "../test/fake-vm";
import { createDiskStore } from "./disk";
import { createFiles } from "./files";
import { bootUnkernelRuntime, createUnkernelBackend } from "./index";
import { launchKernel, removeKernelDisk, type StartedKernel } from "./kernel";
import { parseManifest } from "./manifest";
import { previewPort } from "./ports";
import { fromPipes, fromPty } from "./processes";

// constraint: createKernel の型は全部のメンバーを返すことを求めるので、返す値は型を持たない口から入れる
const started = vi.hoisted(() => vi.fn<() => Promise<unknown>>());

vi.mock("unkernel", () => ({
  checkSupport: vi.fn(async () => ({ ok: true })),
  createKernel: started,
  fetchOver: vi.fn(async () => new Response()),
  resetDataDisk: vi.fn(async () => undefined),
}));

const manifest = {
  schemaVersion: 1,
  osId: "os1",
  nmId: "nm1",
  unkernelVersion: "0.3.0",
  os: { path: "os/pruned.erofs" },
  nm: { path: "nm/nm.erofs" },
  kernel: { path: "kernel/unkernel.wasm" },
  notice: { os: "n", nm: "n", kernel: "n" },
  sbom: { os: "s", nm: "s", kernel: "s" },
};

const socket = () => ({
  readable: new ReadableStream<Uint8Array>(),
  writable: new WritableStream<Uint8Array>(),
  close: async () => undefined,
});

/** unkernel のカーネルの偽物。呼んだ引数を残す。 */
function createFakeKernel() {
  const process = {
    output: new ReadableStream<Uint8Array>(),
    stdin: new WritableStream<Uint8Array>(),
    stdout: new ReadableStream<Uint8Array>(),
    stderr: new ReadableStream<Uint8Array>(),
    write: vi.fn(async () => undefined),
    resize: vi.fn(),
    kill: vi.fn(),
    ended: Promise.resolve<PtyEnd>({ type: "exit", code: 3 }),
  };
  const kernel = {
    exec: vi.fn(async () => ({ stdout: new Uint8Array(), stderr: new Uint8Array(), exitCode: 0 })),
    spawn: vi.fn(async () => process),
    connect: vi.fn(async () => socket()),
    sync: vi.fn(async () => true),
    stop: vi.fn(async () => undefined),
    exited: Promise.resolve(),
    disks: [
      { index: 0, persistent: false, notice: undefined },
      { index: 1, persistent: false, notice: "refused" },
    ],
  } satisfies StartedKernel;
  started.mockResolvedValue(kernel);
  return { kernel, process };
}

/** 次のマイクロタスクで events を順に出す IDBRequest の偽物。最初のイベントの前に result を読むと、本物と同じく失敗する。 */
function fakeRequest<T>(value: T, events: string[] = ["success"]) {
  const target = new EventTarget();
  let done = false;
  queueMicrotask(() => {
    done = true;
    for (const event of events) target.dispatchEvent(new Event(event));
  });
  return {
    error: null,
    addEventListener(type: string, listener: () => void) {
      target.addEventListener(type, listener);
    },
    get result(): T {
      if (!done) throw new Error("InvalidStateError: 要求が終わっていない");
      return value;
    },
  };
}

/** 1 つの保管庫だけを持つ IndexedDB の偽物。 */
function createFakeIndexedDb() {
  const values = new Map<unknown, unknown>();
  const store = {
    get: (key: unknown) => fakeRequest(values.get(key)),
    put: (value: unknown, key: unknown) => fakeRequest(values.set(key, value)),
  };
  const database = {
    createObjectStore: vi.fn(),
    transaction: () => ({ objectStore: () => store }),
    close: vi.fn(),
  };
  const factory = { open: () => fakeRequest(database, ["upgradeneeded", "success"]) };
  return { factory, values, database };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("ディスクの記録", () => {
  it("書いた記録を読み、形の違う記録は無いものにする", async () => {
    const { factory, values, database } = createFakeIndexedDb();
    const store = createDiskStore(factory);
    const record = { name: "node-m~1", version: "a.b", stale: [{ name: "x", version: "y" }] };
    await store.write("m", record);
    expect(await store.read("m")).toStrictEqual(record);
    values.set("m", { name: "node-m~1", version: "a.b", stale: [1] });
    expect(await store.read("m")).toBeUndefined();
    expect(database.createObjectStore).toHaveBeenCalledWith("disks");
  });
});

describe("起点の JSON", () => {
  it("使う値を読む", () => {
    expect(parseManifest(manifest)).toMatchObject({ osId: "os1", kernel: manifest.kernel });
  });

  it.each([
    [null, "manifest が無い"],
    [{ ...manifest, schemaVersion: 2 }, "知らない schemaVersion"],
    [{ ...manifest, osId: "" }, "osId が無い"],
    [{ ...manifest, os: undefined }, "os が無い"],
    [{ ...manifest, notice: { os: "n", nm: "n" } }, "notice.kernel が無い"],
  ])("足りない値は失敗にする: %s", (value, message) => {
    expect(() => parseManifest(value)).toThrow(message);
  });
});

describe("unkernel のカーネル", () => {
  const launch = (disk?: { name: string; version: string }) =>
    launchKernel("https://images.example/images/", {
      manifest: parseManifest(manifest),
      disk,
    });

  it("読み取り専用の 2 つのディスクと、OPFS のディスクで起動する", async () => {
    createFakeKernel();
    await launch({ name: "node-m~1", version: "a.b" });
    expect(createKernel).toHaveBeenCalledWith(
      expect.objectContaining({
        worker: true,
        cpus: 4,
        memoryMiB: 1536,
        // constraint: ゲストから届く先は registry の 1 件だけにする。servers を足すと他のホストへ届く
        net: {
          kind: "net",
          backend: {
            kind: "wisp",
            servers: [],
            routes: { "registry.npmjs.org": "https://registry.npmjs.org" },
          },
        },
        kernel: "https://images.example/images/kernel/unkernel.wasm",
        distro: {
          kind: "http",
          url: "https://images.example/images/os/pruned.erofs",
          readOnly: true,
          cacheTurns: true,
          chunkSize: 4_194_304,
        },
        disks: [
          {
            kind: "http",
            url: "https://images.example/images/nm/nm.erofs",
            readOnly: true,
            cacheTurns: true,
            chunkSize: 4_194_304,
          },
          {
            kind: "data",
            template: "bundled",
            backend: "opfs",
            name: "node-m~1",
            version: "a.b",
          },
        ],
      }),
    );
  });

  it("データディスクの状態は、nm の次の指定のディスクから読む", async () => {
    createFakeKernel();
    const vm = await launch({ name: "node-m~1", version: "a.b" });
    expect(vm.dataDisk).toStrictEqual({ persistent: false, notice: "refused" });
  });

  it("ディスクが無いときは、OPFS のディスクを付けない", async () => {
    createFakeKernel();
    expect((await launch()).dataDisk).toBeUndefined();
    expect(vi.mocked(createKernel).mock.calls[0]?.[0]?.disks).toHaveLength(1);
  });

  it("プロセス、同期、停止をカーネルへ渡し、終了コードにする", async () => {
    const { kernel, process } = createFakeKernel();
    const vm = await launch();
    await vm.exec("ls", [], { input: "x" });
    expect(kernel.exec).toHaveBeenCalledWith("ls", [], { input: "x", encoding: "buffer" });
    const pty = await vm.pty("sh", [], { cwd: "/", cols: 1, rows: 1 });
    await pty.write("a");
    pty.resize(2, 3);
    pty.kill();
    expect(await pty.ended).toStrictEqual({ code: 3 });
    const pipes = await vm.pipes("node", [], { cwd: "/" });
    pipes.kill();
    expect(await pipes.ended).toStrictEqual({ code: 3 });
    expect(process.kill).toHaveBeenCalledTimes(2);
    const { signal } = new AbortController();
    await vm.connect(1, { signal });
    expect(kernel.connect).toHaveBeenCalledWith(1, { signal });
    const connect = async () => socket();
    await vm.fetchOver(connect, "http://x", {});
    expect(fetchOver).toHaveBeenCalledWith(connect, "http://x", {});
    await vm.sync();
    await vm.stop();
    await vm.exited;
    expect(
      [kernel.connect, kernel.sync, kernel.stop].map((call) => call.mock.calls.length),
    ).toStrictEqual([1, 1, 1]);
  });

  it("シグナルで終わったプロセスは、128 にする", async () => {
    const { kernel, process } = createFakeKernel();
    kernel.spawn.mockResolvedValue({
      ...process,
      ended: Promise.resolve<PtyEnd>({ type: "signal", signal: 9, coreDumped: false }),
    });
    const vm = await launch();
    expect(await (await vm.pty("sh", [], { cwd: "/", cols: 1, rows: 1 })).ended).toStrictEqual({
      code: 128,
    });
    expect(await (await vm.pipes("sh", [], { cwd: "/" })).ended).toStrictEqual({ code: 128 });
  });

  it("古いディスクは OPFS から消す", async () => {
    await removeKernelDisk({ name: "node-m~1", version: "a.b" });
    expect(resetDataDisk).toHaveBeenCalledWith({
      name: "node-m~1",
      version: "a.b",
      backend: "opfs",
    });
  });
});

describe("プレビューの URL", () => {
  it("末尾は / にする。相対の URL が、ポートの下に解決されるためである", () => {
    expect(previewPort("https://preview.example", 4000).url).toBe(
      "https://preview.example/__uk/4000/",
    );
  });
});

describe("createUnkernelBackend", () => {
  const stubPage = (response: Response) => {
    const fetch = vi.fn(async () => response);
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("crossOriginIsolated", true);
    vi.stubGlobal("indexedDB", createFakeIndexedDb().factory);
    vi.stubGlobal("navigator", { locks: createFakeLocks().locks });
    vi.stubGlobal("document", Object.assign(new EventTarget(), { visibilityState: "visible" }));
    vi.stubGlobal("addEventListener", vi.fn());
    vi.stubGlobal("removeEventListener", vi.fn());
    return fetch;
  };
  const create = () =>
    createUnkernelBackend({
      materialId: "m",
      imagesBaseUrl: "https://images.example/images/",
      previewOrigin: "https://preview.example",
    });

  it("起点の JSON を読み直しを指定して取り、そのイメージで起動する", async () => {
    const fetch = stubPage(Response.json(manifest));
    const { kernel } = createFakeKernel();
    const runtime = await bootUnkernelRuntime(create(), { files: {} });
    expect(fetch).toHaveBeenCalledWith("https://images.example/images/node/m.json", {
      cache: "no-cache",
    });
    expect(createKernel).toHaveBeenCalledTimes(1);
    await runtime.dispose();
    expect(kernel.stop).toHaveBeenCalled();
  });

  it("起点の JSON を読めないときは、failed にする", async () => {
    stubPage(new Response(null, { status: 404 }));
    await expect(bootUnkernelRuntime(create(), { files: {} })).rejects.toMatchObject({
      reason: "failed",
    });
  });
});

describe("ファイルの操作", () => {
  const files = (reply: { stderr?: string; stdout?: string; exitCode?: number }) => {
    const fake = createFakeVm({ reply: () => reply });
    const written = vi.fn();
    return { ...fake, written, api: createFiles(fake.vm, written) };
  };

  it("変える操作の後に、書き込みを知らせる", async () => {
    const context = files({});
    await context.api.mkdir("d");
    await context.api.rename("d", "e");
    await context.api.remove("e");
    await context.api.writeFile("a", "b");
    expect(context.written).toHaveBeenCalledTimes(4);
    expect(context.execs.map((exec) => exec.file)).toStrictEqual(["mkdir", "mv", "rm", "sh"]);
  });

  it("一覧は作業ディレクトリから読む", async () => {
    const context = files({ stdout: "f /work/a\n" });
    expect(await context.api.list("")).toStrictEqual([{ name: "a", kind: "file" }]);
  });

  it("パスが無いときは PathNotFoundError、ほかは出力の文で失敗する", async () => {
    await expect(
      files({ exitCode: 1, stderr: "No such file or directory" }).api.readFile("a"),
    ).rejects.toBeInstanceOf(PathNotFoundError);
    await expect(
      files({ exitCode: 1, stderr: "Permission denied" }).api.readFile("a"),
    ).rejects.toThrow("Permission denied");
  });

  /** find が失敗する一覧。removed が true のときは、find の後の test -d も失敗する。 */
  const failingList = (stderr: string, removed = false) => {
    let found = false;
    const fake = createFakeVm({
      reply: (file) => {
        if (file === "find") {
          found = true;
          return { exitCode: 1, stdout: "f /work/d/a\n", stderr };
        }
        return found && removed ? { exitCode: 1, stderr: "No such file or directory" } : undefined;
      },
    });
    return createFiles(fake.vm, () => undefined).list("d");
  };
  const gone = "find: /work/d/b: No such file or directory\n";

  it("一覧の途中で子だけが消えたときは、残りの項目を返す", async () => {
    expect(await failingList(gone)).toStrictEqual([{ name: "a", kind: "file" }]);
  });

  it("一覧の途中でディレクトリが消えたときは、PathNotFoundError にする", async () => {
    await expect(failingList(gone, true)).rejects.toBeInstanceOf(PathNotFoundError);
  });

  it.each([`${gone}find: /work/d/c: Permission denied\n`, ""])(
    "一覧の失敗が、消えた項目だけでないときは、Error にする: %j",
    async (stderr) => {
      const error = await failingList(stderr).catch((reason: unknown) => reason);
      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(PathNotFoundError);
    },
  );
});

describe("プロセスの口", () => {
  it("端末の操作を渡す", async () => {
    const pty = {
      output: new ReadableStream<Uint8Array>(),
      write: vi.fn(async () => undefined),
      resize: vi.fn(),
      kill: vi.fn(),
      ended: new Promise<{ code: number }>(() => undefined),
    };
    const process = fromPty(pty);
    process.write("a");
    process.resize({ cols: 3, rows: 4 });
    process.kill();
    expect([pty.write.mock.calls, pty.resize.mock.calls, pty.kill.mock.calls]).toStrictEqual([
      [["a"]],
      [[3, 4]],
      [[]],
    ]);
  });

  it("端末の無いプロセスは、大きさの変更を無視し、購読の解除の後は渡さない", async () => {
    const fake = createFakeVm();
    const process = fromPipes(await fake.vm.pipes("node", [], { cwd: "/" }));
    const chunks: string[] = [];
    process.output.subscribe((chunk) => chunks.push(chunk))();
    process.resize({ cols: 1, rows: 1 });
    process.kill();
    expect(await process.exit).toBe(130);
    expect(chunks).toStrictEqual([]);
  });
});
