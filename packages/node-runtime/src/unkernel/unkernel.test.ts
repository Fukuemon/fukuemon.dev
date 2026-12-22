import { afterEach, describe, expect, it, vi } from "vitest";

import { mountScript } from "./backend";
import {
  acquireDiskLock,
  commitDisk,
  type DiskRecord,
  isDiskInUse,
  openWithRetry,
  planDisk,
} from "./disk";
import { parseFind } from "./files";
import { listeningPorts, watchPorts } from "./ports";
import { injectScript } from "./preview";
import { fromPty } from "./processes";
import { createSyncScheduler } from "./sync";
import { toDirectVite } from "./vite-command";
import { encodeFrame, readFrame } from "./websocket";

afterEach(() => vi.useRealTimers());

describe("ディスクの世代", () => {
  const record: DiskRecord = { name: "node-m~3", version: "a.b", stale: [] };

  it("記録が無いときは 1 世代目、版が同じときは記録のディスクを開く", () => {
    expect(planDisk("m", "a.b", undefined, false).disk.name).toBe("node-m~1");
    expect(planDisk("m", "a.b", record, false).disk.name).toBe("node-m~3");
  });

  it("版の変更と同じページの再起動で世代を進め、版の変更だけを知らせる", () => {
    expect(planDisk("m", "c.d", record, false)).toMatchObject({
      disk: { name: "node-m~4", version: "c.d" },
      stale: [{ name: "node-m~3", version: "a.b" }],
      versionChanged: true,
    });
    expect(planDisk("m", "a.b", record, true)).toMatchObject({
      disk: { name: "node-m~4" },
      versionChanged: false,
    });
  });

  it("消せなかった古いディスクは、記録に残す", async () => {
    const written: DiskRecord[] = [];
    const store = {
      read: async () => undefined,
      write: async (_: string, value: DiskRecord) => void written.push(value),
    };
    await commitDisk("m", planDisk("m", "c.d", record, false), store, async () => {
      throw new Error("busy");
    });
    expect(written.at(-1)?.stale).toStrictEqual([{ name: "node-m~3", version: "a.b" }]);
  });
});

describe("DiskInUseError", () => {
  const inUse = () => Object.assign(new Error("in use"), { name: "DiskInUseError" });

  it("250 ms ごとにやり直し、停止の時間と一緒に記録する", async () => {
    vi.useFakeTimers();
    const open = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error("boot", { cause: inUse() }))
      .mockResolvedValue("opened");
    const log = vi.fn<(message: string) => void>();
    const result = openWithRetry(open, { stopMs: 1, exitedMs: 2 }, log);
    await vi.advanceTimersByTimeAsync(250);
    expect(await result).toBe("opened");
    expect(log).toHaveBeenCalledWith(expect.stringContaining("stop=1ms exited=2ms retry=250ms"));
  });

  it("ほかの失敗は、やり直さない", async () => {
    const open = vi.fn<() => Promise<string>>().mockRejectedValue(new Error("other"));
    await expect(openWithRetry(open, undefined)).rejects.toThrow("other");
    expect(open).toHaveBeenCalledTimes(1);
  });
});

describe("Web Locks", () => {
  const locks = (lock: object | null) => ({
    request: (async (_: string, __: unknown, callback: (value: object | null) => unknown) =>
      callback(lock)) as LockManager["request"],
  });

  it("別のタブが持つときは undefined、取れたときは放す関数を返す", async () => {
    expect(await acquireDiskLock("m", locks(null))).toBeUndefined();
    expect(await acquireDiskLock("m", locks({}))).toBeTypeOf("function");
  });
});

describe("vm.sync()", () => {
  it("最後の書き込みの 2 秒後、隠れたとき、pagehide、破棄で呼ぶ", async () => {
    vi.useFakeTimers();
    const sync = vi.fn<() => Promise<void>>().mockResolvedValue();
    const target = new EventTarget();
    const document = Object.assign(new EventTarget(), {
      visibilityState: "hidden" as DocumentVisibilityState,
    });
    const scheduler = createSyncScheduler(sync, { target, document });
    scheduler.written();
    await vi.advanceTimersByTimeAsync(1999);
    scheduler.written();
    await vi.advanceTimersByTimeAsync(1999);
    expect(sync).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(sync).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new Event("visibilitychange"));
    target.dispatchEvent(new Event("pagehide"));
    await scheduler.dispose();
    target.dispatchEvent(new Event("pagehide"));
    expect(sync).toHaveBeenCalledTimes(4);
  });
});

describe("ポートの検出", () => {
  const table = [
    "  sl  local_address rem_address   st",
    "   0: 00000000:1435 00000000:0000 0A",
    "   1: 0100007F:0BB8 00000000:0000 01",
    "   0: 00000000000000000000000000000000:0BB8 00000000000000000000000000000000:0000 0A",
  ].join("\n");

  it("tcp と tcp6 の待ち受けだけを読む", () => {
    expect(listeningPorts(table)).toStrictEqual([3000, 5173]);
  });

  it("250 ms ごとに読み、変わったときだけ知らせる", async () => {
    vi.useFakeTimers();
    const stdout = new TextEncoder().encode(table);
    const exec = vi.fn(async () => ({ stdout, stderr: new Uint8Array(), exitCode: 0 }));
    const onChange = vi.fn<(ports: readonly number[]) => void>();
    const stop = watchPorts({ exec }, onChange);
    await vi.advanceTimersByTimeAsync(500);
    stop();
    await vi.advanceTimersByTimeAsync(500);
    expect(exec).toHaveBeenCalledTimes(3);
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe("ファイルの一覧と Vite の起動", () => {
  it("find の出力を、種別と名前にする", () => {
    expect(parseFind("d /work/src\nf /work/a b\no /work/link\n", "/work")).toStrictEqual([
      { name: "src", kind: "directory" },
      { name: "a b", kind: "file" },
      { name: "link", kind: "other" },
    ]);
  });

  const run = { command: "npm", args: ["run", "dev"] };
  const packageJson = (scripts: Record<string, string>) => JSON.stringify({ scripts });

  it("単純な vite のスクリプトは、node で直接起動する", () => {
    expect(toDirectVite(run, packageJson({ dev: "vite --host" }), true)).toStrictEqual({
      command: "node",
      args: ["node_modules/vite/bin/vite.js", "--host"],
    });
  });

  it.each([
    [packageJson({ dev: "vite && echo" }), true],
    [packageJson({ dev: "node server.js" }), true],
    [packageJson({ dev: "vite", predev: "echo" }), true],
    [packageJson({ dev: "vite" }), false],
    ["{", true],
  ])("ほかは npm のままにする: %s", (source, hasBin) => {
    expect(toDirectVite(run, source, hasBin)).toBe(run);
  });
});

describe("プロセスの出力", () => {
  it("大きい出力と、チャンクで切れた複数バイトの文字を欠かさず、読み切ってから exit を解決する", async () => {
    const bytes = new TextEncoder().encode(`${"a".repeat(5_000_000)}あ`);
    const output = new ReadableStream<Uint8Array>({
      start: (controller) => {
        controller.enqueue(bytes.slice(0, -1));
        controller.enqueue(bytes.slice(-1));
        controller.close();
      },
    });
    const process = fromPty({
      output,
      write: async () => undefined,
      resize: () => undefined,
      kill: () => undefined,
      ended: Promise.resolve({ code: 0 }),
    });
    let received = "";
    process.output.subscribe((chunk) => {
      received += chunk;
    });
    expect(await process.exit).toBe(0);
    expect(received).toHaveLength(5_000_001);
    expect(received.endsWith("あ")).toBe(true);
  });
});

describe("起動の準備と中継の部品", () => {
  it("ディスクの有無で、overlay の upper を替える", () => {
    expect(mountScript(true)).toContain("upperdir=/data/nm-upper");
    expect(mountScript(false)).toContain("upperdir=/run/nm-upper");
  });

  it("DiskInUseError は cause の中も見る", () => {
    const inUse = Object.assign(new Error("x"), { name: "DiskInUseError" });
    expect(isDiskInUse(new Error("boot", { cause: inUse }))).toBe(true);
    expect(isDiskInUse("DiskInUseError")).toBe(false);
  });

  it("HTML の head の先頭にスクリプトを入れる", () => {
    expect(injectScript("<head><title></title>", "a")).toBe(
      "<head><script>a</script><title></title>",
    );
    expect(injectScript("<p>", "a")).toBe("<script>a</script><p>");
  });

  it("WebSocket のフレームはマスクし、途中のフレームは読まない", () => {
    const frame = encodeFrame(1, new TextEncoder().encode("hi"));
    expect(Array.from(frame.subarray(0, 2))).toStrictEqual([0x81, 0x82]);
    expect(frame[6]).toBe(104 ^ (frame[2] ?? 0));
    expect(readFrame(Uint8Array.of(0x81, 2, 104))).toBeUndefined();
    expect(readFrame(Uint8Array.of(0x81, 2, 104, 105))).toMatchObject({ fin: true, size: 4 });
  });
});
