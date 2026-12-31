// @vitest-environment jsdom
import { ToastProvider } from "@fukuemon/ui";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { nodeDefaultProject } from "../../../domain/project/defaults";
import type { Startup } from "../session/session-state.logic";
import { createStore } from "../../../shared/store/store";
import { Toolbar } from "./Toolbar.container";
import { fakeNodeSession } from "../session/fake-session.adapter";
import { ProjectSaveProvider } from "../state/useProjectSave";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const fakeSession = (hasSaved = false) =>
  fakeNodeSession({
    project: nodeDefaultProject,
    projectName: "todo-app",
    canSave: true,
    saveFailed: createStore(false),
    overLimit: createStore(false),
    savePending: createStore(false),
    restartWarning: createStore(undefined),
    bootFailed: createStore(false),
    hasSaved: createStore(hasSaved),
    versionChanged: createStore(false),
    reloadNotice: createStore(undefined),
    commandFailed: createStore(false),
    busy: createStore(false),
    startup: createStore<Startup>({ kind: "started" }),
  });

// constraint: jsdom は matchMedia を持たない
const stubWideScreen = () =>
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));

const stubNarrowScreen = () =>
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(max-width: 47.98rem)",
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));

describe("Toolbar の「…」のメニュー", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    stubWideScreen();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const openMenu = (embedded: boolean, hasSaved = false, narrow = true) => {
    if (narrow) stubNarrowScreen();
    const session = fakeSession(hasSaved);
    act(() =>
      root.render(
        <ToastProvider>
          {" "}
          <ProjectSaveProvider embedded={embedded} session={session}>
            <Toolbar
              onShowLog={() => undefined}
              onShowKeys={() => undefined}
              shortcutsRef={{ current: {} }}
              embedded={embedded}
              narrow={narrow}
              session={session}
            />
          </ProjectSaveProvider>{" "}
        </ToastProvider>,
      ),
    );
    const button = container.querySelector<HTMLElement>("[data-testid=playground-code-menu]");
    act(() => button?.click());
    return [...document.querySelectorAll("[data-testid^=playground-code-menu-]")].map((item) =>
      item.getAttribute("data-testid"),
    );
  };

  it.each([
    ["埋め込まない狭い配置", false, true],
    ["埋め込む狭い配置", true, true],
    ["埋め込む広い配置", true, false],
  ])(
    "%sでは、保存、起動し直す、キーの一覧、保存の状態のヘルプ、ライセンスを並べる",
    (_, embedded, narrow) => {
      expect(openMenu(embedded, false, narrow)).toStrictEqual([
        "playground-code-menu-save",
        "playground-code-menu-restart",
        "playground-code-menu-shortcuts",
        "playground-code-menu-help",
        "playground-code-menu-licenses",
      ]);
    },
  );

  it.each([false, true])(
    "保存したファイルがあるとき（埋め込み %s）は、危険な操作を末尾に置き、ライセンスをその前に置く",
    (embedded) => {
      expect(openMenu(embedded, true).slice(-3)).toStrictEqual([
        "playground-code-menu-help",
        "playground-code-menu-licenses",
        "playground-code-menu-reset",
      ]);
    },
  );

  it("埋め込まない広い配置では、ライセンスの後に「記事」と明るさを並べ、初期の状態に戻すを最後に置く", () => {
    openMenu(false, true, false);
    const items = [...document.querySelectorAll("[role^=menuitem]")];
    expect(items.map((item) => item.textContent)).toStrictEqual([
      "保存",
      "実行環境を起動し直す",
      "キーの一覧",
      "保存の状態について",
      "ライセンス",
      "記事",
      "自動",
      "ライト",
      "ダーク",
      "初期の状態に戻す",
    ]);
    expect(items[5]?.getAttribute("href")).toBe("https://fukuemon.dev/articles");
    expect(items.map((item) => item.getAttribute("aria-checked"))).toStrictEqual([
      null,
      null,
      null,
      null,
      null,
      null,
      "true",
      "false",
      "false",
      null,
    ]);
  });

  it("「ライセンス」を選ぶと、ライセンスのページを新しいタブで開く", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    openMenu(true);
    const item = document.querySelector<HTMLElement>("[data-testid=playground-code-menu-licenses]");
    act(() => item?.click());
    expect(open).toHaveBeenCalledWith(
      "/licenses/?material=node-http",
      "_blank",
      "noopener,noreferrer",
    );
    open.mockRestore();
  });
});
