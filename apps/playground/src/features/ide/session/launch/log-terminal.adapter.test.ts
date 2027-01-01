import { type ProcessHandle, createOutputLog } from "@fukuemon/node-runtime";
import { describe, expect, it, vi } from "vitest";

import * as logLines from "./log-lines.logic";
import { createLogTerminal } from "./log-terminal.adapter";

vi.mock("./log-lines.logic", { spy: true });

/** 出力を足せて、終了コードを決められる偽のプロセス。 */
function fakeProcess({ listens = false }: { listens?: boolean } = {}) {
  let finish: (code: number) => void = () => undefined;
  const output = createOutputLog();
  const handle = {
    id: "p",
    output,
    write: vi.fn(),
    resize: vi.fn(),
    kill: vi.fn(() => finish(130)),
    exit: new Promise<number>((resolve) => (finish = resolve)),
    hasListened: () => listens,
    listenedPorts: () => (listens ? [3000] : []),
  } satisfies ProcessHandle;
  return {
    handle,
    output,
    finish: async (code: number) => {
      finish(code);
      await Promise.resolve();
      await Promise.resolve();
    },
  };
}

describe("createLogTerminal", () => {
  const lines = (log: ReturnType<typeof createLogTerminal>["log"]) =>
    log.getSnapshot().map((line) => ({
      kind: line.kind,
      text: line.spans.map((span) => span.text).join(""),
    }));

  it("起動のコマンドが自分で 0 でない終了コードで終わると、失敗の行を足す", async () => {
    const { log, attach } = createLogTerminal();
    const server = fakeProcess();
    attach(server.handle, "node server.js");
    server.output.append("boom");
    await server.finish(1);
    expect(lines(log)).toStrictEqual([
      { kind: "command", text: "node server.js" },
      { kind: "output", text: "boom" },
      { kind: "error", text: "node server.js が終了コード 1 で終わりました。" },
    ]);
  });

  it.each([
    { code: 1, listens: true, shown: true, failed: true },
    { code: 1, listens: false, shown: false, failed: true },
    { code: 0, listens: false, shown: false, failed: true },
    { code: 0, listens: false, shown: true, failed: true },
    { code: 0, listens: true, shown: false, failed: true },
    { code: 0, listens: true, shown: true, failed: false },
  ])(
    "起動のコマンドが終了コード $code で終わる（待ち受け $listens、画面 $shown）と、失敗は $failed",
    async ({ code, listens, shown, failed }) => {
      const { log, attach } = createLogTerminal();
      const server = fakeProcess({ listens });
      const onFailure = vi.fn();
      attach(server.handle, "npm run dev", { hasShownScreen: () => shown, onFailure });
      await server.finish(code);
      expect({ lines: lines(log), failures: onFailure.mock.calls.length }).toStrictEqual({
        lines: [
          { kind: "command", text: "npm run dev" },
          ...(failed
            ? [{ kind: "error", text: `npm run dev が終了コード ${code} で終わりました。` }]
            : []),
        ],
        failures: failed ? 1 : 0,
      });
    },
  );

  it("npm install は、終了コード 0 で終わっても、行を足さない", async () => {
    const { log, attach } = createLogTerminal();
    const install = fakeProcess();
    attach(install.handle, "npm install");
    await install.finish(0);
    expect(lines(log)).toStrictEqual([{ kind: "command", text: "npm install" }]);
  });

  it("止めた起動のコマンドは、行も失敗の知らせも出さない", async () => {
    const terminal = createLogTerminal();
    const server = fakeProcess();
    const onFailure = vi.fn();
    terminal.attach(server.handle, "npm run dev", { hasShownScreen: () => false, onFailure });
    terminal.stop(server.handle);
    await server.finish(0);
    expect({ lines: lines(terminal.log), failures: onFailure.mock.calls.length }).toStrictEqual({
      lines: [{ kind: "command", text: "npm run dev" }],
      failures: 0,
    });
  });

  it.each([
    ["成功の終了", async (_: unknown, server: ReturnType<typeof fakeProcess>) => server.finish(0)],
    [
      "停止",
      async (
        terminal: ReturnType<typeof createLogTerminal>,
        server: ReturnType<typeof fakeProcess>,
      ) => {
        terminal.stop(server.handle);
        await server.finish(130);
      },
    ],
    [
      "detach",
      async (
        terminal: ReturnType<typeof createLogTerminal>,
        server: ReturnType<typeof fakeProcess>,
      ) => {
        terminal.detach(server.handle);
      },
    ],
  ])("%s の後は、出力の解析の状態を捨てて、行を残す", async (_, end) => {
    const terminal = createLogTerminal();
    const server = fakeProcess();
    server.handle.kill.mockImplementation(() => undefined);
    terminal.attach(server.handle, "node server.js");
    server.output.append("half");
    await end(terminal, server);
    const ended = lines(terminal.log);
    const next = fakeProcess();
    terminal.attach(next.handle, "node next.js");
    next.output.append("ready");
    // constraint: 捨てた状態がストアに残ると、次の appendLog に渡る。表示の行には現れない
    const passed = vi.mocked(logLines.appendLog).mock.lastCall?.[0];
    expect({ streams: [...(passed?.streams.keys() ?? [-1])], ended }).toStrictEqual({
      streams: [],
      ended: [
        { kind: "command", text: "node server.js" },
        { kind: "output", text: "half" },
      ],
    });
  });

  it("止めたプロセスは、後から終わっても失敗の行を足さない", async () => {
    const log = createLogTerminal();
    const server = fakeProcess();
    server.handle.kill.mockImplementation(() => undefined);
    log.attach(server.handle, "node server.js");
    log.stop(server.handle);
    await server.finish(137);
    expect(lines(log.log).map((line) => line.kind)).toStrictEqual(["command"]);
  });

  it("起動のコマンドの出力はターミナルに出さず、シェルの出力はログに出さない", () => {
    const log = createLogTerminal();
    const shell = fakeProcess();
    const server = fakeProcess();
    log.attachShell(shell.handle);
    shell.output.append("prompt> ");
    log.attach(server.handle, "node server.js");
    server.output.append("listening\r\n");
    expect({ terminal: log.terminal.output.read(), log: lines(log.log) }).toStrictEqual({
      terminal: "prompt> ",
      log: [
        { kind: "command", text: "node server.js" },
        { kind: "output", text: "listening" },
      ],
    });
  });

  it("交互に届く 2 つのコマンドの出力は、行、色、書き直しを混ぜない", () => {
    let time = 0;
    const log = createLogTerminal(undefined, { now: () => time });
    const a = fakeProcess();
    const b = fakeProcess();
    log.attach(a.handle, "a");
    log.attach(b.handle, "b");
    time = 1;
    a.output.append("\u001B[31m10%\r");
    time = 2;
    b.output.append("ready\n");
    time = 3;
    a.output.append("20%\n");
    expect(log.log.getSnapshot().slice(2)).toMatchObject([
      { time: 1, spans: [{ text: "20%", color: 1 }] },
      { time: 2, spans: [{ text: "ready" }] },
    ]);
    expect(log.log.getSnapshot()[3]?.spans).toStrictEqual([{ text: "ready" }]);
  });

  it("入力する前から、シェルのプロンプトをターミナルに出す", () => {
    const log = createLogTerminal();
    const shell = fakeProcess();
    log.attachShell(shell.handle);
    shell.output.append("prompt> ");
    expect({
      text: log.terminal.output.read(),
      sent: shell.handle.write.mock.calls,
    }).toStrictEqual({ text: "prompt> ", sent: [] });
  });

  it("端末の自動の応答は、入力として数えずにシェルに送る", () => {
    const onInput = vi.fn();
    const log = createLogTerminal(onInput);
    const shell = fakeProcess();
    log.attachShell(shell.handle);
    log.terminal.write("\u001B[12;1R");
    expect({
      onInput: onInput.mock.calls.length,
      sent: shell.handle.write.mock.calls,
    }).toStrictEqual({ onInput: 0, sent: [["\u001B[12;1R"]] });
  });

  it("シェルが終了すると、起動し直したシェルに入力を送る", async () => {
    const log = createLogTerminal();
    const first = fakeProcess();
    const second = fakeProcess();
    log.attachShell(first.handle, async () => second.handle);
    log.terminal.write("exit\r");
    await first.finish(0);
    await Promise.resolve();
    second.output.append("prompt> ");
    log.terminal.write("ls\r");
    expect({
      first: first.handle.write.mock.calls,
      second: second.handle.write.mock.calls,
      text: log.terminal.output.read(),
    }).toStrictEqual({ first: [["exit\r"]], second: [["ls\r"]], text: "prompt> " });
  });

  it("シェルを起動し直せないときは、終了したシェルを動いている一覧から外す", async () => {
    const log = createLogTerminal();
    const shell = fakeProcess();
    log.attachShell(shell.handle, () => Promise.reject(new Error("破棄した")));
    await shell.finish(0);
    log.terminal.resize({ cols: 80, rows: 24 });
    expect(shell.handle.resize).not.toHaveBeenCalled();
  });

  it("入力を受けずに終了したシェルは、起動し直さない", async () => {
    const log = createLogTerminal();
    const shell = fakeProcess();
    const restart = vi.fn(async () => fakeProcess().handle);
    log.attachShell(shell.handle, restart);
    await shell.finish(1);
    expect(restart).not.toHaveBeenCalled();
  });

  it("シェルを起動し直す間の入力をためて、新しいシェルに送る", async () => {
    const log = createLogTerminal();
    const first = fakeProcess();
    const second = fakeProcess();
    let started: (handle: ProcessHandle) => void = () => undefined;
    log.attachShell(first.handle, () => new Promise((resolve) => (started = resolve)));
    log.terminal.write("exit\r");
    await first.finish(0);
    log.terminal.write("ls\r");
    started(second.handle);
    await Promise.resolve();
    expect(second.handle.write.mock.calls).toStrictEqual([["ls\r"]]);
  });

  it("既定では、最初のシェルが付く前の入力を捨てる", () => {
    const onInput = vi.fn();
    const log = createLogTerminal(onInput);
    const shell = fakeProcess();
    log.terminal.write("ls\r");
    log.attachShell(shell.handle);
    expect({
      onInput: onInput.mock.calls.length,
      sent: shell.handle.write.mock.calls,
    }).toStrictEqual({ onInput: 1, sent: [] });
  });

  it("queueBeforeShell を有効にすると、シェルが付く前の入力をためて付いた後に 1 回だけ送る", () => {
    const onInput = vi.fn();
    const log = createLogTerminal(onInput, { queueBeforeShell: true });
    const shell = fakeProcess();
    shell.output.append("prompt> ");
    log.terminal.write("ls ");
    log.terminal.write("-la\r");
    log.attachShell(shell.handle);
    expect({
      onInput: onInput.mock.calls.length,
      sent: shell.handle.write.mock.calls,
      text: log.terminal.output.read(),
    }).toStrictEqual({
      onInput: 2,
      sent: [["ls -la\r"]],
      text: "prompt> ",
    });
  });

  it("clearPending で、シェルが付く前にためた入力を捨てる", () => {
    const log = createLogTerminal(undefined, { queueBeforeShell: true });
    const shell = fakeProcess();
    log.terminal.write("ls\r");
    log.clearPending();
    log.attachShell(shell.handle);
    expect(shell.handle.write).not.toHaveBeenCalled();
  });

  it("dropInput が真の間は、入力をためず onInput も呼ばずに捨てる", () => {
    let dropping = true;
    const onInput = vi.fn();
    const log = createLogTerminal(onInput, {
      queueBeforeShell: true,
      dropInput: () => dropping,
    });
    const shell = fakeProcess();
    log.terminal.write("dropped\r");
    dropping = false;
    log.terminal.write("kept\r");
    log.attachShell(shell.handle);
    expect({
      onInput: onInput.mock.calls.length,
      sent: shell.handle.write.mock.calls,
    }).toStrictEqual({ onInput: 1, sent: [["kept\r"]] });
  });

  it.each([
    ["カーソルの位置", "\u001B[12;1R", true],
    ["端末の種類", "\u001B[?1;2c", true],
    ["2 つ目の端末の種類", "\u001B[>0;276;0c", true],
    ["状態", "\u001B[0n", true],
    ["連結した応答", "\u001B[12;1R\u001B[?1;2c", true],
    ["ESC \\ で終わる OSC の応答", "\u001B]11;rgb:1e1e/1e1e/1e1e\u001B\\", true],
    ["BEL で終わる OSC の応答", "\u001B]10;rgb:ffff/ffff/ffff\u0007", true],
    ["DCS の応答", "\u001BP1$r0m\u001B\\", true],
    [
      "つながった OSC と DCS と CSI の応答",
      "\u001B]11;rgb:0000/0000/0000\u001B\\\u001BP0$r\u001B\\\u001B[12;1R",
      true,
    ],
    ["普通の文字", "ls -la\r", false],
    ["応答の後に普通の文字", "\u001B[12;1Rls", false],
    ["Alt と ] の組", "\u001B]", false],
    ["Alt と P の組", "\u001BP", false],
    ["矢印のキー", "\u001B[A", false],
    ["単独の ESC", "\u001B", false],
  ])("%s は、応答か: %s", (_, data, reply) => {
    const onInput = vi.fn();
    const log = createLogTerminal(onInput);
    log.terminal.write(data);
    expect(onInput.mock.calls.length === 0).toBe(reply);
  });
});

describe("パッケージの取得の失敗", () => {
  const attach = () => {
    const onShellFetchFailure = vi.fn();
    const terminal = createLogTerminal(undefined, { onShellFetchFailure });
    const shell = fakeProcess();
    terminal.attachShell(shell.handle);
    return { onShellFetchFailure, output: shell.output };
  };

  it("区切れて届いた色付きの出力も、1 回の失敗にする", () => {
    const { onShellFetchFailure, output } = attach();
    output.append("\u001B[1mnpm\u001B[22m \u001B[31merr");
    output.append("or\u001B[39m \u001B[94mcode\u001B[39m ECONN");
    output.append("REFUSED\r\n");
    output.append("$ ");
    expect(onShellFetchFailure.mock.calls).toStrictEqual([["source"]]);
  });

  it("ほかの失敗は知らせない", () => {
    const { onShellFetchFailure, output } = attach();
    output.append("npm error code ERR_INVALID_PACKAGE_CONFIG\r\n");
    expect(onShellFetchFailure).not.toHaveBeenCalled();
  });
});
