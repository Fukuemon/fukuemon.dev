import { PreviewFrame } from "@fukuemon/ui";

import { useStartup } from "./useRuntimeContext";
import { PREVIEW_BAR_TEST_IDS } from "./messages.logic";
import { StartupMessage } from "./StartupMessage.view";

/** 実行環境の起動を待つ間の、プレビューのペイン。起動の進みを出す。 */
export function PreviewPending() {
  const startup = useStartup();
  return (
    <PreviewFrame testIds={PREVIEW_BAR_TEST_IDS} url="">
      <StartupMessage startup={startup} />
    </PreviewFrame>
  );
}
