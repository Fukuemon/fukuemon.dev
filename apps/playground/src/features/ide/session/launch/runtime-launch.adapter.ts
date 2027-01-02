import {
  BootError,
  type BootOptions,
  type NodeRuntime,
  type ProcessHandle,
} from "@fukuemon/node-runtime";

import { restoreLock } from "../../../../domain/project/restore-lock.logic";
import { INSTALL_TIMEOUT_MS, PREVIEW_TIMEOUT_MS } from "../messages.logic";
import { createDraftTable } from "../save/draft-table.logic";
import { flushDraftToRuntime } from "../save/flush-draft.adapter";
import { hasRetiredPackage, isInstallUpToDate } from "./install-skip.logic";
import { createLogTerminal } from "./log-terminal.adapter";
import { attachSaveWatch } from "../save/save-watch.adapter";
import type {
  Instance,
  NodeProject,
  PreviousPort,
  RuntimeResult,
  ServerFailure,
  SessionState,
  Startup,
} from "../session-state.logic";
import { forVisitor } from "../save/visitor-files.adapter";
import { readFetchFailure } from "./fetch-failure.logic";
import { withTimeout } from "./with-timeout.adapter";

/** 実行のボタンで、前の起動のコマンドの終了を待つ上限（ms）。ポートが空くのを待つためである。 */
const STOP_TIMEOUT_MS = 2_000;

/** 記事の枠で、前の実行環境の破棄を待つ上限（ms）。超えたら待つのをやめて次へ進む。 */
export const DISPOSE_TIMEOUT_MS = 5_000;

/**
 * 記事の枠で実行環境を破棄し、DISPOSE_TIMEOUT_MS のうちに終わらなければ待つのをやめる。
 */
export const disposeWithTimeout = async (
  runtime: NodeRuntime | undefined,
  message: string,
): Promise<void> => {
  if (!runtime) return;
  const disposing = runtime.dispose().catch((error: unknown) => {
    console.error(message, error);
  });
  await withTimeout(disposing, DISPOSE_TIMEOUT_MS).catch((error: unknown) => {
    console.error(message, error);
  });
};

/** 足りない package-lock.json を足したファイルを渡す。DB を使うプロジェクトのときだけ、訪問者のプロセスに DB の接続先も渡す。 */
const bootOptions = (
  project: NodeProject,
  files: Readonly<Record<string, string>>,
  events: Pick<BootOptions, "onStage">,
): BootOptions => {
  const booted = restoreLock(files, project.files);
  return project.database === true
    ? { files: booted, database: true, ...events }
    : { files: booted, ...events };
};

/**
 * 実行環境が起動の間に知らせる段階を、画面の状態にする。
 * 起動し直した後の実行環境には、前の段階を反映しない。isFailed が true を返す、失敗した後の段階も反映しない。
 */
const bootEvents = (
  state: SessionState,
  instance: Instance,
  displayAutoStart: () => boolean,
  isFailed: () => boolean,
): Pick<BootOptions, "onStage"> => ({
  onStage: (stage) => {
    if (state.current !== instance || isFailed()) return;
    instance.staged = true;
    state.startup.set({ kind: "installing", autoStart: displayAutoStart(), stage });
  },
});

/** 実行環境の 1 回分の状態とログ端末を作る。記事の枠では、起動を始める前から持つ。 */
export const createInstance = (
  state: SessionState,
  { touched, onTerminalInput }: { touched: boolean; onTerminalInput?: () => void },
): Instance => {
  // constraint: 起動し直す間は起動中の題を読むので、前の実行環境の失敗を持ち越さない
  state.serverFailure.set(undefined);
  let installed: (code: number | undefined) => void = () => undefined;
  const instance: Instance = {
    install: new Promise((resolve) => (installed = resolve)),
    resolveInstall: (code) => installed(code),
    commands: [],
    exited: new WeakSet(),
    loadedPorts: new Set(),
    run: 0,
    overdue: false,
    screenTimer: undefined,
    log: createLogTerminal(
      () => {
        instance.touched = true;
        state.visitorActed = true;
        onTerminalInput?.();
      },
      {
        queueBeforeShell: state.embedded,
        ...(state.embedded && { dropInput: () => state.resetting }),
        onShellFetchFailure: (failure) => {
          if (state.current !== instance || instance.restarting) return;
          state.terminalFetchFailureKind.set(failure);
          state.terminalFetchFailures.set(state.terminalFetchFailures.getSnapshot() + 1);
        },
      },
    ),
    commandQueue: Promise.resolve(),
    touched,
    disposed: false,
    restarting: false,
    staged: false,
    installSkipped: false,
    installTimedOut: false,
    stopSaving: () => undefined,
    requestSave: () => undefined,
    saveNow: async () => undefined,
    cancelPendingWrites: () => undefined,
    unregisterBridge: () => undefined,
  };
  return instance;
};

/** ports の番号が、待ち受けの一覧から全て消えるのを、ms まで待つ。 */
const portsClosed = (runtime: NodeRuntime, ports: readonly number[], ms: number) =>
  new Promise<void>((resolve) => {
    const closed = () => !runtime.ports.getSnapshot().some((open) => ports.includes(open.port));
    if (closed()) {
      resolve();
      return;
    }
    const finish = () => {
      clearTimeout(timer);
      unsubscribe();
      resolve();
    };
    const unsubscribe = runtime.ports.subscribe(() => {
      if (closed()) finish();
    });
    const timer = setTimeout(finish, ms);
  });

const listenedBy = (handles: readonly ProcessHandle[]) =>
  new Set(handles.flatMap((handle) => handle.listenedPorts()));

const runningCommands = (instance: Instance) =>
  instance.commands.filter((handle) => !instance.exited.has(handle));

/** handles が待ち受けたポートのうち、今の一覧にあるものを、終わった起動のコマンドのポートにする。 */
const markEnded = (
  state: SessionState,
  runtime: NodeRuntime,
  handles: readonly ProcessHandle[],
) => {
  const ended = listenedBy(handles);
  const marks = new Map(state.previousPorts.getSnapshot());
  for (const { port } of runtime.ports.getSnapshot()) {
    if (ended.has(port)) marks.set(port, "ended");
  }
  state.previousPorts.set(marks);
};

/** 今の一覧の全てのポートに、次の実行の画面と数えない印を付ける。 */
const markPrevious = (state: SessionState, instance: Instance, runtime: NodeRuntime) => {
  const running = listenedBy(runningCommands(instance));
  const marks = state.previousPorts.getSnapshot();
  state.previousPorts.set(
    new Map(
      runtime.ports
        .getSnapshot()
        .map(({ port }): [number, PreviousPort] => [
          port,
          running.has(port) || marks.get(port) === "ended" ? "ended" : "before",
        ]),
    ),
  );
};

/** 画面を戻せるサーバーのポート。画面が出たことがあり、今も待ち受けていて、止めたか終わった起動のコマンドのものでないポートである。 */
const previousScreenPort = (state: SessionState, instance: Instance, runtime: NodeRuntime) =>
  runtime.ports
    .getSnapshot()
    .find(
      ({ port }) =>
        state.previousPorts.getSnapshot().get(port) !== "ended" && instance.loadedPorts.has(port),
    )?.port;

const hasPreviousScreen = (state: SessionState, instance: Instance, runtime: NodeRuntime) =>
  previousScreenPort(state, instance, runtime) !== undefined;

const updateListening = (state: SessionState, instance: Instance) =>
  state.commandListening.set(instance.commands.some((handle) => handle.hasListened()));

/**
 * port の iframe の読み込みが、上限までに終わらなかったことを受ける。
 * port が今の実行の起動のコマンドのもので、画面も失敗も出ていないときは、前からあるサーバーの画面に戻す。
 */
export const markScreenTimedOut = (state: SessionState, port: number) => {
  const instance = state.current;
  const { runtime } = instance;
  if (!runtime) return;
  updateListening(state, instance);
  if (state.screenShown.getSnapshot() || state.serverFailure.getSnapshot() !== undefined) return;
  if (!listenedBy(instance.commands).has(port)) return;
  const restored = previousScreenPort(state, instance, runtime);
  if (restored === undefined) return;
  state.restoredPort.set(restored);
  state.uncovered.set(true);
};

/** 待ち受けの一覧から消えたポートを、画面が出たことのあるポートと印から外す。 */
const forgetClosedPorts = (state: SessionState, instance: Instance, runtime: NodeRuntime) => {
  const open = new Set(runtime.ports.getSnapshot().map(({ port }) => port));
  for (const port of instance.loadedPorts) {
    if (!open.has(port)) instance.loadedPorts.delete(port);
  }
  const marks = state.previousPorts.getSnapshot();
  if ([...marks.keys()].some((port) => !open.has(port))) {
    state.previousPorts.set(new Map([...marks].filter(([port]) => open.has(port))));
  }
};

/** 画面を戻している間は、戻す先を今の一覧に合わせる。 */
const keepRestoredScreen = (state: SessionState, instance: Instance, runtime: NodeRuntime) => {
  if (!state.uncovered.getSnapshot()) return;
  const restored = previousScreenPort(state, instance, runtime);
  // constraint: 戻した画面のサーバーが終わったら、戻せる画面が無いので、段階の表示に戻す
  if (restored === undefined) state.uncovered.set(false);
  if (state.restoredPort.getSnapshot() !== undefined) state.restoredPort.set(restored);
};

/** 実行環境のポートの変化を受ける。起動し直した実行環境では、空から始める。 */
const watchPorts = (state: SessionState, instance: Instance, runtime: NodeRuntime) => {
  if (state.current !== instance) return;
  state.previousPorts.set(new Map());
  state.uncovered.set(false);
  state.restoredPort.set(undefined);
  state.commandListening.set(false);
  runtime.ports.subscribe(() => {
    if (state.current !== instance) return;
    updateListening(state, instance);
    forgetClosedPorts(state, instance, runtime);
    keepRestoredScreen(state, instance, runtime);
  });
};

/** 今の実行の起動の失敗と画面の状態を、始めに戻す。 */
const resetScreen = (state: SessionState) => {
  state.screenShown.set(false);
  state.uncovered.set(false);
  state.restoredPort.set(undefined);
  state.commandListening.set(false);
  state.serverFailure.set(undefined);
};

/** 起動のコマンドが画面の前に終わったか、始められなかったとき。前からあるサーバーの画面があれば出し、無ければ失敗を表示する。 */
const showFailure = (
  state: SessionState,
  instance: Instance,
  runtime: NodeRuntime,
  failure: ServerFailure,
) => {
  if (hasPreviousScreen(state, instance, runtime)) {
    state.screenShown.set(true);
    return;
  }
  state.uncovered.set(false);
  state.serverFailure.set(failure);
};

/**
 * 起動のコマンドを始めてから PREVIEW_TIMEOUT_MS たっても、どのコマンドも待ち受けていなければ、前からあるサーバーの画面に戻す。
 * 画面が出たとはしないので、後でコマンドが終わると「ログ」に失敗の行が出る。
 */
const watchScreen = (
  state: SessionState,
  instance: Instance,
  runtime: NodeRuntime,
  run: number,
) => {
  const isStale = () => run !== instance.run || state.current !== instance || instance.disposed;
  if (isStale()) return;
  instance.screenTimer = setTimeout(() => {
    if (isStale()) return;
    instance.overdue = true;
    if (state.screenShown.getSnapshot() || state.serverFailure.getSnapshot() !== undefined) return;
    if (instance.commands.some((handle) => handle.hasListened())) return;
    if (hasPreviousScreen(state, instance, runtime)) state.uncovered.set(true);
  }, PREVIEW_TIMEOUT_MS);
};

/** DB の中継が待ち受けるのを待ち、前に起動した起動のコマンドを止め、ポートが空くのを待ってから、起動のコマンドを起動する。 */
const startCommands = async (
  state: SessionState,
  instance: Instance,
  runtime: NodeRuntime,
  run: number,
) => {
  await state.bridge.ready();
  const running = runningCommands(instance);
  const previous = instance.commands.splice(0);
  const stalePorts = [...listenedBy(running)];
  if (state.current === instance) {
    markEnded(state, runtime, running);
    // constraint: 列で待つ間に、前の実行の画面の知らせと失敗が届くので、止めるのと同じ同期の区間で戻す
    resetScreen(state);
  }
  for (const handle of previous) instance.log.stop(handle);
  await withTimeout(Promise.all(previous.map((handle) => handle.exit)), STOP_TIMEOUT_MS).catch(
    () => undefined,
  );
  for (const handle of previous) instance.log.detach(handle);
  // constraint: 同じポートが一覧に残ったまま待ち受け直すと、iframe が作り直されず、画面が出たことを知れない
  await portsClosed(runtime, stalePorts, STOP_TIMEOUT_MS);
  if (state.current !== instance) return;
  const onFailure = (handle: ProcessHandle) => {
    // constraint: 起動し直すと、破棄で前の実行環境のコマンドが終わる。その終了は数えない
    if (state.current !== instance || instance.disposed) return;
    markEnded(state, runtime, [handle]);
    const startFailures = state.startFailures.getSnapshot() + 1;
    // constraint: 件数の読み上げは serverFailure を読んで省くので、startFailures より先に立てる
    if (!state.screenShown.getSnapshot() && state.serverFailure.getSnapshot() === undefined) {
      showFailure(state, instance, runtime, { kind: "exited", startFailures });
    }
    state.startFailures.set(startFailures);
  };
  const errors: unknown[] = [];
  for (const { command, args, name } of state.project.start) {
    try {
      const handle = await runtime.processes.start(command, args, { name });
      const markExited = () => void instance.exited.add(handle);
      void handle.exit.then(markExited, markExited);
      instance.log.attach(handle, [command, ...args].join(" "), {
        hasShownScreen: () => state.screenShown.getSnapshot(),
        onFailure: () => onFailure(handle),
      });
      instance.commands.push(handle);
    } catch (error) {
      errors.push(error);
    }
  }
  watchScreen(state, instance, runtime, run);
  if (errors.length > 0) throw errors[0];
};

/** 起動のコマンドの実行を列に足す。前の実行の失敗は、次の実行を止めない。 */
export const queueCommands = (state: SessionState, instance: Instance, runtime: NodeRuntime) => {
  const { startup, commandFailed } = state;
  clearTimeout(instance.screenTimer);
  instance.run += 1;
  instance.overdue = false;
  const { run: number } = instance;
  if (state.current === instance) {
    markPrevious(state, instance, runtime);
    resetScreen(state);
    startup.set({
      kind: "started",
      ...(instance.staged && { staged: true }),
      ...(instance.installSkipped && { skipped: true }),
    });
  }
  const run = instance.commandQueue.then(() => {
    commandFailed.set(false);
    return startCommands(state, instance, runtime, number);
  });
  instance.commandQueue = run.catch((error: unknown) => {
    console.error("起動のコマンドを実行できない", error);
    if (state.current !== instance) return;
    commandFailed.set(true);
    if (instance.commands.length === 0) {
      showFailure(state, instance, runtime, { kind: "not-started" });
    }
  });
  return run;
};

/** 入っている依存が作業ディレクトリのとおりか。ファイルを読めないときと、npm の退避先が残っているときは false である。 */
const hasInstalledDependencies = async (runtime: NodeRuntime) => {
  if (hasRetiredPackage(runtime.files.tree.getSnapshot())) return false;
  const read = (path: string) => runtime.files.read(path).catch(() => undefined);
  const [packageJson, lock, installedLock] = await Promise.all([
    read("package.json"),
    read("package-lock.json"),
    read("node_modules/.package-lock.json"),
  ]);
  return isInstallUpToDate({ packageJson, lock, installedLock });
};

/**
 * npm install の終了コードを返す。INSTALL_TIMEOUT_MS を超えたら止め、
 * 止めてから STOP_TIMEOUT_MS のうちに終わらなければ、出力をログから切り離して 1 を返す。
 */
const waitInstall = (instance: Instance, install: ProcessHandle) =>
  new Promise<number>((resolve, reject) => {
    const timer = setTimeout(() => {
      if (instance.disposed) return;
      instance.installTimedOut = true;
      instance.log.stop(install);
      void withTimeout(install.exit, STOP_TIMEOUT_MS).catch(() => {
        instance.log.detach(install);
        resolve(1);
      });
    }, INSTALL_TIMEOUT_MS);
    void install.exit.finally(() => clearTimeout(timer)).then(resolve, reject);
  });

/** シェルを起動し、依存を入れる必要があれば npm install を起動して、出力をログに足す。npm install を省くときは 0 を返す。 */
const startInstall = async (instance: Instance, runtime: NodeRuntime) => {
  instance.log.attachShell(await runtime.processes.startShell(), () =>
    instance.disposed
      ? Promise.reject(new Error("破棄した実行環境"))
      : runtime.processes.startShell(),
  );
  if (await hasInstalledDependencies(runtime)) {
    instance.installSkipped = true;
    return 0;
  }
  const install = await runtime.processes.start("npm", ["install", "--ignore-scripts"], {
    name: "npm install",
  });
  instance.log.attach(install, "npm install");
  const code = await waitInstall(instance, install);
  instance.installFetchFailure = code === 0 ? undefined : readFetchFailure(install.output.read());
  return code;
};

/** npm install の終了コードから、次の起動の進みを決める。 */
const installed = (instance: Instance, code: number | undefined): Startup => {
  if (code !== 0) {
    if (instance.installTimedOut) return { kind: "install-failed", timedOut: true };
    return {
      kind: "install-failed",
      ...(instance.installFetchFailure && { fetchFailure: instance.installFetchFailure }),
    };
  }
  return { kind: "waiting-run", ...(instance.installSkipped && { skipped: true }) };
};

/**
 * 記事の枠で、既存の instance に対して実行環境を起動する。
 * 起動に渡した表と今の表の差を実行環境へ書き終えてから、await を挟まずに保存の監視と書き込み先を切り替える。
 */
export const bootEmbedded = (
  state: SessionState,
  instance: Instance,
  {
    displayAutoStart = () => false,
    skipSaveNow = false,
  }: { displayAutoStart?: () => boolean; skipSaveNow?: boolean } = {},
): Promise<RuntimeResult> => {
  const { startup, bootFailed, draft, workspaceFiles } = state;
  if (!draft || !workspaceFiles) {
    throw new Error("埋め込みの起動にファイルの表が無い");
  }
  startup.set({ kind: "installing", autoStart: displayAutoStart() });
  bootFailed.set(false);
  state.onBootStart?.();
  return (async (): Promise<RuntimeResult> => {
    let failed = false;
    let runtime: NodeRuntime | undefined;
    try {
      const booted = draft.snapshot();
      const events = state.reportsBoot
        ? bootEvents(state, instance, displayAutoStart, () => failed)
        : {};
      runtime = await state.boot(bootOptions(state.project, booted.files, events));
      const startedRuntime = runtime;
      await flushDraftToRuntime(
        startedRuntime.files,
        createDraftTable(booted.files),
        draft.snapshot,
        () => {
          // constraint: 保存監視の停止、付け替え、書き込み先の切り替えの間に await を挟まない。挟むと、その間の入力が表にだけ残る
          instance.stopSaving();
          const saveNow =
            instance.touched &&
            (state.recordSaver.savePending.getSnapshot() || state.sqlChangedWhileRelaunching) &&
            !(skipSaveNow && state.recordSaver.overLimit.getSnapshot());
          state.sqlChangedWhileRelaunching = false;
          attachSaveWatch(state, instance, startedRuntime.files, { saveNow });
          workspaceFiles.switchTo(forVisitor(state, instance, startedRuntime.files));
        },
        state.writeTimeoutMs === undefined ? {} : { writeTimeoutMs: state.writeTimeoutMs },
      );
      instance.runtime = startedRuntime;
      watchPorts(state, instance, startedRuntime);
      if (state.current === instance) {
        startup.set({ kind: "installing", autoStart: displayAutoStart(), booted: true });
      }
      instance.unregisterBridge = state.bridge.register("node", startedRuntime);
      void startInstall(instance, startedRuntime)
        .then((code) => {
          instance.resolveInstall(code);
          if (state.current === instance) startup.set(installed(instance, code));
        })
        .catch((error: unknown) => {
          instance.resolveInstall(undefined);
          if (state.current === instance) startup.set({ kind: "install-failed" });
          console.error("プロセスを起動できない", error);
        });
      const visitorRuntime: NodeRuntime = { ...startedRuntime, files: workspaceFiles.files };
      if (state.current === instance) {
        state.workspace.set({
          runtime: visitorRuntime,
          files: workspaceFiles.files,
          editorFiles: workspaceFiles.editorFiles,
          log: instance.log.log,
          terminal: instance.log.terminal,
        });
      }
      return {
        kind: "running",
        runtime: visitorRuntime,
        editorFiles: workspaceFiles.editorFiles,
        log: instance.log.log,
        terminal: instance.log.terminal,
      };
    } catch (error) {
      failed = true;
      instance.log.clearPending();
      instance.resolveInstall(undefined);
      const reason = error instanceof BootError ? error.reason : "failed";
      if (state.current === instance) {
        bootFailed.set(true);
        state.workspace.set({
          files: workspaceFiles.files,
          editorFiles: workspaceFiles.editorFiles,
          log: instance.log.log,
          terminal: instance.log.terminal,
          reason,
        });
      }
      console.error("実行環境を起動できない", error);
      await disposeWithTimeout(runtime, "反映に失敗した実行環境を破棄できない");
      return { kind: "unavailable", reason };
    }
  })();
};

/**
 * files で実行環境を起動し、state の今の実行環境にする。起動したら保存を始め、シェルと、必要なら npm install を起動する。
 * autoStart のときは、npm install が成功するか省かれた後に、起動のコマンドも実行する。
 */
export const launch = (
  state: SessionState,
  files: Readonly<Record<string, string>>,
  { autoStart, touched }: { autoStart: boolean; touched: boolean },
): Promise<RuntimeResult> => {
  const { startup, bootFailed } = state;
  const instance = createInstance(state, { touched });
  state.current = instance;
  startup.set({ kind: "installing", autoStart });
  bootFailed.set(false);
  state.workspace.set({ log: instance.log.log, terminal: instance.log.terminal });
  state.onBootStart?.();
  return (async (): Promise<RuntimeResult> => {
    let failed = false;
    try {
      const events = state.reportsBoot
        ? bootEvents(
            state,
            instance,
            () => autoStart,
            () => failed,
          )
        : {};
      const runtime = await state.boot(bootOptions(state.project, files, events));
      instance.runtime = runtime;
      watchPorts(state, instance, runtime);
      if (state.current === instance) {
        startup.set({ kind: "installing", autoStart, booted: true });
      }
      instance.unregisterBridge = state.bridge.register("node", runtime);
      const watcher = attachSaveWatch(state, instance, runtime.files);
      // constraint: 起動し直す間に替えた SQL は、前の実行環境の保存を止めていて保存できていない。起動した後に保存する
      if (state.sqlChangedWhileRelaunching) {
        state.sqlChangedWhileRelaunching = false;
        instance.touched = true;
        watcher.request();
      }
      void startInstall(instance, runtime)
        .then(async (code) => {
          instance.resolveInstall(code);
          if (state.current === instance) startup.set(installed(instance, code));
          // constraint: 起動のコマンドの失敗は queueCommands が画面に出す。下の catch に渡すと、npm install の失敗に置き換わる
          if (code === 0 && autoStart) {
            await queueCommands(state, instance, runtime).catch(() => undefined);
          }
        })
        .catch((error: unknown) => {
          instance.resolveInstall(undefined);
          if (state.current === instance) startup.set({ kind: "install-failed" });
          console.error("プロセスを起動できない", error);
        });
      const { files: visitorFiles, editorFiles } = forVisitor(state, instance, runtime.files);
      const visitorRuntime: NodeRuntime = { ...runtime, files: visitorFiles };
      if (state.current === instance) {
        state.workspace.set({
          runtime: visitorRuntime,
          files: visitorFiles,
          editorFiles,
          log: instance.log.log,
          terminal: instance.log.terminal,
        });
      }
      return {
        kind: "running",
        runtime: visitorRuntime,
        editorFiles,
        log: instance.log.log,
        terminal: instance.log.terminal,
      };
    } catch (error) {
      failed = true;
      instance.log.clearPending();
      instance.resolveInstall(undefined);
      const reason = error instanceof BootError ? error.reason : "failed";
      if (state.current === instance) {
        bootFailed.set(true);
        state.workspace.set({ log: instance.log.log, terminal: instance.log.terminal, reason });
      }
      console.error("実行環境を起動できない", error);
      return { kind: "unavailable", reason };
    }
  })();
};
