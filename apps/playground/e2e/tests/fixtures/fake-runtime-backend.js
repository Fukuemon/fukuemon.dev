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
      hasListened: () => window.__fakeListens === true,
      command,
      finish: (code) => finish(code),
    };
    handles.push(created);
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
        return handle(
          command === "npm" ? Promise.resolve(window.__fakeInstallExitCode ?? 0) : never(),
          window.__fakeCommandOutput,
          command,
        );
      },
    },
    ports: Object.assign(createStore([]), { attachPreview: () => () => undefined }),
    httpExchanges: createStore([]),
    consoleEntries,
    consoleErrors,
    startScript: never,
    dispose: async () => undefined,
  };
};

/** このブラウザで動かせると常に答える、checkUnkernelSupport の代わり。 */
export const checkUnkernelSupport = async () => ({ supported: true });

/** createUnkernelBoot の代わり。渡されたファイルだけを持つ偽物の実行環境を返す boot 関数を作る。 */
export const createUnkernelBoot = () => async (options) => createRuntime(options);
