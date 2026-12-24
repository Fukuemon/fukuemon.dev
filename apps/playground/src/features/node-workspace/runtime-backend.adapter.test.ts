import { BootError, type BootOptions } from "@fukuemon/node-runtime";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { nodeDefaultProject } from "../../domain/project/defaults";
import { reactViteSample } from "../../domain/samples/samples";
import { type NodeSessionOptions, createNodeSession } from "./session.adapter";

const unkernel = vi.hoisted(() => ({
  createUnkernelBackend: vi.fn(() => ({ name: "backend" })),
  bootUnkernelRuntime: vi.fn<(backend: unknown, options: BootOptions) => Promise<never>>(),
}));
vi.mock("@fukuemon/node-runtime/unkernel", () => unkernel);

const open = (options: Partial<NodeSessionOptions> = {}) =>
  createNodeSession({
    project: nodeDefaultProject,
    saved: { kind: "empty" },
    storage: {
      load: async () => ({ kind: "empty" }),
      save: async () => undefined,
      clear: async () => undefined,
    },
    ...options,
  });

describe("boot を渡さないセッションの起動", () => {
  beforeEach(() => {
    unkernel.createUnkernelBackend.mockClear();
    unkernel.bootUnkernelRuntime.mockReset();
    unkernel.bootUnkernelRuntime.mockRejectedValue(new BootError("timeout"));
  });

  it("unkernel の backend を 1 つ作り、起動し直しでも同じものを使う", async () => {
    const session = open();
    await session.runtime.getSnapshot();
    await session.restart();
    await session.runtime.getSnapshot();

    expect(unkernel.createUnkernelBackend).toHaveBeenCalledTimes(1);
    expect(unkernel.bootUnkernelRuntime).toHaveBeenCalledTimes(2);
    const [first, second] = unkernel.bootUnkernelRuntime.mock.calls;
    expect(second?.[0]).toBe(first?.[0]);
  });

  it("起動の段階と知らせの受け口を渡す", async () => {
    await open().runtime.getSnapshot();

    const options: BootOptions | undefined = unkernel.bootUnkernelRuntime.mock.calls[0]?.[1];
    expect(options?.onStage).toBeTypeOf("function");
    expect(options?.onNotice).toBeTypeOf("function");
  });

  it.each([
    [
      { embedId: "article-elements-playground-node-db/node-pg" },
      "article-elements-playground-node-db.node-pg",
    ],
    [{ sample: reactViteSample }, "react-vite"],
    [{}, "node-http"],
  ])("%j の教材の ID は %s にする", async (options, materialId) => {
    await open(options).runtime.getSnapshot();

    expect(unkernel.createUnkernelBackend).toHaveBeenCalledWith({
      materialId,
      imagesBaseUrl: "https://dev-shell.fukuemon.dev/images",
      previewOrigin: "https://dev-preview.fukuemon.dev",
    });
  });
});
