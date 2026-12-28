// @vitest-environment jsdom
import { ToastProvider, ToastViewport } from "@fukuemon/ui";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { nodeDefaultProject } from "../../../domain/project/defaults";
import { nodeHttpSample } from "../../../domain/samples/samples";
import {
  RESET_DIALOG_TEST_IDS,
  SAMPLE_SWITCH_DIALOG_TEST_IDS,
} from "../../../shared/page-header/test-ids";
import type { ReloadNotice, Startup } from "../session/session-state.logic";
import { createStore } from "../../../shared/store/store";
import { Toolbar } from "./Toolbar.container";
import { fakeNodeSession } from "../session/fake-session.adapter";

const fakeSession = ({
  hasSaved = false,
  bootFailed = false,
  canSave = true,
  overLimit = false,
  saveFailed = false,
  startup = { kind: "started" },
  withSample = false,
  reloadNotice,
}: {
  hasSaved?: boolean;
  bootFailed?: boolean;
  canSave?: boolean;
  overLimit?: boolean;
  saveFailed?: boolean;
  startup?: Startup;
  withSample?: boolean;
  reloadNotice?: ReloadNotice;
} = {}) =>
  fakeNodeSession({
    reloadNotice: createStore<ReloadNotice | undefined>(reloadNotice),
    project: nodeDefaultProject,
    ...(withSample && { sample: nodeHttpSample }),
    projectName: "todo-app",
    canSave,
    saveFailed: createStore(saveFailed),
    overLimit: createStore(overLimit),
    savePending: createStore(false),
    restartReadFailed: createStore(false),
    bootFailed: createStore(bootFailed),
    hasSaved: createStore(hasSaved),
    versionChanged: createStore(false),
    commandFailed: createStore(false),
    busy: createStore(false),
    startup: createStore<Startup>(startup),
  });

const staticMarkup = (element: ReactElement) =>
  renderToStaticMarkup(<ToastProvider>{element}</ToastProvider>);

// 閉じた確認のダイアログも描くので、ヘッダの並びを見るときは、ダイアログの testid を除く
const dialogTestIds: readonly (string | undefined)[] = [
  ...Object.values(RESET_DIALOG_TEST_IDS),
  ...Object.values(SAMPLE_SWITCH_DIALOG_TEST_IDS),
];
const testIds = (markup: string) =>
  [...markup.matchAll(/data-testid="([^"]+)"/g)]
    .map(([, id]) => id)
    .filter((id) => !dialogTestIds.includes(id));

// constraint: jsdom は matchMedia を持たない
const stubWideScreen = () =>
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));

describe("Toolbar", () => {
  beforeEach(stubWideScreen);

  it("狭い配置では、名前、保存の状態、実行、「…」のメニューを 1 段に並べ、起動し直すと初期の状態に戻すをヘッダに置かない", () => {
    const markup = staticMarkup(
      <Toolbar
        onShowLog={() => undefined}
        onShowKeys={() => undefined}
        shortcutsRef={{ current: {} }}
        embedded={false}
        narrow
        session={fakeSession({ hasSaved: true })}
      />,
    );
    expect(markup).toContain("todo-app");
    expect(testIds(markup)).toStrictEqual([
      "playground-code-save-status",
      "playground-code-save",
      "playground-code-run",
      "playground-code-menu",
    ]);
    expect(markup).not.toContain("flex-wrap");
  });

  it("広い配置では、名前、初期の状態に戻す、保存の状態、保存の状態のヘルプ、実行の順に並べる", () => {
    const markup = staticMarkup(
      <Toolbar
        onShowLog={() => undefined}
        onShowKeys={() => undefined}
        shortcutsRef={{ current: {} }}
        embedded
        narrow={false}
        session={fakeSession({ hasSaved: true })}
      />,
    );
    expect(markup).toContain("todo-app");
    expect(testIds(markup)).toStrictEqual([
      "playground-code-toolbar",
      "playground-code-reset",
      "playground-code-save-status",
      "playground-code-help",
      "playground-code-licenses",
      "playground-code-save",
      "playground-code-run",
    ]);
  });

  it.each([
    ["埋め込まないとき", false, false],
    ["埋め込むとき", true, false],
    ["起動に失敗したとき", false, true],
  ])("広い配置の%sは、ライセンスのリンクを新しいタブで開く形で置く", (_, embedded, bootFailed) => {
    const markup = staticMarkup(
      <Toolbar
        onShowLog={() => undefined}
        onShowKeys={() => undefined}
        shortcutsRef={{ current: {} }}
        embedded={embedded}
        narrow={false}
        session={fakeSession({ bootFailed })}
      />,
    );
    const ids = testIds(markup).filter((id) => id !== "playground-code-save");
    expect(ids.indexOf("playground-code-licenses")).toBe(ids.indexOf("playground-code-run") - 1);
    const anchor = /<a[^>]*data-testid="playground-code-licenses"[^>]*>/.exec(markup)?.[0];
    expect(anchor).toContain('href="/licenses/?material=node-http"');
    expect(anchor).toContain('target="_blank"');
    expect(anchor).toContain('rel="noopener noreferrer"');
  });

  it("狭い配置では、ヘッダの直下にライセンスのリンクを出さない", () => {
    const markup = staticMarkup(
      <Toolbar
        onShowLog={() => undefined}
        onShowKeys={() => undefined}
        shortcutsRef={{ current: {} }}
        embedded={false}
        narrow
        session={fakeSession()}
      />,
    );
    expect(markup).not.toContain("/licenses/");
  });

  it("埋め込まない広い配置では、名前の前に一覧へ戻るリンクを置く", () => {
    const markup = staticMarkup(
      <Toolbar
        onShowLog={() => undefined}
        onShowKeys={() => undefined}
        shortcutsRef={{ current: {} }}
        embedded={false}
        narrow={false}
        session={fakeSession()}
      />,
    );
    expect(testIds(markup)).toStrictEqual([
      "playground-code-header-list",
      "playground-code-save-status",
      "playground-code-help",
      "playground-code-licenses",
      "playground-code-save",
      "playground-code-run",
    ]);
    expect(markup).toContain('href="https://fukuemon.dev/playground"');
  });

  it("起動できなかったときは、保存の状態を出さず、メニューを残す", () => {
    const markup = staticMarkup(
      <Toolbar
        onShowLog={() => undefined}
        onShowKeys={() => undefined}
        shortcutsRef={{ current: {} }}
        embedded={false}
        narrow
        session={fakeSession({ bootFailed: true })}
      />,
    );
    expect(testIds(markup)).toStrictEqual(["playground-code-run", "playground-code-menu"]);
  });
  // constraint: 起動に失敗した後も、起動の進みは installing のままになる
  const failedBoot = {
    bootFailed: true,
    startup: { kind: "installing", autoStart: false },
  } as const;

  it.each([
    ["保存できないブラウザで開いた", { canSave: false }, "保存できません"],
    ["上限を超えた", { overLimit: true }, "保存していません"],
    ["保存に失敗した", { saveFailed: true }, "保存できませんでした"],
  ])("記事の枠で起動に失敗し、%sときは、通知を出して保存の状態を隠す", (_, state, title) => {
    render(
      <ToastProvider>
        <Toolbar
          onShowLog={() => undefined}
          onShowKeys={() => undefined}
          shortcutsRef={{ current: {} }}
          embedded
          narrow={false}
          session={fakeSession({ ...failedBoot, ...state })}
        />
        <ToastViewport testIds={{ toast: "toast" }} />
      </ToastProvider>,
    );
    expect(screen.getByTestId("toast").textContent).toContain(title);
    expect(screen.queryByTestId("playground-code-save-status")).toBeNull();
    cleanup();
  });

  it("記事の枠で起動に失敗しても、保存できているときは保存の状態を出す", () => {
    const markup = staticMarkup(
      <Toolbar
        onShowLog={() => undefined}
        onShowKeys={() => undefined}
        shortcutsRef={{ current: {} }}
        embedded
        narrow={false}
        session={fakeSession(failedBoot)}
      />,
    );
    expect(/data-testid="playground-code-save-status">([^<]*)</.exec(markup)?.[1]).toBe("保存済み");
  });

  it.each([
    ["広い配置", false],
    ["狭い配置", true],
  ])("%sで保存に失敗したときは、「保存済み」と並べない", (_, narrow) => {
    render(
      <ToastProvider>
        <Toolbar
          onShowLog={() => undefined}
          onShowKeys={() => undefined}
          shortcutsRef={{ current: {} }}
          embedded={false}
          narrow={narrow}
          session={fakeSession({ saveFailed: true })}
        />
        <ToastViewport testIds={{ toast: "toast" }} />
      </ToastProvider>,
    );
    expect(screen.getByTestId("toast").textContent).toContain("保存できませんでした");
    expect(document.body.textContent).not.toContain("保存済み");
    cleanup();
  });

  it("単独のページで起動に失敗したときは、保存に失敗しても保存の状態と知らせを出さない", () => {
    const markup = staticMarkup(
      <Toolbar
        onShowLog={() => undefined}
        onShowKeys={() => undefined}
        shortcutsRef={{ current: {} }}
        embedded={false}
        narrow
        session={fakeSession({ ...failedBoot, saveFailed: true })}
      />,
    );
    expect(testIds(markup)).toStrictEqual(["playground-code-run", "playground-code-menu"]);
  });

  it("サンプルを開いたときは、名前をサンプルを切り替えるメニューにする", () => {
    const markup = staticMarkup(
      <Toolbar
        onShowLog={() => undefined}
        onShowKeys={() => undefined}
        shortcutsRef={{ current: {} }}
        embedded={false}
        narrow
        session={fakeSession({ withSample: true })}
      />,
    );
    expect(testIds(markup)).toStrictEqual([
      "playground-code-sample-menu",
      "playground-code-save-status",
      "playground-code-save",
      "playground-code-run",
      "playground-code-menu",
    ]);
    expect(markup).toContain("todo-app");
  });

  it("埋め込みでは、サンプルを開いても名前を文字のままにする", () => {
    const markup = staticMarkup(
      <Toolbar
        onShowLog={() => undefined}
        onShowKeys={() => undefined}
        shortcutsRef={{ current: {} }}
        embedded
        narrow={false}
        session={fakeSession({ withSample: true })}
      />,
    );
    expect(testIds(markup)).not.toContain("playground-code-sample-menu");
  });

  it.each([
    ["restored", "保存したファイルは残っています。"],
    ["missing", "保存したファイルは残っていませんでした。"],
  ] as const)(
    "読み込み直したときは、ヘッダの下に警告の色の知らせを出す（%s）",
    (reloadNotice, opening) => {
      render(
        <ToastProvider>
          <Toolbar
            onShowLog={() => undefined}
            onShowKeys={() => undefined}
            shortcutsRef={{ current: {} }}
            embedded={false}
            narrow
            session={fakeSession({ reloadNotice })}
          />
          <ToastViewport />
        </ToastProvider>,
      );
      const toast = screen.getByTestId("playground-code-reload-notice");
      expect({
        title: toast.textContent?.includes("メモリ不足で再読み込みしました"),
        message: toast.textContent?.includes(opening),
        warning: toast.innerHTML.includes("_warning_"),
      }).toStrictEqual({ title: true, message: true, warning: true });
      cleanup();
    },
  );
});
