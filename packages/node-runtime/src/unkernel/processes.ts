import type { BackendProcess } from "../backend";
import type { VmPipes, VmPty } from "./vm";

/** ストリームを文字列にして読み切る。複数バイトの文字がチャンクで切れても、次のチャンクとつなぐ。 */
async function drain(stream: ReadableStream<Uint8Array>, onText: (text: string) => void) {
  const decoder = new TextDecoder();
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    const text = done ? decoder.decode() : decoder.decode(value, { stream: true });
    if (text !== "") onText(text);
    if (done) return;
  }
}

/** 出力を最初の購読で読み始め、exit は出力を読み切った後に解決する。 */
function createOutput(stream: ReadableStream<Uint8Array>, ended: Promise<{ code: number }>) {
  const listeners = new Set<(chunk: string) => void>();
  let reading: Promise<void> | undefined;
  const read = () => {
    reading ??= drain(stream, (text) => {
      for (const listener of listeners) listener(text);
    }).catch(() => undefined);
    return reading;
  };
  return {
    output: {
      subscribe: (onChunk: (chunk: string) => void) => {
        listeners.add(onChunk);
        void read();
        return () => listeners.delete(onChunk);
      },
    },
    // constraint: 購読していないプロセスは、終了の後に読み捨てる
    exit: ended.then(async ({ code }) => {
      await read();
      return code;
    }),
  };
}

/**
 * 仮想マシンの疑似端末プロセス（`VmPty`）を `BackendProcess` に変換する。
 *
 * @param pty - unkernel の疑似端末プロセス
 * @returns 出力ストリーム・書き込み・リサイズ・終了待機を備えた `BackendProcess`
 */
export function fromPty(pty: VmPty): BackendProcess {
  return {
    ...createOutput(pty.output, pty.ended),
    write: (data) => void pty.write(data).catch(() => undefined),
    resize: ({ cols, rows }) => pty.resize(cols, rows),
    kill: pty.kill,
  };
}

/**
 * 端末を付けないプロセス。出力は stdout だけで、stderr はページのコンソールに出す。行の形の通信に混ぜないためである。
 *
 * @param pipes - 標準入出力パイプを持つ仮想マシンプロセス
 * @returns `resize` を無視する `BackendProcess`
 */
export function fromPipes(pipes: VmPipes): BackendProcess {
  const writer = pipes.stdin.getWriter();
  void drain(pipes.stderr, (text) => console.warn(text)).catch(() => undefined);
  return {
    ...createOutput(pipes.stdout, pipes.ended),
    write: (data) => void writer.write(data).catch(() => undefined),
    resize: () => undefined,
    kill: pipes.kill,
  };
}
