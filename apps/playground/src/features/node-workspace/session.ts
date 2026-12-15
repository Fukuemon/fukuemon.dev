import {
  BootError,
  type BootFailureReason,
  type BootOptions,
  type NodeRuntime,
  type ProcessHandle,
  ReadLimitError,
  type Store,
  bootNodeRuntime,
} from "@fukuemon/node-runtime";
import { type RuntimeBridge, createRuntimeBridge } from "@fukuemon/runtime-bridge";
import type { SqlDatabase } from "@fukuemon/sql-runtime";
import { type WorkerSqlDatabase, createBrowserDatabase } from "@fukuemon/sql-runtime/worker";

import type { LoadFailed, ProjectLoad } from "../../data/project/project";
import { type Sample, storageScopeOf } from "../../data/samples/samples";
import {
  type Workspace,
  type WorkspaceLoad,
  createWorkspace,
  workspaceKey,
} from "../../data/persistence/workspace";
import { type InstallWarning, createInstallWarning } from "./install-warning";
import { type LogTerminal, createLogTerminal } from "./log-terminal";
import { projectName } from "../../code/messages";
import { SQL_PANE_QUERY } from "./messages";
import { type SaveRead, type WriteOutcome, createRecordSaver } from "./record-saver";
import { type NodeRecord, readSavedRecord } from "./node-record";
import { watchReloadMark } from "./reload-mark";
import { RESTART_READ, SAVE_READ, isExcludedFromSave, filesForRestart } from "./save-rules";
import { createStore } from "../../shared/store/store";

export type NodeProject = Extract<ProjectLoad<"node">, { kind: "opened" }>["project"];

/** 起動した実行環境か、起動できなかった理由。 */
export type RuntimeResult =
  | {
      kind: "running";
      runtime: NodeRuntime;
      /** エディタからの書き込みに使うファイル操作。失敗して未反映の入力が残る間は保存待ちを保つ。 */
      editorFiles?: NodeRuntime["files"];
      log: LogTerminal;
    }
  | { kind: "unavailable"; reason: BootFailureReason };

/**
 * 起動の進み。installing は自動の npm install を待つ間、install-failed は npm install が失敗したか、そのプロセスを起動できなかったとき、
 * waiting-run は npm install が成功して実行を待つ間、started は起動のコマンドを実行した後である（apps/playground/adr/node-runtime-boot.md）。
 * autoStart は、npm install の後に起動のコマンドを自動で実行するか（初めての訪問と、初期の状態に戻した後）を示す。
 */
export type Startup =
  | { kind: "installing"; autoStart: boolean }
  | { kind: "install-failed" }
  | { kind: "waiting-run" }
  | { kind: "started" };

/** 読み込み直しの知らせの本文の出し分け。restored は保存したファイルが残っていたとき、missing は残っていなかったか、保存の領域を読めなかったときである。 */
export type ReloadNotice = "restored" | "missing";

/** DB を使うプロジェクトのときだけ、訪問者のプロセスに DB の接続先を渡す。 */
const bootOptions = (project: NodeProject, files: Readonly<Record<string, string>>): BootOptions =>
  project.database === true ? { files, database: true } : { files };

/** 埋め込みの ID ごとに、DB を IndexedDB に保存する名前。デフォルトのプロジェクトは保存しない。 */
export const databaseStorageName = (embedId: string | undefined) =>
  embedId === undefined ? undefined : `node/${embedId}`;

/** 変更の通知を受けてから、作業ディレクトリを読むまでの時間（ms）。待つ間に来た通知は、1 回の保存にまとめる。 */
export const SAVE_DELAY_MS = 500;

/** 変更の通知が続くときに、最初の通知から保存までを待つ上限（ms）。 */
export const SAVE_MAX_DELAY_MS = 2_000;

/** 保存のためと起動し直すときに、作業ディレクトリを読み終えるのを待つ上限（ms）。 */
export const READ_TIMEOUT_MS = 5_000;

/** 実行のボタンで、前の起動のコマンドの終了を待つ上限（ms）。ポートが空くのを待つためである。 */
const STOP_TIMEOUT_MS = 2_000;

const withTimeout = <T>(promise: Promise<T>, ms: number) =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${ms} ms で終わらない`)), ms);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });

/** Node の実行環境のページの、React の外の状態と操作。起動の Promise、保存、実行のボタン、起動し直す操作、初期の状態に戻す操作を持つ。 */
export type NodeSession = {
  project: NodeProject;
  /** 開いたサンプル。記事のプロジェクトでは無い。 */
  sample?: Sample;
  /** ヘッダに出すプロジェクトの名前。 */
  projectName: string;
  /** 実行環境の起動の Promise。起動し直すと、新しい Promise に替わる。 */
  runtime: Store<Promise<RuntimeResult>>;
  /** IndexedDB を読めず、ファイルを保存できないときは false である。 */
  canSave: boolean;
  /** 保存が失敗したときは true である。訪問者の変更の保存が通るか、初期の状態に戻すと false に戻る。書き直しの失敗だけで立ったときは、書き直しが通っても false に戻る。 */
  saveFailed: Store<boolean>;
  /** 最後に読んだ作業ディレクトリが、保存の上限を超えたときは true である。上限を下回って読めたときと、初期の状態に戻したときに false に戻る。 */
  overLimit: Store<boolean>;
  /** 訪問者の変更のうち、IndexedDB に保存できていないものがあるときは true である。保存できないページでは、変更の後は戻らない。 */
  savePending: Store<boolean>;
  /** 最後に起動し直したときに作業ディレクトリを読めず、前に読んだときのファイルで起動したときは true である。起動し直しを始めるときと、初期の状態に戻したときに false に戻る。 */
  restartReadFailed: Store<boolean>;
  /** 実行環境を起動できなかったときは true である。起動し直しと初期の状態に戻す操作で新しい起動を始めると、false に戻る。 */
  bootFailed: Store<boolean>;
  /** IndexedDB に保存したファイルがあるか。 */
  hasSaved: Store<boolean>;
  /** 保存したファイルの初期ファイルのバージョンが、プロジェクトのものと違うか。 */
  versionChanged: Store<boolean>;
  /** 起動のコマンドを起動できなかったときは true である。次に実行を始めたときと、起動し直したときに false に戻る。自動の実行と、実行のボタンの両方で立つ。 */
  commandFailed: Store<boolean>;
  /**
   * 開く前にタブが落とされて読み込み直されたときの知らせ。restored は保存したファイルが残っていたとき、missing は残っていなかったか読めなかったときである。
   * 読み込み直していないときと、「実行」か「実行環境を起動し直す」を押した後は undefined である（apps/playground/adr/memory-reload-notice.md）。
   */
  reloadNotice: Store<ReloadNotice | undefined>;
  /** 起動し直すか、初期の状態に戻している間は true である。 */
  busy: Store<boolean>;
  /** 今の実行環境の起動の進み。実行のボタンは、waiting-run か started のときだけ押せる。訪問者がログで打った npm install は、この値を変えない。 */
  startup: Store<Startup>;
  /** DB を使うプロジェクトのときだけある、ページの PGlite。起動し直しても同じものを使い、初期の状態に戻すと中身を作り直す。 */
  database?: SqlDatabase;
  /** SQL のペインの入力欄の SQL。起動し直すときは残し、初期の状態に戻すと最初の SQL に戻る。 */
  sqlQuery: Store<string>;
  /** SQL のペインの入力欄の SQL を替える。訪問者の操作とみなして保存を予約する。レコードに SQL を入れるのは、DB を使うプロジェクトだけである。 */
  setSqlQuery: (sql: string) => void;
  /** 初期の状態に戻した回数。SQL のペインは、増えたときに入力欄の元に戻す履歴を消す。 */
  sqlResets: Store<number>;
  /** npm install の後に、起動のコマンドを実行する。前に実行した起動のコマンドが動いていれば、止めてから実行する。自動の npm install が失敗したときは、実行しない。 */
  run: () => Promise<void>;
  /** 作業ディレクトリのファイルを読んでから、実行環境を起動し直す。起動のコマンドは実行しない。 */
  restart: () => Promise<void>;
  /** 保存したファイルを消し、初期ファイルで起動し直す。初めて開いたときと同じく、起動のコマンドも実行する。消せないときは失敗し、起動し直さない。 */
  reset: () => Promise<void>;
  /** iOS と iPadOS で、訪問者がログの端末で install のコマンドを打ったときの注意。「実行」と「実行環境を起動し直す」で消す。 */
  installWarning: Pick<InstallWarning, "shown" | "read">;
};

export type NodeSessionOptions = {
  project: NodeProject;
  saved: WorkspaceLoad<NodeRecord>;
  storage: Workspace<NodeRecord>;
  /** 記事の埋め込みの ID。サンプル（記事から開いていないページ）では無い。 */
  embedId?: string;
  /** 記事から開いていないページのサンプル。ヘッダの名前に使う。 */
  sample?: Sample;
  /** 開く前に、タブが落とされて読み込み直されたか。iOS と iPadOS の外では false である。 */
  reloaded?: boolean;
  boot?: (options: BootOptions) => Promise<NodeRuntime>;
  createDatabase?: (options: { initialSql?: string; storageName?: string }) => WorkerSqlDatabase;
  bridge?: RuntimeBridge;
  now?: () => number;
  installWarning?: InstallWarning;
};

/** 起動した 1 つの実行環境と、その上で起動したもの。 */
type Instance = {
  runtime?: NodeRuntime;
  /** シェルと npm install を起動し、npm install が終わると、その終了コードで解決する。起動できなかったときは undefined である。 */
  install: Promise<number | undefined>;
  commands: ProcessHandle[];
  /** ログの端末。シェル、npm install、起動のコマンドの出力を、出た順に並べる。 */
  log: ReturnType<typeof createLogTerminal>;
  /** 起動のコマンドの実行の列。自動の実行と、実行のボタンを、1 つずつ順に進める。 */
  commandQueue: Promise<void>;
  /** 訪問者が、この実行環境を操作したか。操作する前の変更は保存しない。 */
  touched: boolean;
  /** 起動し直すために、破棄を始めたか。破棄の間に終了したシェルを、起動し直さない。 */
  disposed: boolean;
  stopSaving: () => void;
  /** 変更の通知を受けたときと同じく、待ってから作業ディレクトリを読んで保存する。 */
  requestSave: () => void;
  /** 破棄するときに、この実行環境で実行中のファイル操作の保存待ちを外す。 */
  cancelPendingWrites: () => void;
};

export function createNodeSession({
  project,
  saved,
  storage,
  embedId,
  sample,
  reloaded = false,
  boot = bootNodeRuntime,
  createDatabase = createBrowserDatabase,
  bridge = createRuntimeBridge(),
  now = Date.now,
  installWarning = createInstallWarning(),
}: NodeSessionOptions): NodeSession {
  const storageName = databaseStorageName(embedId);
  const database =
    project.database === true
      ? createDatabase({
          ...(project.initialSql !== undefined && { initialSql: project.initialSql }),
          ...(storageName !== undefined && { storageName }),
        })
      : undefined;
  if (database) bridge.register("sql", database);
  const { record, needsRewrite } = readSavedRecord(saved);
  const canSave = saved.kind !== "unavailable";
  // 記事から開いていないページ（デフォルトのプロジェクト）では、記事の初期ファイルが変わったとは出さない
  const versionChanged = createStore(
    record !== undefined && embedId !== undefined && record.version !== project.version,
  );
  // 本文は開いたときに読んだレコードで決める。hasSaved は保存のたびに変わるので使わない
  const reloadNotice = createStore<ReloadNotice | undefined>(
    reloaded ? (record !== undefined ? "restored" : "missing") : undefined,
  );
  const busy = createStore(false);
  const startup = createStore<Startup>({ kind: "installing", autoStart: record === undefined });
  const commandFailed = createStore(false);
  const restartReadFailed = createStore(false);
  const bootFailed = createStore(false);
  const sqlQuery = createStore(record?.sql ?? SQL_PANE_QUERY);
  const sqlResets = createStore(0);
  let bootFiles: Readonly<Record<string, string>> = record?.files ?? project.files;
  let lastRead: Record<string, string> | undefined;
  const recordSaver = createRecordSaver({
    storage,
    record,
    needsRewrite,
    canSave,
    projectVersion: project.version,
    now,
    ...(project.database === true && { sql: sqlQuery.getSnapshot }),
  });
  const { persist, rewriteIfUnsaved } = recordSaver;

  /** 保存のために作業ディレクトリを読む。読めなかったときは undefined を返す。 */
  const readForSave = async (runtime: NodeRuntime): Promise<SaveRead | undefined> => {
    try {
      // 読み込みが終わらないと、次の保存が始まらないので、上限で諦める
      const entries = await withTimeout(runtime.files.readAll(SAVE_READ), READ_TIMEOUT_MS);
      return { kind: "read", entries };
    } catch (error) {
      if (error instanceof ReadLimitError) return { kind: "over-limit" };
      console.error("保存のために作業ディレクトリを読めない", error);
      return undefined;
    }
  };

  /**
   * 変更の通知を受けて作業ディレクトリを読み、保存する。返す関数で止める。saveNow のときは、通知を待たずに 1 回読む。
   * 止めた後（起動し直す途中）に終わった読み込みは捨てる。起動し直す前に読んだファイルや、戻した初期の状態を、古い中身で書き換えないためである。
   */
  const watchForSave = (
    instance: Instance,
    runtime: NodeRuntime,
    { saveNow = false }: { saveNow?: boolean } = {},
  ) => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let firstChange: number | undefined;
    let reading = false;
    let again = false;
    // 結果を使う読み込みは 1 本ずつにする。古い読み込みが後に終わって、古い中身で保存し直さないためである。上限で諦めた読み込みは止まらずに動くが、結果は捨てる
    const save = async () => {
      timer = undefined;
      firstChange = undefined;
      if (reading) {
        again = true;
        return;
      }
      reading = true;
      try {
        do {
          again = false;
          const readAt = recordSaver.changeCount();
          const read = await readForSave(runtime);
          if (read && !stopped) {
            // 起動し直すときに読めなかったら、この結果で起動する。保存しないディレクトリは読んでいないので、入らない
            if (read.kind === "read") lastRead = filesForRestart(read.entries);
            persist(read, readAt);
          } else if (!stopped) {
            rewriteIfUnsaved();
          }
        } while (again && !stopped);
      } finally {
        reading = false;
      }
    };
    // 書き込みが続いても、最初の通知から SAVE_MAX_DELAY_MS のうちに保存する
    const schedule = () => {
      if (stopped || !instance.touched) return;
      const at = Date.now();
      firstChange ??= at;
      clearTimeout(timer);
      const wait = Math.min(SAVE_DELAY_MS, firstChange + SAVE_MAX_DELAY_MS - at);
      timer = setTimeout(() => void save(), Math.max(0, wait));
    };
    const unsubscribe = runtime.files.changes.subscribe((paths) => {
      if (!instance.touched) return;
      if (paths.every(isExcludedFromSave)) {
        rewriteIfUnsaved();
        return;
      }
      // 再訪では操作の前から保存するが、npm install が書いたファイルは、訪問者の変更に数えない
      if (visitorActed) recordSaver.noteChange();
      schedule();
    });
    if (saveNow) void save();
    return {
      stop: () => {
        stopped = true;
        clearTimeout(timer);
        unsubscribe();
      },
      request: schedule,
    };
  };

  // 保存しないパス以外の操作は、呼んだ時点で保存待ちにし、終わった後に変更を数えて保存を予約する。
  // 書き込みの完了前に先行の保存が通っても、実行中の操作が終わるまで保存待ちを戻さない。
  const trackWrite =
    <A extends unknown[]>(
      scope: { instance: Instance; pending: Set<() => void>; touch: () => void },
      operation: (...args: A) => Promise<void>,
      pathsOf: (...args: A) => readonly string[],
      options?: {
        failedPathOf?: (...args: A) => string;
        onSuccess?: (...args: A) => void;
      },
    ) =>
    (...args: A) => {
      const { instance, pending, touch } = scope;
      touch();
      const tracked =
        current === instance && !instance.disposed && !pathsOf(...args).every(isExcludedFromSave);
      if (!tracked) return operation(...args);
      const finish = recordSaver.beginWrite(options?.failedPathOf?.(...args));
      const settleWrite = (outcome: WriteOutcome) => {
        pending.delete(cancel);
        finish(outcome);
      };
      const cancel = () => settleWrite("cancelled");
      pending.add(cancel);
      let result: Promise<void>;
      try {
        result = operation(...args);
      } catch (error) {
        settleWrite("failed");
        throw error;
      }
      return result.then(
        () => {
          const active = current === instance && !instance.disposed;
          settleWrite(active ? "succeeded" : "cancelled");
          if (active) {
            options?.onSuccess?.(...args);
            instance.requestSave();
          }
        },
        (error: unknown) => {
          const active = current === instance && !instance.disposed;
          settleWrite(active ? "failed" : "cancelled");
          throw error;
        },
      );
    };

  // 画面に渡す実行環境。訪問者の操作を通る関数を包み、操作の後の変更から保存する。印は、包んだ実行環境の instance にだけ付ける
  const forVisitor = (
    instance: Instance,
    runtime: NodeRuntime,
  ): { runtime: NodeRuntime; editorFiles: NodeRuntime["files"] } => {
    const pending = new Set<() => void>();
    instance.cancelPendingWrites = () => {
      for (const cancel of pending) cancel();
    };
    const touch = () => {
      instance.touched = true;
      if (current === instance && !instance.disposed) visitorActed = true;
    };
    const scope = { instance, pending, touch };
    const visitorFiles: NodeRuntime["files"] = {
      ...runtime.files,
      // ツリーからの新規作成は失敗時にエディタへ開かないため、失敗を保持しない
      write: trackWrite(scope, runtime.files.write, (path) => [path]),
      createDirectory: trackWrite(scope, runtime.files.createDirectory, (path) => [path]),
      rename: trackWrite(scope, runtime.files.rename, (from, to) => [from, to], {
        onSuccess: (from) => recordSaver.clearFailedWrite(from),
      }),
      remove: trackWrite(scope, runtime.files.remove, (path) => [path], {
        onSuccess: (path) => recordSaver.clearFailedWrite(path),
      }),
    };
    const editorFiles: NodeRuntime["files"] = {
      ...visitorFiles,
      // エディタからの書き込みは失敗時に未反映の入力が画面に残るため、パス単位で失敗を保持する
      write: trackWrite(scope, runtime.files.write, (path) => [path], {
        failedPathOf: (path) => path,
      }),
    };
    return {
      runtime: { ...runtime, files: visitorFiles },
      editorFiles,
    };
  };

  /** DB の中継が待ち受けるのを待ち、前に起動した起動のコマンドを止め、ポートが空くのを待ってから、起動のコマンドを起動する。 */
  const startCommands = async (instance: Instance, runtime: NodeRuntime) => {
    await bridge.ready();
    const previous = instance.commands.splice(0);
    for (const handle of previous) instance.log.stop(handle);
    await withTimeout(Promise.all(previous.map((handle) => handle.exit)), STOP_TIMEOUT_MS).catch(
      () => undefined,
    );
    if (current !== instance) return;
    for (const { command, args, name } of project.start) {
      const handle = await runtime.processes.start(command, args, { name });
      instance.log.attach(handle, [command, ...args].join(" "));
      instance.commands.push(handle);
    }
  };

  /** 起動のコマンドの実行を列に足す。前の実行の失敗は、次の実行を止めない。 */
  const queueCommands = (instance: Instance, runtime: NodeRuntime) => {
    if (current === instance) startup.set({ kind: "started" });
    const run = instance.commandQueue.then(() => {
      commandFailed.set(false);
      return startCommands(instance, runtime);
    });
    instance.commandQueue = run.catch((error: unknown) => {
      console.error("起動のコマンドを実行できない", error);
      if (current === instance) commandFailed.set(true);
    });
    return run;
  };

  /** シェル、npm install の順に起動し、出力をログの端末に足す。 */
  const startInstall = async (instance: Instance, runtime: NodeRuntime) => {
    instance.log.attachShell(await runtime.processes.startShell(), () =>
      instance.disposed
        ? Promise.reject(new Error("破棄した実行環境"))
        : runtime.processes.startShell(),
    );
    const install = await runtime.processes.start("npm", ["install"], { name: "npm install" });
    instance.log.attach(install, "npm install");
    return install.exit;
  };

  let current: Instance;
  let sqlChangedWhileRelaunching = false;
  // このページを開いてから訪問者が操作したか。起動し直しでは戻さず、初期の状態に戻したときだけ戻す
  let visitorActed = false;

  const launch = (
    files: Readonly<Record<string, string>>,
    { autoStart, touched }: { autoStart: boolean; touched: boolean },
  ) => {
    let installed: (code: number | undefined) => void = () => undefined;
    const instance: Instance = {
      install: new Promise((resolve) => (installed = resolve)),
      commands: [],
      log: createLogTerminal(() => {
        instance.touched = true;
        visitorActed = true;
      }),
      commandQueue: Promise.resolve(),
      touched,
      disposed: false,
      stopSaving: () => undefined,
      requestSave: () => undefined,
      cancelPendingWrites: () => undefined,
    };
    current = instance;
    startup.set({ kind: "installing", autoStart });
    bootFailed.set(false);
    return (async (): Promise<RuntimeResult> => {
      try {
        const runtime = await boot(bootOptions(project, files));
        instance.runtime = runtime;
        bridge.register("node", runtime);
        const watcher = watchForSave(instance, runtime);
        instance.stopSaving = watcher.stop;
        instance.requestSave = watcher.request;
        // 起動し直す間に替えた SQL は、前の実行環境の保存が止まっていて保存できていないので、起動した後に保存する
        if (sqlChangedWhileRelaunching) {
          sqlChangedWhileRelaunching = false;
          instance.touched = true;
          watcher.request();
        }
        void startInstall(instance, runtime)
          .then(async (code) => {
            installed(code);
            if (current === instance) {
              startup.set(code === 0 ? { kind: "waiting-run" } : { kind: "install-failed" });
            }
            if (code === 0 && autoStart) await queueCommands(instance, runtime);
          })
          .catch((error: unknown) => {
            installed(undefined);
            if (current === instance) startup.set({ kind: "install-failed" });
            console.error("プロセスを起動できない", error);
          });
        const { runtime: visitorRuntime, editorFiles } = forVisitor(instance, runtime);
        return {
          kind: "running",
          runtime: visitorRuntime,
          editorFiles,
          log: instance.log.terminal,
        };
      } catch (error) {
        installed(undefined);
        if (current === instance) bootFailed.set(true);
        console.error("実行環境を起動できない", error);
        return {
          kind: "unavailable",
          reason: error instanceof BootError ? error.reason : "failed",
        };
      }
    })();
  };

  /** 保存したファイルがあるとき（再訪）は、起動のコマンドを、訪問者が実行のボタンを押してから実行する (apps/playground/adr/node-runtime-boot.md)。 */
  const runtimeStore = createStore(
    launch(bootFiles, { autoStart: record === undefined, touched: record !== undefined }),
  );

  /** 今の実行環境を破棄し、prepare が返すファイルで起動し直す。起動し直している間は busy にする。 */
  const relaunch = async (
    prepare: (
      old: Instance,
    ) => Promise<{ files: Readonly<Record<string, string>>; touched: boolean }>,
    autoStart: boolean,
    before: (old: Instance) => Promise<void> = async () => undefined,
  ) => {
    if (busy.getSnapshot()) return;
    busy.set(true);
    try {
      // 起動の途中で破棄すると、後から起動した実行環境が残るので、起動を待ってから破棄する
      await runtimeStore.getSnapshot();
      const old = current;
      old.stopSaving();
      await before(old);
      commandFailed.set(false);
      const { files, touched } = await prepare(old);
      bootFiles = files;
      old.disposed = true;
      old.cancelPendingWrites();
      recordSaver.clearFailedWrites();
      await old.runtime?.dispose().catch((error: unknown) => {
        console.error("実行環境を破棄できない", error);
      });
      const next = launch(bootFiles, { autoStart, touched });
      runtimeStore.set(next);
      await next;
    } finally {
      busy.set(false);
    }
  };

  // 起動し直す直前の変更も残すため、読んだファイルを保存してから起動し直す
  const readWorkdir = async (old: Instance) => {
    if (!old.runtime) {
      rewriteIfUnsaved();
      return { files: bootFiles, touched: old.touched };
    }
    // 続けて読めなかったときも、案内を出し直す
    restartReadFailed.set(false);
    const readAt = recordSaver.changeCount();
    try {
      const entries = await withTimeout(old.runtime.files.readAll(RESTART_READ), READ_TIMEOUT_MS);
      const files = filesForRestart(entries);
      lastRead = files;
      if (old.touched) persist({ kind: "read", entries }, readAt);
      return { files, touched: old.touched };
    } catch (error) {
      console.error("起動し直す前に作業ディレクトリを読めない", error);
      restartReadFailed.set(true);
      rewriteIfUnsaved();
      return { files: lastRead ?? bootFiles, touched: old.touched };
    }
  };

  const clearSaved = async (old: Instance) => {
    try {
      await database?.clear();
      await recordSaver.clear();
    } catch (error) {
      // 消せなかったときは、前の実行環境で保存を続ける。待っていた保存は捨てたので、今の中身を書き直す
      // 読み込みを待たずに失敗を返す。待つと、読み込みが終わるまで busy が戻らない
      if (old.runtime) {
        const watcher = watchForSave(old, old.runtime, { saveNow: old.touched });
        old.stopSaving = watcher.stop;
        old.requestSave = watcher.request;
      }
      throw error;
    }
  };

  const toInitialState = async () => {
    lastRead = undefined;
    versionChanged.set(false);
    restartReadFailed.set(false);
    sqlQuery.set(SQL_PANE_QUERY);
    sqlResets.set(sqlResets.getSnapshot() + 1);
    // 戻す前に替えた SQL は、最初の SQL で上書きしたので保存しない
    sqlChangedWhileRelaunching = false;
    visitorActed = false;
    return { files: project.files, touched: false };
  };

  return {
    project,
    runtime: runtimeStore,
    ...(database && { database }),
    canSave,
    saveFailed: recordSaver.saveFailed,
    overLimit: recordSaver.overLimit,
    savePending: recordSaver.savePending,
    restartReadFailed,
    bootFailed,
    ...(sample && { sample }),
    projectName: projectName({
      ...(embedId !== undefined && { embedId }),
      ...(sample && { sample }),
    }),
    hasSaved: recordSaver.hasSaved,
    versionChanged,
    reloadNotice,
    busy,
    startup,
    commandFailed,
    sqlQuery,
    sqlResets,
    setSqlQuery: (sql) => {
      if (sql === sqlQuery.getSnapshot()) return;
      sqlQuery.set(sql);
      current.touched = true;
      visitorActed = true;
      recordSaver.noteChange();
      if (busy.getSnapshot()) sqlChangedWhileRelaunching = true;
      current.requestSave();
    },
    run: async () => {
      reloadNotice.set(undefined);
      installWarning.dismiss();
      // 起動の途中に押したときは、起動を待ってから実行する
      await runtimeStore.getSnapshot();
      const instance = current;
      const runtime = instance.runtime;
      if (!runtime || busy.getSnapshot()) return;
      instance.touched = true;
      visitorActed = true;
      // constraint: 自動の npm install が失敗したときは、起動のコマンドを実行しない (apps/playground/adr/node-runtime-boot.md)
      if ((await instance.install) !== 0) return;
      await queueCommands(instance, runtime);
    },
    restart: () => {
      reloadNotice.set(undefined);
      installWarning.dismiss();
      return relaunch(readWorkdir, false);
    },
    reset: () => relaunch(toInitialState, true, clearSaved),
    installWarning: { shown: installWarning.shown, read: installWarning.read },
  };
}

export type NodeSessionLoad = { kind: "opened"; session: NodeSession } | LoadFailed;

/**
 * ページの URL のクエリから、プロジェクトと保存したファイルを並べて読み、NodeSession を返す。埋め込みの ID ごとに 1 つの NodeSession を作る。
 * React の use に渡すので、同じ埋め込みの ID には、同じ Promise を返す。
 */
export function createNodeSessionOpener(
  loadProject: (search: string) => Promise<ProjectLoad<"node">>,
  openWorkspace: (scope: string | undefined) => Workspace<NodeRecord> = (scope) =>
    createWorkspace("node", scope),
  create: (options: NodeSessionOptions) => NodeSession = createNodeSession,
  detectReload: (workspaceKey: string) => boolean = watchReloadMark,
) {
  const opened = new WeakMap<Promise<ProjectLoad<"node">>, Promise<NodeSessionLoad>>();
  const reloadedByKey = new Map<string, boolean>();
  // 形に合わない埋め込みの ID と知らない `sample` では、プロジェクトを開けないので、IndexedDB も読まない
  const readSaved = (search: string) => {
    const target = storageScopeOf(search);
    if (target === undefined) return undefined;
    const storage = openWorkspace(target.scope);
    // constraint: 印は保存のキーごとに 1 度だけ読む。2 度目は、このページが置いた印を読んでしまう
    const key = workspaceKey("node", target.scope);
    const reloaded = reloadedByKey.get(key) ?? detectReload(key);
    reloadedByKey.set(key, reloaded);
    return { storage, saved: storage.load(), reloaded };
  };
  const open = async (
    load: Promise<ProjectLoad<"node">>,
    early: ReturnType<typeof readSaved>,
  ): Promise<NodeSessionLoad> => {
    const result = await load;
    // 形に合わない埋め込みの ID では、project/ もプロジェクトを開けずに failed を返す
    if (result.kind === "failed") return result;
    if (!early) return { kind: "failed", embedId: result.embedId ?? "", reason: "not-found" };
    return {
      kind: "opened",
      session: create({
        project: result.project,
        saved: await early.saved,
        storage: early.storage,
        embedId: result.embedId,
        ...(result.sample && { sample: result.sample }),
        reloaded: early.reloaded,
      }),
    };
  };
  return (search: string): Promise<NodeSessionLoad> => {
    const load = loadProject(search);
    const session = opened.get(load) ?? open(load, readSaved(search));
    opened.set(load, session);
    return session;
  };
}
