// constraint: dev server が変換せずに返すモジュールなので、型を書けない
const log = { starts: [], shellInput: [] };
window.__fakeRuntime = log;

const createStore = (initial) => {
  let value = initial;
  const listeners = new Set();
  return {
    getSnapshot: () => value,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set: (next) => {
      value = next;
      for (const listener of listeners) listener();
    },
  };
};

const output = (text = "$ ") => ({ read: () => text, subscribe: () => () => undefined });

const createRuntime = ({ files: initial }) => {
  const contents = new Map(Object.entries(initial));
  const listeners = new Set();
  const handles = [];
  const consoleEntries = createStore([]);
  const consoleErrors = createStore(0);
  const httpExchanges = createStore([]);
  log.emitHttp = (url, headerCount = 0) => {
    const id = String(httpExchanges.getSnapshot().length + 1);
    const headers = Array.from({ length: headerCount }, (_, index) => ({
      name: `x-header-${index}`,
      value: "value",
    }));
    const message = { headers: [{ name: "content-type", value: "text/javascript" }, ...headers] };
    httpExchanges.set([
      ...httpExchanges.getSnapshot(),
      {
        id,
        from: { id: "browser", name: "ブラウザ" },
        to: { id: "port:5173", name: "開発サーバー" },
        method: "GET",
        url,
        startedAt: 0,
        durationMs: 1,
        request: message,
        response: {
          ...message,
          status: 200,
          // constraint: ヘッダを足した記録は、最後のヘッダが詳細の末尾になるように本文を持たない
          ...(headerCount === 0 && {
            body: { text: "export default 1;\n".repeat(30), size: 540, truncated: false },
          }),
        },
      },
    ]);
  };
  log.exitCommand = (code) =>
    handles.findLast((created) => created.command !== "npm")?.finish(code);
  log.emitConsole = (level, text) => {
    if (level === "error") consoleErrors.set(consoleErrors.getSnapshot() + 1);
    consoleEntries.set([
      ...consoleEntries.getSnapshot(),
      {
        id: String(consoleEntries.getSnapshot().length + 1),
        level,
        source: { kind: "process", name: "node" },
        time: 0,
        args: [{ kind: "string", value: text }],
      },
    ]);
  };
  const ports = createStore([]);
  const relays = [];
  log.listen = (port) => {
    const command = handles.findLast((created) => created.command !== "npm");
    if (command) {
      command.listened = true;
      command.ports.push(port);
    }
    log.openPort(port);
  };
  log.openPort = (port) => {
    const url = `${window.location.origin}/`;
    const relayUrl = `${window.location.origin}/fake-relay.html`;
    const opened = { port, url, relayUrl, sandbox: "allow-scripts allow-same-origin", allow: "" };
    // constraint: 実行環境の一覧は番号の昇順で、選んでいないときは先頭のポートを出す
    ports.set([...ports.getSnapshot(), opened].sort((a, b) => a.port - b.port));
  };
  log.closePorts = () => ports.set([]);
  window.__fakeRelays = relays;
  log.showScreen = () => {
    for (const load of relays.splice(0)) load();
  };
  const loadFailures = new Map();
  log.failScreen = () => {
    for (const load of relays.splice(0)) {
      loadFailures.get(load.relayWindow)?.();
      load();
    }
  };
  /** 実行環境と同じく、終了したコマンドのポートは、少し後に一覧から消える。 */
  const closePortsOf = (command) =>
    setTimeout(() => {
      if (window.__fakeKeepsPorts) return;
      // constraint: 後から始めたコマンドが同じポートを待ち受けていれば、一覧に残す
      const taken = handles.filter((other) => !other.exited).flatMap((other) => other.ports);
      const gone = command.ports.filter((port) => !taken.includes(port));
      ports.set(ports.getSnapshot().filter((open) => !gone.includes(open.port)));
    }, 100);
  const commands = () => handles.filter((created) => created.command !== "npm" && created.command);
  log.exitCommandAt = (index, code) => commands()[index]?.finish(code);
  log.finishInstall = (code) => handles.find((created) => created.command === "npm")?.finish(code);
  const tree = () => [...contents.keys()].map((path) => ({ path, kind: "file" }));
  const treeStore = createStore(tree());
  const changed = (path) => {
    treeStore.set(tree());
    for (const listener of listeners) listener([path]);
  };
  const handle = (exit, text, command) => {
    let finish;
    const created = {
      id: String(handles.length),
      output: output(text),
      write: (data) => log.shellInput.push(data),
      resize: () => undefined,
      kill: () => finish(130),
      exit: Promise.race([exit, new Promise((resolve) => (finish = resolve))]),
      hasListened: () => window.__fakeListens === true || created.listened === true,
      listenedPorts: () => created.ports,
      ports: [],
      command,
      finish: (code) => finish(code),
    };
    handles.push(created);
    void created.exit.then(() => {
      created.exited = true;
      closePortsOf(created);
    });
    return created;
  };
  const never = () => new Promise(() => undefined);
  return {
    files: {
      tree: treeStore,
      changes: {
        subscribe: (onChange) => {
          listeners.add(onChange);
          return () => listeners.delete(onChange);
        },
      },
      exists: async (path) => contents.has(path),
      read: async (path) => {
        if (!contents.has(path)) throw new Error("ENOENT");
        return contents.get(path);
      },
      readAll: async () =>
        [...contents].map(([path, text]) => ({ path, kind: "file", size: text.length, text })),
      write: async (path, text) => {
        contents.set(path, text);
        changed(path);
      },
      createDirectory: async () => undefined,
      rename: async () => undefined,
      remove: async (path) => {
        contents.delete(path);
        changed(path);
      },
    },
    processes: {
      list: createStore([]),
      get: (id) => handles.find((created) => created.id === id),
      startShell: async () => handle(never()),
      start: async (command, args) => {
        log.starts.push([command, ...args].join(" "));
        if (command !== "npm" && window.__fakeStartFails) throw new Error("起動できない");
        const installed = () =>
          window.__fakeInstallHangs ? never() : Promise.resolve(window.__fakeInstallExitCode ?? 0);
        return handle(
          command === "npm" ? installed() : never(),
          window.__fakeCommandOutput,
          command,
        );
      },
    },
    ports: Object.assign(ports, {
      attachPreview: (port, contentWindow, onLoadFailed) => {
        loadFailures.set(contentWindow, onLoadFailed);
        return () => loadFailures.delete(contentWindow);
      },
    }),
    httpExchanges,
    consoleEntries,
    consoleErrors,
    startScript: never,
    dispose: async () => undefined,
  };
};

/** このブラウザで動かせると答える、checkUnkernelSupport の代わり。__fakeUnsupported が真のときは、動かせないと答える。 */
export const checkUnkernelSupport = async () =>
  window.__fakeUnsupported ? { supported: false, reason: "not-isolated" } : { supported: true };

/** createUnkernelBoot の代わり。渡されたファイルだけを持つ偽物の実行環境を返す boot 関数を作る。 */
export const createUnkernelBoot = () => async (options) => {
  if (window.__fakeBootFails) throw new Error("起動できない");
  if (window.__fakeBootHangs) {
    options.onStage?.("disk");
    await new Promise((resolve) => (log.finishBoot = resolve));
  }
  return createRuntime(options);
};
