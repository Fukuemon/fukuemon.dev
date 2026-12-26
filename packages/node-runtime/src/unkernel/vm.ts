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

/** 接続の読み口と書き口。 */
export type VmStream = {
  readable: ReadableStream<Uint8Array>;
  writable: WritableStream<Uint8Array>;
};

/** 閉じられる（`close` を持つ）仮想マシン内への TCP 接続。 */
export type VmSocket = VmStream & { close: () => Promise<void> };

type VmConnectOptions = { signal?: AbortSignal };

/** 仮想マシン内でプロセスを起動するときの作業ディレクトリと環境変数。 */
export type VmProcessOptions = { cwd: string; env?: Record<string, string> };

/** データディスクの状態。persistent が false のときは、書いた内容がタブと一緒に消え、notice がその理由である。 */
export type VmDataDisk = { persistent: boolean; notice?: string | undefined };

/** user を省くと、ゲストの標準の user（uid 1000）で動く。 */
type VmExecOptions = { input?: string; user?: string };

/** `src/unkernel/` が利用する仮想マシンの操作セット。コマンド実行、PTY/パイプ起動、TCP 接続、同期・停止を持つ。 */
export type Vm = {
  /** データディスクを付けずに起動したときは undefined である。 */
  dataDisk?: VmDataDisk | undefined;
  exec: (file: string, args: readonly string[], options?: VmExecOptions) => Promise<VmExecResult>;
  pty: (
    file: string,
    args: readonly string[],
    options: VmProcessOptions & { cols: number; rows: number },
  ) => Promise<VmPty>;
  pipes: (file: string, args: readonly string[], options: VmProcessOptions) => Promise<VmPipes>;
  connect: (port: number, options?: VmConnectOptions) => Promise<VmSocket>;
  /** connect で作った接続の上で、HTTP/1.1 の要求を 1 つ送る。 */
  fetchOver: (
    connect: (port: number, options: VmConnectOptions) => Promise<VmStream>,
    url: string,
    init: RequestInit,
  ) => Promise<Response>;
  sync: () => Promise<unknown>;
  stop: () => Promise<unknown>;
  exited: Promise<unknown>;
};

/**
 * 失敗した終了コードのときに投げる exec。
 *
 * @param vm - コマンドを実行する仮想マシン
 * @param file - 実行するコマンドまたは実行ファイルのパス
 * @param args - コマンドへ渡す引数一覧
 * @param options - 標準入力と実行ユーザー
 * @returns 終了コード 0 のときの標準出力バイト列
 * @throws {Error} 終了コードが 0 以外のとき
 */
export async function execChecked(
  vm: Vm,
  file: string,
  args: readonly string[],
  options?: VmExecOptions,
): Promise<Uint8Array> {
  const result = await vm.exec(file, args, options);
  if (result.exitCode !== 0) {
    throw new Error(
      `${file} が失敗した（${result.exitCode}）: ${new TextDecoder().decode(result.stderr)}`,
    );
  }
  return result.stdout;
}
