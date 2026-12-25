import { Button, ConfirmDialog, HelpButton, Link } from "@fukuemon/ui";
import type { ReactNode } from "react";

import { SAMPLE_OPTIONS } from "../../domain/samples/samples";
import { saveStatusLabel } from "../../domain/project/labels";
import { needsSwitchConfirm } from "../../domain/project/sample-switch";
import { BAND_CLASS } from "../../shared/page-header/band";
import bandStyles from "../../shared/page-header/band.module.css";
import { ListBackLink, listMenuItem } from "../../shared/page-header/ListBackLink";
import { MenuWithHelp } from "../../shared/page-header/MenuWithHelp";
import { SampleMenu } from "../../shared/page-header/SampleMenu";
import { SaveHelpLines } from "../../shared/page-header/SaveHelpLines";
import { RESET_DIALOG_TEST_IDS } from "../../shared/page-header/test-ids";
import { SAVE_HELP_LINES, resetConfirmMessage } from "./messages.logic";
import type { NodeSession } from "./session.adapter";
import styles from "./Toolbar.module.css";
import { ToolbarNotices } from "./ToolbarNotices.container";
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
}: {
  session: NodeSession;
  title?: ReactNode;
  embedded: boolean;
  /** 狭い配置のときは true にする。「…」のメニューを置き、npm install の失敗をエディタの上にも出す。 */
  narrow: boolean;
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

  const band = BAND_CLASS[narrow ? "narrow" : "wide"];
  const licensesUrl = `/licenses/?material=${encodeURIComponent(session.materialId)}`;
  return (
    <div className={band.root}>
      <header
        className={band.header}
        data-testid={embedded ? "playground-code-toolbar" : undefined}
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
          {!bootFailed && (
            <span className={bandStyles["saveGroup"]}>
              <output
                className={bandStyles["saveStatus"]}
                data-testid="playground-code-save-status"
              >
                {saveStatusLabel({
                  canSave: session.canSave,
                  installing: startup.kind === "installing",
                  overLimit,
                  saveFailed,
                })}
              </output>
              {!narrow && (
                <HelpButton
                  density="compact"
                  label="保存の状態について"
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
          <Button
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
              hasHelp={!bootFailed}
              helpLines={SAVE_HELP_LINES}
              items={[
                ...(embedded ? [] : [listMenuItem]),
                {
                  id: "restart",
                  label: "実行環境を起動し直す",
                  onSelect: () => void session.restart(),
                  isDisabled: busy,
                  testId: "playground-code-menu-restart",
                },
                ...(hasSaved
                  ? [
                      {
                        id: "reset",
                        label: "初期の状態に戻す",
                        onSelect: openConfirm,
                        isDanger: true,
                        isDisabled: busy || running,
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
                  testId: "playground-code-menu-licenses",
                },
              ]}
            />
          )}
        </div>
        <ToolbarNotices
          bootNotice={bootNotice}
          commandFailed={commandFailed}
          installFailed={narrow && startup.kind === "install-failed"}
          installWarning={installWarning}
          reloadNotice={reloadNotice}
          resetFailed={resetFailed}
          restartReadFailed={restartReadFailed}
          versionChanged={versionChanged}
        />
      </header>
      <ConfirmDialog
        confirmLabel="初期の状態に戻す"
        isConfirming={resetting}
        isOpen={confirming}
        onCancel={cancelConfirm}
        onConfirm={reset}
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
