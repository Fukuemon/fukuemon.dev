import type {
  BootFailureReason,
  BootOptions,
  BootStage,
  NodeRuntime,
  ProcessHandle,
} from "@fukuemon/node-runtime";
import type { RuntimeBridge } from "@fukuemon/runtime-bridge";

import type { ProjectLoad } from "../../../infrastructure/project/project";
import type { DraftFiles } from "./save/draft-files.adapter";
import type { DraftTable, RecordedDraftEdit } from "./save/draft-table.logic";
import type { CommandLog, ShellTerminal, createLogTerminal } from "./launch/log-terminal.adapter";
import type { FetchFailure } from "./launch/fetch-failure.logic";
import type { RecordSaver } from "./save/record-saver.adapter";
import type { WorkspaceFiles } from "./save/workspace-files.adapter";
import type { WritableStore } from "../../../shared/store/store";

/** セッションの生成に渡すプロジェクト。files は保存したファイルが無いときと初期の状態に戻すときの中身で、version は保存したレコードと比べる版である。 */
export type NodeProject = Extract<ProjectLoad<"node">, { kind: "opened" }>["project"];

/** このブラウザで実行環境を動かせるかの判定の結果。 */
export type SupportResult =
  | { supported: true }
  | { supported: false; reason: Extract<BootFailureReason, "not-isolated" | "unsupported-engine"> };

/** 起動の前に対応だけを確かめる関数。 */
export type SupportCheck = () => Promise<SupportResult>;

/** 起動の前、起動した実行環境、または起動できなかった理由。 */
export type RuntimeResult =
  | { kind: "idle" }
  | {
      kind: "running";
      runtime: NodeRuntime;
      /** エディタからの書き込みに使うファイル操作。失敗して未反映の入力が残る間は保存待ちを保つ。 */
      editorFiles?: NodeRuntime["files"];
      log: CommandLog;
      terminal: ShellTerminal;
    }
  | { kind: "unavailable"; reason: BootFailureReason };

/** ペインが起動の Promise を待たずに読める、今の実行環境とファイル操作の状態。 */
export type WorkspaceState = {
  /** 起動した実行環境。起動の前、起動の途中、起動の失敗のときは undefined である。 */
  runtime?: NodeRuntime;
  /** ファイルのツリーに渡す操作。記事の枠では、起動の前から起動の後まで同じ参照を保つ。 */
  files?: NodeRuntime["files"];
  /** エディタに渡す操作。記事の枠では、起動の前から起動の後まで同じ参照を保つ。 */
  editorFiles?: NodeRuntime["files"];
  log: CommandLog;
  /** シェルの端末。起動の前から入力を受け、起動の後にシェルへ送る。 */
  terminal: ShellTerminal;
  /** 起動できなかったか、このブラウザで動かせない理由。 */
  reason?: BootFailureReason;
};

/**
 * 起動の進み。idle は記事の枠でまだ起動を始めていない間、installing は自動の npm install を待つ間、install-failed は npm install が失敗したか、そのプロセスを起動できなかったとき（fetchFailure はパッケージを取得できなかった失敗の種類、timedOut は待つ上限を超えて止めたことを示す）、
 * waiting-run は npm install が成功するか省かれて実行を待つ間、started は起動のコマンドを実行した後である（apps/playground/adr/node-runtime-boot.md）。
 * installing の booted は実行環境の起動が済んで npm install を待っていることを、skipped は npm install を省いたことを示す。
 * autoStart は、npm install の後に起動のコマンドを自動で実行するか（初めての訪問と、初期の状態に戻した後）を示す。
 * stage と staged は、起動の段階を知らせる実行環境でだけ持つ。stage は起動を待つ間の段階で、staged は段階を知らせたことを示す。
 */
export type Startup =
  | { kind: "idle" }
  | { kind: "installing"; autoStart: boolean; stage?: BootStage; booted?: true }
  | { kind: "install-failed"; fetchFailure?: FetchFailure; timedOut?: true }
  | { kind: "waiting-run"; skipped?: true }
  | { kind: "started"; staged?: true; skipped?: true };

/**
 * 今の実行の、サーバーの起動の失敗。exited は画面が出る前に起動のコマンドが終わったときで、startFailures はそのときの失敗の回数である。
 * not-started は起動のコマンドを 1 つも始められなかったときである。
 */
export type ServerFailure = { kind: "exited"; startFailures: number } | { kind: "not-started" };

/** 読み込み直しの知らせの本文の出し分け。restored は保存したファイルが残っていたとき、missing は残っていなかったか、保存の領域を読めなかったときである。 */
export type ReloadNotice = "restored" | "missing";

/** 起動し直しの知らせ。write-unfinished は書き込みが終わらないまま読めたとき、read-failed は作業ディレクトリを読めなかったときである。 */
export type RestartWarning = "write-unfinished" | "read-failed";

/** 今の実行の前から待ち受けていたポートは before、止めたか終わった起動のコマンドのポートは ended である。 */
export type PreviousPort = "before" | "ended";

/** 起動した 1 つの実行環境と、その上で起動したもの。 */
export type Instance = {
  runtime?: NodeRuntime;
  /** シェルと npm install を起動し、npm install が終わると、その終了コードで解決する。npm install を省いたときは 0 で、起動できなかったときは undefined である。 */
  install: Promise<number | undefined>;
  /** install の Promise を解決する。 */
  resolveInstall: (code: number | undefined) => void;
  commands: ProcessHandle[];
  /** commands のうち、終了したもの。 */
  exited: WeakSet<ProcessHandle>;
  /** プレビューに画面が出たことのあるポート。待ち受けの一覧から消えたら外す。 */
  loadedPorts: Set<number>;
  /** 起動のコマンドの実行の番号。実行するたびに増やす。 */
  run: number;
  /** 今の実行で、起動のコマンドを始めてから、画面を待つ上限が過ぎたか。 */
  overdue: boolean;
  screenTimer: ReturnType<typeof setTimeout> | undefined;
  /** ログ（npm install と起動のコマンドの出力）と、シェルの端末。 */
  log: ReturnType<typeof createLogTerminal>;
  /** 起動のコマンドの実行の列。自動の実行と、実行のボタンを、1 つずつ順に進める。 */
  commandQueue: Promise<void>;
  /** 訪問者が、この実行環境を操作したか。操作する前の変更は保存しない。 */
  touched: boolean;
  /** 起動し直すために、破棄を始めたか。破棄の間に終了したシェルを、起動し直さない。 */
  disposed: boolean;
  /** 「実行環境を再起動」か「初期の状態に戻す」で替えている途中か。途中のシェルの失敗は数えない。 */
  restarting: boolean;
  /** 実行環境が、起動の段階を知らせたか。 */
  staged: boolean;
  /** 依存がそろっていたので、npm install を省いたか。 */
  installSkipped: boolean;
  /** 自動の npm install がパッケージを取得できずに失敗したときの種類。 */
  installFetchFailure?: FetchFailure | undefined;
  /** 自動の npm install を、待つ上限を超えて止めたか。 */
  installTimedOut: boolean;
  stopSaving: () => void;
  /** 変更の通知を受けたときと同じく、待ってから作業ディレクトリを読んで保存する。 */
  requestSave: () => void;
  /** 待たずに作業ディレクトリを読んで保存を頼み、読み終えるまで待つ。 */
  saveNow: () => Promise<void>;
  /** 破棄するときに、この実行環境で実行中のファイル操作の保存待ちを外す。 */
  cancelPendingWrites: () => void;
  /** bridge へ登録したこの実行環境の DB のつなぎを外す。記事の枠で破棄や DB 消去の前に呼ぶ。 */
  unregisterBridge: () => void;
};

/**
 * 1 つの NodeSession の、起動、保存、起動し直しの処理が共有する状態。
 * 実行環境を起動し直しても同じものを使い、current だけが新しい実行環境に替わる。
 */
export type SessionState = {
  project: NodeProject;
  /** 記事の埋め込みの枠か。真のときは起動を遅らせ、ファイルの表で起動の前と途中の編集を受ける。 */
  embedded: boolean;
  bridge: RuntimeBridge;
  boot: (options: BootOptions) => Promise<NodeRuntime>;
  /** true のときだけ、boot に起動の段階の受け口を渡す。 */
  reportsBoot?: boolean;
  recordSaver: RecordSaver;
  startup: WritableStore<Startup>;
  commandFailed: WritableStore<boolean>;
  /** 今の実行の画面と数える画面が、プレビューに出たか。ターミナルから起動したサーバーの画面と、戻した画面も含む。起動のコマンドを実行するたびに false に戻す。 */
  screenShown: WritableStore<boolean>;
  /** 画面を待つ上限が過ぎ、前からあるサーバーの画面に戻すために、段階の表示を外しているか。 */
  uncovered: WritableStore<boolean>;
  /** 起動のコマンドのポートの時間切れで画面を戻すときに出すポート。訪問者がポートを選んでいるときは使わない。 */
  restoredPort: WritableStore<number | undefined>;
  /** 今の実行の起動のコマンドのどれかが、待ち受けたか。 */
  commandListening: WritableStore<boolean>;
  /** 今の実行の起動のコマンドの画面と数えないポート。待ち受けの一覧から消えたら外す。 */
  previousPorts: WritableStore<ReadonlyMap<number, PreviousPort>>;
  /** 今の実行のサーバーの起動の失敗。起動のコマンドを実行するたびに undefined に戻す。 */
  serverFailure: WritableStore<ServerFailure | undefined>;
  /** 今の実行環境の起動のコマンドが、失敗で終わった回数の合計。始められなかった失敗は含まない。 */
  startFailures: WritableStore<number>;
  bootFailed: WritableStore<boolean>;
  /** 今の実行環境のシェルで、パッケージを取得できずに失敗した回数。知らせを消すと 0 に戻す。 */
  terminalFetchFailures: WritableStore<number>;
  /** 今の実行環境のシェルで、最後に数えた失敗の種類。 */
  terminalFetchFailureKind: WritableStore<FetchFailure | undefined>;
  restartWarning: WritableStore<RestartWarning | undefined>;
  versionChanged: WritableStore<boolean>;
  busy: WritableStore<boolean>;
  sqlQuery: WritableStore<string>;
  sqlResets: WritableStore<number>;
  /** ペインが待たずに読める、今の実行環境とファイル操作の状態。 */
  workspace: WritableStore<WorkspaceState>;
  /** 記事の枠で使う、起動の前と途中のファイルの表。 */
  draft?: DraftFiles;
  /** 記事の枠で使う、参照が変わらないファイル操作。 */
  workspaceFiles?: WorkspaceFiles;
  /** 起動を始めるときに呼ぶ処理。iOS と iPadOS の読み込み直しの印を置くために使う。 */
  onBootStart?: () => void;
  /** 起動途中の差を 1 回書き込むときの上限時間（ms）。テストから差し替える。 */
  writeTimeoutMs?: number;
  /** 起動し直しの読み込み後に操作を重ねる処理。テストから差し替える。 */
  replayEdits?: (table: DraftTable, edits: readonly RecordedDraftEdit[]) => DraftTable;
  /** 今の実行環境。起動し直すと、新しい実行環境に替わる。 */
  current: Instance;
  /** 次に起動するときに渡すファイル。起動し直すたびに替わる。 */
  bootFiles: Readonly<Record<string, string>>;
  /** 最後に読めた作業ディレクトリ。起動し直すときに読めなかったら、このファイルで起動する。保存のために読んだときは、保存しないディレクトリを含まない。 */
  lastRead: Record<string, string> | undefined;
  /** このページを開いてから訪問者が操作したか。起動し直しでは戻さず、初期の状態に戻したときだけ戻す。 */
  visitorActed: boolean;
  /** 起動し直している間に、入力欄の SQL を替えたか。起動した後に保存する。 */
  sqlChangedWhileRelaunching: boolean;
  /** 記事の枠で「初期の状態に戻す」を処理している間は true である。その間の端末入力を捨てるために使う。 */
  resetting: boolean;
};
