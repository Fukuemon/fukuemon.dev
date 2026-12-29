import type { ActionMenuItem } from "@fukuemon/ui";

import { BAND_CLASS } from "../../shared/page-header/band";
import bandStyles from "../../shared/page-header/band.module.css";
import { MenuWithHelp } from "../../shared/page-header/MenuWithHelp";
import { shortcutsMenuItem } from "../../shared/page-header/shortcuts-menu-item";
import { SQL_SAVE_HELP_LINES } from "./messages.logic";

/** 記事のバーがペインを切り替える SQL だけの画面の帯。教材の名前と「…」だけを出し、「初期の状態に戻す」は「…」に置く。 */
export function SqlArticleHeader({
  projectName,
  reset,
  onShowKeys,
}: {
  projectName: string;
  reset: false | ActionMenuItem;
  onShowKeys: () => void;
}) {
  const band = BAND_CLASS.narrow;
  return (
    <header
      className={band.header}
      data-element="ツールバー"
      data-testid="playground-code-toolbar"
      data-toast-avoid="top"
    >
      <div className={bandStyles["course"]}>
        <span className={bandStyles["embeddedName"]}>{projectName}</span>
      </div>
      <div className={bandStyles["actions"]}>
        <MenuWithHelp
          hasHelp
          helpLines={SQL_SAVE_HELP_LINES}
          items={[shortcutsMenuItem(onShowKeys), ...(reset ? [reset] : [])]}
        />
      </div>
    </header>
  );
}
