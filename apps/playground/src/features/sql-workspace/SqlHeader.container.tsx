import { type ActionMenuItem, HelpButton } from "@fukuemon/ui";
import type { ReactNode } from "react";

import { SAMPLE_OPTIONS, type Sample } from "../../data/samples/samples";
import { BAND_CLASS } from "../../shared/page-header/band";
import { ListBackLink, listMenuItem } from "../../shared/page-header/ListBackLink";
import { MenuWithHelp } from "../../shared/page-header/MenuWithHelp";
import { SampleMenu } from "../../shared/page-header/SampleMenu";
import { SaveHelpLines } from "../../shared/page-header/SaveHelpLines";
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
  reset,
  narrow,
}: {
  title?: ReactNode;
  projectName: string;
  sampleMenu: undefined | { sample: Sample; needsConfirm: boolean };
  saveLabel: string;
  reset: false | { button: ReactNode; menuItem: ActionMenuItem };
  narrow: boolean;
}) {
  const band = BAND_CLASS.narrow;
  return (
    <header
      className={
        narrow
          ? "flex min-h-11 items-center gap-2 px-1.5"
          : "flex min-h-11 flex-wrap items-center gap-x-3 gap-y-2 px-1.5"
      }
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
        <span
          className={narrow ? band.name : "min-w-0 truncate text-body-compact text-text-secondary"}
        >
          {projectName}
        </span>
      )}
      {!narrow && reset && reset.button}
      <div className={narrow ? band.actions : BAND_CLASS.wide.actions}>
        <output
          className="text-body-compact whitespace-nowrap text-text-secondary"
          data-testid="playground-code-save-status"
        >
          {saveLabel}
        </output>
        {narrow ? (
          <MenuWithHelp
            hasHelp
            helpLines={SQL_SAVE_HELP_LINES}
            items={reset ? [listMenuItem, reset.menuItem] : [listMenuItem]}
          />
        ) : (
          <HelpButton
            density="compact"
            label="保存の状態について"
            testIds={{ button: "playground-code-help", panel: "playground-code-help-text" }}
          >
            <SaveHelpLines lines={SQL_SAVE_HELP_LINES} />
          </HelpButton>
        )}
      </div>
    </header>
  );
}
