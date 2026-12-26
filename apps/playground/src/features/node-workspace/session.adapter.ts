import {
  type BootNotice,
  type BootOptions,
  type NodeRuntime,
  type Store,
} from "@fukuemon/node-runtime";
import { type RuntimeBridge, createRuntimeBridge } from "@fukuemon/runtime-bridge";
import type { SqlDatabase } from "@fukuemon/sql-runtime";
import { type WorkerSqlDatabase, createBrowserDatabase } from "@fukuemon/sql-runtime/worker";

import type { LoadFailed, ProjectLoad } from "../../infrastructure/project/project";
import { type Sample, nodeHttpSample, storageScopeOf } from "../../domain/samples/samples";
import {
  type Workspace,
  type WorkspaceLoad,
  createWorkspace,
  workspaceKey,
} from "../../infrastructure/persistence/workspace";
import { projectName } from "../../domain/project/labels";
import { materialIdOf } from "../../domain/project/material-id";
import { type InstallWarning, createInstallWarning } from "./install-warning.adapter";
import { SQL_PANE_QUERY } from "./messages.logic";
import { type NodeRecord, readSavedRecord } from "./node-record.logic";
import { createRecordSaver } from "./record-saver.adapter";
import { resetToInitial, restartWithWorkdir } from "./relaunch.adapter";
import { watchReloadMark } from "./reload-mark.adapter";
import { createUnkernelBoot } from "./runtime-backend.adapter";
import { launch, queueCommands } from "./runtime-launch.adapter";
import { createSessionDatabase } from "./session-database.adapter";
import type {
  Instance,
  NodeProject,
  ReloadNotice,
  RuntimeResult,
  SessionState,
  Startup,
} from "./session-state.logic";
import { createStore } from "../../shared/store/store";

/** Node の実行環境のページの、React の外の状態と操作。起動の Promise、保存、実行のボタン、起動し直す操作、初期の状態に戻す操作を持つ。 */
export type NodeSession = {
  project: NodeProject;
  /** 開いたサンプル。記事のプロジェクトでは無い。 */
  sample?: Sample;
  /** ヘッダに出すプロジェクトの名前。 */
  projectName: string;
  /** 実行環境のイメージを引く教材の ID。ライセンスのページの `material` に使う。 */
  materialId: string;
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
  /** 今の実行環境が起動で出した知らせ。省くか undefined のときは、知らせを出さない。 */
  bootNotice?: Store<BootNotice | undefined>;
  /** IndexedDB に保存したファイルがあるか。 */
  hasSaved: Store<boolean>;
  /** 保存したファイルの初期ファイルのバージョンが、プロジェクトのものと違うか。記事から開いていないページ（デフォルトのプロジェクトとサンプル）では、いつも false である。 */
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
  /** npm install の後に、起動のコマンドを実行する。前に実行した起動のコマンドが動いていれば、止めてから実行する。自動の npm install が失敗したときは、実行しない。起動の途中に呼んだときは、起動を待ってから実行する。 */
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
  saved: WorkspaceLoad<unknown>;
  storage: Workspace<NodeRecord>;
  /** 記事の埋め込みの ID。サンプル（記事から開いていないページ）では無い。 */
  embedId?: string | undefined;
  /** 記事から開いていないページのサンプル。ヘッダの名前に使う。 */
  sample?: Sample;
  /** 開く前に、タブが落とされて読み込み直されたか。iOS と iPadOS の外では false である。 */
  reloaded?: boolean;
  /** 実行環境を起動する関数。省くと unkernel で起動する。 */
  boot?: (options: BootOptions) => Promise<NodeRuntime>;
  /** true のときは、起動の段階と知らせを画面に出す。省くと、boot を省いたときだけ true である。 */
  reportsBoot?: boolean;
  createDatabase?: (options: { initialSql?: string; storageName?: string }) => WorkerSqlDatabase;
  bridge?: RuntimeBridge;
  now?: () => number;
  installWarning?: InstallWarning;
};

export function createNodeSession({
  project,
  saved,
  storage,
  embedId,
  sample,
  reloaded = false,
  boot: givenBoot,
  reportsBoot = givenBoot === undefined,
  createDatabase = createBrowserDatabase,
  bridge = createRuntimeBridge(),
  now = Date.now,
  installWarning = createInstallWarning(),
}: NodeSessionOptions): NodeSession {
  const database = createSessionDatabase({ project, embedId, createDatabase, bridge });
  const { record, needsRewrite } = readSavedRecord(saved);
  const canSave = saved.kind !== "unavailable";
  // constraint: 本文は開いたときに読んだレコードで決める。hasSaved は保存のたびに変わるので使わない
  const reloadNotice = createStore<ReloadNotice | undefined>(
    reloaded ? (record !== undefined ? "restored" : "missing") : undefined,
  );
  const sqlQuery = createStore(record?.sql ?? SQL_PANE_QUERY);
  const materialId = materialIdOf(embedId ?? sample?.id ?? nodeHttpSample.id);
  const boot = givenBoot ?? createUnkernelBoot(materialId);
  const recordSaver = createRecordSaver({
    storage,
    record,
    needsRewrite,
    canSave,
    projectVersion: project.version,
    now,
    ...(project.database === true && { sql: sqlQuery.getSnapshot }),
  });
  let current: Instance;
  const state: SessionState = {
    project,
    bridge,
    boot,
    reportsBoot,
    recordSaver,
    startup: createStore<Startup>({ kind: "installing", autoStart: record === undefined }),
    commandFailed: createStore(false),
    bootFailed: createStore(false),
    bootNotice: createStore<BootNotice | undefined>(undefined),
    restartReadFailed: createStore(false),
    versionChanged: createStore(
      record !== undefined && embedId !== undefined && record.version !== project.version,
    ),
    busy: createStore(false),
    sqlQuery,
    sqlResets: createStore(0),
    get current() {
      return current;
    },
    set current(next) {
      current = next;
    },
    bootFiles: record?.files ?? project.files,
    lastRead: undefined,
    visitorActed: false,
    sqlChangedWhileRelaunching: false,
  };
  const { busy } = state;

  /** 保存したファイルがあるとき（再訪）は、起動のコマンドを、訪問者が実行のボタンを押してから実行する (apps/playground/adr/node-runtime-boot.md)。 */
  const runtimeStore = createStore(
    launch(state, state.bootFiles, {
      autoStart: record === undefined,
      touched: record !== undefined,
    }),
  );

  return {
    project,
    runtime: runtimeStore,
    ...(database && { database }),
    canSave,
    saveFailed: recordSaver.saveFailed,
    overLimit: recordSaver.overLimit,
    savePending: recordSaver.savePending,
    restartReadFailed: state.restartReadFailed,
    bootFailed: state.bootFailed,
    bootNotice: state.bootNotice,
    ...(sample && { sample }),
    materialId,
    projectName: projectName({
      ...(embedId !== undefined && { embedId }),
      ...(sample && { sample }),
    }),
    hasSaved: recordSaver.hasSaved,
    versionChanged: state.versionChanged,
    reloadNotice,
    busy,
    startup: state.startup,
    commandFailed: state.commandFailed,
    sqlQuery,
    sqlResets: state.sqlResets,
    setSqlQuery: (sql) => {
      if (sql === sqlQuery.getSnapshot()) return;
      sqlQuery.set(sql);
      current.touched = true;
      state.visitorActed = true;
      recordSaver.noteChange();
      if (busy.getSnapshot()) state.sqlChangedWhileRelaunching = true;
      current.requestSave();
    },
    run: async () => {
      reloadNotice.set(undefined);
      installWarning.dismiss();
      await runtimeStore.getSnapshot();
      const instance = current;
      const runtime = instance.runtime;
      if (!runtime || busy.getSnapshot()) return;
      instance.touched = true;
      state.visitorActed = true;
      // constraint: 自動の npm install が失敗したときは、起動のコマンドを実行しない (apps/playground/adr/node-runtime-boot.md)
      if ((await instance.install) !== 0) return;
      await queueCommands(state, instance, runtime);
    },
    restart: () => {
      reloadNotice.set(undefined);
      installWarning.dismiss();
      return restartWithWorkdir(state, runtimeStore);
    },
    reset: () => resetToInitial(state, runtimeStore, database),
    installWarning: { shown: installWarning.shown, read: installWarning.read },
  };
}

export type NodeSessionLoad = { kind: "opened"; session: NodeSession } | LoadFailed;

/**
 * ページの URL のクエリから、プロジェクトと保存したファイルを並べて読み、NodeSession を返す。埋め込みの ID ごとに 1 つの NodeSession を作る。
 * React の use に渡すので、同じ埋め込みの ID には、同じ Promise を返す。プロジェクトを開けないときは、読み込みの failed をそのまま返す。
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
  // constraint: 形に合わない埋め込みの ID と知らない `sample` ではプロジェクトを開けないので、IndexedDB を読まない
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
