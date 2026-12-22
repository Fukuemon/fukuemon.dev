/** src/unkernel/ が使う仮想マシンの操作。unkernel の型を、このパッケージが使う範囲に絞る。テストは、この型の偽物で動かす。 */

type VmExecResult = { stdout: Uint8Array; stderr: Uint8Array; exitCode: number | null };

type VmEnd = { code: number };

/** 端末を付けたプロセス。 */
export type VmPty = {
  output: ReadableStream<Uint8Array>;
  write: (data: string) => Promise<void>;
  resize: (cols: number, rows: number) => void;
  kill: () => void;
  ended: Promise<VmEnd>;
};

/** 端末を付けないプロセス。 */
export type VmPipes = {
  stdin: WritableStream<Uint8Array | string>;
  stdout: ReadableStream<Uint8Array>;
  stderr: ReadableStream<Uint8Array>;
  kill: () => void;
  ended: Promise<VmEnd>;
};

export type VmSocket = {
  readable: ReadableStream<Uint8Array>;
  writable: WritableStream<Uint8Array>;
  close: () => Promise<void>;
};

type VmProcessOptions = { cwd: string; env?: Record<string, string> };

export type Vm = {
  exec: (
    file: string,
    args: readonly string[],
    options?: { input?: string },
  ) => Promise<VmExecResult>;
  pty: (
    file: string,
    args: readonly string[],
    options: VmProcessOptions & { cols: number; rows: number },
  ) => Promise<VmPty>;
  pipes: (file: string, args: readonly string[], options: VmProcessOptions) => Promise<VmPipes>;
  connect: (port: number) => Promise<VmSocket>;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  sync: () => Promise<unknown>;
  stop: () => Promise<unknown>;
  exited: Promise<unknown>;
};

/** 失敗した終了コードのときに投げる exec。 */
export async function execChecked(
  vm: Vm,
  file: string,
  args: readonly string[],
  options?: { input?: string },
): Promise<Uint8Array> {
  const result = await vm.exec(file, args, options);
  if (result.exitCode !== 0) {
    throw new Error(
      `${file} が失敗した（${result.exitCode}）: ${new TextDecoder().decode(result.stderr)}`,
    );
  }
  return result.stdout;
}
