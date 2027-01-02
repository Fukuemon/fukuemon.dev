// @vitest-environment jsdom
import { type NoticeItem, ToastProvider, ToastViewport, useNoticeCenter } from "@fukuemon/ui";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SUPPORTED_BROWSERS } from "../session/messages.logic";
import { saveAlertNotice } from "../state/useProjectSave";
import { useToolbarNotices } from "./ToolbarNotices.container";

type Input = Parameters<typeof useToolbarNotices>[0];

const quiet: Input = {
  saveAlert: undefined,
  reloadNotice: undefined,
  terminalFetchFailures: 0,
  terminalFetchFailureKind: undefined,
  installFailed: false,
  installFetchFailure: undefined,
  installTimedOut: false,
  restartWarning: undefined,
  commandFailed: false,
  resetFailure: undefined,
  failedPaths: [],
  versionChanged: false,
  narrowWidth: false,
  onRestart: () => undefined,
  onShowLog: () => undefined,
  onSave: () => undefined,
  onResetRequest: () => undefined,
};

const saveState = {
  hidden: false,
  canSave: true,
  installing: false,
  overLimit: false,
  saveFailed: false,
};

function renderNotices(input: Partial<Input>) {
  const latest: { items: readonly NoticeItem[] } = { items: [] };
  function Probe({ input }: { input: Partial<Input> }) {
    useToolbarNotices({ ...quiet, ...input });
    const center = useNoticeCenter();
    useLayoutEffect(() => {
      latest.items = center?.items ?? [];
    });
    return null;
  }
  const tree = (next: Partial<Input>) => (
    <ToastProvider>
      <Probe input={next} />
      <ToastViewport testIds={{ toast: "toast" }} />
    </ToastProvider>
  );
  const { rerender } = render(tree(input));
  return Object.assign(latest, { rerender: (next: Partial<Input>) => rerender(tree(next)) });
}

/** 読み上げの領域で text を読んでいる要素の役割。 */
const spokenRoles = (text: string) =>
  [...document.querySelectorAll('[role="alert"] > span, output > span')]
    .filter((element) => element.textContent === text)
    .map((element) => element.parentElement?.getAttribute("role") ?? "status");

afterEach(cleanup);

describe("実行環境を動かせない理由の通知", () => {
  it.each(["unsupported-engine", "not-isolated"] as const)("%s のときは登録する", (bootFailure) => {
    const latest = renderNotices({ bootFailure });
    expect(latest.items.map(({ kind, label, message }) => [kind, label, message])).toStrictEqual([
      ["danger", "このブラウザでは実行できません", SUPPORTED_BROWSERS],
    ]);
  });

  it.each([undefined, "timeout", "failed"] as const)("%s のときは登録しない", (bootFailure) => {
    expect(renderNotices({ bootFailure, narrowWidth: true }).items).toStrictEqual([]);
  });

  it.each([
    [true, 1],
    [false, 0],
  ])("幅が狭いかが %s のとき、Toast は %d 件出す", (narrowWidth, count) => {
    renderNotices({ bootFailure: "unsupported-engine", narrowWidth });
    expect(screen.queryAllByTestId("toast")).toHaveLength(count);
  });

  it("Toast を閉じた後に幅が変わっても、出し直さない", async () => {
    const bootFailure = "unsupported-engine";
    const latest = renderNotices({ bootFailure, narrowWidth: true });
    fireEvent.click(within(screen.getByTestId("toast")).getByRole("button"));
    await waitFor(() => expect(screen.queryByTestId("toast")).toBeNull());

    latest.rerender({ bootFailure, narrowWidth: false });
    latest.rerender({ bootFailure, narrowWidth: true });

    expect(screen.queryByTestId("toast")).toBeNull();
    expect(latest.items).toHaveLength(1);
  });

  it("理由が無くなると、通知と、閉じる前の Toast を消す", async () => {
    const latest = renderNotices({ bootFailure: "unsupported-engine", narrowWidth: true });
    expect(screen.queryAllByTestId("toast")).toHaveLength(1);

    latest.rerender({ narrowWidth: true });

    await waitFor(() => expect(screen.queryByTestId("toast")).toBeNull());
    expect(latest.items).toStrictEqual([]);
  });
});

describe("キーの列の「実行」で始めた実行の失敗の通知", () => {
  it.each([
    ["起動のコマンドを始められない", { commandFailed: true }, 1],
    ["npm install の失敗", { installFailed: true }, 1],
    ["npm install の取得の失敗", { installFailed: true, installFetchFailure: "registry" }, 1],
    ["npm install の時間切れ", { installFailed: true, installTimedOut: true }, 0],
    ["動かせないブラウザ", { bootFailure: "not-isolated" }, 1],
  ] as const)("%s ときは、知らせている間だけ Toast を出すこと", (_name, failure, count) => {
    renderNotices({ ...failure, runNoticed: true });
    expect(screen.queryAllByTestId("toast")).toHaveLength(count);
    cleanup();
    const latest = renderNotices({ ...failure, runNoticed: false });
    expect(screen.queryAllByTestId("toast")).toHaveLength(0);
    expect(latest.items).toHaveLength(1);
  });
});

const TONE_LABEL = { warning: "注意", info: "お知らせ" } as const;

describe("続く状態の通知", () => {
  it.each([
    [
      "保存の失敗",
      { saveFailed: true },
      "保存できませんでした",
      "「保存」を押して、もう一度試してください。",
    ],
    [
      "保存の上限",
      { overLimit: true },
      "保存していません",
      "ファイルが 1,000 個か 10 MB を超えたため、自動保存を停止しています。この後の変更はタブを閉じると消えます。",
    ],
    [
      "保存できないブラウザ",
      { canSave: false },
      "保存できません",
      "このブラウザでは保存できません。変更はこのタブを閉じると消えます。",
    ],
  ])("%sは、Toast と状態の行の両方に出す", (_, state, title, message) => {
    const latest = renderNotices({ saveAlert: saveAlertNotice({ ...saveState, ...state }) });
    expect(latest.items.map(({ action, ...item }) => item)).toStrictEqual([
      { id: "save", kind: "danger", label: title, title, message },
    ]);
    expect(screen.getByTestId("toast").textContent).toContain(message);
    expect(spokenRoles(`失敗: ${title} ${message}`)).toStrictEqual(["alert"]);
  });

  it.each([
    [
      "起動コマンドの失敗",
      { commandFailed: true },
      "danger",
      "起動できませんでした",
      "起動コマンドを実行できませんでした",
      "実行環境が停止している可能性があります。再起動してから、もう一度実行してください。",
      "実行環境を再起動",
    ],
    [
      "npm install の失敗",
      { installFailed: true },
      "danger",
      "npm install が失敗しました",
      "npm install が失敗しました",
      "ログで原因を確認し、ファイルを直してから、実行環境を再起動してください。",
      "ログを見る",
    ],
    [
      "作業ディレクトリの読み取り失敗",
      { restartWarning: "read-failed" },
      "warning",
      "ファイルを確認",
      "作業ディレクトリを読み込めませんでした",
      "再起動する直前の変更が残っていないことがあります。ファイルを確認してください。",
      undefined,
    ],
    [
      "起動し直す前の書き込みが終わらない",
      { restartWarning: "write-unfinished" },
      "warning",
      "ファイルを確認",
      "直前の変更の書き込みが終わりませんでした",
      "再起動する直前の変更が残っていないことがあります。ファイルを確認してください。",
      undefined,
    ],
    [
      "registry にないパッケージで失敗した npm install",
      { installFailed: true, installFetchFailure: "source" },
      "danger",
      "このパッケージは追加できません",
      "このパッケージは追加できません",
      "追加できるのは npm の registry にあるパッケージだけです。git や URL を指定した依存は取得できません。package.json に足した行を消してから、実行環境を再起動してください。",
      "ログを見る",
    ],
    [
      "registry に届かず失敗した npm install",
      { installFailed: true, installFetchFailure: "registry" },
      "danger",
      "パッケージを取得できませんでした",
      "パッケージを取得できませんでした",
      "npm の registry から取得できませんでした。ネットワークの接続を確認し、時間を置いてから、実行環境を再起動してください。",
      "ログを見る",
    ],
    [
      "上限で止めた npm install",
      { installFailed: true, installTimedOut: true },
      "danger",
      "npm install が終わりませんでした",
      "npm install が終わりませんでした",
      "180 秒待っても終わらないので、止めました。編集した内容は残っています。package.json に依存を足した場合は、足した行を消してから、実行環境を再起動してください。",
      "ログを見る",
    ],
    [
      "記事のコードの更新",
      { versionChanged: true },
      "info",
      "記事のコードが更新されました",
      "記事のコードが新しくなりました",
      "前に保存したファイルを開いています。新しいコードで始めるときは、初期の状態に戻してください。",
      "初期の状態に戻す",
    ],
  ] as const)("%sは、状態の行だけに出す", (_, state, kind, label, title, message, actionLabel) => {
    const latest = renderNotices(state);
    expect(
      latest.items.map((item) => [
        item.kind,
        item.label,
        item.title,
        item.message,
        item.action?.label,
      ]),
    ).toStrictEqual([[kind, label, title, message, actionLabel]]);
    expect(screen.queryByTestId("toast")).toBeNull();
    const [spokenKind, role] = kind === "danger" ? ["失敗", "alert"] : [TONE_LABEL[kind], "status"];
    expect(spokenRoles(`${spokenKind}: ${title} ${message}`)).toStrictEqual([role]);
  });

  it("復帰の操作は、対応する処理を呼ぶ", () => {
    const onRestart = vi.fn();
    const onShowLog = vi.fn();
    const onResetRequest = vi.fn();
    const latest = renderNotices({
      commandFailed: true,
      installFailed: true,
      versionChanged: true,
      onRestart,
      onShowLog,
      onResetRequest,
    });
    for (const item of latest.items) item.action?.onAction();
    expect([onRestart, onShowLog, onResetRequest].map((fn) => fn.mock.calls.length)).toStrictEqual([
      1, 1, 1,
    ]);
  });
});

describe("当てられなかった書き換え", () => {
  it.each([
    [["a.js"], "「a.js」の変更は"],
    [["a.js", "b.js", "c.js"], "「a.js」ほか 2 件の変更は"],
  ])("%j はファイル名を添えた失敗の知らせを出し、件数に残さない", (failedPaths, subject) => {
    const latest = renderNotices({ failedPaths });
    const title = "一部の変更を反映できませんでした";
    const message = `初期の状態に戻している間の${subject}、反映されていません。内容を確かめて、もう一度操作してください。`;

    expect(screen.getByTestId("toast").textContent).toContain(title);
    expect(screen.getByTestId("toast").textContent).toContain(message);
    expect(latest.items).toStrictEqual([]);
    expect(spokenRoles(`失敗: ${title} ${message}`)).toStrictEqual(["alert"]);
  });
});

describe("Toast だけの通知", () => {
  it.each([
    [
      "初期の状態に戻せない",
      { resetFailure: "other" },
      "初期の状態に戻せませんでした",
      "保存したファイルを削除できませんでした。ファイルは前のままです。",
      "失敗",
      "alert",
    ],
    [
      "別のタブが DB を使っていて戻せない",
      { resetFailure: "in-use" },
      "初期の状態に戻せませんでした",
      "この教材の DB を別のタブで使っているため、消せません。ファイルと DB は前のままです。「このタブで使う」を押してから、もう一度「初期の状態に戻す」を押してください。",
      "失敗",
      "alert",
    ],
    [
      "読み込み直し（ファイルあり）",
      { reloadNotice: "restored" },
      "メモリ不足で再読み込みしました",
      "保存したファイルは残っています。node_modules、ログ、動いていたサーバーは消えました。",
      "注意",
      "status",
    ],
    [
      "読み込み直し（ファイルなし）",
      { reloadNotice: "missing" },
      "メモリ不足で再読み込みしました",
      "保存したファイルは残っていませんでした。node_modules、ログ、動いていたサーバーも消えました。",
      "注意",
      "status",
    ],
    [
      "ターミナルで registry にないパッケージを追加できない",
      { terminalFetchFailures: 1, terminalFetchFailureKind: "source" },
      "パッケージは追加できませんでした",
      "追加できるのは npm の registry にあるパッケージだけです。git や URL を指定した依存は取得できません。",
      "注意",
      "status",
    ],
    [
      "ターミナルで registry に届かない",
      { terminalFetchFailures: 1, terminalFetchFailureKind: "registry" },
      "パッケージを取得できませんでした",
      "npm の registry から取得できませんでした。ネットワークの接続を確認し、時間を置いてから、もう一度実行してください。サンプルが起動しなくなったときは、「…」から「実行環境を再起動」を押してください。",
      "注意",
      "status",
    ],
  ] as const)("%sは、件数に残さない", (_, state, title, message, kind, role) => {
    const latest = renderNotices(state);
    const toast = screen.getByTestId("toast");
    expect(toast.textContent).toContain(title);
    expect(toast.textContent).toContain(message);
    expect(latest.items).toStrictEqual([]);
    expect(spokenRoles(`${kind}: ${title} ${message}`)).toStrictEqual([role]);
  });
});

describe("閉じた Toast", () => {
  it("ターミナルで次の失敗が起きると、出し直す", () => {
    function Probe({ failures }: { failures: number }) {
      useToolbarNotices({
        ...quiet,
        terminalFetchFailures: failures,
        terminalFetchFailureKind: "source",
      });
      return null;
    }
    const tree = (failures: number) => (
      <ToastProvider>
        <Probe failures={failures} />
        <ToastViewport testIds={{ toast: "toast", close: "close" }} />
      </ToastProvider>
    );
    const { rerender } = render(tree(1));
    fireEvent.click(screen.getByTestId("close"));
    expect(screen.queryByTestId("toast")).toBeNull();
    rerender(tree(2));
    expect(screen.getByTestId("toast").textContent).toContain("パッケージは追加できませんでした");
  });
});

describe("saveAlertNotice", () => {
  it.each([
    ["保存できないブラウザで開いた", { canSave: false }],
    ["上限を超えた", { overLimit: true }],
    ["保存に失敗した", { saveFailed: true }],
  ])("保存の状態を出さない配置で%sときは、通知を作らない", (_, state) => {
    expect(saveAlertNotice({ ...saveState, ...state, hidden: true })).toBeUndefined();
  });

  it("起動の間は、保存できないブラウザだけを知らせる", () => {
    expect(
      [{ overLimit: true }, { saveFailed: true }, { canSave: false }].map(
        (state) => saveAlertNotice({ ...saveState, ...state, installing: true })?.title,
      ),
    ).toStrictEqual([undefined, undefined, "保存できません"]);
  });
});
