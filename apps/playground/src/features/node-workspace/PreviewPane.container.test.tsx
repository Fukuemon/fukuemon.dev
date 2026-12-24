// @vitest-environment jsdom
import type { OpenPort } from "@fukuemon/node-runtime";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { nodeDefaultProject } from "../../domain/project/defaults";
import { createStore } from "../../shared/store/store";
import type { LogTerminal } from "./log-terminal.adapter";
import { PreviewPane } from "./PreviewPane.container";
import { initialSelection } from "./selection.logic";
import type { RuntimeResult, Startup } from "./session-state.logic";
import { RuntimeContext, SelectionContext } from "./useRuntimeContext";
import { fakeRuntime } from "./fake-session.adapter";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement;
let root: Root;

const show = async (port: OpenPort) => {
  const runtime = fakeRuntime({
    ports: Object.assign(createStore([port]), { attachPreview: () => () => {} }),
  });
  const log: LogTerminal = {
    output: { read: () => "", subscribe: () => () => undefined },
    write: () => undefined,
    resize: () => undefined,
  };
  const result: RuntimeResult = { kind: "running", runtime, log };
  await act(async () =>
    root.render(
      <RuntimeContext
        value={{
          project: nodeDefaultProject,
          runtime: Object.assign(Promise.resolve(result), { status: "fulfilled", value: result }),
          sqlQuery: createStore(""),
          setSqlQuery: () => undefined,
          sqlEditorStates: new Map(),
          sqlResets: createStore(0),
          startup: createStore<Startup>({ kind: "started" }),
          installWarning: { shown: createStore(false), read: () => undefined },
        }}
      >
        <SelectionContext
          value={{ selection: initialSelection("index.js"), dispatch: () => undefined }}
        >
          <PreviewPane />
        </SelectionContext>
      </RuntimeContext>,
    ),
  );
};

const openTabButton = () => container.querySelector('[data-testid="playground-code-open-tab"]');

beforeEach(() => {
  container = document.createElement("div");
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
});

describe("別のタブで開くボタン", () => {
  it("relayUrl が無いポートでは出す", async () => {
    await show({ port: 5173, url: "https://abc.example.test/", sandbox: "", allow: "" });
    expect(openTabButton()).not.toBeNull();
  });

  it("relayUrl があるポートでは出さない", async () => {
    await show({
      port: 5173,
      url: "https://preview.example.test/__uk/5173/",
      relayUrl: "https://preview.example.test/__relay/5173",
      sandbox: "",
      allow: "",
    });
    expect(openTabButton()).toBeNull();
  });
});
