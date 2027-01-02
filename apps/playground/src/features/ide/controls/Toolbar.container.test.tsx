// @vitest-environment jsdom
import { ToastProvider, ToastViewport, useNoticeCenter } from "@fukuemon/ui";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps, ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { articleLink } from "../../../infrastructure/article-link/article-connection";
import { nodeDefaultProject } from "../../../domain/project/defaults";
import { nodeHttpSample } from "../../../domain/samples/samples";
import {
  RESET_DIALOG_TEST_IDS,
  SAMPLE_SWITCH_DIALOG_TEST_IDS,
} from "../../../shared/page-header/test-ids";
import { SaveButton } from "../../../shared/page-header/SaveButton";
import { SaveStatus } from "../../../shared/page-header/SaveStatus";
import type { ManualSaveResult } from "../../../shared/lib/manual-save";
import type { ReloadNotice, Startup } from "../session/session-state.logic";
import { createStore } from "../../../shared/store/store";
import { keyBarRunStore } from "../../../shared/key-bar/key-bar-store";
import { readFailureStore, runNoticedStore } from "../state/run-notice.adapter";
import { Toolbar } from "./Toolbar.container";
import { fakeNodeSession } from "../session/fake-session.adapter";
import { ProjectSaveProvider, useProjectSave } from "../state/useProjectSave";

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
    restartWarning: createStore(undefined),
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
/** 上の帯の中の testid を、並びの順に返す。 */
const testIds = (markup: string) =>
  [
    ...markup
      .slice(markup.indexOf("<header"), markup.indexOf("</header>"))
      .matchAll(/data-testid="([^"]+)"/g),
  ]
    .map(([, id]) => id)
    .filter((id) => !dialogTestIds.includes(id));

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

// constraint: 静的な描画は、配置を常に PC にするので、狭い配置は DOM に描いて読む
const narrowMarkup = (element: ReactElement) => {
  stubNarrowScreen();
  const { container, unmount } = render(<ToastProvider>{element}</ToastProvider>);
  const markup = container.innerHTML;
  unmount();
  stubWideScreen();
  return markup;
};

/** 保存の状態と「保存」を、状態の行とエディタのタブの帯と同じ条件で描く。 */
function SaveControls() {
  const save = useProjectSave();
  if (!save || save.hidden) return null;
  return (
    <>
      {!save.alert && <SaveStatus label={save.statusLabel} pending={save.pending} />}
      <SaveButton done={save.done} failed={save.failed} onSave={save.save} pending={save.pending} />
    </>
  );
}

/** 通知に残った「選ぶ」と同じように、ダイアログを開く操作を呼ぶ。 */
function ChooseProbe() {
  const save = useProjectSave();
  return <button aria-label="選ぶ" data-testid="choose" onClick={save?.choose} type="button" />;
}

function ToolbarWithSave({
  probe,
  ...props
}: ComponentProps<typeof Toolbar> & { probe?: ReactElement }) {
  return (
    <ProjectSaveProvider embedded={props.embedded} session={props.session}>
      <Toolbar {...props} />
      <SaveControls />
      {probe}
    </ProjectSaveProvider>
  );
}

describe("Toolbar", () => {
  beforeEach(stubWideScreen);

  it("狭い配置では、戻る、名前、実行、「…」のメニューを 1 段に並べ、起動し直すと初期の状態に戻すをヘッダに置かない", () => {
    const markup = narrowMarkup(
      <ToolbarWithSave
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
      "playground-code-header-list",
      "playground-code-project-name",
      "playground-code-run",
      "playground-code-menu",
      "playground-code-theme",
    ]);
    expect(markup).not.toContain("flex-wrap");
  });

  it("広い配置でも、名前、実行、「…」の順に並べ、初期の状態に戻すと保存の状態のヘルプをヘッダに置かない", () => {
    const markup = staticMarkup(
      <ToolbarWithSave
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
      "playground-code-run",
      "playground-code-menu",
    ]);
  });

  it.each([
    ["狭い", true],
    ["広い", false],
  ])("%s配置では、ヘッダの直下にライセンスのリンクを出さない", (_, narrow) => {
    const markup = staticMarkup(
      <ToolbarWithSave
        onShowLog={() => undefined}
        onShowKeys={() => undefined}
        shortcutsRef={{ current: {} }}
        embedded={false}
        narrow={narrow}
        session={fakeSession()}
      />,
    );
    expect(markup).not.toContain("/licenses/");
  });

  it("埋め込まない広い配置では、名前の前にロゴと一覧へ戻るリンクを置き、移動の目印にまとめる", () => {
    const markup = staticMarkup(
      <ToolbarWithSave
        onShowLog={() => undefined}
        onShowKeys={() => undefined}
        shortcutsRef={{ current: {} }}
        embedded={false}
        narrow={false}
        session={fakeSession()}
      />,
    );
    expect(testIds(markup)).toStrictEqual([
      "playground-header-logo",
      "playground-code-header-list",
      "playground-code-project-name",
      "playground-code-run",
      "playground-code-menu",
    ]);
    expect(markup).toContain('href="https://fukuemon.dev/playground"');
    expect(markup).toContain('href="https://fukuemon.dev/"');
    expect(
      /<div aria-label="サイト内ナビゲーション"[^>]*role="navigation">(.*?)<\/div>/.exec(
        markup,
      )?.[1],
    ).toContain("playground-code-header-list");
  });

  it("起動できなかったときは、保存の状態を出さず、メニューを残す", () => {
    const markup = narrowMarkup(
      <ToolbarWithSave
        onShowLog={() => undefined}
        onShowKeys={() => undefined}
        shortcutsRef={{ current: {} }}
        embedded={false}
        narrow
        session={fakeSession({ bootFailed: true })}
      />,
    );
    expect(markup).not.toContain("playground-code-save");
    expect(testIds(markup)).toStrictEqual([
      "playground-code-header-list",
      "playground-code-project-name",
      "playground-code-run",
      "playground-code-menu",
      "playground-code-theme",
    ]);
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
        <ToolbarWithSave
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
      <ToolbarWithSave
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
        <ToolbarWithSave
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
    const markup = narrowMarkup(
      <ToolbarWithSave
        onShowLog={() => undefined}
        onShowKeys={() => undefined}
        shortcutsRef={{ current: {} }}
        embedded={false}
        narrow
        session={fakeSession({ ...failedBoot, saveFailed: true })}
      />,
    );
    expect(markup).not.toContain("playground-code-save");
    expect(testIds(markup)).toStrictEqual([
      "playground-code-header-list",
      "playground-code-project-name",
      "playground-code-run",
      "playground-code-menu",
      "playground-code-theme",
    ]);
  });

  it("サンプルを開いたときは、名前をサンプルを切り替えるメニューにする", () => {
    const markup = narrowMarkup(
      <ToolbarWithSave
        onShowLog={() => undefined}
        onShowKeys={() => undefined}
        shortcutsRef={{ current: {} }}
        embedded={false}
        narrow
        session={fakeSession({ withSample: true })}
      />,
    );
    expect(testIds(markup)).toStrictEqual([
      "playground-code-header-list",
      "playground-code-sample-menu",
      "playground-code-run",
      "playground-code-menu",
      "playground-code-theme",
    ]);
    expect(markup).toContain("todo-app");
  });

  it("埋め込みでは、サンプルを開いても名前を文字のままにする", () => {
    const markup = staticMarkup(
      <ToolbarWithSave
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
          <ToolbarWithSave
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

describe("Toolbar のキーの列の「実行」の知らせ", () => {
  beforeEach(stubWideScreen);
  afterEach(() => {
    cleanup();
    runNoticedStore.set(false);
    readFailureStore.set(undefined);
  });

  it("起動のコマンドを始められなかったときは、Toast にも出すこと", async () => {
    const commandFailed = createStore(false);
    render(
      <ToastProvider>
        <ToolbarWithSave
          onShowLog={() => undefined}
          onShowKeys={() => undefined}
          shortcutsRef={{ current: {} }}
          embedded={false}
          narrow={false}
          session={{ ...fakeSession(), commandFailed }}
        />
        <ToastViewport testIds={{ toast: "toast" }} />
      </ToastProvider>,
    );
    await act(async () => keyBarRunStore.getSnapshot().code?.run());
    act(() => commandFailed.set(true));
    expect(screen.getByTestId("toast").textContent).toContain("起動コマンドを実行できませんでした");
  });
});

describe("Toolbar の「✕」", () => {
  beforeEach(stubWideScreen);
  afterEach(cleanup);

  const toolbar = () => (
    <ToastProvider>
      <ToolbarWithSave
        onShowLog={() => undefined}
        onShowKeys={() => undefined}
        shortcutsRef={{ current: {} }}
        embedded
        narrow={false}
        session={fakeSession()}
        article={{ project: "intro/hello", panes: [], pane: "editor" }}
      />
    </ToastProvider>
  );
  const closeButton = () => screen.queryByRole("button", { name: "コードの画面を閉じる" });

  it("記事が求めると右端に出し、押すと面を閉じるよう記事に求める", () => {
    const closePane = vi.spyOn(articleLink, "closePane").mockImplementation(() => undefined);
    onTestFinished(() => closePane.mockRestore());
    render(toolbar());
    act(() => {
      articleLink.receive({ type: "connect", version: 1, controlsPanes: false });
    });
    const before = closeButton();
    act(() => {
      articleLink.receive({ type: "place-close", version: 1, inFrame: true });
    });
    const button = closeButton();
    if (button) fireEvent.click(button);

    expect(before).toBeNull();
    expect(closePane).toHaveBeenCalledWith("intro/hello");
  });

  it("記事のバーがペインを切り替える接続では出さない", () => {
    render(toolbar());
    act(() => {
      articleLink.receive({ type: "connect", version: 1, controlsPanes: true });
      articleLink.receive({ type: "place-close", version: 1, inFrame: true });
    });

    expect(closeButton()).toBeNull();
  });
});

describe("Toolbar の手動の保存の知らせ", () => {
  beforeEach(() => {
    stubWideScreen();
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  const open = ({
    results,
    startup = { kind: "started" },
    overLimit = false,
  }: {
    results: readonly ManualSaveResult[];
    startup?: Startup;
    overLimit?: boolean;
  }) => {
    const session = fakeSession({ startup, overLimit });
    const saveFailed = createStore(false);
    const overLimitStore = createStore(overLimit);
    const save = vi.fn(async () => {
      const result = results[save.mock.calls.length - 1] ?? "saved";
      saveFailed.set(result === "failed");
      overLimitStore.set(result === "over-limit");
      return { result, reruns: false };
    });
    render(
      <ToastProvider>
        <ToolbarWithSave
          onShowLog={() => undefined}
          onShowKeys={() => undefined}
          shortcutsRef={{ current: {} }}
          embedded
          narrow={false}
          session={{ ...session, save, saveFailed, overLimit: overLimitStore }}
        />
        <ToastViewport testIds={{ toast: "toast" }} />
      </ToastProvider>,
    );
    const press = () =>
      act(async () => {
        fireEvent.click(screen.getByTestId("playground-code-save"));
        await vi.advanceTimersByTimeAsync(0);
      });
    const text = () => screen.queryByTestId("toast")?.textContent ?? "";
    const wait = () => act(() => vi.advanceTimersByTimeAsync(4_000));
    return { press, text, wait, saveFailed };
  };

  it("失敗、失敗、成功の後に 4 秒たっても、失敗の Toast は戻らない", async () => {
    const { press, text, wait } = open({ results: ["failed", "failed", "saved"] });
    await press();
    await press();
    await press();
    await wait();
    expect(text()).toBe("");
  });

  it("起動の間の失敗の Toast は、次の保存が通ると消える", async () => {
    const { press, text, wait } = open({
      results: ["failed", "saved"],
      startup: { kind: "installing", autoStart: false },
    });
    await press();
    const failed = text();
    await press();
    await wait();
    expect([failed.includes("保存できませんでした"), text()]).toStrictEqual([true, ""]);
  });

  it("起動の間の失敗の Toast は、自動保存が通ると消える", async () => {
    const { press, text, saveFailed } = open({
      results: ["failed"],
      startup: { kind: "installing", autoStart: false },
    });
    await press();
    await act(async () => saveFailed.set(false));
    expect(text()).toBe("");
  });

  /** 読み上げの領域に文が入った回数と、「今の状態」の題を見る。保存は finish まで終わらない。 */
  const openPending = ({
    result,
    embedded = true,
    saveFailed = false,
    overLimit = false,
    initialStartup = { kind: "installing", autoStart: false },
  }: {
    result: ManualSaveResult;
    embedded?: boolean;
    saveFailed?: boolean;
    overLimit?: boolean;
    initialStartup?: Startup;
  }) => {
    const startup = createStore<Startup>(initialStartup);
    const bootFailed = createStore(false);
    const failedStore = createStore(saveFailed);
    const conflictedStore = createStore(false);
    const overLimitStore = createStore(overLimit);
    let finish: () => void = () => undefined;
    let next = result;
    const save = vi.fn(async () => {
      await new Promise<void>((resolve) => (finish = resolve));
      return { result: next, reruns: false };
    });

    const added: string[] = [];
    const collect = (records: readonly MutationRecord[]) => {
      for (const record of records) {
        if (!(record.target instanceof Element)) continue;
        if (!record.target.matches('[role="alert"], [role="status"], output')) continue;
        for (const node of record.addedNodes) added.push(node.textContent ?? "");
      }
    };
    const observer = new MutationObserver(collect);
    observer.observe(document.body, { childList: true, subtree: true });
    onTestFinished(() => observer.disconnect());
    const announced = (title: string) => {
      collect(observer.takeRecords());
      return added.filter((text) => text.includes(title)).length;
    };

    function Notices() {
      const center = useNoticeCenter();
      return <ul data-testid="notices">{center?.items.map((item) => item.title).join()}</ul>;
    }
    render(
      <ToastProvider>
        <ToolbarWithSave
          onShowLog={() => undefined}
          onShowKeys={() => undefined}
          shortcutsRef={{ current: {} }}
          embedded={embedded}
          narrow={false}
          probe={<ChooseProbe />}
          session={{
            ...fakeSession(),
            conflicted: conflictedStore,
            startup,
            bootFailed,
            save,
            saveFailed: failedStore,
            overLimit: overLimitStore,
          }}
        />
        <Notices />
        <ToastViewport testIds={{ toast: "toast" }} />
      </ToastProvider>,
    );
    return {
      announced,
      press: () =>
        act(async () => {
          fireEvent.click(screen.getByTestId("playground-code-save"));
        }),
      boot: () => act(async () => startup.set({ kind: "started" })),
      reinstall: () => act(async () => startup.set({ kind: "installing", autoStart: false })),
      failBoot: () => act(async () => bootFailed.set(true)),
      // constraint: 同じ描画の中の同じ文は 1 件の読み上げにまとまるので、保存の状態を先に反映してから結末を返す
      settle: async (value: ManualSaveResult = result) => {
        await act(async () => {
          failedStore.set(value === "failed");
          overLimitStore.set(value === "over-limit");
          conflictedStore.set(value === "conflict");
        });
        await act(async () => {
          next = value;
          finish();
          await vi.advanceTimersByTimeAsync(0);
        });
      },
      conflict: (value: boolean) => act(async () => conflictedStore.set(value)),
      choose: () => act(async () => fireEvent.click(screen.getByTestId("choose"))),
      notices: () => screen.getByTestId("notices").textContent,
      toast: () => screen.queryByTestId("toast")?.textContent ?? "",
      wait: () => act(() => vi.advanceTimersByTimeAsync(4_000)),
    };
  };

  it.each([
    ["起動中に押し、起動の後に失敗する", { result: "failed" }, "保存できませんでした"],
    [
      "起動中に失敗した後、起動中に押し、起動の後に失敗する",
      { result: "failed", saveFailed: true },
      "保存できませんでした",
    ],
    [
      "起動中に超過した後、起動中に押し、起動の後に超過のままになる",
      { result: "over-limit", overLimit: true },
      "保存していません",
    ],
  ] as const)(
    "%sときは、1 回だけ読み上げ、次の保存が通るまで「お知らせ」に残す",
    async (_, state, title) => {
      const toolbar = openPending(state);
      await toolbar.press();
      await toolbar.boot();
      await toolbar.settle();
      expect([toolbar.announced(title), toolbar.notices()]).toStrictEqual([1, title]);
      await toolbar.press();
      await toolbar.settle("saved");
      await toolbar.wait();
      expect([toolbar.notices(), toolbar.toast()]).toStrictEqual(["", ""]);
    },
  );

  it.each([
    ["保存の失敗", { result: "failed", saveFailed: true }, "保存できませんでした"],
    ["上限の超過", { result: "over-limit", overLimit: true }, "保存していません"],
  ] as const)(
    "%sが出たまま押し、起動し直しで通知が一度消えるときは、登録し直した 1 回だけ読み上げる",
    async (_, state, title) => {
      const toolbar = openPending({ ...state, initialStartup: { kind: "started" } });
      const before = toolbar.announced(title);
      await toolbar.press();
      await toolbar.reinstall();
      await toolbar.boot();
      await toolbar.settle();
      expect(toolbar.announced(title) - before).toBe(1);
    },
  );

  it.each([
    ["保存の失敗", { result: "failed", saveFailed: true }, "保存できませんでした"],
    ["上限の超過", { result: "over-limit", overLimit: true }, "保存していません"],
  ] as const)(
    "%sが出たまま押し、結末まで通知が消えないときは、手動で 1 回読み上げる",
    async (_, state, title) => {
      const toolbar = openPending({ ...state, initialStartup: { kind: "started" } });
      const before = toolbar.announced(title);
      await toolbar.press();
      await toolbar.settle();
      expect(toolbar.announced(title) - before).toBe(1);
    },
  );

  it("単独のページで起動中に押し、起動に失敗した後に保存が失敗するときは、1 回読み上げる", async () => {
    const toolbar = openPending({ result: "failed", embedded: false });
    await toolbar.press();
    await toolbar.failBoot();
    await toolbar.settle();
    expect(toolbar.announced("保存できませんでした")).toBe(1);
  });

  it("起動の間の「選ぶ」の Toast は食い違いが解けると消え、その後の「選ぶ」は次の食い違いでダイアログを開かない", async () => {
    // constraint: jsdom は <dialog> の showModal と close を持たないので、open の属性だけを替える
    Object.assign(HTMLDialogElement.prototype, {
      showModal(this: HTMLDialogElement) {
        this.setAttribute("open", "");
      },
      close(this: HTMLDialogElement) {
        this.removeAttribute("open");
      },
    });
    onTestFinished(() => {
      cleanup();
      Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
      Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
    });
    const toolbar = openPending({ result: "conflict" });
    const dialog = () => screen.getByTestId("playground-code-other-tab-dialog");
    await toolbar.press();
    await toolbar.settle();
    const shown = toolbar.toast();
    await toolbar.conflict(false);
    expect([shown.includes("選ぶ"), toolbar.toast()]).toStrictEqual([true, ""]);
    await toolbar.choose();
    await toolbar.conflict(true);
    expect(dialog().hasAttribute("open")).toBe(false);
    await toolbar.choose();
    expect(dialog().hasAttribute("open")).toBe(true);
  });

  it("2 回目の上限の超過は Toast で知らせ、超過が解けると消える", async () => {
    const { press, text, wait } = open({
      results: ["over-limit", "saved"],
      overLimit: true,
    });
    await wait();
    await press();
    const over = text();
    await press();
    await wait();
    expect([over.includes("保存していません"), text()]).toStrictEqual([true, ""]);
  });
});
