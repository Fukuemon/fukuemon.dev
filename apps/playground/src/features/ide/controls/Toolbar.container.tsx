import { ConfirmDialog } from "@fukuemon/ui";
import { type ReactNode, type RefObject, useLayoutEffect } from "react";

import { SAMPLE_OPTIONS } from "../../../domain/samples/samples";
import { needsSwitchConfirm } from "../../../domain/project/sample-switch";
import { useKeyBarRun } from "../../../shared/key-bar/key-bar-store";
import { isRepeatClick } from "../../../shared/lib/repeat-click";
import { useTyping } from "../../../shared/layout/typing";
import { useNarrowWidth } from "../../../shared/layout/useLayoutMode";
import { BAND_CLASS } from "../../../shared/page-header/band";
import bandStyles from "../../../shared/page-header/band.module.css";
import { CloseButton } from "../../../shared/page-header/CloseButton";
import { PageHeader } from "../../../shared/page-header/PageHeader";
import {
  RowStart,
  useSiteMenuItems,
  useSiteMenuMaxBlockSize,
} from "../../../shared/page-header/SiteRow";
import { MenuWithHelp } from "../../../shared/page-header/MenuWithHelp";
import { ProjectName } from "../../../shared/page-header/ProjectName";
import { RunButton } from "../../../shared/page-header/RunButton";
import { SampleMenu } from "../../../shared/page-header/SampleMenu";
import { saveMenuItem } from "../../../shared/page-header/save-menu-item";
import { shortcutsMenuItem } from "../../../shared/page-header/shortcuts-menu-item";
import { type ShortcutActions, useShortcuts } from "../../../shared/lib/useShortcuts";
import { usePendingResetToast } from "../../../shared/notices/usePendingResetToast";
import { RESET_DIALOG_MARKS, RESET_DIALOG_TEST_IDS } from "../../../shared/page-header/test-ids";
import { ResetConfirmKeyGuard } from "../../../shared/page-header/ResetConfirmKeyGuard";
import { ThemeButton } from "../../../shared/theme/ThemeButton";
import { SAVE_HELP_LINES, resetConfirmMessage } from "../session/messages.logic";
import { OTHER_TAB_RESET_MESSAGE } from "../../../shared/lib/other-tab";
import type { NodeSession } from "../session/session.adapter";
import { useToolbarNotices } from "./ToolbarNotices.container";
import { useRunNotice } from "./useRunNotice";
import { useProjectSave } from "../state/useProjectSave";
import { useStore } from "../../../shared/store/useStore";
import {
  articleLink,
  type ArticlePane,
  type ArticleState,
} from "../../../infrastructure/article-link/article-connection";
import { nodeArticleState } from "./article-state.logic";
import { useArticleReport } from "../../../infrastructure/article-link/useArticleReport";
import { useToolbar } from "./useToolbar";

/**
 * ペインの上に置く帯。一覧へ戻る矢印、教材の名前、「実行」、「…」のメニューを 1 段に並べる。
 * 「保存」はエディタのタブの帯に、保存の状態は状態の行に置く。手動の保存のショートカットと、保存の通知はここで扱う。
 * 「保存」、「実行環境を再起動」、保存の状態のヘルプ、「初期の状態に戻す」、ライセンスのページは「…」に置く。ライセンスは新しいタブで開く。
 * PC の配置の単独のページはページのヘッダーになり、左端にロゴを置き、「…」に「記事」と明るさを足す。
 * 狭い配置の単独のページは、右端に明るさのボタンを置く。
 * 埋め込みのときは、ページのヘッダの代わりのツールバーとして出し、戻る矢印を置かない。
 * 記事が求めたときは、右端に面を閉じる「✕」を置く。
 * controlled のときは、「…」に「保存」を置かない。「実行」は、actionsInFrame でなければ記事のバーに任せる。
 * article を渡すと、記事と接続している間、状態を記事へ知らせる。
 */
export function Toolbar({
  session,
  title,
  embedded,
  narrow,
  onShowLog,
  onShowKeys,
  shortcutsRef,
  controlled = false,
  actionsInFrame = false,
  article,
}: {
  session: NodeSession;
  title?: ReactNode;
  embedded: boolean;
  /** 狭い配置のときは true にする。 */
  narrow: boolean;
  /** ログの出力を出すペインとタブに切り替える。 */
  onShowLog: () => void;
  /** 「キーの一覧」を開く。 */
  onShowKeys: () => void;
  /** エディタの keymap が呼ぶ操作を、ここに入れる。 */
  shortcutsRef: RefObject<ShortcutActions>;
  /** 記事のバーがペインを切り替えるときは true にする。 */
  controlled?: boolean;
  /** 記事が「実行」を枠の帯に出すよう求めたときは true にする。 */
  actionsInFrame?: boolean;
  /** 記事へ知らせる教材の ID、使えるペイン、選んでいるペイン。 */
  article?:
    | { project: string; panes: readonly ArticlePane[]; pane: ArticleState["pane"] }
    | undefined;
}) {
  const {
    busy,
    startup,
    canRun,
    hasSaved,
    versionChanged,
    saveFailed,
    overLimit,
    savePending,
    commandFailed,
    restartWarning,
    reloadNotice,
    terminalFetchFailures,
    terminalFetchFailureKind,
    running,
    run,
    restart,
    notifyResetting,
    runRef,
    confirming,
    pendingState,
    openConfirm,
    cancelConfirm,
    resetting,
    otherTabSaved,
    resetFailure,
    failedPaths,
    reset,
  } = useToolbar(session, narrow);

  const { typing } = useTyping();
  const siteItems = useSiteMenuItems(embedded);
  const menuMaxBlockSize = useSiteMenuMaxBlockSize(embedded);
  const installFailed = startup.kind === "install-failed";
  const installFetchFailure = startup.kind === "install-failed" ? startup.fetchFailure : undefined;
  const installTimedOut = startup.kind === "install-failed" && startup.timedOut === true;
  const projectSave = useProjectSave();
  if (!projectSave) throw new Error("ProjectSaveProvider の中で描く");
  const { save, hidden: saveHidden, alert: saveAlert, installing, choose } = projectSave;
  const connection = useStore(articleLink.connection);
  const closeInFrame = !!article && !!connection?.closeInFrame && !connection.controlsPanes;
  const workspace = useStore(session.workspace);
  const conflicted = useStore(session.conflicted);
  const bootFailed = useStore(session.bootFailed);
  const narrowWidth = useNarrowWidth();
  useArticleReport(
    article && {
      project: article.project,
      panes: article.panes,
      installing,
      closable: true,
      state: nodeArticleState({
        pane: article.pane,
        startup,
        bootFailed: bootFailed || workspace.reason !== undefined,
        booted: workspace.runtime !== undefined,
        busy,
        running,
        canRun,
        canSave: session.canSave,
        overLimit,
        saveFailed,
        conflicted,
        savePending,
      }),
    },
  );
  const actions: ShortcutActions = {
    save: () => {
      if (!saveHidden) save();
    },
    run: () => {
      if (!busy && canRun && !running) run();
      else notifyResetting();
    },
    help: onShowKeys,
  };
  useShortcuts(actions);
  const runDisabled = busy || !canRun;
  const runNotice = useRunNotice(session, run, onShowLog);
  useKeyBarRun("code", { run: runNotice.runWithNotice, disabled: runDisabled, loading: running });
  useLayoutEffect(() => {
    shortcutsRef.current = actions;
  });
  const pending = pendingState !== "none";
  usePendingResetToast({
    pending: pendingState === "pending",
    undo: session.pendingReset.undo,
    expire: () => void session.pendingReset.commit(),
  });
  useToolbarNotices({
    // constraint: 記事の枠は connect を受けるまで配置が決まらず、Toast を出すかは通知を登録したときの値で決まるので、理由を渡さない
    bootFailure: article && !connection ? undefined : workspace.reason,
    narrowWidth: narrow && narrowWidth,
    onSave: save,
    onChoose: choose,
    saveAlert,
    commandFailed,
    runNoticed: runNotice.noticed,
    installFailed,
    installFetchFailure,
    installTimedOut,
    terminalFetchFailures,
    terminalFetchFailureKind,
    reloadNotice,
    resetFailure,
    failedPaths,
    restartWarning,
    versionChanged: versionChanged && !pending,
    onRestart: restart,
    onShowLog,
    onResetRequest: openConfirm,
  });
  const band = BAND_CLASS[narrow ? "narrow" : "wide"];
  const licensesUrl = `/licenses/?material=${encodeURIComponent(session.materialId)}`;
  return (
    <div className={band.root}>
      {/* constraint: 入力中は帯を隠すので、題を帯の外に置く。帯の中のままだと、h1 が読み上げからも消える */}
      {typing && title}
      <PageHeader
        className={embedded ? band.header : `${band.header} ${bandStyles["standalone"]}`}
        data-element={embedded ? "ツールバー" : undefined}
        data-testid={embedded ? "playground-code-toolbar" : undefined}
        data-toast-avoid="top"
        hidden={typing}
      >
        {!embedded && <RowStart />}
        {!typing && title}
        <div className={bandStyles["course"]}>
          {embedded ? (
            <span className={bandStyles["embeddedName"]}>{session.projectName}</span>
          ) : session.sample ? (
            <SampleMenu
              currentId={session.sample.id}
              needsConfirm={needsSwitchConfirm({
                overLimit,
                saveFailed,
                savePending,
              })}
              beforeSwitch={() => {
                notifyResetting();
                return session.pendingReset.state.getSnapshot() === "none"
                  ? undefined
                  : session.pendingReset.commit({ leaving: true });
              }}
              options={SAMPLE_OPTIONS}
              projectName={session.projectName}
            />
          ) : (
            <ProjectName name={session.projectName} />
          )}
        </div>
        <div className={bandStyles["actions"]}>
          {(!controlled || actionsInFrame) && (
            <RunButton
              disabled={runDisabled}
              isLoading={running}
              onClick={() => run()}
              ref={runRef}
            />
          )}
          <MenuWithHelp
            hasHelp={!saveHidden}
            helpLines={SAVE_HELP_LINES}
            maxBlockSize={menuMaxBlockSize}
            items={[
              ...(saveHidden || controlled ? [] : [saveMenuItem(save)]),
              {
                id: "restart",
                label: "実行環境を再起動",
                onSelect: restart,
                isDisabled: busy,
                mark: {
                  "data-element": "メニューの「実行環境を再起動」",
                  "data-kind": "操作",
                },
                testId: "playground-code-menu-restart",
              },
              shortcutsMenuItem(onShowKeys),
              ...(hasSaved
                ? [
                    {
                      id: "reset",
                      label: "初期の状態に戻す",
                      onSelect: openConfirm,
                      isDanger: true,
                      isDisabled: busy || running || pending,
                      mark: {
                        "data-element": "メニューの「初期の状態に戻す」",
                        "data-kind": "操作" as const,
                      },
                      testId: "playground-code-menu-reset",
                    },
                  ]
                : []),
            ]}
            trailingItems={[
              {
                id: "licenses",
                label: "ライセンス",
                onSelect: () => {
                  window.open(licensesUrl, "_blank", "noopener,noreferrer");
                },
                mark: { "data-element": "メニューの「ライセンス」", "data-kind": "操作" },
                testId: "playground-code-menu-licenses",
              },
              ...siteItems,
            ]}
          />
          {!embedded && narrow && <ThemeButton density="compact" />}
          {closeInFrame && <CloseButton onClick={() => articleLink.closePane(article.project)} />}
        </div>
      </PageHeader>
      <ResetConfirmKeyGuard>
        <ConfirmDialog
          confirmLabel="初期の状態に戻す"
          isConfirming={resetting}
          isOpen={confirming}
          onCancel={cancelConfirm}
          onConfirm={(event?: { detail: number }) => {
            if (!isRepeatClick(event)) reset();
          }}
          marks={RESET_DIALOG_MARKS}
          testIds={RESET_DIALOG_TEST_IDS}
          title="初期の状態に戻しますか"
        >
          <span className={bandStyles["dialogBody"]}>
            <span>{resetConfirmMessage(session.project.database === true)}</span>
            {otherTabSaved && <span>{OTHER_TAB_RESET_MESSAGE}</span>}
            <span className={bandStyles["danger"]}>この操作は取り消せません。</span>
          </span>
        </ConfirmDialog>
      </ResetConfirmKeyGuard>
    </div>
  );
}
