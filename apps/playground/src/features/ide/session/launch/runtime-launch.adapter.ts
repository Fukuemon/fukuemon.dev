import {
  BootError,
  type BootNotice,
  type BootOptions,
  type NodeRuntime,
} from "@fukuemon/node-runtime";

import { createDraftTable } from "../save/draft-table.logic";
import { flushDraftToRuntime } from "../save/flush-draft.adapter";
import { isInstallUpToDate } from "./install-skip.logic";
import { createLogTerminal } from "./log-terminal.adapter";
import { attachSaveWatch } from "../save/save-watch.adapter";
import type {
  Instance,
  NodeProject,
  RuntimeResult,
  SessionBootNotice,
  SessionState,
} from "../session-state.logic";
import { forVisitor } from "../save/visitor-files.adapter";
import { withTimeout } from "./with-timeout.adapter";

/** 実行のボタンで、前の起動のコマンドの終了を待つ上限（ms）。ポートが空くのを待つためである。 */
const STOP_TIMEOUT_MS = 2_000;

/** 記事の枠で、前の実行環境の破棄を待つ上限（ms）。超えたら待つのをやめて次へ進む。 */
export const DISPOSE_TIMEOUT_MS = 5_000;

/**
 * 記事の枠で実行環境を破棄し、DISPOSE_TIMEOUT_MS のうちに終わらなければ待つのをやめる。
 * ディスクのロックを保持していた実行環境の破棄が終わらない間は pendingDiskDisposes を増やし、次の起動で原因を区別できるようにする。
 */
export const disposeWithTimeout = async (
  runtime: NodeRuntime | undefined,
  message: string,
  trackDisk?: { state: SessionState; holdsDisk: boolean },
): Promise<void> => {
  if (!runtime) return;
  const tracksDisk = trackDisk?.holdsDisk === true;
  if (tracksDisk) trackDisk.state.pendingDiskDisposes += 1;
  const disposing = runtime
    .dispose()
    .catch((error: unknown) => {
      console.error(message, error);
    })
    .finally(() => {
      if (tracksDisk) trackDisk.state.pendingDiskDisposes -= 1;
    });
  await withTimeout(disposing, DISPOSE_TIMEOUT_MS).catch((error: unknown) => {
    console.error(message, error);
  });
};

/** DB を使うプロジェクトのときだけ、訪問者のプロセスに DB の接続先を渡す。 */
const bootOptions = (
  project: NodeProject,
  files: Readonly<Record<string, string>>,
  events: Pick<BootOptions, "onStage" | "onNotice">,
): BootOptions =>
  project.database === true ? { files, database: true, ...events } : { files, ...events };

/**
 * 実行環境が起動の間に知らせる段階と知らせを、画面の状態にする。
 * 起動し直した後の実行環境には、前の知らせを反映しない。isFailed が true を返す、失敗した後の起動の知らせも反映しない。
 */
const bootEvents = (
  state: SessionState,
  instance: Instance,
  displayAutoStart: () => boolean,
  isFailed: () => boolean,
  mapNotice?: (notice: BootNotice) => SessionBootNotice,
): Pick<BootOptions, "onStage" | "onNotice"> => {
  const isCurrent = () => state.current === instance && !isFailed();
  return {
    onStage: (stage) => {
      if (!isCurrent()) return;
      instance.staged = true;
      state.startup.set({ kind: "installing", autoStart: displayAutoStart(), stage });
    },
    onNotice: (notice) => {
      if (isCurrent()) state.bootNotice.set(mapNotice ? mapNotice(notice) : notice);
    },
  };
};

/** 実行環境の 1 回分の状態とログ端末を作る。記事の枠では、起動を始める前から持つ。 */
export const createInstance = (
  state: SessionState,
  { touched, onTerminalInput }: { touched: boolean; onTerminalInput?: () => void },
): Instance => {
  let installed: (code: number | undefined) => void = () => undefined;
  const instance: Instance = {
    install: new Promise((resolve) => (installed = resolve)),
    resolveInstall: (code) => installed(code),
    commands: [],
    log: createLogTerminal(
      () => {
        instance.touched = true;
        state.visitorActed = true;
        onTerminalInput?.();
      },
      {
        queueBeforeShell: state.embedded,
        ...(state.embedded && { dropInput: () => state.resetting }),
      },
    ),
    commandQueue: Promise.resolve(),
    touched,
    disposed: false,
    staged: false,
    holdsDisk: false,
    stopSaving: () => undefined,
    requestSave: () => undefined,
    saveNow: async () => undefined,
    cancelPendingWrites: () => undefined,
    unregisterBridge: () => undefined,
  };
  return instance;
};

/** DB の中継が待ち受けるのを待ち、前に起動した起動のコマンドを止め、ポートが空くのを待ってから、起動のコマンドを起動する。 */
const startCommands = async (state: SessionState, instance: Instance, runtime: NodeRuntime) => {
  await state.bridge.ready();
  const previous = instance.commands.splice(0);
  for (const handle of previous) instance.log.stop(handle);
  await withTimeout(Promise.all(previous.map((handle) => handle.exit)), STOP_TIMEOUT_MS).catch(
    () => undefined,
  );
  for (const handle of previous) instance.log.detach(handle);
  if (state.current !== instance) return;
  state.screenShown.set(false);
  const startCommand = {
    hasShownScreen: () => state.screenShown.getSnapshot(),
    onFailure: () => {
      // constraint: 起動し直すと、破棄で前の実行環境のコマンドが終わる。その終了は数えない
      if (state.current !== instance || instance.disposed) return;
      state.startFailures.set(state.startFailures.getSnapshot() + 1);
    },
  };
  for (const { command, args, name } of state.project.start) {
    const handle = await runtime.processes.start(command, args, { name });
    instance.log.attach(handle, [command, ...args].join(" "), startCommand);
    instance.commands.push(handle);
  }
};

/** 起動のコマンドの実行を列に足す。前の実行の失敗は、次の実行を止めない。 */
export const queueCommands = (state: SessionState, instance: Instance, runtime: NodeRuntime) => {
  const { startup, commandFailed } = state;
  if (state.current === instance) {
    startup.set(instance.staged ? { kind: "started", staged: true } : { kind: "started" });
  }
  const run = instance.commandQueue.then(() => {
    commandFailed.set(false);
    return startCommands(state, instance, runtime);
  });
  instance.commandQueue = run.catch((error: unknown) => {
    console.error("起動のコマンドを実行できない", error);
    if (state.current === instance) commandFailed.set(true);
  });
  return run;
};

/** 入っている依存が作業ディレクトリのとおりか。ファイルを読めないときは false である。 */
const hasInstalledDependencies = async (runtime: NodeRuntime) => {
  const read = (path: string) => runtime.files.read(path).catch(() => undefined);
  const [packageJson, lock, installedLock] = await Promise.all([
    read("package.json"),
    read("package-lock.json"),
    read("node_modules/.package-lock.json"),
  ]);
  return isInstallUpToDate({ packageJson, lock, installedLock });
};

/** シェルを起動し、依存を入れる必要があれば npm install を起動して、出力をログに足す。npm install を省くときは 0 を返す。 */
const startInstall = async (instance: Instance, runtime: NodeRuntime) => {
  instance.log.attachShell(await runtime.processes.startShell(), () =>
    instance.disposed
      ? Promise.reject(new Error("破棄した実行環境"))
      : runtime.processes.startShell(),
  );
  if (await hasInstalledDependencies(runtime)) return 0;
  const install = await runtime.processes.start("npm", ["install", "--ignore-scripts"], {
    name: "npm install",
  });
  instance.log.attach(install, "npm install");
  return install.exit;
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
  state.bootNotice.set(undefined);
  state.onBootStart?.();
  return (async (): Promise<RuntimeResult> => {
    let failed = false;
    let runtime: NodeRuntime | undefined;
    let gotNotPersisted = false;
    const hadPendingDiskDispose = state.pendingDiskDisposes > 0;
    try {
      const booted = draft.snapshot();
      const events = state.reportsBoot
        ? bootEvents(
            state,
            instance,
            displayAutoStart,
            () => failed,
            (notice) => {
              if (notice === "not-persisted") {
                gotNotPersisted = true;
                return hadPendingDiskDispose ? "not-persisted-previous" : "not-persisted";
              }
              return notice;
            },
          )
        : {};
      runtime = await state.boot(bootOptions(state.project, booted.files, events));
      instance.holdsDisk = !gotNotPersisted;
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
      // constraint: 起動の後は npm install の案内に戻す
      if (instance.staged && state.current === instance) {
        startup.set({ kind: "installing", autoStart: displayAutoStart() });
      }
      instance.unregisterBridge = state.bridge.register("node", startedRuntime);
      void startInstall(instance, startedRuntime)
        .then((code) => {
          instance.resolveInstall(code);
          if (state.current === instance) {
            startup.set(code === 0 ? { kind: "waiting-run" } : { kind: "install-failed" });
          }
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
      await disposeWithTimeout(runtime, "反映に失敗した実行環境を破棄できない", {
        state,
        holdsDisk: instance.holdsDisk,
      });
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
  state.bootNotice.set(undefined);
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
      // constraint: 起動の後は npm install の案内に戻す
      if (instance.staged && state.current === instance) {
        startup.set({ kind: "installing", autoStart });
      }
      state.bridge.register("node", runtime);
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
          if (state.current === instance) {
            startup.set(code === 0 ? { kind: "waiting-run" } : { kind: "install-failed" });
          }
          if (code === 0 && autoStart) await queueCommands(state, instance, runtime);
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
