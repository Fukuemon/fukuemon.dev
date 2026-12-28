import type { ActionMenuItem } from "@fukuemon/ui";
import type { ReactNode, Ref } from "react";

import { SAMPLE_OPTIONS, type Sample } from "../../domain/samples/samples";
import { BAND_CLASS } from "../../shared/page-header/band";
import bandStyles from "../../shared/page-header/band.module.css";
import { ListBackLink } from "../../shared/page-header/ListBackLink";
import { MenuWithHelp } from "../../shared/page-header/MenuWithHelp";
import { ProjectName } from "../../shared/page-header/ProjectName";
import { RunButton } from "../../shared/page-header/RunButton";
import { SampleMenu } from "../../shared/page-header/SampleMenu";
import { shortcutsMenuItem } from "../../shared/page-header/shortcuts-menu-item";
import { SQL_SAVE_HELP_LINES } from "./messages.logic";

/**
 * 埋め込まない SQL だけの画面のページのヘッダ。一覧へ戻る矢印、教材の名前、保存の状態と「保存」、「実行」、「…」のメニューを 1 段に並べる。
 * 保存の状態のヘルプと「初期の状態に戻す」は「…」に置く。
 */
export function SqlHeader({
  title,
  projectName,
  sampleMenu,
  saveLabel,
  saveHidden,
  saveButton,
  onShowKeys,
  onRun,
  running,
  runButtonRef,
  reset,
  narrow,
}: {
  title?: ReactNode;
  projectName: string;
  sampleMenu:
    | undefined
    | {
        sample: Sample;
        needsConfirm: boolean;
        beforeSwitch: () => Promise<boolean> | undefined;
      };
  saveLabel: string;
  /** 保存の通知を出していて、保存の状態を並べないときに true にする。 */
  saveHidden: boolean;
  saveButton: ReactNode;
  onShowKeys: () => void;
  /** 入力欄の SQL を実行する。 */
  onRun: () => void;
  running: boolean;
  runButtonRef: Ref<HTMLButtonElement>;
  reset: false | ActionMenuItem;
  narrow: boolean;
}) {
  const band = BAND_CLASS[narrow ? "narrow" : "wide"];
  return (
    <header className={band.header} data-toast-avoid="top">
      <ListBackLink />
      {title}
      <div className={bandStyles["course"]}>
        {sampleMenu ? (
          <SampleMenu
            currentId={sampleMenu.sample.id}
            needsConfirm={sampleMenu.needsConfirm}
            beforeSwitch={sampleMenu.beforeSwitch}
            options={SAMPLE_OPTIONS}
            projectName={projectName}
          />
        ) : (
          <ProjectName name={projectName} />
        )}
      </div>
      <div className={bandStyles["actions"]}>
        <span className={bandStyles["saveGroup"]}>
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
        </span>
        <RunButton isLoading={running} narrow={narrow} onClick={onRun} ref={runButtonRef} />
        <MenuWithHelp
          hasHelp
          helpLines={SQL_SAVE_HELP_LINES}
          items={[shortcutsMenuItem(onShowKeys), ...(reset ? [reset] : [])]}
        />
      </div>
    </header>
  );
}
