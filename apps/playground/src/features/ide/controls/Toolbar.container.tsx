import { Button, ConfirmDialog, HelpButton, Link } from "@fukuemon/ui";
import { type ReactNode, type RefObject, useCallback, useLayoutEffect } from "react";

import { SAMPLE_OPTIONS } from "../../../domain/samples/samples";
import { saveStatusLabel } from "../../../domain/project/labels";
import { needsSwitchConfirm } from "../../../domain/project/sample-switch";
import { BAND_CLASS } from "../../../shared/page-header/band";
import bandStyles from "../../../shared/page-header/band.module.css";
import { ListBackLink, listMenuItem } from "../../../shared/page-header/ListBackLink";
import { MenuWithHelp } from "../../../shared/page-header/MenuWithHelp";
import { SampleMenu } from "../../../shared/page-header/SampleMenu";
import { SaveButton } from "../../../shared/page-header/SaveButton";
import { SaveHelpLines } from "../../../shared/page-header/SaveHelpLines";
import { shortcutsMenuItem } from "../../../shared/page-header/shortcuts-menu-item";
import { useNarrowWidth } from "../../../shared/layout/useLayoutMode";
import { type ShortcutActions, useShortcuts } from "../../../shared/lib/useShortcuts";
import { useManualSave } from "../../../shared/notices/useManualSave";
import { RESET_DIALOG_MARKS, RESET_DIALOG_TEST_IDS } from "../../../shared/page-header/test-ids";
import { SAVE_HELP_LINES, resetConfirmMessage } from "../session/messages.logic";
import type { NodeSession } from "../session/session.adapter";
import styles from "./Toolbar.module.css";
import { saveAlertNotice, useToolbarNotices } from "./ToolbarNotices.container";
import { useToolbar } from "./useToolbar";

/**
 * ペインの上に置く、プロジェクトの名前、初期の状態に戻す、保存の状態、実行のボタン。
 * 狭い配置では 1 段に収め、「実行環境を起動し直す」、保存の状態のヘルプ、「初期の状態に戻す」を「…」のメニューに入れる。
 * 広い配置では、「実行環境を起動し直す」を下のパネルのタブの並びに置く。
 * 埋め込みのときは、ページのヘッダの代わりのツールバーとして出す。
 * ライセンスのページへのリンクは、広い配置では保存の状態のヘルプの隣に、狭い配置では「…」のメニューに置く。新しいタブで開く。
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
  /** 狭い配置のときは true にする。「…」のメニューを置く。 */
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
    openConfirm,
    cancelConfirm,
    resetting,
    resetFailed,
    reset,
  } = useToolbar(session, narrow);

  const saveGroupRef = useCallback((group: HTMLSpanElement | null) => {
    if (group === null) return undefined;
    // constraint: 外れた後は activeElement が body になるので、ref の後始末で外れる前に見る。戻し先の参照は、まだ残っている「?」を返すので使わない
    return () => {
      if (!group.contains(document.activeElement)) return;
      document.querySelector<HTMLElement>('[data-notice-return="licenses"]')?.focus();
    };
  }, []);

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
    const outcome = await session.save().finally(() => {
      for (const unsubscribe of unsubscribes) unsubscribe();
    });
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
    versionChanged,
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
        {!embedded && !narrow && <ListBackLink />}
        {title}
        {!embedded && session.sample ? (
          <SampleMenu
            currentId={session.sample.id}
            needsConfirm={needsSwitchConfirm({
              overLimit,
              saveFailed,
              savePending,
            })}
            options={SAMPLE_OPTIONS}
            projectName={session.projectName}
          />
        ) : (
          <span className={band.name}>{session.projectName}</span>
        )}
        {!narrow && hasSaved && (
          <Button
            data-element="「初期の状態に戻す」ボタン"
            data-kind="操作"
            data-testid="playground-code-reset"
            disabled={busy || running}
            onClick={openConfirm}
            size="XS"
            variant="secondary"
          >
            初期の状態に戻す
          </Button>
        )}
        <div className={band.actions}>
          {!saveHidden && (
            <span className={bandStyles["saveGroup"]} data-notice-return="help" ref={saveGroupRef}>
              {saveAlert === undefined && (
                <span
                  className={bandStyles["saveStatus"]}
                  data-element="保存の状態"
                  data-testid="playground-code-save-status"
                >
                  {saveLabel}
                </span>
              )}
              {!narrow && (
                <HelpButton
                  density="compact"
                  label="保存の状態について"
                  marks={{
                    button: { "data-element": "保存の状態のヘルプ", "data-kind": "操作" },
                    panel: { "data-element": "保存の状態のヘルプの説明" },
                  }}
                  testIds={{ button: "playground-code-help", panel: "playground-code-help-text" }}
                >
                  <SaveHelpLines lines={SAVE_HELP_LINES} />
                </HelpButton>
              )}
            </span>
          )}
          {!narrow && (
            <span className={styles["licenses"]}>
              <span className={styles["licensesLink"]}>
                <Link
                  data-element="「ライセンス」リンク"
                  data-kind="操作"
                  data-notice-return="licenses"
                  data-testid="playground-code-licenses"
                  href={licensesUrl}
                  isExternal
                  isStandalone
                >
                  ライセンス
                </Link>
              </span>
            </span>
          )}
          {!saveHidden && (
            <SaveButton done={done} failed={saveFailed} onSave={save} pending={savePending} />
          )}
          <Button
            data-element="「実行」ボタン"
            data-kind="操作"
            data-testid="playground-code-run"
            disabled={busy || !canRun}
            isLoading={running}
            onClick={run}
            ref={runRef}
            size="XS"
          >
            実行
          </Button>
          {narrow && (
            <MenuWithHelp
              hasHelp={!saveHidden}
              helpLines={SAVE_HELP_LINES}
              items={[
                ...(embedded ? [] : [listMenuItem]),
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
                        isDisabled: busy || running,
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
          )}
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
