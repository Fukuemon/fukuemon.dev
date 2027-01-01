import type { ActionMenuItem } from "@fukuemon/ui";
import type { Ref } from "react";

import { useTyping } from "../../shared/layout/typing";
import { BAND_CLASS } from "../../shared/page-header/band";
import bandStyles from "../../shared/page-header/band.module.css";
import { MenuWithHelp } from "../../shared/page-header/MenuWithHelp";
import { RunButton } from "../../shared/page-header/RunButton";
import { useSiteMenuMaxBlockSize } from "../../shared/page-header/SiteRow";
import { shortcutsMenuItem } from "../../shared/page-header/shortcuts-menu-item";
import { SQL_SAVE_HELP_LINES } from "./messages.logic";

/** 記事のバーがペインを切り替える SQL だけの画面の帯。教材の名前、showRun のときの「実行」、「…」を出し、「初期の状態に戻す」は「…」に置く。 */
export function SqlArticleHeader({
  projectName,
  reset,
  onShowKeys,
  showRun,
  onRun,
  running,
  runButtonRef,
}: {
  projectName: string;
  reset: false | ActionMenuItem;
  onShowKeys: () => void;
  showRun: boolean;
  onRun: () => void;
  running: boolean;
  runButtonRef: Ref<HTMLButtonElement>;
}) {
  const band = BAND_CLASS.narrow;
  const { typing } = useTyping();
  const menuMaxBlockSize = useSiteMenuMaxBlockSize(true);
  return (
    // constraint: axe は `role="main"` の中の `header` も banner とみなすので、役割を外す
    <header
      role="none"
      className={band.header}
      data-element="ツールバー"
      data-testid="playground-code-toolbar"
      data-toast-avoid="top"
      hidden={typing}
    >
      <div className={bandStyles["course"]}>
        <span className={bandStyles["embeddedName"]}>{projectName}</span>
      </div>
      <div className={bandStyles["actions"]}>
        {showRun && <RunButton isLoading={running} onClick={onRun} ref={runButtonRef} />}
        <MenuWithHelp
          maxBlockSize={menuMaxBlockSize}
          hasHelp
          helpLines={SQL_SAVE_HELP_LINES}
          items={[shortcutsMenuItem(onShowKeys), ...(reset ? [reset] : [])]}
        />
      </div>
    </header>
  );
}
