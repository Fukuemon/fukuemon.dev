import { BootError, type BootOptions, type NodeRuntime } from "@fukuemon/node-runtime";
import type {
  bootUnkernelRuntime as actualBootUnkernelRuntime,
  createUnkernelBackend as actualCreateUnkernelBackend,
} from "@fukuemon/node-runtime/unkernel";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { nodeDefaultProject } from "../../../../domain/project/defaults";
import { reactViteSample } from "../../../../domain/samples/samples";
import { checkUnkernelSupport, createUnkernelBoot } from "./runtime-backend.adapter";
import { type NodeSessionOptions, createNodeSession } from "../session.adapter";

type Backend = ReturnType<typeof actualCreateUnkernelBackend>;

const unkernel = vi.hoisted(() => ({
  createUnkernelBackend: vi.fn<typeof actualCreateUnkernelBackend>(),
  bootUnkernelRuntime: vi.fn<typeof actualBootUnkernelRuntime>(),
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

const stubBackend = (): Backend => ({
  isSupported: async () => ({ supported: true }),
  boot: async () => Promise.reject(new BootError("timeout")),
});

describe("boot を渡さないセッションの起動", () => {
  beforeEach(() => {
    unkernel.createUnkernelBackend.mockReset();
    unkernel.createUnkernelBackend.mockReturnValue(stubBackend());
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
      imagesBaseUrl: "https://dev-runtime-images.fukuemon.dev/images",
      previewOrigin: "https://dev-preview.fukuemon.dev",
    });
  });
});

describe("枠のセッションとイメージの配信元への要求", () => {
  let actualCreateBackend: typeof actualCreateUnkernelBackend;
  let actualBootRuntime: typeof actualBootUnkernelRuntime;

  beforeEach(async () => {
    const actual = await vi.importActual<{
      createUnkernelBackend: typeof actualCreateUnkernelBackend;
      bootUnkernelRuntime: typeof actualBootUnkernelRuntime;
    }>("@fukuemon/node-runtime/unkernel");
    actualCreateBackend = actual.createUnkernelBackend;
    actualBootRuntime = actual.bootUnkernelRuntime;
    unkernel.createUnkernelBackend.mockReset();
    unkernel.createUnkernelBackend.mockImplementation(actualCreateBackend);
    unkernel.bootUnkernelRuntime.mockReset();
    unkernel.bootUnkernelRuntime.mockImplementation(
      (backend, options): Promise<NodeRuntime> => actualBootRuntime(backend, options),
    );
    vi.stubGlobal("indexedDB", {});
    vi.stubGlobal("navigator", { locks: {} });
    vi.stubGlobal("document", new EventTarget());
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("枠のセッションを作っただけでは、イメージの配信元に要求を送らない", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    open({
      embedded: true,
      sample: reactViteSample,
      boot: createUnkernelBoot("react-vite"),
    });
    await Promise.resolve();
    await Promise.resolve();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("boot を省いた枠のセッションを作っても、対応判定だけでイメージの配信元に要求を送らない", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("crossOriginIsolated", true);
    let supportCheck: ReturnType<Backend["isSupported"]> | undefined;
    unkernel.createUnkernelBackend.mockImplementation((options) => {
      const backend = actualCreateBackend(options);
      return {
        ...backend,
        isSupported: () => {
          const checking = backend.isSupported();
          supportCheck = checking;
          return checking;
        },
      };
    });

    open({
      embedded: true,
      sample: reactViteSample,
    });
    const observed1 = supportCheck !== undefined;
    await supportCheck;

    expect([observed1, vi.mocked(fetchMock).mock.calls]).toStrictEqual([true, []]);
  });

  it("checkUnkernelSupport はイメージの配信元に要求を送らず、対応の判定だけを返す", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    vi.stubGlobal("crossOriginIsolated", false);
    const notIsolated = await checkUnkernelSupport("react-vite");
    vi.stubGlobal("crossOriginIsolated", true);
    const jspiChecked = await checkUnkernelSupport("react-vite");
    expect([
      notIsolated,
      jspiChecked.supported === true || jspiChecked.reason === "unsupported-engine",
      vi.mocked(fetchMock).mock.calls,
    ]).toStrictEqual([{ supported: false, reason: "not-isolated" }, true, []]);
  });

  it("start() の後に、起点の JSON の URL を 1 回要求する", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("crossOriginIsolated", true);
    // constraint: Node.js の既定では JSPI が無効なため、対応判定を通した実物の backend で起点 JSON の要求を確かめる
    unkernel.createUnkernelBackend.mockImplementation((options) => ({
      ...actualCreateBackend(options),
      isSupported: async () => ({ supported: true }),
    }));

    const session = open({
      embedded: true,
      sample: reactViteSample,
      boot: createUnkernelBoot("react-vite"),
    });
    const observed1 = vi.mocked(fetchMock).mock.calls.slice();

    const result = await session.start();
    expect([
      observed1,
      result,
      vi.mocked(fetchMock).mock.calls.length,
      vi.mocked(fetchMock).mock.calls,
    ]).toStrictEqual([
      [],
      { kind: "unavailable", reason: "failed" },
      1,
      expect.arrayContaining([
        [
          "https://dev-runtime-images.fukuemon.dev/images/node/react-vite.json",
          { cache: "no-cache" },
        ],
      ]),
    ]);
  });
});
