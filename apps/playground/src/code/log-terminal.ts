import {
  type OutputLog,
  type ProcessHandle,
  type TerminalSize,
  type WritableOutputLog,
  createOutputLog,
} from "@fukuemon/node-runtime";

import { commandFailedLine } from "./messages";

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
 * カーソルの位置（R）、端末の種類（c、>c）、状態（n）、窓の大きさ（t）、モードの報告（$y）を拾う。Shift+F3 の `ESC[1;2R` も応答として扱う。
 */
const isTerminalReply = (data: string) =>
  data.startsWith(ESC) &&
  data
    .split(ESC)
    .slice(1)
    .every((part) => /^\[[?>]?[\d;]*(?:[Rcnt]|\$y)$/u.test(part));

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

/**
 * 入力を送るシェル。onInput は、訪問者が入力したときに呼ぶ。端末の自動の応答では呼ばない。
 * シェルが終了したら、restart で起動し直したシェルに替え、入力を続けられるようにする。起動し直す間の入力はためて、新しいシェルに送る。
 * 起動してから入力を受けずに終了したシェルと、restart が失敗したとき（実行環境を破棄した後）は、起動し直さない。起動し直してすぐ終了する繰り返しを止めるためである。
 */
function createShellInput(state: LogState, onInput: () => void) {
  let shell: ProcessHandle | undefined;
  let received = false;
  let pending: string | undefined;
  // constraint: 起動の直後のプロンプトは npm の出力の間に挟まるので、訪問者が初めて入力したときからシェルの出力を足す
  let shown = false;
  const show = (handle: ProcessHandle) => {
    startLine(state.output);
    follow(state, handle);
  };
  const write = (data: string) => {
    if (isTerminalReply(data)) {
      if (shown) shell?.write(data);
      return;
    }
    onInput();
    if (pending !== undefined) {
      pending = (pending + data).slice(0, MAX_PENDING_INPUT);
      return;
    }
    if (!shell) return;
    if (!shown) {
      shown = true;
      show(shell);
    }
    received = true;
    shell.write(data);
  };
  const attachShell = (handle: ProcessHandle, restart?: () => Promise<ProcessHandle>) => {
    shell = handle;
    received = false;
    if (shown) show(handle);
    track(state, handle, () => {
      if (shell !== handle || !restart || !received) return;
      pending = "";
      restart().then(
        (next) => {
          const queued = pending ?? "";
          pending = undefined;
          attachShell(next, restart);
          if (queued !== "") {
            received = true;
            next.write(queued);
          }
        },
        () => {
          pending = undefined;
        },
      );
    });
  };
  return { write, attachShell };
}

/**
 * ログの端末を作る。プロセスは別々に起動したまま、attach した順に出力を足す。
 * 出力は実行環境ごとに持つので、「実行」の押し直しでは残り、実行環境を起動し直すと消える。
 */
export function createLogTerminal(onInput: () => void = () => undefined) {
  const state: LogState = {
    output: createOutputLog(),
    running: new Set(),
    stopping: new WeakSet(),
  };
  const shell = createShellInput(state, onInput);
  const terminal: LogTerminal = {
    output: { read: state.output.read, subscribe: state.output.subscribe },
    write: shell.write,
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
    attachShell: shell.attachShell,
    /** 「実行」の押し直しで止める。止めたことによる終了は、失敗の行にしない。 */
    stop: (handle: ProcessHandle) => {
      state.stopping.add(handle);
      handle.kill();
    },
  };
}
