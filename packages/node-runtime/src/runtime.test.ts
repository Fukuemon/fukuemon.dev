import { afterEach, describe, expect, it, vi } from "vitest";

import { PREVIEW_CONSOLE_MESSAGE } from "./console-records";
import { CONSOLE_PREFIX } from "./record-lines";
import { bootWithBackend } from "./runtime";
import { bootFake, createFakeBackend, flush, initialFiles } from "./test/fake-backend";
import { BootError } from "./types";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const failure = async (promise: Promise<unknown>) =>
  promise.then(
    () => undefined,
    (error: unknown) => error,
  );

describe("bootWithBackend", () => {
  it("初期ファイルで起動し、ファイルのツリーを、ディレクトリを先に名前の順で返す", async () => {
    const { runtime } = await bootFake();
    expect(runtime.files.tree.getSnapshot()).toStrictEqual([
      { path: "src", kind: "directory" },
      { path: "src/app.js", kind: "file" },
      { path: "index.js", kind: "file" },
      { path: "package.json", kind: "file" },
    ]);
  });

  it("startScript は、スクリプトを実行環境のディレクトリに書き、内部のプロセスとして node で起動する", async () => {
    const { runtime, created } = await bootFake();
    const script = await runtime.startScript("relay.mjs", "console.log(1)", ["/tmp/s"]);
    const process = created.processes.at(-1);
    script.write("line\n");
    expect({
      scripts: [...created.scripts],
      command: process?.command,
      args: process?.args,
      options: process?.options,
      written: process?.written,
      listed: runtime.processes.list.getSnapshot(),
    }).toStrictEqual({
      scripts: [["/tmp/scripts/relay.mjs", "console.log(1)"]],
      command: "node",
      args: ["/tmp/scripts/relay.mjs", "/tmp/s"],
      options: { internal: true },
      written: ["line\n"],
      listed: [],
    });
  });

  it.each(["not-isolated", "unsupported-engine"] as const)(
    "実装を起動できないブラウザでは、%s の BootError で失敗し、起動しない",
    async (reason) => {
      const fake = createFakeBackend({ unsupported: reason });
      const error = await failure(bootWithBackend(fake.backend, { files: initialFiles }));
      expect(error).toStrictEqual(new BootError(reason));
      expect(fake.instances).toHaveLength(0);
    },
  );

  it("起動できるかの確認の失敗は、failed の BootError にする", async () => {
    const fake = createFakeBackend();
    const cause = new Error("support");
    fake.backend.isSupported = () => Promise.reject(cause);
    const error = await failure(bootWithBackend(fake.backend, { files: initialFiles }));
    expect(error).toStrictEqual(new BootError("failed", { cause }));
  });

  it("起動できるかの確認が上限までに終わらないときは、timeout の BootError で失敗する", async () => {
    vi.useFakeTimers();
    const fake = createFakeBackend();
    fake.backend.isSupported = () => new Promise(() => undefined);
    const booting = failure(bootWithBackend(fake.backend, { files: initialFiles }, 1000));
    await vi.advanceTimersByTimeAsync(1000);
    expect(await booting).toStrictEqual(new BootError("timeout"));
  });

  it("上限を過ぎた後に起動できると分かっても、実装を起動しない", async () => {
    vi.useFakeTimers();
    const fake = createFakeBackend();
    let resolveSupport: () => void = () => undefined;
    fake.backend.isSupported = () =>
      new Promise((resolve) => {
        resolveSupport = () => resolve({ supported: true });
      });
    const boot = vi.spyOn(fake.backend, "boot");
    const booting = failure(bootWithBackend(fake.backend, { files: initialFiles }, 1000));
    await vi.advanceTimersByTimeAsync(1000);
    expect(await booting).toStrictEqual(new BootError("timeout"));
    resolveSupport();
    await vi.advanceTimersByTimeAsync(0);
    expect(boot).not.toHaveBeenCalled();
  });

  it("実装の起動の失敗は、元の誤りを cause に持つ failed の BootError にする", async () => {
    const fake = createFakeBackend();
    const cause = new Error("boot");
    fake.failBoot(cause);
    const error = await failure(bootWithBackend(fake.backend, { files: initialFiles }));
    expect(error).toStrictEqual(new BootError("failed", { cause }));
  });

  it("上限までに起動しないときは、timeout の BootError で失敗する", async () => {
    vi.useFakeTimers();
    const fake = createFakeBackend();
    fake.holdBoot();
    const booting = failure(bootWithBackend(fake.backend, { files: initialFiles }, 1000));
    await vi.advanceTimersByTimeAsync(1000);
    expect(await booting).toStrictEqual(new BootError("timeout"));
  });

  it("上限を過ぎた後に起動した実行環境を、破棄する", async () => {
    vi.useFakeTimers();
    const fake = createFakeBackend();
    const release = fake.holdBoot();
    const booting = failure(bootWithBackend(fake.backend, { files: initialFiles }, 1000));
    await vi.advanceTimersByTimeAsync(1000);
    await booting;
    vi.useRealTimers();
    release();
    await flush();
    expect(fake.instances[0]?.state.tornDown).toBe(true);
  });

  it("上限を過ぎた起動は、複数の経路で破棄しても teardown を 1 回だけ呼ぶ", async () => {
    vi.useFakeTimers();
    const fake = createFakeBackend();
    const boot = fake.backend.boot;
    const teardown = vi.fn<() => Promise<void>>().mockResolvedValue();
    let listed!: () => void;
    fake.backend.boot = async (options) => {
      const instance = await boot(options);
      instance.teardown = teardown;
      instance.files.list = () =>
        new Promise((resolve) => {
          listed = () => resolve([]);
        });
      return instance;
    };
    const booting = failure(bootWithBackend(fake.backend, { files: initialFiles }, 1000));
    await vi.advanceTimersByTimeAsync(1000);
    await booting;
    listed();
    await vi.advanceTimersByTimeAsync(0);
    expect(teardown).toHaveBeenCalledTimes(1);
  });

  it("ツリーを読めないときは、起動した実行環境を破棄する", async () => {
    const fake = createFakeBackend();
    const boot = fake.backend.boot;
    const commit = vi.fn<() => Promise<void>>().mockResolvedValue();
    fake.backend.boot = async (options) => {
      const instance = await boot(options);
      instance.commit = commit;
      instance.files.list = async () => {
        throw new Error("readdir");
      };
      return instance;
    };
    await failure(bootWithBackend(fake.backend, { files: initialFiles }));
    expect(fake.instances[0]?.state.tornDown).toBe(true);
    expect(commit).not.toHaveBeenCalled();
  });

  it("commit は、最初のツリー読み込みが完了し、上限の計測を止めた後に 1 回だけ呼ぶ", async () => {
    vi.useFakeTimers();
    const fake = createFakeBackend();
    const boot = fake.backend.boot;
    const events: string[] = [];
    let finishCommit!: () => void;
    fake.backend.boot = async (options) => {
      const instance = await boot(options);
      const list = instance.files.list;
      instance.files.list = async (directory) => {
        if (directory === "") events.push("list");
        return list(directory);
      };
      instance.commit = () => {
        events.push("commit");
        return new Promise<void>((resolve) => {
          finishCommit = resolve;
        });
      };
      return instance;
    };
    const booting = bootWithBackend(fake.backend, { files: initialFiles }, 1000);
    await vi.waitFor(() => expect(events).toStrictEqual(["list", "commit"]));
    await vi.advanceTimersByTimeAsync(2000);
    finishCommit();
    const runtime = await booting;
    expect(fake.instances[0]?.state.tornDown).toBe(false);
    await runtime.dispose();
  });

  it("上限を過ぎた起動では、commit を呼ばない", async () => {
    vi.useFakeTimers();
    const fake = createFakeBackend();
    const boot = fake.backend.boot;
    const commit = vi.fn<() => Promise<void>>().mockResolvedValue();
    let listed!: () => void;
    fake.backend.boot = async (options) => {
      const instance = await boot(options);
      instance.commit = commit;
      instance.files.list = () =>
        new Promise((resolve) => {
          listed = () => resolve([]);
        });
      return instance;
    };
    const booting = failure(bootWithBackend(fake.backend, { files: initialFiles }, 1000));
    await vi.advanceTimersByTimeAsync(1000);
    expect(await booting).toStrictEqual(new BootError("timeout"));
    listed();
    await vi.advanceTimersByTimeAsync(0);
    expect(commit).not.toHaveBeenCalled();
  });

  it("commit が失敗したときは、起動した実行環境を破棄して failed の BootError にする", async () => {
    const fake = createFakeBackend();
    const boot = fake.backend.boot;
    const cause = new Error("commit");
    fake.backend.boot = async (options) => {
      const instance = await boot(options);
      instance.commit = async () => {
        throw cause;
      };
      return instance;
    };
    const error = await failure(bootWithBackend(fake.backend, { files: initialFiles }));
    expect(error).toStrictEqual(new BootError("failed", { cause }));
    expect(fake.instances[0]?.state.tornDown).toBe(true);
  });
});

describe("ports", () => {
  it("実装が知らせたポートを、store で返す", async () => {
    const { runtime, created } = await bootFake();
    const port = {
      port: 3000,
      url: "https://preview.example.test/__uk/3000/",
      relayUrl: "https://preview.example.test/__relay/3000",
      sandbox: "allow-scripts",
      allow: "",
    };
    created.emitPorts([port]);
    expect(runtime.ports.getSnapshot()).toStrictEqual([port]);
  });

  it.each([
    ["url と違う origin", "https://other.example.test/__relay/3000"],
    ["http: ", "http://preview.example.test/__relay/3000"],
    ["URL でない", "not a url"],
  ])("relayUrl が %s のポートは、一覧に出さない", async (_, relayUrl) => {
    const { runtime, created } = await bootFake();
    const url = "https://preview.example.test/__uk/3000/";
    created.emitPorts([{ port: 3000, url, relayUrl, sandbox: "", allow: "" }]);
    expect(runtime.ports.getSnapshot()).toStrictEqual([]);
  });

  it("attachPreview は窓を実装に登録し、返した関数で解除する", async () => {
    const { runtime, created } = await bootFake();
    const frameWindow = new MessageChannel().port1;
    const detach = runtime.ports.attachPreview(3000, frameWindow);
    expect([...created.attached]).toStrictEqual([[frameWindow, 3000]]);
    detach();
    expect(created.attached.size).toBe(0);
  });

  it.each([
    ["http: の URL", "http://3001.example.test", "http://3001.example.test/__relay/3001"],
    [
      "このページと同じ origin の URL",
      "https://play.example.test/preview",
      "https://play.example.test/__relay/3001",
    ],
    [
      "大文字のホスト名で書いた、このページと同じ origin の URL",
      "https://PLAY.example.test/",
      "https://PLAY.example.test/__relay/3001",
    ],
    [
      "既定のポートを書いた、このページと同じ origin の URL",
      "https://play.example.test:443/",
      "https://play.example.test:443/__relay/3001",
    ],
    ["javascript: の URL", "javascript:alert(1)", "javascript:alert(1)"],
    ["URL でない文字列", "not a url", "https://3000.example.test/__relay/3000"],
  ])("%s のポートは、一覧に出さない", async (_, url, relayUrl) => {
    vi.stubGlobal("location", { origin: "https://play.example.test" });
    const { runtime, created } = await bootFake();
    const allowed = {
      port: 3000,
      url: "https://3000.example.test/__uk/3000/",
      relayUrl: "https://3000.example.test/__relay/3000",
      sandbox: "",
      allow: "",
    };
    created.emitPorts([allowed, { ...allowed, port: 3001, url, relayUrl }]);
    expect(runtime.ports.getSnapshot()).toStrictEqual([allowed]);
  });
});

describe("records", () => {
  it("HTTP とコンソールの記録は、空の store を返す", async () => {
    const { runtime } = await bootFake();
    expect([
      runtime.httpExchanges.getSnapshot(),
      runtime.consoleEntries.getSnapshot(),
    ]).toStrictEqual([[], []]);
  });

  it("プレビューのページから届いたコンソールの記録を、コンソールの store に入れる", async () => {
    vi.useFakeTimers();
    try {
      const { runtime, created } = await bootFake();
      created.emitPorts([
        {
          port: 3000,
          url: "https://3000.example.test/__uk/3000/",
          relayUrl: "https://3000.example.test/__relay/3000",
          sandbox: "",
          allow: "",
        },
        {
          port: 3001,
          url: "http://3001.example.test/__uk/3001/",
          relayUrl: "http://3001.example.test/__relay/3001",
          sandbox: "",
          allow: "",
        },
      ]);
      const message = {
        type: PREVIEW_CONSOLE_MESSAGE,
        level: "info",
        time: 5,
        args: [{ kind: "null" }],
      };
      // プレビューのタブに出さないポート（https: でない）のページからの記録は入れない
      created.emitPreviewMessage(message, 3001);
      created.emitPreviewMessage(message, 3000);
      vi.advanceTimersByTime(20);
      expect(runtime.consoleEntries.getSnapshot()).toStrictEqual([
        {
          id: "1",
          level: "info",
          time: 5,
          source: { kind: "preview", port: 3000 },
          args: [{ kind: "null" }],
        },
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("プロセスが出したコンソールの記録の行を、プロセスの名前を出力元にしてコンソールの store に入れ、端末に出さない", async () => {
    vi.useFakeTimers();
    try {
      const { runtime, created } = await bootFake();
      const handle = await runtime.processes.start("node", ["index.js"], { name: "サーバー" });
      const line = JSON.stringify({ level: "error", time: 7, args: [{ kind: "null" }] });
      created.processes[0]?.emit(`ok\n${CONSOLE_PREFIX}${line}\n`);
      vi.advanceTimersByTime(20);
      expect({
        records: runtime.consoleEntries.getSnapshot(),
        terminal: handle.output.read(),
      }).toStrictEqual({
        records: [
          {
            id: "1",
            level: "error",
            time: 7,
            source: { kind: "process", name: "サーバー" },
            args: [{ kind: "null" }],
          },
        ],
        terminal: "ok\n",
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("プレビューに入れるスクリプトに、記録を送る先として、このページの origin を渡す", async () => {
    vi.stubGlobal("location", { origin: "https://play.example.test" });
    const { fake } = await bootFake();
    expect(fake.previewScripts[0]).toContain('"https://play.example.test"');
  });

  it("dispose の後は、プレビューのメッセージを受けない", async () => {
    const { runtime, created } = await bootFake();
    await runtime.dispose();
    expect(created.messageListeners()).toBe(0);
  });
});

describe("dispose", () => {
  it("2 回呼んでも、実装を 1 回だけ破棄する", async () => {
    const { runtime, created } = await bootFake();
    const teardown = vi.spyOn(created.instance, "teardown");
    await Promise.all([runtime.dispose(), runtime.dispose()]);
    expect(teardown).toHaveBeenCalledTimes(1);
  });

  it("ファイルとポートの通知の購読を外す", async () => {
    const { runtime, created } = await bootFake();
    await runtime.dispose();
    expect([created.files.watchers(), created.portListeners()]).toStrictEqual([0, 0]);
  });

  it("破棄した後の通知では、ツリーを読み直さない", async () => {
    const { runtime, created } = await bootFake();
    const before = runtime.files.tree.getSnapshot();
    const write = created.files.api.writeFile;
    await runtime.dispose();
    await write("late.txt", "");
    await flush();
    expect(runtime.files.tree.getSnapshot()).toBe(before);
  });
});
