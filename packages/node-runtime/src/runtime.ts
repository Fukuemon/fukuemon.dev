import type { BackendInstance, RuntimeBackend } from "./backend";
import { createConsoleRecords } from "./console-records";
import { createFiles } from "./files";
import { previewConsoleScript } from "./preview-console";
import { createHttpRecords } from "./http-records";
import { createProcesses } from "./processes";
import type { RecordKind, RecordSource } from "./record-lines";
import { createStore } from "./store";
import { BootError, type BootOptions, type NodeRuntime, type OpenPort } from "./types";

/** Node の実行環境の起動を呼んでから、最初のファイル一覧の読み込みを終えるまでの上限。確定の処理（commit）は 30 秒に含めず、計測を止めた後に最大 5 秒待つ。 */
const BOOT_TIMEOUT_MS = 30_000;

const ignore = () => undefined;

/**
 * プレビューの iframe に入れてよい URL か。https: で、このページと別の origin のものだけを許す。
 * 同じ origin のページを、allow-same-origin を付けた iframe で開くと、プレビューのスクリプトがこのページを操作できるためである。
 */
function isPreviewUrl(url: string) {
  if (!URL.canParse(url)) return false;
  const parsed = new URL(url);
  return parsed.protocol === "https:" && parsed.origin !== pageOrigin();
}

/** このページの origin。ブラウザの外（テスト）では undefined である。 */
const pageOrigin = () => ("location" in globalThis ? globalThis.location.origin : undefined);

/** 一覧に出してよいポートか。url と relayUrl の両方がプレビューに入れてよい URL で、同じ origin である必要がある。 */
function isPreviewPort({ url, relayUrl }: OpenPort) {
  return (
    isPreviewUrl(url) && isPreviewUrl(relayUrl) && new URL(relayUrl).origin === new URL(url).origin
  );
}

async function createNodeRuntime(instance: BackendInstance): Promise<NodeRuntime> {
  const files = await createFiles(instance.files);
  const http = createHttpRecords();
  const consoleRecords = createConsoleRecords();
  const acceptLine: Record<RecordKind, (line: string, source: RecordSource) => void> = {
    http: http.accept,
    console: consoleRecords.acceptLine,
  };
  const processes = createProcesses(instance, (line, source, kind) =>
    acceptLine[kind](line, source),
  );
  const ports = createStore<readonly OpenPort[]>([]);
  const unsubscribePorts = instance.ports.subscribe((open) =>
    ports.set(open.filter(isPreviewPort)),
  );
  // 直下の確認でプレビューのタブから除いたポートのページは、コンソールにも出さない
  const unsubscribePreview = instance.previewMessages.subscribe((message, port) => {
    if (ports.getSnapshot().some((open) => open.port === port)) {
      consoleRecords.acceptPreviewMessage(message, port);
    }
  });
  let disposed: Promise<void> | undefined;
  return {
    files: files.api,
    processes: processes.api,
    ports: { ...ports, attachPreview: instance.ports.attachPreview },
    httpExchanges: http.store,
    consoleEntries: consoleRecords.store,
    consoleErrors: consoleRecords.errors,
    startScript: async (name, source, args = []) =>
      instance.spawn("node", [await instance.writeScript(name, source), ...args], {
        internal: true,
      }),
    dispose: () => {
      disposed ??= (async () => {
        unsubscribePorts();
        unsubscribePreview();
        consoleRecords.dispose();
        files.dispose();
        processes.dispose();
        await instance.teardown();
      })();
      return disposed;
    },
  };
}

/**
 * backend で実行環境を起動する。timeoutMs までに最初のファイル一覧の読み込みまで終わらないときは、BootError（timeout）で失敗し、後から起動した実行環境を破棄する。
 * 確定の処理（`commit`）は 30 秒の計測に含めず、30 秒の計測を止めた後に最大 5 秒待つ。
 * backend を起動できないブラウザでは、起動せずに、backend が返す理由の BootError で失敗する。
 *
 * @param backend - 起動に使う実行環境バックエンド
 * @param options - 初期ファイル、DB の利用有無、進捗・通知コールバック
 * @param timeoutMs - 確定の処理（`commit`）を除く起動の待ち上限（ms）。省くと `BOOT_TIMEOUT_MS`（30000）
 * @returns 起動した `NodeRuntime`
 * @throws {BootError} 非対応環境、タイムアウト、または起動処理の失敗時
 */
export async function bootWithBackend(
  backend: RuntimeBackend,
  options: BootOptions,
  timeoutMs = BOOT_TIMEOUT_MS,
): Promise<NodeRuntime> {
  let started: BackendInstance | undefined;
  const abort = new AbortController();
  const booting = (async () => {
    const support = await backend.isSupported();
    if (!support.supported) throw new BootError(support.reason);
    // constraint: 上限を過ぎた後は起動しない。起動してすぐ破棄する実行環境が、ディスクとメモリを取るためである
    abort.signal.throwIfAborted();
    const booted = await backend.boot({
      files: options.files,
      previewScript: previewConsoleScript(backend.previewTargetOrigin ?? pageOrigin() ?? "null"),
      database: options.database === true,
      onStage: options.onStage,
      onNotice: options.onNotice,
      signal: abort.signal,
    });
    // constraint: 上限を過ぎた起動は、複数の経路から破棄する。2 回目の teardown は、停止の時間の記録を書き換える
    let torn: Promise<void> | undefined;
    const instance = { ...booted, teardown: () => (torn ??= booted.teardown()) };
    started = instance;
    try {
      return { runtime: await createNodeRuntime(instance), commit: instance.commit };
    } catch (cause) {
      await instance.teardown().catch(ignore);
      throw cause;
    }
  })();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new BootError("timeout");
      abort.abort(error);
      reject(error);
    }, timeoutMs);
  });
  let ready: { runtime: NodeRuntime; commit: (() => Promise<void>) | undefined };
  try {
    ready = await Promise.race([booting, timeout]);
  } catch (cause) {
    if (cause instanceof BootError) {
      // 終わらない段階で止まっていても、起動した実行環境を破棄する
      void started?.teardown().catch(ignore);
      void booting.then(({ runtime }) => runtime.dispose(), ignore).catch(ignore);
      throw cause;
    }
    throw new BootError("failed", { cause });
  } finally {
    clearTimeout(timer);
  }
  try {
    await ready.commit?.();
  } catch (cause) {
    await ready.runtime.dispose().catch(ignore);
    throw new BootError("failed", { cause });
  }
  return ready.runtime;
}
