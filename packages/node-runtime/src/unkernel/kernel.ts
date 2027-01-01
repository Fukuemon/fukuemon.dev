/** unkernel のカーネルを起動し、unkernel の型を Vm に合わせる。unkernel を import するのは、このファイルと index.ts である。 */
import {
  createKernel,
  type CreateKernelOptions,
  fetchOver,
  type Pty,
  resetDataDisk,
  type Subprocess,
} from "unkernel";

import type { LaunchOptions } from "./backend";
import type { DiskId } from "./disk";
import type { Vm, VmDataDisk, VmProcessOptions } from "./vm";

/** シグナルで終わったプロセスに付ける終了コード */
const SIGNALED_EXIT_CODE = 128;
/** `Vm.exec` の引数のうち、options の位置 */
const EXEC_OPTIONS_INDEX = 2;

const DATA_DISK_INDEX = 1;
const HTTP_DISK_CHUNK_SIZE = 4_194_304;

const httpDisk = (url: string) => ({
  kind: "http" as const,
  url,
  readOnly: true,
  cacheTurns: true,
  chunkSize: HTTP_DISK_CHUNK_SIZE,
});

/** 起動したカーネルの、使うメンバー。 */
export type StartedKernel = Pick<Vm, "connect" | "sync" | "stop" | "exited"> & {
  disks: readonly (VmDataDisk & { index: number })[];
  exec: (
    file: string,
    args: readonly string[],
    options: NonNullable<Parameters<Vm["exec"]>[typeof EXEC_OPTIONS_INDEX]> & {
      encoding: "buffer";
    },
  ) => ReturnType<Vm["exec"]>;
  spawn: {
    (
      file: string,
      args: readonly string[],
      options: VmProcessOptions & { pty: false },
    ): Promise<Pick<Subprocess, "stdin" | "stdout" | "stderr" | "kill" | "ended">>;
    (
      file: string,
      args: readonly string[],
      options: VmProcessOptions & { pty: true; cols: number; rows: number },
    ): Promise<Pick<Pty, "output" | "write" | "resize" | "kill" | "ended">>;
  };
};

/**
 * unkernel のカーネルを Worker 上で起動し、このパッケージが使う `Vm` インターフェースに包んで返す。
 *
 * @param imagesBaseUrl - カーネルとディスクイメージを配るベース URL
 * @param options - 起点マニフェストと、付ける OPFS データディスク（無ければ undefined）
 * @param start - カーネルを起動する関数。省くと `unkernel` の `createKernel` を使う
 * @returns 起動した仮想マシンの `Vm` アダプタ
 */
export async function launchKernel(
  imagesBaseUrl: string,
  { manifest, disk }: LaunchOptions,
  start: (options: CreateKernelOptions & { worker: true }) => Promise<StartedKernel> = createKernel,
): Promise<Vm> {
  const url = (path: string) => new URL(path, `${imagesBaseUrl.replace(/\/$/, "")}/`).href;
  const kernel = await start({
    worker: true,
    cpus: 4,
    memoryMiB: 1536,
    // limit: servers が空なので、ゲストから届くのは routes の npm の registry だけである。registry が転送した先の中身は、ゲストに届く
    net: {
      kind: "net",
      backend: {
        kind: "wisp",
        servers: [],
        routes: { "registry.npmjs.org": "https://registry.npmjs.org" },
      },
    },
    kernel: url(manifest.kernel.path),
    distro: httpDisk(url(manifest.os.path)),
    disks: [
      httpDisk(url(manifest.nm.path)),
      ...(disk
        ? [
            {
              kind: "data" as const,
              template: "bundled" as const,
              backend: "opfs" as const,
              ...disk,
            },
          ]
        : []),
    ],
  });
  // constraint: index は disks の指定の順で、データディスクは nm の次である
  const data = disk ? kernel.disks.find(({ index }) => index === DATA_DISK_INDEX) : undefined;
  return {
    dataDisk: data && { persistent: data.persistent, notice: data.notice },
    exec: (file, args, options) => kernel.exec(file, args, { ...options, encoding: "buffer" }),
    pty: async (file, args, options) => {
      const pty = await kernel.spawn(file, args, { ...options, pty: true });
      return {
        output: pty.output,
        write: (data) => pty.write(data),
        resize: (cols, rows) => pty.resize(cols, rows),
        kill: () => pty.kill(),
        ended: pty.ended.then((end) => ({
          code: end.type === "exit" ? end.code : SIGNALED_EXIT_CODE,
        })),
      };
    },
    pipes: async (file, args, options) => {
      const process = await kernel.spawn(file, args, { ...options, pty: false });
      return {
        stdin: process.stdin,
        stdout: process.stdout,
        stderr: process.stderr,
        kill: () => process.kill(),
        ended: process.ended.then((end) => ({
          code: end.type === "exit" ? end.code : SIGNALED_EXIT_CODE,
        })),
      };
    },
    connect: (port, options) => kernel.connect(port, options),
    fetchOver: (connect, url, init) => fetchOver(connect, url, init),
    sync: () => kernel.sync(),
    stop: () => kernel.stop(),
    exited: kernel.exited,
  };
}

/**
 * 指定した OPFS 上のデータディスクを破棄する。
 *
 * @param disk - 破棄するディスクの識別子
 * @returns 破棄の完了を待つ Promise
 */
export const removeKernelDisk = (disk: DiskId) => resetDataDisk({ ...disk, backend: "opfs" });
