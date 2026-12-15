// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { nodeDefaultProject } from "../data/project/defaults";
import type { NodeSession } from "../features/node-workspace/session";
import type { Startup } from "../features/node-workspace/session-state";
import { createStore } from "../shared/store/store";
import { Toolbar } from "./Toolbar";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const fakeSession = () =>
  ({
    project: nodeDefaultProject,
    projectName: "todo-app",
    canSave: true,
    saveFailed: createStore(false),
    overLimit: createStore(false),
    savePending: createStore(false),
    restartReadFailed: createStore(false),
    bootFailed: createStore(false),
    hasSaved: createStore(false),
    versionChanged: createStore(false),
    reloadNotice: createStore(undefined),
    commandFailed: createStore(false),
    busy: createStore(false),
    startup: createStore<Startup>({ kind: "started" }),
  }) as unknown as NodeSession;

describe("Toolbar の狭い配置の「…」のメニュー", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const openMenu = (embedded: boolean) => {
    act(() => root.render(<Toolbar embedded={embedded} narrow session={fakeSession()} />));
    const button = container.querySelector<HTMLElement>("[data-testid=playground-code-menu]");
    act(() => button?.click());
    return [...document.querySelectorAll("[data-testid^=playground-code-menu-]")].map((item) =>
      item.getAttribute("data-testid"),
    );
  };

  it("埋め込まないときは、先頭に「プレイグラウンドの一覧」を置く", () => {
    expect(openMenu(false)).toStrictEqual([
      "playground-code-menu-list",
      "playground-code-menu-restart",
      "playground-code-menu-help",
    ]);
  });

  it("埋め込むときは、「プレイグラウンドの一覧」を置かない", () => {
    expect(openMenu(true)).toStrictEqual([
      "playground-code-menu-restart",
      "playground-code-menu-help",
    ]);
  });
});
