import {
  type OutputLog,
  type ProcessHandle,
  type TerminalSize,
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

type LogState = {
  output: ReturnType<typeof createOutputLog>;
  running: Set<ProcessHandle>;
  stopping: WeakSet<ProcessHandle>;
  size?: TerminalSize;
};

/**
 * プロセスの出力を、今までの分から足していく。command を渡したときは、その前にコマンドの行を薄い色で足す。
 * 0 でない終了コードで終わったときは、赤い行を足す。stop で止めたプロセスには足さない。
 */
function follow(state: LogState, handle: ProcessHandle, command?: string) {
  const { output } = state;
  if (command !== undefined) output.append(dim(`$ ${command}`));
  const before = handle.output.read();
  if (before !== "") output.append(before);
  const unsubscribe = handle.output.subscribe(output.append);
  state.running.add(handle);
  if (state.size) handle.resize(state.size);
  void handle.exit.then((code) => {
    unsubscribe();
    state.running.delete(handle);
    if (code === 0 || command === undefined || state.stopping.has(handle)) return;
    output.append(red(commandFailedLine(command, code)));
  });
}

/**
 * ログの端末を作る。プロセスは別々に起動したまま、attach した順に出力を足す。
 * 出力は実行環境ごとに持つので、「実行」の押し直しでは残り、実行環境を起動し直すと消える。
 */
export function createLogTerminal() {
  const state: LogState = {
    output: createOutputLog(),
    running: new Set(),
    stopping: new WeakSet(),
  };
  let shell: ProcessHandle | undefined;
  const terminal: LogTerminal = {
    output: { read: state.output.read, subscribe: state.output.subscribe },
    write: (data) => shell?.write(data),
    resize: (size) => {
      state.size = size;
      for (const handle of state.running) handle.resize(size);
    },
  };
  return {
    terminal,
    attach: (handle: ProcessHandle, command: string) => follow(state, handle, command),
    /** 入力を送るシェル。シェルの出力も、ほかのプロセスと同じく足す。 */
    attachShell: (handle: ProcessHandle) => {
      shell = handle;
      follow(state, handle);
    },
    /** 「実行」の押し直しで止める。止めたことによる終了は、失敗の行にしない。 */
    stop: (handle: ProcessHandle) => {
      state.stopping.add(handle);
      handle.kill();
    },
  };
}
