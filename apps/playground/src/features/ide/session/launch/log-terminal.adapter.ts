import {
  type OutputLog,
  type ProcessHandle,
  type TerminalSize,
  type WritableOutputLog,
  createOutputLog,
} from "@fukuemon/node-runtime";

import { commandFailedLine } from "../messages.logic";

/** ログの端末。実行環境の全てのプロセスの出力を出た順に 1 つに並べ、入力をシェルに送る。 */
export type LogTerminal = {
  output: OutputLog;
  write: (data: string) => void;
  resize: (size: TerminalSize) => void;
};

const dim = (text: string) => `\u001B[2m${text}\u001B[0m\r\n`;
const red = (text: string) => `\u001B[31m${text}\u001B[0m\r\n`;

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

type LogState = {
  output: WritableOutputLog;
  running: Set<ProcessHandle>;
  stopping: WeakSet<ProcessHandle>;
  size?: TerminalSize;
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

/** プロセスの今までの出力を足し、以後の出力を終了まで足していく。 */
function follow(state: LogState, handle: ProcessHandle) {
  const before = handle.output.read();
  if (before !== "") state.output.append(before);
  const unsubscribe = handle.output.subscribe(state.output.append);
  void handle.exit.then(unsubscribe);
}

/** シェルを起動し直す間にためる入力の上限。超えた分は捨てる。 */
const MAX_PENDING_INPUT = 4096;

/** 入力を送るシェルの状態。received は今のシェルが入力を受けたか、pending は起動し直す間にためた入力である。 */
type ShellState = {
  shell?: ProcessHandle;
  received: boolean;
  pending?: string | undefined;
  // constraint: 起動の直後のプロンプトは npm の出力の間に挟まるので、訪問者が初めて入力したときからシェルの出力を足す
  shown: boolean;
};

function showShell(state: LogState, handle: ProcessHandle) {
  startLine(state.output);
  follow(state, handle);
}

/** 訪問者の入力か端末の応答を、シェルに送る。起動し直す間と、queueBeforeShell を指定したときの最初のシェルが付くまでの入力はためる。 */
function writeShell(
  state: LogState,
  shell: ShellState,
  data: string,
  onInput: () => void,
  dropInput?: () => boolean,
) {
  if (isTerminalReply(data)) {
    if (shell.shown) shell.shell?.write(data);
    return;
  }
  if (dropInput?.()) return;
  onInput();
  if (shell.pending !== undefined) {
    shell.pending = (shell.pending + data).slice(0, MAX_PENDING_INPUT);
    return;
  }
  if (!shell.shell) return;
  if (!shell.shown) {
    shell.shown = true;
    showShell(state, shell.shell);
  }
  shell.received = true;
  shell.shell.write(data);
}

/**
 * シェルを入力の送り先にする。シェルが付く前にためた入力があれば、出力をつないだうえで 1 回だけ送る。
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
  if (queued !== undefined && queued !== "") {
    if (!shell.shown) {
      shell.shown = true;
      showShell(state, handle);
    }
    shell.received = true;
    handle.write(queued);
  } else if (shell.shown) {
    showShell(state, handle);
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

/**
 * ログの端末を作る。プロセスは別々に起動したまま、attach した順に出力を足す。
 * 出力は実行環境ごとに持つので、「実行」の押し直しでは残り、実行環境を起動し直すと消える。
 * queueBeforeShell が真のときは、最初のシェルが付くまでの入力もためて、付いた後に 1 回だけ送る。
 * dropInput が真を返す間は、訪問者の入力をためず、onInput も呼ばずに捨てる。
 */
export function createLogTerminal(
  onInput: () => void = () => undefined,
  {
    queueBeforeShell = false,
    dropInput,
  }: { queueBeforeShell?: boolean; dropInput?: () => boolean } = {},
) {
  const state: LogState = {
    output: createOutputLog(),
    running: new Set(),
    stopping: new WeakSet(),
  };
  const shell: ShellState = {
    received: false,
    shown: false,
    ...(queueBeforeShell && { pending: "" }),
  };
  const terminal: LogTerminal = {
    output: { read: state.output.read, subscribe: state.output.subscribe },
    write: (data) => writeShell(state, shell, data, onInput, dropInput),
    resize: (size) => {
      state.size = size;
      for (const handle of state.running) handle.resize(size);
    },
  };
  return {
    terminal,
    /** 自動で実行したコマンド。前にコマンドの行を薄い色で、0 でない終了コードで終わったときに赤い行を足す。 */
    attach: (handle: ProcessHandle, command: string) => {
      startLine(state.output);
      state.output.append(dim(`$ ${command}`));
      follow(state, handle);
      track(state, handle, (code) => {
        if (code === 0 || state.stopping.has(handle)) return;
        startLine(state.output);
        state.output.append(red(commandFailedLine(command, code)));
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
  };
}
