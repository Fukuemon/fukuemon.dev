import { type ActionMenuItem, HelpButton } from "@fukuemon/ui";
import type { ReactNode } from "react";

import { SAMPLE_OPTIONS, type Sample } from "../../domain/samples/samples";
import { BAND_CLASS } from "../../shared/page-header/band";
import bandStyles from "../../shared/page-header/band.module.css";
import { ListBackLink, listMenuItem } from "../../shared/page-header/ListBackLink";
import { MenuWithHelp } from "../../shared/page-header/MenuWithHelp";
import { SampleMenu } from "../../shared/page-header/SampleMenu";
import { SaveHelpLines } from "../../shared/page-header/SaveHelpLines";
import { shortcutsMenuItem } from "../../shared/page-header/shortcuts-menu-item";
import { SQL_SAVE_HELP_LINES } from "./messages.logic";

/**
 * 埋め込まない SQL だけの画面のページのヘッダ。広い配置では、題、プロジェクトの名前、「初期の状態に戻す」、保存の状態、保存の状態のヘルプを並べる。
 * 狭い配置では 1 段に収め、「初期の状態に戻す」と保存の状態のヘルプを「…」のメニューに入れる。
 */
export function SqlHeader({
  title,
  projectName,
  sampleMenu,
  saveLabel,
  saveHidden,
  saveButton,
  onShowKeys,
  reset,
  narrow,
}: {
  title?: ReactNode;
  projectName: string;
  sampleMenu: undefined | { sample: Sample; needsConfirm: boolean };
  saveLabel: string;
  /** 保存の通知を出していて、保存の状態を並べないときに true にする。 */
  saveHidden: boolean;
  saveButton: ReactNode;
  onShowKeys: () => void;
  reset: false | { button: ReactNode; menuItem: ActionMenuItem };
  narrow: boolean;
}) {
  const band = BAND_CLASS.narrow;
  return (
    <header
      className={narrow ? bandStyles["sqlNarrowHeader"] : bandStyles["sqlWideHeader"]}
      data-toast-avoid="top"
    >
      {!narrow && <ListBackLink />}
      {title}
      {sampleMenu ? (
        <SampleMenu
          currentId={sampleMenu.sample.id}
          needsConfirm={sampleMenu.needsConfirm}
          options={SAMPLE_OPTIONS}
          projectName={projectName}
        />
      ) : (
        <span className={narrow ? band.name : bandStyles["sqlWideName"]}>{projectName}</span>
      )}
      {!narrow && reset && reset.button}
      <div
        className={narrow ? band.actions : BAND_CLASS.wide.actions}
        data-notice-return={narrow ? undefined : "help"}
      >
        {!saveHidden && (
          <span
            className={bandStyles["saveStatus"]}
            data-element="保存の状態"
            data-testid="playground-code-save-status"
          >
            {saveLabel}
          </span>
        )}
        {saveButton}
        {narrow ? (
          <MenuWithHelp
            hasHelp
            helpLines={SQL_SAVE_HELP_LINES}
            items={[
              listMenuItem,
              shortcutsMenuItem(onShowKeys),
              ...(reset ? [reset.menuItem] : []),
            ]}
          />
        ) : (
          <HelpButton
            density="compact"
            label="保存の状態について"
            marks={{
              button: { "data-element": "保存の状態のヘルプ", "data-kind": "操作" },
              panel: { "data-element": "保存の状態のヘルプの説明" },
            }}
            testIds={{ button: "playground-code-help", panel: "playground-code-help-text" }}
          >
            <SaveHelpLines lines={SQL_SAVE_HELP_LINES} />
          </HelpButton>
        )}
      </div>
    </header>
  );
}
