/** unkernel で動く RuntimeBackend。仮想マシンの起動は launch で受け、この層は unkernel を import しない。 */
import type { BackendInstance, RuntimeBackend } from "../backend";
import consoleTraceSource from "../guest/console-trace.cjs?raw";
import consoleValueSource from "../guest/console-value.cjs?raw";
import httpTraceSource from "../guest/http-trace.cjs?raw";
import keepAliveSource from "../guest/keep-alive.cjs?raw";
import watchFilesSource from "../guest/watch-files.cjs?raw";
import { visitorEnv } from "../env";
import type { BootNotice, TerminalSize } from "../types";
import {
  acquireDiskLock,
  commitDisk,
  type DiskId,
  type DiskStore,
  isDiskInUseNotice,
  type Locks,
  openWithRetry,
  planDisk,
  shutdownKernel,
  type StopTiming,
} from "./disk";
import { createFiles, WORK_DIRECTORY } from "./files";
import type { Manifest } from "./manifest";
import { previewPort, watchPorts } from "./ports";
import { createPreviewRelay } from "./preview";
import { fromPipes, fromPty } from "./processes";
import { createSyncScheduler, type PageEvents } from "./sync";
import { toDirectVite } from "./vite-command";
import { execChecked, type Vm } from "./vm";

const RUNTIME_DIRECTORY = "/tmp/fukuemon-playground";
const PORTS_FILE = `${RUNTIME_DIRECTORY}/ports.json`;
const WATCH_FILE = `${RUNTIME_DIRECTORY}/watch-files.cjs`;
const DEFAULT_TERMINAL: TerminalSize = { cols: 80, rows: 24 };

/** disk が無いときは、別のタブがディスクを使っているので、付けずに起動する。 */
export type LaunchOptions = { manifest: Manifest; disk: DiskId | undefined };

/** `createBackend` に注入する外部依存（サポート判定、マニフェスト取得、VM 起動、ディスク管理、ページイベント）。 */
export type UnkernelDependencies = {
  checkSupport: () => Promise<{ ok: boolean }>;
  isIsolated: () => boolean;
  fetchManifest: () => Promise<Manifest>;
  launch: (options: LaunchOptions) => Promise<Vm>;
  removeDisk: (disk: DiskId) => Promise<void>;
  diskStore: DiskStore;
  locks: Locks;
  page: PageEvents;
};

const trimSlash = (url: string) => url.replace(/\/$/, "");

/**
 * tmpfs の `/work` と `nm-pb.erofs` の overlay をマウントするシェルスクリプトを返す。
 * ディスクが無いときは、overlay の upper と work を tmpfs に置く。root で実行し、最後に作業ディレクトリの所有者を標準の `user` に変更する。
 *
 * @param persistent - 永続データディスク（`/data`）を使うときは true、揮発（`/run`）のときは false
 * @returns ゲスト内で root 実行するシェルスクリプト文字列
 */
export function mountScript(persistent: boolean): string {
  const upper = persistent ? "/data" : "/run";
  return [
    "set -e",
    `mkdir -p ${WORK_DIRECTORY}`,
    `mount -t tmpfs -o size=768m tmpfs ${WORK_DIRECTORY}`,
    "mkdir -p /mnt/nm",
    'mount -t erofs -o ro "$(findfs LABEL=kwnm)" /mnt/nm',
    `mkdir -p ${WORK_DIRECTORY}/node_modules ${upper}/nm-upper ${upper}/nm-work`,
    `mount -t overlay -o lowerdir=/mnt/nm,upperdir=${upper}/nm-upper,workdir=${upper}/nm-work,redirect_dir=on,index=off overlay ${WORK_DIRECTORY}/node_modules`,
    // constraint: イメージの /home/user は root の所有で、npm がキャッシュを書けない
    `chown user:user /home/user ${WORK_DIRECTORY} ${WORK_DIRECTORY}/node_modules`,
  ].join("\n");
}

/** データディスクが無いのは、別のタブがロックを持つとき。 */
const notPersistedNotice = (dataDisk: Vm["dataDisk"]): BootNotice =>
  dataDisk === undefined || isDiskInUseNotice(dataDisk.notice)
    ? "not-persisted"
    : "not-persisted-browser";

async function writeGuest(vm: Vm, path: string, contents: string) {
  await execChecked(vm, "sh", ["-c", 'mkdir -p "$(dirname "$1")" && cat > "$1"', "sh", path], {
    input: contents,
  });
}

/**
 * 依存を注入して unkernel ベースの `RuntimeBackend` を組み立てる。
 * 単一タブでのディスクロック、世代管理、ディスクが使用中のときの起動し直し、停止時間の記録を担う。
 *
 * @param dependencies - サポート判定・マニフェスト取得・VM 起動・ディスク保存などの依存
 * @param options - プレビューの origin と教材 ID
 * @returns unkernel を駆動する `RuntimeBackend`
 */
export function createBackend(
  dependencies: UnkernelDependencies,
  options: { previewOrigin: string; materialId: string },
): RuntimeBackend {
  const { materialId } = options;
  const previewOrigin = trimSlash(options.previewOrigin);
  let booted = false;
  // constraint: booted は起動が失敗しても true になるので、完了した起動は別に持つ
  let completed = false;
  // constraint: 同じページでは、失敗した起動のディスクも開き直さない
  let opened: readonly DiskId[] = [];
  let previousStop: StopTiming | undefined;
  return {
    previewTargetOrigin: previewOrigin,
    isSupported: async () => {
      if (!dependencies.isIsolated()) return { supported: false, reason: "not-isolated" };
      const { ok } = await dependencies.checkSupport();
      return ok ? { supported: true } : { supported: false, reason: "unsupported-engine" };
    },
    boot: async ({ files, previewScript, database, onStage, onNotice, signal }) => {
      signal?.throwIfAborted();
      onStage?.("disk");
      const manifest = await dependencies.fetchManifest();
      signal?.throwIfAborted();
      const release = await acquireDiskLock(materialId, dependencies.locks);
      let vm: Vm | undefined;
      let instance: BackendInstance | undefined;
      try {
        signal?.throwIfAborted();
        const plan =
          release &&
          planDisk(
            materialId,
            `${manifest.osId}.${manifest.nmId}`,
            await dependencies.diskStore.read(materialId),
            booted || opened.length > 0,
            opened,
          );
        signal?.throwIfAborted();
        onStage?.("kernel");
        vm = await openWithRetry(
          () => {
            signal?.throwIfAborted();
            if (plan) opened = [...opened, plan.disk];
            return dependencies.launch({ manifest, disk: plan?.disk });
          },
          previousStop,
          { signal },
        );
        booted = true;
        const persistent = plan !== undefined && vm.dataDisk?.persistent === true;
        const dataDisk = vm.dataDisk;
        signal?.throwIfAborted();
        instance = await createInstance(vm, {
          files,
          previewScript,
          database,
          persistent,
          previewOrigin,
          page: dependencies.page,
          release,
          signal,
          onStopped: (timing) => {
            previousStop = timing;
          },
          commit: async () => {
            if (plan && persistent) {
              if (plan.versionChanged) onNotice?.("packages-reset" satisfies BootNotice);
              // constraint: 永続のディスクでの起動が一度も完了していないページで記録のディスクを捨てるのは、前の起動が失敗したかディスクなしで起動したときである
              if (plan.replaced && !completed) {
                onNotice?.("packages-reset-after-failure" satisfies BootNotice);
              }
              completed = true;
              await commitDisk(
                materialId,
                plan,
                dependencies.diskStore,
                dependencies.removeDisk,
              ).then(
                () => {
                  opened = [plan.disk];
                },
                (error: unknown) => console.warn("ディスクの確定が終わらない", error),
              );
            } else {
              onNotice?.(notPersistedNotice(dataDisk));
            }
          },
        });
        signal?.throwIfAborted();
        return instance;
      } catch (cause) {
        if (instance) {
          await instance.teardown().catch(() => undefined);
        } else {
          if (vm) await shutdownKernel(vm);
          release?.();
        }
        throw cause;
      }
    },
  };
}

async function createInstance(
  vm: Vm,
  options: {
    files: Readonly<Record<string, string>>;
    previewScript: string;
    database: boolean;
    persistent: boolean;
    previewOrigin: string;
    page: PageEvents;
    release: (() => void) | undefined;
    signal: AbortSignal | undefined;
    onStopped: (timing: StopTiming) => void;
    commit: () => Promise<void>;
  },
): Promise<BackendInstance> {
  const { previewOrigin, database, signal } = options;
  const scheduler = createSyncScheduler(vm.sync, options.page);
  const files = createFiles(vm, scheduler.written);
  const guest = (name: string) => `${RUNTIME_DIRECTORY}/${name}`;
  const prepare = async () => {
    signal?.throwIfAborted();
    await execChecked(vm, "sh", ["-c", mountScript(options.persistent)], { user: "root" });
    signal?.throwIfAborted();
    const directories = new Set(
      Object.keys(options.files).flatMap((path) =>
        path.includes("/") ? [path.slice(0, path.lastIndexOf("/"))] : [],
      ),
    );
    for (const directory of directories) {
      await files.mkdir(directory);
      signal?.throwIfAborted();
    }
    for (const [path, contents] of Object.entries(options.files)) {
      await files.writeFile(path, contents);
      signal?.throwIfAborted();
    }
    const guestFiles: readonly (readonly [string, string])[] = [
      [guest("http-trace.cjs"), httpTraceSource],
      [guest("console-value.cjs"), consoleValueSource],
      [guest("console-trace.cjs"), consoleTraceSource],
      [guest("keep-alive.cjs"), keepAliveSource],
      [WATCH_FILE, watchFilesSource],
      [PORTS_FILE, "{}"],
    ];
    for (const [path, contents] of guestFiles) {
      await writeGuest(vm, path, contents);
      signal?.throwIfAborted();
    }
  };
  // constraint: 失敗した起動のページの受信は、次の起動に残さない
  await prepare().catch(async (cause: unknown) => {
    await scheduler.dispose();
    throw cause;
  });

  const env = visitorEnv({
    database,
    portsFile: PORTS_FILE,
    httpTraceFile: guest("http-trace.cjs"),
    consoleTraceFile: guest("console-trace.cjs"),
    keepAliveFile: guest("keep-alive.cjs"),
  });
  const terminalOptions = (terminal: TerminalSize = DEFAULT_TERMINAL) => ({
    cwd: WORK_DIRECTORY,
    env,
    cols: terminal.cols,
    rows: terminal.rows,
  });
  const relay = createPreviewRelay({
    vm,
    previewOrigin,
    consoleScript: options.previewScript,
    target: options.page.target,
  });

  const resolveCommand = async (command: string, args: readonly string[]) => {
    const packageJson = await files.readFile("package.json").catch(() => undefined);
    const bin = await vm.exec("test", ["-f", `${WORK_DIRECTORY}/node_modules/vite/bin/vite.js`]);
    return toDirectVite(
      { command, args },
      packageJson && new TextDecoder().decode(packageJson),
      bin.exitCode === 0,
    );
  };

  return {
    files: {
      ...files,
      watch: (onChange) => {
        let stopped = false;
        let kill: () => void = () => undefined;
        let pending = "";
        void vm
          .pipes("node", [WATCH_FILE, WORK_DIRECTORY], { cwd: WORK_DIRECTORY })
          .then((pipes) => {
            const process = fromPipes(pipes);
            kill = process.kill;
            if (stopped) return kill();
            return process.output.subscribe((chunk) => {
              const lines = `${pending}${chunk}`.split("\n");
              pending = lines.pop() ?? "";
              const paths = lines.flatMap((line) => parsePath(line));
              if (paths.length > 0) onChange(paths);
            });
          })
          .catch((error: unknown) => console.warn("ファイルの変更を監視できない", error));
        return () => {
          stopped = true;
          kill();
        };
      },
    },
    spawn: async (command, args, { terminal, internal } = {}) => {
      if (internal) {
        return fromPipes(await vm.pipes(command, args, { cwd: WORK_DIRECTORY }));
      }
      const resolved = await resolveCommand(command, args);
      return fromPty(await vm.pty(resolved.command, resolved.args, terminalOptions(terminal)));
    },
    spawnShell: async ({ terminal } = {}) =>
      fromPty(await vm.pty("/bin/sh", ["-l"], terminalOptions(terminal))),
    ports: {
      subscribe: (onChange) =>
        watchPorts(vm, (ports) => {
          const open = ports.map((port) => previewPort(previewOrigin, port));
          onChange(open);
          const urls = JSON.stringify(Object.fromEntries(open.map((p) => [p.port, p.url])));
          void writeGuest(vm, PORTS_FILE, urls).catch(() => undefined);
        }),
      attachPreview: relay.attachPreview,
    },
    previewMessages: { subscribe: relay.subscribe },
    writeScript: async (name, contents) => {
      const path = `${RUNTIME_DIRECTORY}/scripts/${name}`;
      await writeGuest(vm, path, contents);
      return path;
    },
    commit: options.commit,
    teardown: async () => {
      relay.dispose();
      await scheduler.dispose();
      const started = Date.now();
      try {
        await vm.stop();
        const stopped = Date.now();
        await vm.exited;
        options.onStopped({ stopMs: stopped - started, exitedMs: Date.now() - stopped });
      } finally {
        options.release?.();
      }
    },
  };
}

/** 監視スクリプトの 1 行から変更されたパスを取り出す。監視開始の行は作業ディレクトリそのもの（""）にする。 */
const parsePath = (line: string): string[] => {
  try {
    const value: unknown = JSON.parse(line);
    if (typeof value === "string") return [value];
    return typeof value === "object" && value !== null && "watching" in value ? [""] : [];
  } catch {
    return [];
  }
};
