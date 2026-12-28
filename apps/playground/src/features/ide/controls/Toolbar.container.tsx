import { ConfirmDialog } from "@fukuemon/ui";
import { type ReactNode, type RefObject, useLayoutEffect } from "react";

import { SAMPLE_OPTIONS } from "../../../domain/samples/samples";
import { saveStatusLabel } from "../../../domain/project/labels";
import { needsSwitchConfirm } from "../../../domain/project/sample-switch";
import { BAND_CLASS } from "../../../shared/page-header/band";
import bandStyles from "../../../shared/page-header/band.module.css";
import { ListBackLink } from "../../../shared/page-header/ListBackLink";
import { MenuWithHelp } from "../../../shared/page-header/MenuWithHelp";
import { ProjectName } from "../../../shared/page-header/ProjectName";
import { RunButton } from "../../../shared/page-header/RunButton";
import { SampleMenu } from "../../../shared/page-header/SampleMenu";
import { SaveButton } from "../../../shared/page-header/SaveButton";
import { shortcutsMenuItem } from "../../../shared/page-header/shortcuts-menu-item";
import { useNarrowWidth } from "../../../shared/layout/useLayoutMode";
import { type ShortcutActions, useShortcuts } from "../../../shared/lib/useShortcuts";
import { useManualSave } from "../../../shared/notices/useManualSave";
import { usePendingResetToast } from "../../../shared/notices/usePendingResetToast";
import { RESET_DIALOG_MARKS, RESET_DIALOG_TEST_IDS } from "../../../shared/page-header/test-ids";
import { SAVE_HELP_LINES, resetConfirmMessage } from "../session/messages.logic";
import type { NodeSession } from "../session/session.adapter";
import { saveAlertNotice, useToolbarNotices } from "./ToolbarNotices.container";
import { useToolbar } from "./useToolbar";

/**
 * ペインの上に置く帯。一覧へ戻る矢印、教材の名前、保存の状態と「保存」、「実行」、「…」のメニューを 1 段に並べる。
 * 「実行環境を起動し直す」、保存の状態のヘルプ、「初期の状態に戻す」、ライセンスのページは「…」に置く。ライセンスは新しいタブで開く。
 * 埋め込みのときは、ページのヘッダの代わりのツールバーとして出し、戻る矢印を置かない。
 */
export function Toolbar({
  session,
  title,
  embedded,
  narrow,
  onShowLog,
  onShowKeys,
  shortcutsRef,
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
}) {
  const {
    busy,
    startup,
    canRun,
    hasSaved,
    versionChanged,
    bootNotice,
    saveFailed,
    overLimit,
    savePending,
    savedAt,
    commandFailed,
    restartReadFailed,
    bootFailed,
    reloadNotice,
    installWarning,
    running,
    run,
    runRef,
    confirming,
    pendingState,
    openConfirm,
    cancelConfirm,
    resetting,
    resetFailed,
    reset,
  } = useToolbar(session, narrow);

  const installFailed = startup.kind === "install-failed";
  // constraint: 記事の枠は起動に失敗しても編集して保存するので、保存の状態を出し続ける。起動に失敗した後も startup は installing のままである
  const saveHidden = bootFailed && !embedded;
  const installing = startup.kind === "installing" && !bootFailed;
  const saveAlert = saveAlertNotice({
    hidden: saveHidden,
    canSave: session.canSave,
    installing,
    overLimit,
    saveFailed,
  });
  const { save, done } = useManualSave(async () => {
    const isInstalling = () =>
      session.startup.getSnapshot().kind === "installing" && !session.bootFailed.getSnapshot();
    const noticeTitle = () =>
      saveAlertNotice({
        hidden: session.bootFailed.getSnapshot() && !embedded,
        canSave: session.canSave,
        installing: isInstalling(),
        overLimit: session.overLimit.getSnapshot(),
        saveFailed: session.saveFailed.getSnapshot(),
      })?.title;
    const pressedTitle = noticeTitle();
    let kept = pressedTitle !== undefined;
    // constraint: 描画はまとまることがあるので、通知が途切れたかは Store の変化ごとに見る
    const unsubscribes = [
      session.startup,
      session.bootFailed,
      session.saveFailed,
      session.overLimit,
    ].map((store) =>
      store.subscribe(() => {
        if (noticeTitle() !== pressedTitle) kept = false;
      }),
    );
    const wasPending = session.pendingReset.state.getSnapshot() !== "none";
    const outcome = await session.save().finally(() => {
      for (const unsubscribe of unsubscribes) unsubscribe();
    });
    // constraint: 確定できずにやめた保存は、知らせない
    if (wasPending && outcome.result === "failed") return { ...outcome, failure: undefined };
    const { result } = outcome;
    const resultNotice = saveAlertNotice({
      hidden: false,
      canSave: result !== "unavailable",
      installing: false,
      overLimit: result === "over-limit",
      saveFailed: result === "failed",
    });
    // constraint: 保存の通知は出た時に 1 回だけ読み上げるので、押した時から出たままの失敗と、通知を出さない起動の間と起動の失敗の後の失敗は、ここで知らせる。途中で一度消えた通知は、登録し直したときに読み上げる
    const silent =
      isInstalling() ||
      (session.bootFailed.getSnapshot() && !embedded) ||
      result === "unavailable" ||
      (kept && resultNotice?.title === pressedTitle);
    const alert = silent ? resultNotice : undefined;
    // constraint: 通知の id を渡すので、次の保存が通ると、通知と一緒にこの Toast も消える
    return { ...outcome, failure: alert && { id: "save", ...alert } };
  }, [session.saveFailed, session.overLimit]);
  const actions: ShortcutActions = {
    save: () => {
      if (!saveHidden) save();
    },
    run: () => {
      if (!busy && canRun && !running) run();
    },
    help: onShowKeys,
  };
  useShortcuts(actions);
  useLayoutEffect(() => {
    shortcutsRef.current = actions;
  });
  const compact = useNarrowWidth();
  const pending = pendingState !== "none";
  usePendingResetToast({
    pending: pendingState === "pending",
    undo: session.pendingReset.undo,
    expire: () => void session.pendingReset.commit(),
  });
  useToolbarNotices({
    onSave: save,
    saveAlert,
    bootNotice,
    commandFailed,
    installFailed,
    installWarning,
    reloadNotice,
    resetFailed,
    restartReadFailed,
    versionChanged: versionChanged && !pending,
    onRestart: () => void session.restart(),
    onShowLog,
    onResetRequest: openConfirm,
  });
  const saveLabel = saveStatusLabel({
    canSave: session.canSave,
    installing,
    overLimit,
    saveFailed,
    pending: savePending,
    savedAt,
    compact,
  });

  const band = BAND_CLASS[narrow ? "narrow" : "wide"];
  const licensesUrl = `/licenses/?material=${encodeURIComponent(session.materialId)}`;
  return (
    <div className={band.root}>
      <header
        className={band.header}
        data-element={embedded ? "ツールバー" : undefined}
        data-testid={embedded ? "playground-code-toolbar" : undefined}
        data-toast-avoid="top"
      >
        {!embedded && <ListBackLink />}
        {title}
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
              beforeSwitch={() =>
                session.pendingReset.state.getSnapshot() === "none"
                  ? undefined
                  : session.pendingReset.commit({ leaving: true })
              }
              options={SAMPLE_OPTIONS}
              projectName={session.projectName}
            />
          ) : (
            <ProjectName name={session.projectName} />
          )}
        </div>
        <div className={bandStyles["actions"]}>
          {!saveHidden && (
            <span className={bandStyles["saveGroup"]}>
              {saveAlert === undefined && (
                <span
                  className={bandStyles["saveStatus"]}
                  data-element="保存の状態"
                  data-testid="playground-code-save-status"
                >
                  {saveLabel}
                </span>
              )}
              <SaveButton done={done} failed={saveFailed} onSave={save} pending={savePending} />
            </span>
          )}
          <RunButton
            disabled={busy || !canRun}
            isLoading={running}
            narrow={narrow}
            onClick={run}
            ref={runRef}
          />
          <MenuWithHelp
            hasHelp={!saveHidden}
            helpLines={SAVE_HELP_LINES}
            items={[
              {
                id: "restart",
                label: "実行環境を起動し直す",
                onSelect: () => void session.restart(),
                isDisabled: busy,
                mark: {
                  "data-element": "メニューの「実行環境を起動し直す」",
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
            ]}
          />
        </div>
      </header>
      <ConfirmDialog
        confirmLabel="初期の状態に戻す"
        isConfirming={resetting}
        isOpen={confirming}
        onCancel={cancelConfirm}
        onConfirm={reset}
        marks={RESET_DIALOG_MARKS}
        testIds={RESET_DIALOG_TEST_IDS}
        title="初期の状態に戻しますか"
      >
        <span className={bandStyles["dialogBody"]}>
          <span>{resetConfirmMessage(session.project.database === true)}</span>
          <span className={bandStyles["danger"]}>この操作は取り消せません。</span>
        </span>
      </ConfirmDialog>
    </div>
  );
}
