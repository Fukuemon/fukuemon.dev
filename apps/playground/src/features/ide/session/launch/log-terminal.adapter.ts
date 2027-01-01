import {
  type OutputLog,
  type ProcessHandle,
  type TerminalSize,
  type WritableOutputLog,
  createOutputLog,
} from "@fukuemon/node-runtime";

import { createStore } from "../../../../shared/store/store";
import type { Store } from "@fukuemon/node-runtime";

import { commandFailedLine } from "../messages.logic";
import { type FetchFailure, createFetchFailureReader } from "./fetch-failure.logic";
import { type LogEntry, type LogLine, appendLog, dropStream, emptyLog } from "./log-lines.logic";

/** 起動のコマンドと npm install の出力の行。入力を受けない。 */
export type CommandLog = Store<readonly LogLine[]>;

/** シェルの端末。シェルの出力を持ち、入力をシェルに送る。 */
export type ShellTerminal = {
  output: OutputLog;
  write: (data: string) => void;
  resize: (size: TerminalSize) => void;
};

const ESC = "\u001B";

/**
 * 端末が、出力の中の問い合わせに自分で返した応答。訪問者の入力ではない。
 * カーソルの位置（R）、端末の種類（c、>c）、状態（n）、窓の大きさ（t）、モードの報告（$y）の CSI と、色などを返す OSC（BEL か `ESC \` で終わる）と DCS（`ESC \` で終わる）を拾う。
 * いくつかの応答が 1 つにつながっていても拾う。Shift+F3 の `ESC[1;2R` も応答として扱う。
 */
export const isTerminalReply = (data: string) => TERMINAL_REPLIES.test(data);

const CSI_REPLY = `${ESC}\\[[?>]?[\\d;]*(?:[Rcnt]|\\$y)`;
const OSC_REPLY = `${ESC}\\][^\\u0007${ESC}]*(?:\\u0007|${ESC}\\\\)`;
const DCS_REPLY = `${ESC}P[^${ESC}]*${ESC}\\\\`;
const TERMINAL_REPLIES = new RegExp(`^(?:${CSI_REPLY}|${OSC_REPLY}|${DCS_REPLY})+$`, "u");

/** 起動のコマンドの終了を、失敗と扱うかを決める情報と、失敗の知らせ先。 */
export type StartCommand = {
  /** この回の実行で、プレビューに画面が出たか。 */
  hasShownScreen: () => boolean;
  onFailure: () => void;
};

type LogState = {
  output: WritableOutputLog;
  running: Set<ProcessHandle>;
  stopping: WeakSet<ProcessHandle>;
  /** 起動のコマンドの出力の購読を解除する関数。 */
  unfollow: WeakMap<ProcessHandle, () => void>;
  size?: TerminalSize;
  onShellFetchFailure: (failure: FetchFailure) => void;
};

// constraint: シェルのプロンプトの後のように行の途中なら、改行してから足す。足さないと、プロンプトと同じ行に付く
const startLine = (output: WritableOutputLog) => {
  const text = output.read();
  if (text !== "" && !text.endsWith("\n")) output.append("\r\n");
};

/** プロセスを、動いている一覧に入れて大きさを渡す。終了したら一覧から外し、onExit に終了コードを渡す。 */
function track(state: LogState, handle: ProcessHandle, onExit: (code: number) => void) {
  state.running.add(handle);
  if (state.size) handle.resize(state.size);
  void handle.exit.then((code) => {
    state.running.delete(handle);
    onExit(code);
  });
}

/** プロセスの今までの出力を append に渡し、以後の出力を終了まで渡していく。返す関数は、終了の前に渡すのをやめる。 */
function follow(handle: ProcessHandle, append: (chunk: string) => void) {
  const before = handle.output.read();
  if (before !== "") append(before);
  const unsubscribe = handle.output.subscribe(append);
  void handle.exit.then(unsubscribe);
  return unsubscribe;
}

/** シェルを起動し直す間にためる入力の上限。超えた分は捨てる。 */
const MAX_PENDING_INPUT = 4096;

/** 入力を送るシェルの状態。received は今のシェルが入力を受けたか、pending は起動し直す間にためた入力である。 */
type ShellState = {
  shell?: ProcessHandle;
  received: boolean;
  pending?: string | undefined;
};

/** 訪問者の入力か端末の応答を、シェルに送る。起動し直す間と、queueBeforeShell を指定したときの最初のシェルが付くまでの入力はためる。 */
function writeShell(
  shell: ShellState,
  data: string,
  onInput: () => void,
  dropInput?: () => boolean,
) {
  if (isTerminalReply(data)) {
    shell.shell?.write(data);
    return;
  }
  if (dropInput?.()) return;
  onInput();
  if (shell.pending !== undefined) {
    shell.pending = (shell.pending + data).slice(0, MAX_PENDING_INPUT);
    return;
  }
  if (!shell.shell) return;
  shell.received = true;
  shell.shell.write(data);
}

/**
 * シェルの出力を端末につなぎ、入力の送り先にする。シェルが付く前にためた入力があれば、1 回だけ送る。
 * シェルが終了したら、restart で起動し直したシェルに替え、ためた入力を送る。
 * 起動してから入力を受けずに終了したシェルと、restart が失敗したとき（実行環境を破棄した後）は、起動し直さない。起動し直してすぐ終了する繰り返しを止めるためである。
 */
function attachShell(
  state: LogState,
  shell: ShellState,
  handle: ProcessHandle,
  restart?: () => Promise<ProcessHandle>,
) {
  shell.shell = handle;
  shell.received = false;
  const queued = shell.pending;
  shell.pending = undefined;
  startLine(state.output);
  const readFailure = createFetchFailureReader();
  follow(handle, (chunk) => {
    state.output.append(chunk);
    const failure = readFailure(chunk);
    if (failure) state.onShellFetchFailure(failure);
  });
  if (queued !== undefined && queued !== "") {
    shell.received = true;
    handle.write(queued);
  }
  track(state, handle, () => {
    if (shell.shell !== handle || !restart || !shell.received) return;
    shell.pending = "";
    void restart()
      .then((next) => {
        attachShell(state, shell, next, restart);
      })
      .catch(() => {
        shell.pending = undefined;
      });
  });
}

/** ログと、行を足す関数を作る。 */
function createCommandLog(now: () => number) {
  const lines = createStore(emptyLog);
  const log: CommandLog = {
    subscribe: lines.subscribe,
    getSnapshot: () => lines.getSnapshot().lines,
  };
  const add = (entry: LogEntry) => lines.set(appendLog(lines.getSnapshot(), entry, now()));
  const drop = (source: number) => lines.set(dropStream(lines.getSnapshot(), source));
  return { log, add, drop };
}

/**
 * ログとシェルの端末を作る。attach したコマンドの出力はログに、attachShell したシェルの出力は端末に足す。
 * 出力は実行環境ごとに持つので、「実行」の押し直しでは残り、実行環境を起動し直すと消える。
 * queueBeforeShell が真のときは、最初のシェルが付くまでの入力もためて、付いた後に 1 回だけ送る。
 * dropInput が真を返す間は、訪問者の入力をためず、onInput も呼ばずに捨てる。
 */
export function createLogTerminal(
  onInput: () => void = () => undefined,
  {
    queueBeforeShell = false,
    dropInput,
    onShellFetchFailure = () => undefined,
    now = Date.now,
  }: {
    queueBeforeShell?: boolean;
    dropInput?: () => boolean;
    onShellFetchFailure?: (failure: FetchFailure) => void;
    now?: () => number;
  } = {},
) {
  const state: LogState = {
    output: createOutputLog(),
    running: new Set(),
    stopping: new WeakSet(),
    unfollow: new WeakMap(),
    onShellFetchFailure,
  };
  /** ログに足すコマンドに、順に振る番号。 */
  let sources = 0;
  const { log, add: addLog, drop: dropLog } = createCommandLog(now);
  const shell: ShellState = {
    received: false,
    ...(queueBeforeShell && { pending: "" }),
  };
  const terminal: ShellTerminal = {
    output: { read: state.output.read, subscribe: state.output.subscribe },
    write: (data) => writeShell(shell, data, onInput, dropInput),
    resize: (size) => {
      state.size = size;
      for (const handle of state.running) handle.resize(size);
    },
  };
  return {
    log,
    terminal,
    /**
     * 自動で実行したコマンド。前にコマンドの行を、失敗で終わったときに失敗の行を足す。
     * 0 でない終了コードはいつも失敗である。起動のコマンドは start を渡し、終了コードが 0 でも、待ち受けていないか、画面が出ていなければ失敗にする。
     */
    attach: (handle: ProcessHandle, command: string, start?: StartCommand) => {
      const source = sources++;
      addLog({ kind: "command", text: command, source });
      const unsubscribe = follow(handle, (text) => addLog({ kind: "output", text, source }));
      state.unfollow.set(handle, () => {
        unsubscribe();
        dropLog(source);
      });
      track(state, handle, (code) => {
        const failed =
          code !== 0 || (start !== undefined && (!handle.hasListened() || !start.hasShownScreen()));
        if (failed && !state.stopping.has(handle)) {
          addLog({ kind: "error", text: commandFailedLine(command, code), source });
          start?.onFailure();
        }
        dropLog(source);
      });
    },
    /** 入力を送るシェル。restart は、シェルが終了したときに起動し直す関数である。 */
    attachShell: (handle: ProcessHandle, restart?: () => Promise<ProcessHandle>) =>
      attachShell(state, shell, handle, restart),
    /** 起動に失敗したときなど、シェルが付く前にためた入力を捨てる。 */
    clearPending: () => {
      shell.pending = undefined;
    },
    /** 「実行」の押し直しで止める。止めたことによる終了は、失敗の行にしない。 */
    stop: (handle: ProcessHandle) => {
      state.stopping.add(handle);
      handle.kill();
    },
    /** 止めたコマンドが終了していなくても、以後の出力をログに足さない。 */
    detach: (handle: ProcessHandle) => state.unfollow.get(handle)?.(),
  };
}
