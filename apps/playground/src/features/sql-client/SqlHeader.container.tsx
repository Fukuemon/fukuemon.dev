import type { ActionMenuItem } from "@fukuemon/ui";
import type { ReactNode, Ref } from "react";

import { SAMPLE_OPTIONS, type Sample } from "../../domain/samples/samples";
import { useTyping } from "../../shared/layout/typing";
import { BAND_CLASS } from "../../shared/page-header/band";
import bandStyles from "../../shared/page-header/band.module.css";
import { PageHeader } from "../../shared/page-header/PageHeader";
import {
  RowStart,
  useSiteMenuItems,
  useSiteMenuMaxBlockSize,
} from "../../shared/page-header/SiteRow";
import { MenuWithHelp } from "../../shared/page-header/MenuWithHelp";
import { ProjectName } from "../../shared/page-header/ProjectName";
import { RunButton } from "../../shared/page-header/RunButton";
import { SampleMenu } from "../../shared/page-header/SampleMenu";
import { saveMenuItem } from "../../shared/page-header/save-menu-item";
import { shortcutsMenuItem } from "../../shared/page-header/shortcuts-menu-item";
import { ThemeButton } from "../../shared/theme/ThemeButton";
import { SQL_SAVE_HELP_LINES } from "./messages.logic";

/**
 * 埋め込まない SQL だけの画面のページのヘッダ。一覧へ戻る矢印、教材の名前、「実行」、「…」のメニューを 1 段に並べる。
 * 「保存」、保存の状態のヘルプと「初期の状態に戻す」は「…」に置く。
 * PC の配置ではページのヘッダーになり、左端にロゴを置き、「…」に「記事」と明るさを足す。
 * 狭い配置では、右端に明るさのボタンを置く。
 */
export function SqlHeader({
  title,
  projectName,
  sampleMenu,
  onShowKeys,
  onSave,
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
  onShowKeys: () => void;
  /** 手動の保存を呼ぶ。 */
  onSave: () => void;
  /** 入力欄の SQL を実行する。 */
  onRun: () => void;
  running: boolean;
  runButtonRef: Ref<HTMLButtonElement>;
  reset: false | ActionMenuItem;
  narrow: boolean;
}) {
  const band = BAND_CLASS[narrow ? "narrow" : "wide"];
  const { typing } = useTyping();
  const siteItems = useSiteMenuItems(false);
  const menuMaxBlockSize = useSiteMenuMaxBlockSize(false);
  return (
    <>
      {/* constraint: 入力中は帯を隠すので、題を帯の外に置く。帯の中のままだと、h1 が読み上げからも消える */}
      {typing && title}
      <PageHeader
        className={`${band.header} ${bandStyles["standalone"]}`}
        data-toast-avoid="top"
        hidden={typing}
      >
        <RowStart />
        {!typing && title}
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
          <RunButton isLoading={running} onClick={onRun} ref={runButtonRef} />
          <MenuWithHelp
            hasHelp
            helpLines={SQL_SAVE_HELP_LINES}
            maxBlockSize={menuMaxBlockSize}
            items={[saveMenuItem(onSave), shortcutsMenuItem(onShowKeys), ...(reset ? [reset] : [])]}
            trailingItems={siteItems}
          />
          {narrow && <ThemeButton density="compact" />}
        </div>
      </PageHeader>
    </>
  );
}
