import type {
  BootFailureReason,
  BootNotice,
  BootOptions,
  BootStage,
  NodeRuntime,
  ProcessHandle,
} from "@fukuemon/node-runtime";
import type { RuntimeBridge } from "@fukuemon/runtime-bridge";

import type { ProjectLoad } from "../../infrastructure/project/project";
import type { LogTerminal, createLogTerminal } from "./log-terminal.adapter";
import type { RecordSaver } from "./record-saver.adapter";
import type { WritableStore } from "../../shared/store/store";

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
 * waiting-run は npm install が成功するか省かれて実行を待つ間、started は起動のコマンドを実行した後である（apps/playground/adr/node-runtime-boot.md）。
 * autoStart は、npm install の後に起動のコマンドを自動で実行するか（初めての訪問と、初期の状態に戻した後）を示す。
 * stage と staged は、起動の段階を知らせる実行環境でだけ持つ。stage は起動を待つ間の段階で、staged は段階を知らせたことを示す。
 */
export type Startup =
  | { kind: "installing"; autoStart: boolean; stage?: BootStage }
  | { kind: "install-failed" }
  | { kind: "waiting-run" }
  | { kind: "started"; staged?: true };

/** 読み込み直しの知らせの本文の出し分け。restored は保存したファイルが残っていたとき、missing は残っていなかったか、保存の領域を読めなかったときである。 */
export type ReloadNotice = "restored" | "missing";

/** 起動した 1 つの実行環境と、その上で起動したもの。 */
export type Instance = {
  runtime?: NodeRuntime;
  /** シェルと npm install を起動し、npm install が終わると、その終了コードで解決する。npm install を省いたときは 0 で、起動できなかったときは undefined である。 */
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
  /** 実行環境が、起動の段階を知らせたか。 */
  staged: boolean;
  stopSaving: () => void;
  /** 変更の通知を受けたときと同じく、待ってから作業ディレクトリを読んで保存する。 */
  requestSave: () => void;
  /** 破棄するときに、この実行環境で実行中のファイル操作の保存待ちを外す。 */
  cancelPendingWrites: () => void;
};

/**
 * 1 つの NodeSession の、起動、保存、起動し直しの処理が共有する状態。
 * 実行環境を起動し直しても同じものを使い、current だけが新しい実行環境に替わる。
 */
export type SessionState = {
  project: NodeProject;
  bridge: RuntimeBridge;
  boot: (options: BootOptions) => Promise<NodeRuntime>;
  /** true のときだけ、boot に起動の段階と知らせの受け口を渡す。 */
  reportsBoot?: boolean;
  recordSaver: RecordSaver;
  startup: WritableStore<Startup>;
  commandFailed: WritableStore<boolean>;
  bootFailed: WritableStore<boolean>;
  /** 今の実行環境が起動で出した知らせ。 */
  bootNotice: WritableStore<BootNotice | undefined>;
  restartReadFailed: WritableStore<boolean>;
  versionChanged: WritableStore<boolean>;
  busy: WritableStore<boolean>;
  sqlQuery: WritableStore<string>;
  sqlResets: WritableStore<number>;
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
};
