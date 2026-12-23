import { BootError, type BootOptions, type NodeRuntime } from "@fukuemon/node-runtime";

import { isInstallUpToDate } from "./install-skip.logic";
import { createLogTerminal } from "./log-terminal.adapter";
import { attachSaveWatch } from "./save-watch.adapter";
import type { Instance, NodeProject, RuntimeResult, SessionState } from "./session-state.logic";
import { forVisitor } from "./visitor-files.adapter";
import { withTimeout } from "./with-timeout.adapter";

/** 実行のボタンで、前の起動のコマンドの終了を待つ上限（ms）。ポートが空くのを待つためである。 */
const STOP_TIMEOUT_MS = 2_000;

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
  autoStart: boolean,
  isFailed: () => boolean,
): Pick<BootOptions, "onStage" | "onNotice"> => {
  const isCurrent = () => state.current === instance && !isFailed();
  return {
    onStage: (stage) => {
      if (!isCurrent()) return;
      instance.staged = true;
      state.startup.set({ kind: "installing", autoStart, stage });
    },
    onNotice: (notice) => {
      if (isCurrent()) state.bootNotice.set(notice);
    },
  };
};

/** DB の中継が待ち受けるのを待ち、前に起動した起動のコマンドを止め、ポートが空くのを待ってから、起動のコマンドを起動する。 */
const startCommands = async (state: SessionState, instance: Instance, runtime: NodeRuntime) => {
  await state.bridge.ready();
  const previous = instance.commands.splice(0);
  for (const handle of previous) instance.log.stop(handle);
  await withTimeout(Promise.all(previous.map((handle) => handle.exit)), STOP_TIMEOUT_MS).catch(
    () => undefined,
  );
  if (state.current !== instance) return;
  for (const { command, args, name } of state.project.start) {
    const handle = await runtime.processes.start(command, args, { name });
    instance.log.attach(handle, [command, ...args].join(" "));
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

/** シェルを起動し、依存を入れる必要があれば npm install を起動して、出力をログの端末に足す。npm install を省くときは 0 を返す。 */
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
 * files で実行環境を起動し、state の今の実行環境にする。起動したら保存を始め、シェルと、必要なら npm install を起動する。
 * autoStart のときは、npm install が成功するか省かれた後に、起動のコマンドも実行する。
 */
export const launch = (
  state: SessionState,
  files: Readonly<Record<string, string>>,
  { autoStart, touched }: { autoStart: boolean; touched: boolean },
): Promise<RuntimeResult> => {
  const { startup, bootFailed } = state;
  let installed: (code: number | undefined) => void = () => undefined;
  const instance: Instance = {
    install: new Promise((resolve) => (installed = resolve)),
    commands: [],
    log: createLogTerminal(() => {
      instance.touched = true;
      state.visitorActed = true;
    }),
    commandQueue: Promise.resolve(),
    touched,
    disposed: false,
    staged: false,
    stopSaving: () => undefined,
    requestSave: () => undefined,
    cancelPendingWrites: () => undefined,
  };
  state.current = instance;
  startup.set({ kind: "installing", autoStart });
  bootFailed.set(false);
  state.bootNotice.set(undefined);
  return (async (): Promise<RuntimeResult> => {
    let failed = false;
    try {
      const events = state.reportsBoot ? bootEvents(state, instance, autoStart, () => failed) : {};
      const runtime = await state.boot(bootOptions(state.project, files, events));
      instance.runtime = runtime;
      // constraint: 起動の後は npm install の案内に戻す
      if (instance.staged && state.current === instance) {
        startup.set({ kind: "installing", autoStart });
      }
      state.bridge.register("node", runtime);
      const watcher = attachSaveWatch(state, instance, runtime);
      // constraint: 起動し直す間に替えた SQL は、前の実行環境の保存を止めていて保存できていない。起動した後に保存する
      if (state.sqlChangedWhileRelaunching) {
        state.sqlChangedWhileRelaunching = false;
        instance.touched = true;
        watcher.request();
      }
      void startInstall(instance, runtime)
        .then(async (code) => {
          installed(code);
          if (state.current === instance) {
            startup.set(code === 0 ? { kind: "waiting-run" } : { kind: "install-failed" });
          }
          if (code === 0 && autoStart) await queueCommands(state, instance, runtime);
        })
        .catch((error: unknown) => {
          installed(undefined);
          if (state.current === instance) startup.set({ kind: "install-failed" });
          console.error("プロセスを起動できない", error);
        });
      const { runtime: visitorRuntime, editorFiles } = forVisitor(state, instance, runtime);
      return {
        kind: "running",
        runtime: visitorRuntime,
        editorFiles,
        log: instance.log.terminal,
      };
    } catch (error) {
      failed = true;
      installed(undefined);
      if (state.current === instance) bootFailed.set(true);
      console.error("実行環境を起動できない", error);
      return {
        kind: "unavailable",
        reason: error instanceof BootError ? error.reason : "failed",
      };
    }
  })();
};
