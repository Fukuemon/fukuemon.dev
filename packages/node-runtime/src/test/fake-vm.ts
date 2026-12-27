import { fetchOver } from "unkernel";

import type { Vm, VmPipes, VmPty } from "../unkernel/vm";
import type { Locks } from "../unkernel/disk";

/** 128 に SIGINT の番号 2 を足した終了コード */
const INTERRUPTED_EXIT_CODE = 130;
const EXIT_DELAY_MS = 10;

const encoder = new TextEncoder();

export const bytes = (text: string) => encoder.encode(text);

type ExecResult = { stdout?: string; stderr?: string; exitCode?: number };

/** 端末を付けないプロセス。テストが、標準出力と標準エラーを流し、標準入力を読む。 */
export function createFakePipes() {
  let stdout!: ReadableStreamDefaultController<Uint8Array>;
  let stderr!: ReadableStreamDefaultController<Uint8Array>;
  let end: (value: { code: number }) => void = () => undefined;
  const input: (Uint8Array | string)[] = [];
  let onInput: (chunk: Uint8Array | string) => void = () => undefined;
  const pipes: VmPipes = {
    stdin: new WritableStream<Uint8Array | string>({
      write: (chunk) => {
        input.push(chunk);
        onInput(chunk);
      },
    }),
    stdout: new ReadableStream<Uint8Array>({ start: (controller) => void (stdout = controller) }),
    stderr: new ReadableStream<Uint8Array>({ start: (controller) => void (stderr = controller) }),
    kill: () => finish(INTERRUPTED_EXIT_CODE),
    ended: new Promise((resolve) => (end = resolve)),
  };
  let finished = false;
  const finish = (code: number) => {
    if (finished) return;
    finished = true;
    stdout.close();
    stderr.close();
    end({ code });
  };
  return {
    pipes,
    input,
    onInput: (listener: (chunk: Uint8Array | string) => void) => void (onInput = listener),
    out: (chunk: Uint8Array | string) =>
      stdout.enqueue(typeof chunk === "string" ? bytes(chunk) : chunk),
    error: (chunk: string) => stderr.enqueue(bytes(chunk)),
    finish,
  };
}

const createFakePty = (): VmPty => ({
  output: new ReadableStream<Uint8Array>(),
  write: async () => undefined,
  resize: () => undefined,
  kill: () => undefined,
  ended: new Promise(() => undefined),
});

/**
 * メモリの上の仮想マシン。呼んだ操作を calls に順に残す。
 * reply で、exec の結果をテストが決める。決めないコマンドは、終了コード 0 で成功する。
 */
export function createFakeVm(
  options: {
    reply?: (
      file: string,
      args: readonly string[],
    ) => ExecResult | undefined | Promise<ExecResult | undefined>;
    calls?: string[];
  } = {},
) {
  const calls = options.calls ?? [];
  const execs: {
    file: string;
    args: readonly string[];
    input: string | undefined;
    user: string | undefined;
  }[] = [];
  const spawned: {
    file: string;
    args: readonly string[];
    env?: Record<string, string>;
    size?: { cols: number; rows: number };
  }[] = [];
  const pipes: ReturnType<typeof createFakePipes>[] = [];
  let exit: () => void = () => undefined;
  const exited = new Promise<void>((resolve) => (exit = resolve));
  const vm: Vm = {
    exec: async (file, args, execOptions) => {
      execs.push({ file, args, input: execOptions?.input, user: execOptions?.user });
      const reply = await options.reply?.(file, args);
      return {
        stdout: bytes(reply?.stdout ?? ""),
        stderr: bytes(reply?.stderr ?? ""),
        exitCode: reply?.exitCode ?? 0,
      };
    },
    pty: async (file, args, { env, cols, rows }) => {
      spawned.push({ file, args, ...(env && { env }), size: { cols, rows } });
      return createFakePty();
    },
    pipes: async (file, args, { env }) => {
      spawned.push({ file, args, ...(env && { env }) });
      const created = createFakePipes();
      pipes.push(created);
      return created.pipes;
    },
    connect: async () => ({
      readable: new ReadableStream<Uint8Array>(),
      writable: new WritableStream<Uint8Array>(),
      close: async () => undefined,
    }),
    fetchOver: (connect, url, init) => fetchOver(connect, url, init),
    sync: async () => void calls.push("sync"),
    stop: async () => {
      calls.push("stop");
      // constraint: exited は stop の後に解決するので、teardown が待つ順を見られる
      setTimeout(() => {
        calls.push("exited");
        exit();
      }, EXIT_DELAY_MS);
    },
    exited,
  };
  return { vm, calls, execs, spawned, pipes };
}

/** ページの表示の状態を知らせる先の偽物。 */
export function createFakePage() {
  const target = new EventTarget();
  const visibility: { visibilityState: DocumentVisibilityState } = { visibilityState: "visible" };
  const document = Object.assign(new EventTarget(), visibility);
  return { target, document };
}

/** 名前ごとに 1 つだけ取れる Web Locks。held にある名前は、取れないロックになる。 */
export function createFakeLocks(calls: string[] = []) {
  const held = new Set<string>();
  const locks: Locks = {
    request: async (name, _, callback) => {
      if (held.has(name)) return callback(null);
      held.add(name);
      await callback({});
      held.delete(name);
      calls.push("released");
      return undefined;
    },
  };
  return { held, locks };
}
