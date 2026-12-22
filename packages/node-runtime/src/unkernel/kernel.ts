/** unkernel のカーネルを起動し、unkernel の型を Vm に合わせる。unkernel を import するのは、このファイルと index.ts である。 */
import { createKernel, resetDataDisk } from "unkernel";

import type { LaunchOptions } from "./backend";
import type { DiskId } from "./disk";
import type { Vm } from "./vm";

const DATA_DISK_INDEX = 1;

const httpDisk = (url: string) => ({
  kind: "http" as const,
  url,
  readOnly: true,
  cacheTurns: true,
});

export async function launchKernel(
  imagesBaseUrl: string,
  { manifest, disk }: LaunchOptions,
): Promise<Vm> {
  const url = (path: string) => new URL(path, `${imagesBaseUrl.replace(/\/$/, "")}/`).href;
  const kernel = await createKernel({
    worker: true,
    cpus: 4,
    memoryMiB: 1536,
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
        ended: pty.ended.then((end) => ({ code: end.type === "exit" ? end.code : 128 })),
      };
    },
    pipes: async (file, args, options) => {
      const process = await kernel.spawn(file, args, { ...options, pty: false });
      return {
        stdin: process.stdin,
        stdout: process.stdout,
        stderr: process.stderr,
        kill: () => process.kill(),
        ended: process.ended.then((end) => ({ code: end.type === "exit" ? end.code : 128 })),
      };
    },
    connect: (port) => kernel.connect(port),
    fetch: (input, init) => kernel.fetch(input, init),
    sync: () => kernel.sync(),
    stop: () => kernel.stop(),
    exited: kernel.exited,
  };
}

export const removeKernelDisk = (disk: DiskId) => resetDataDisk({ ...disk, backend: "opfs" });
