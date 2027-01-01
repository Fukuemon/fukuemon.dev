// @vitest-environment jsdom
import type { OpenPort } from "@fukuemon/node-runtime";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createStore, type WritableStore } from "../../../shared/store/store";
import { fakeRuntime, fakeShellTerminal } from "../session/fake-session.adapter";
import type { RuntimeResult } from "../session/session-state.logic";
import { portKey } from "./preview-url.logic";
import { type PreviewViews, usePreviewViews } from "./usePreviewViews";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const port: OpenPort = {
  port: 3000,
  url: "https://abc.example.test/__uk/3000/",
  relayUrl: "https://abc.example.test/__relay/3000",
  sandbox: "",
  allow: "",
};

let root: Root;
let previewViews: PreviewViews;
let ports: WritableStore<readonly OpenPort[]>;

function Probe({ runtime }: { runtime: Promise<RuntimeResult> }) {
  previewViews = usePreviewViews(runtime);
  return null;
}

beforeEach(async () => {
  root = createRoot(document.createElement("div"));
  ports = createStore<readonly OpenPort[]>([port]);
  const runtime = Promise.resolve<RuntimeResult>({
    kind: "running",
    runtime: fakeRuntime({ ports: Object.assign(ports, { attachPreview: () => () => {} }) }),
    log: createStore([]),
    terminal: fakeShellTerminal(),
  });
  await act(async () => root.render(<Probe runtime={runtime} />));
});

afterEach(() => {
  act(() => root.unmount());
});

describe("usePreviewViews", () => {
  it("プレビューのペインが無い間にサーバーを起動し直すと、古いパスを残さない", async () => {
    await act(async () =>
      previewViews.setViews(() => new Map([[portKey(port), { path: "/old", generation: 1 }]])),
    );
    expect(previewViews.views.get(portKey(port))?.path).toBe("/old");

    await act(async () => ports.set([]));
    await act(async () => ports.set([port]));

    expect(previewViews.views.size).toBe(0);
  });

  it("描き直しの前に同じポートが戻っても、古いパスを残さない", async () => {
    await act(async () =>
      previewViews.setViews(() => new Map([[portKey(port), { path: "/old", generation: 1 }]])),
    );

    // constraint: 先に積んだ更新があると、後の更新関数は描き直しまで呼ばれない
    await act(async () => {
      previewViews.setViews((current) => new Map(current));
      ports.set([]);
      ports.set([port]);
    });

    expect(previewViews.views.size).toBe(0);
  });
});
