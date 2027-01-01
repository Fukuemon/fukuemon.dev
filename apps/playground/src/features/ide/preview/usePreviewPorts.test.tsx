// @vitest-environment jsdom
import type { OpenPort } from "@fukuemon/node-runtime";
import { act, useReducer, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { nodeDefaultProject } from "../../../domain/project/defaults";
import { createStore, type WritableStore } from "../../../shared/store/store";
import { RuntimeContext, SelectionContext } from "../state/useRuntimeContext";
import { initialSelection, selectionReducer } from "../state/selection.logic";
import type { RuntimeResult, Startup } from "../session/session-state.logic";
import { usePreviewPorts } from "./usePreviewPorts";
import { PreviewViewsContext, usePreviewViews } from "./usePreviewViews";
import { fakeShellTerminal, fakeRuntime } from "../session/fake-session.adapter";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const portOf = (port: number, host = "abc"): OpenPort => ({
  port,
  url: `https://${host}.example.test/__uk/${port}/`,
  relayUrl: `https://${host}.example.test/__relay/${port}`,
  sandbox: "",
  allow: "",
});

let container: HTMLDivElement;
let root: Root;
let hook: ReturnType<typeof usePreviewPorts>;
let ports: WritableStore<readonly OpenPort[]>;

const settled = (result: RuntimeResult) =>
  Object.assign(Promise.resolve(result), { status: "fulfilled", value: result });

function Probe() {
  hook = usePreviewPorts();
  return null;
}

function Providers() {
  const [selection, dispatch] = useReducer(selectionReducer, initialSelection("index.js"));
  const [running] = useState(() =>
    settled({
      kind: "running",
      runtime: fakeRuntime({
        ports: Object.assign(ports, { attachPreview: () => () => {} }),
      }),
      log: createStore([]),
      terminal: fakeShellTerminal(),
    }),
  );
  const previewViews = usePreviewViews(running);
  return (
    <RuntimeContext
      value={{
        project: nodeDefaultProject,
        runtime: running,
        sqlQuery: createStore(""),
        setSqlQuery: () => undefined,
        sqlEditorStates: new Map(),
        sqlResets: createStore(0),
        startup: createStore<Startup>({ kind: "started" }),
      }}
    >
      <SelectionContext value={{ selection, dispatch }}>
        <PreviewViewsContext value={previewViews}>
          <Probe />
        </PreviewViewsContext>
      </SelectionContext>
    </RuntimeContext>
  );
}

beforeEach(async () => {
  container = document.createElement("div");
  root = createRoot(container);
  ports = createStore<readonly OpenPort[]>([portOf(5173), portOf(3000)]);
  await act(async () => root.render(<Providers />));
});

afterEach(() => {
  act(() => root.unmount());
});

describe("usePreviewPorts", () => {
  it("初めは最初のポートの、割り当ての URL のパスを出す", () => {
    expect(hook.active?.port).toBe(5173);
    expect(hook.viewOf(portOf(5173))).toEqual({ path: "/", generation: 0 });
    expect(hook.activeTimedOut).toBe(false);
  });

  it("欄に別のポートの URL を入れると、そのポートに切り替えてパスを開く", async () => {
    await act(async () => hook.navigate("localhost:3000/api"));
    expect(hook.active?.port).toBe(3000);
    expect(hook.viewOf(portOf(3000))).toEqual({ path: "/api", generation: 1 });
  });

  it("待ち受けていないポートでは、何も開かない", async () => {
    await act(async () => hook.navigate("localhost:9999/"));
    expect(hook.active?.port).toBe(5173);
    expect(hook.viewOf(portOf(5173)).generation).toBe(0);
  });

  it("読み込まれなかった印は、そのポートを開き直すと外れる", async () => {
    await act(async () => hook.onTimeout(portOf(5173)));
    expect(hook.activeTimedOut).toBe(true);
    await act(async () => hook.open(portOf(5173), "/"));
    expect(hook.activeTimedOut).toBe(false);
    expect(hook.viewOf(portOf(5173)).generation).toBe(1);
  });

  it("ポートが一覧から消えると、そのポートの印とパスを消す", async () => {
    await act(async () => {
      hook.onTimeout(portOf(5173));
      hook.open(portOf(5173), "/a");
    });
    await act(async () => hook.onTimeout(portOf(5173)));
    await act(async () => ports.set([portOf(3000)]));
    await act(async () => ports.set([portOf(5173), portOf(3000)]));
    expect(hook.activeTimedOut).toBe(false);
    expect(hook.viewOf(portOf(5173))).toEqual({ path: "/", generation: 0 });
  });
});
