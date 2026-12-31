// @vitest-environment jsdom
import type { NodeRuntime, OpenPort } from "@fukuemon/node-runtime";
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { nodeDefaultProject } from "../../../domain/project/defaults";
import { createStore } from "../../../shared/store/store";
import { PREVIEW_TIMEOUT_MS } from "../session/messages.logic";
import { PortFrame } from "./PortFrame.container";
import type { RuntimeResult, Startup } from "../session/session-state.logic";
import { RuntimeContext } from "../state/useRuntimeContext";
import { fakeShellTerminal, fakeRuntime } from "../session/fake-session.adapter";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const RELAYED: OpenPort = {
  port: 5173,
  url: "https://preview.example.test/__uk/5173/",
  relayUrl: "https://preview.example.test/__relay/5173",
  sandbox: "",
  allow: "",
};

const detach = vi.fn<() => void>();
const attachPreview = vi.fn<NodeRuntime["ports"]["attachPreview"]>(() => detach);
const onTimeout = vi.fn<(port: OpenPort) => void>();
const runtime = fakeRuntime({ ports: Object.assign(createStore([]), { attachPreview }) });
const result: RuntimeResult = {
  kind: "running",
  runtime,
  log: createStore([]),
  terminal: fakeShellTerminal(),
};
const value: ComponentProps<typeof RuntimeContext>["value"] & object = {
  project: nodeDefaultProject,
  runtime: Object.assign(Promise.resolve(result), { status: "fulfilled", value: result }),
  sqlQuery: createStore(""),
  setSqlQuery: () => undefined,
  sqlEditorStates: new Map(),
  sqlResets: createStore(0),
  startup: createStore<Startup>({ kind: "started" }),
  installWarning: { shown: createStore(false), read: () => undefined },
};

let container: HTMLDivElement;
let root: Root;

const show = (port: OpenPort, { generation = 0, isVisible = true, isCovered = false } = {}) =>
  act(async () =>
    root.render(
      <RuntimeContext value={value}>
        <PortFrame
          generation={generation}
          isCovered={isCovered}
          isVisible={isVisible}
          onTimeout={onTimeout}
          path="/a"
          port={port}
        />
      </RuntimeContext>,
    ),
  );

const frame = () => {
  const element = container.querySelector("iframe");
  if (!element?.contentWindow) throw new Error("iframe が無い");
  return { element, contentWindow: element.contentWindow };
};

const load = () => {
  const { element, contentWindow } = frame();
  const post = vi.spyOn(contentWindow, "postMessage").mockImplementation(() => undefined);
  act(() => void element.dispatchEvent(new Event("load")));
  return { contentWindow, post };
};

const receive = (source: Window | null, origin: string, data: unknown) =>
  act(() => void window.dispatchEvent(new MessageEvent("message", { source, origin, data })));

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

describe("PortFrame", () => {
  it("中継のページを開き、窓を登録してから preview:open を送る", async () => {
    await show(RELAYED);
    expect(frame().element.getAttribute("src")).toBe(RELAYED.relayUrl);
    const { post } = load();
    expect(post).toHaveBeenCalledExactlyOnceWith(
      { type: "preview:open", url: "https://preview.example.test/__uk/5173/a" },
      "https://preview.example.test",
    );
    expect(attachPreview).toHaveBeenCalledBefore(post);
  });

  it("generation が替わるときと破棄するときに、窓の登録を解除し、隠すときは解除しない", async () => {
    await show(RELAYED);
    load();
    await show(RELAYED, { isVisible: false });
    expect(detach).not.toHaveBeenCalled();
    await show(RELAYED, { generation: 1 });
    expect(detach).toHaveBeenCalledTimes(1);
    load();
    act(() => root.unmount());
    expect(detach).toHaveBeenCalledTimes(2);
  });

  it("中継のページの preview:loaded で、画面が出たことを知らせる", async () => {
    const onScreenShown = vi.fn();
    value.onScreenShown = onScreenShown;
    await show(RELAYED);
    const { contentWindow } = load();
    expect(onScreenShown).not.toHaveBeenCalled();
    receive(contentWindow, "https://preview.example.test", { type: "preview:loaded" });
    expect(onScreenShown).toHaveBeenCalledExactlyOnceWith(5173);
  });

  /** 読み込みの失敗を実行環境が伝えてから、中継のページの知らせを届ける。 */
  const receiveFailed = (contentWindow: Window) => {
    act(() => attachPreview.mock.lastCall?.[2]?.());
    receive(contentWindow, "https://preview.example.test", { type: "preview:loaded" });
  };

  it.each([
    { isCovered: true, timeouts: 1 },
    { isCovered: false, timeouts: 0 },
  ])(
    "失敗した読み込みは画面と数えず、知らせの時点で覆っている（$isCovered）間だけ時間切れにする",
    async ({ isCovered, timeouts }) => {
      const onScreenShown = vi.fn();
      value.onScreenShown = onScreenShown;
      await show(RELAYED, { isCovered: !isCovered });
      const { contentWindow } = load();
      await show(RELAYED, { isCovered });
      receiveFailed(contentWindow);
      act(() => void vi.advanceTimersByTime(PREVIEW_TIMEOUT_MS));
      expect(onScreenShown).not.toHaveBeenCalled();
      expect(onTimeout).toHaveBeenCalledTimes(timeouts);
    },
  );

  it("失敗の後の読み込みの知らせは、画面と数える", async () => {
    const onScreenShown = vi.fn();
    value.onScreenShown = onScreenShown;
    await show(RELAYED);
    const { contentWindow } = load();
    receiveFailed(contentWindow);
    receive(contentWindow, "https://preview.example.test", { type: "preview:loaded" });
    expect(onScreenShown).toHaveBeenCalledExactlyOnceWith(5173);
  });

  it("中継のページの preview:loaded で、読み込みの完了とする", async () => {
    await show(RELAYED);
    const { contentWindow } = load();
    receive(contentWindow, "https://preview.example.test", { type: "preview:loaded" });
    act(() => void vi.advanceTimersByTime(PREVIEW_TIMEOUT_MS));
    expect(onTimeout).not.toHaveBeenCalled();
  });

  it("generation が替わるときと破棄するときに、message の受信をやめる", async () => {
    const add = vi.spyOn(globalThis, "addEventListener");
    const remove = vi.spyOn(globalThis, "removeEventListener");
    const listeners = (spy: typeof add | typeof remove) =>
      spy.mock.calls.filter(([type]) => type === "message").map(([, listener]) => listener);
    await show(RELAYED);
    load();
    const [first] = listeners(add);
    expect(listeners(remove)).not.toContain(first);
    await show(RELAYED, { generation: 1 });
    expect(listeners(remove)).toContain(first);
    load();
    const second = listeners(add).at(-1);
    expect(second).not.toBe(first);
    act(() => root.unmount());
    expect(listeners(remove)).toContain(second);
    add.mockRestore();
    remove.mockRestore();
  });

  it("iframe の load と、送り元か origin か形の違うメッセージは、読み込みの完了にしない", async () => {
    await show(RELAYED);
    const { contentWindow } = load();
    receive(window, "https://preview.example.test", { type: "preview:loaded" });
    receive(contentWindow, "https://other.example.test", { type: "preview:loaded" });
    receive(contentWindow, "https://preview.example.test", "preview:loaded");
    receive(contentWindow, "https://preview.example.test", { type: "preview:open" });
    act(() => void vi.advanceTimersByTime(PREVIEW_TIMEOUT_MS));
    expect(onTimeout).toHaveBeenCalledExactlyOnceWith(RELAYED);
  });
});
