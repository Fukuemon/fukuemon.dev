import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

/** keep-alive.cjs を --require で読んだ Node で script を実行し、標準出力を返す。 */
function runWithKeepAlive(script: string, env: Record<string, string>) {
  const preload = new URL("./keep-alive.cjs", import.meta.url).pathname;
  return new Promise<string>((resolve, reject) => {
    const child = spawn(process.execPath, ["--require", preload, "-e", script], {
      env: { ...process.env, ...env },
    });
    let out = "";
    child.stdout.on("data", (chunk: Buffer) => {
      out += chunk.toString();
    });
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve(out) : reject(new Error(`exit ${code}`))));
  });
}

describe("watch-files.cjs", () => {
  it("監視の開始を知らせ、作り直したディレクトリの中の変更も知らせる", async () => {
    const directory = mkdtempSync(join(tmpdir(), "watch-files-"));
    const work = join(directory, "work");
    mkdirSync(join(work, "d"), { recursive: true });
    const script = new URL("./watch-files.cjs", import.meta.url).pathname;
    const child = spawn(process.execPath, [script, work]);
    let out = "";
    child.stdout.on("data", (chunk: Buffer) => {
      out += chunk.toString();
    });
    const lines = () => out.split("\n").slice(0, -1);
    try {
      await vi.waitFor(() => expect(lines()).toContain('{"watching":true}'), { timeout: 5_000 });
      // constraint: 古いディレクトリを残して作り直すと、inode が再利用されない
      renameSync(join(work, "d"), join(directory, "old"));
      mkdirSync(join(work, "d"));
      let count = 0;
      await vi.waitFor(
        () => {
          writeFileSync(join(work, "d", `f${(count += 1)}`), "");
          expect(out).toContain('"d/f');
        },
        { timeout: 5_000, interval: 100 },
      );
    } finally {
      child.kill();
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe("keep-alive.cjs", () => {
  it("パスに接続している間だけタイマーを置き、接続が閉じたら外す", async () => {
    const directory = mkdtempSync(join(tmpdir(), "keep-alive-"));
    const path = join(directory, "s");
    const server = createServer((socket) => socket.end());
    await new Promise<void>((resolve) => server.listen(path, resolve));
    try {
      const script = [
        "const net = require('node:net');",
        "const timers = () => process.getActiveResourcesInfo().filter((r) => r === 'Timeout').length;",
        "const socket = net.connect(process.env.SOCKET_PATH);",
        "console.log(timers());",
        "socket.on('close', () => setImmediate(() => console.log(timers())));",
      ].join("\n");
      const out = await runWithKeepAlive(script, { SOCKET_PATH: path });
      expect(out.trim().split("\n")).toStrictEqual(["1", "0"]);
    } finally {
      server.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("ポートへの接続には、タイマーを置かない", async () => {
    const server = createServer((socket) => socket.end());
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    try {
      const script = [
        "const net = require('node:net');",
        "const socket = net.connect(Number(process.env.PORT), '127.0.0.1');",
        "console.log(process.getActiveResourcesInfo().filter((r) => r === 'Timeout').length);",
        "socket.on('close', () => undefined);",
      ].join("\n");
      expect((await runWithKeepAlive(script, { PORT: String(port) })).trim()).toBe("0");
    } finally {
      server.close();
    }
  });
});
