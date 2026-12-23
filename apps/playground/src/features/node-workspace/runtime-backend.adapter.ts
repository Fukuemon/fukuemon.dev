import type { BootOptions, NodeRuntime } from "@fukuemon/node-runtime";
import { bootUnkernelRuntime, createUnkernelBackend } from "@fukuemon/node-runtime/unkernel";

import { PREVIEW_ORIGIN, SHELL_ORIGIN } from "../../shared/lib/runtime-origins";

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
    backend ??= createUnkernelBackend({
      materialId,
      imagesBaseUrl: `${SHELL_ORIGIN}/images`,
      previewOrigin: PREVIEW_ORIGIN,
    });
    return bootUnkernelRuntime(backend, options);
  };
}
