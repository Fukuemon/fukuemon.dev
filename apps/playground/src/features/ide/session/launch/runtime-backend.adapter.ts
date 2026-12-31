import type { BootOptions, NodeRuntime } from "@fukuemon/node-runtime";
import { bootUnkernelRuntime, createUnkernelBackend } from "@fukuemon/node-runtime/unkernel";

import { PREVIEW_ORIGIN, RUNTIME_IMAGES_ORIGIN } from "../../../../shared/lib/runtime-origins";
import type { SupportResult } from "../session-state.logic";

const backendOptions = (materialId: string) => ({
  materialId,
  imagesBaseUrl: `${RUNTIME_IMAGES_ORIGIN}/images`,
  previewOrigin: PREVIEW_ORIGIN,
});

/**
 * このブラウザで unkernel を動かせるかの判定だけを呼ぶ。イメージの取得もカーネルの起動もしない。
 *
 * @param materialId イメージを引く教材の ID
 */
export function checkUnkernelSupport(materialId: string): Promise<SupportResult> {
  return createUnkernelBackend(backendOptions(materialId)).isSupported();
}

/**
 * unkernel で起動する関数を作る。backend は最初の起動で作り、起動し直しでも同じものを使う。
 *
 * @param materialId イメージを引く教材の ID
 */
export function createUnkernelBoot(
  materialId: string,
): (options: BootOptions) => Promise<NodeRuntime> {
  let backend: ReturnType<typeof createUnkernelBackend> | undefined;
  return async (options) => {
    backend ??= createUnkernelBackend(backendOptions(materialId));
    return bootUnkernelRuntime(backend, options);
  };
}
