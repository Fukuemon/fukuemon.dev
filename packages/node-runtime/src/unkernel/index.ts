import { checkSupport } from "unkernel";

import type { RuntimeBackend } from "../backend";
import { bootWithBackend } from "../runtime";
import type { BootOptions, NodeRuntime } from "../types";
import { createBackend } from "./backend";
import { createDiskStore } from "./disk";
import { launchKernel, removeKernelDisk } from "./kernel";
import { parseManifest } from "./manifest";

/** `createUnkernelBackend` に渡す教材 ID・イメージ配信元・プレビュー origin の設定。 */
export type UnkernelOptions = {
  /** 教材の ID。起点 JSON と OPFS のディスクを分ける。 */
  materialId: string;
  /** イメージを配る URL（`/images` まで）。 */
  imagesBaseUrl: string;
  /** 中継のページと Service Worker を置く origin。 */
  previewOrigin: string;
};

/**
 * unkernel で動く RuntimeBackend を作る。
 *
 * @param options - 教材 ID、イメージのベース URL、プレビューの origin
 * @returns unkernel 実装の `RuntimeBackend`
 * @example
 * const backend = createUnkernelBackend({
 *   materialId: "hono",
 *   imagesBaseUrl: "https://runtime-images.fukuemon.dev/images",
 *   previewOrigin: "https://preview.fukuemon.dev",
 * });
 */
export function createUnkernelBackend({
  materialId,
  imagesBaseUrl,
  previewOrigin,
}: UnkernelOptions): RuntimeBackend {
  const base = imagesBaseUrl.replace(/\/$/, "");
  return createBackend(
    {
      checkSupport,
      isIsolated: () => globalThis.crossOriginIsolated === true,
      fetchManifest: async () => {
        const response = await fetch(`${base}/node/${materialId}.json`, { cache: "no-cache" });
        if (!response.ok) throw new Error(`起点の JSON を読めない: ${response.status}`);
        return parseManifest(await response.json());
      },
      launch: (options) => launchKernel(base, options),
      removeDisk: removeKernelDisk,
      diskStore: createDiskStore(indexedDB),
      locks: navigator.locks,
      page: { target: globalThis, document },
    },
    { materialId, previewOrigin },
  );
}

/**
 * unkernel で Node の実行環境を起動する。起動の失敗、30 秒の上限、cross-origin isolation や JSPI が無いことは、BootError の reason で返す。
 * 同じページで起動し直すときは、同じ backend を使う。ディスクの世代を進めるためである。
 *
 * @param backend - `createUnkernelBackend` で作ったバックエンド
 * @param options - 初期ファイル、DB の利用有無、進捗・通知コールバック
 * @returns 起動した `NodeRuntime`
 * @throws {BootError} 非対応環境、タイムアウト、または起動処理の失敗時
 * @example
 * const runtime = await bootUnkernelRuntime(backend, {
 *   files: { "index.js": "console.log('ready');" },
 * });
 */
export function bootUnkernelRuntime(
  backend: RuntimeBackend,
  options: BootOptions,
): Promise<NodeRuntime> {
  return bootWithBackend(backend, options);
}
