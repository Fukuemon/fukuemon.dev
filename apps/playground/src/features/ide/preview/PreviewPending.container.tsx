import { PreviewFrame } from "@fukuemon/ui";

import { useStartup } from "../state/useRuntimeContext";
import { PREVIEW_BAR_MARKS, PREVIEW_BAR_TEST_IDS, URL_PREPARING } from "../session/messages.logic";
import { StartupMessage } from "./StartupMessage.view";

/** 実行環境の起動を待つ間の、プレビューのペイン。起動の段階を出す。 */
export function PreviewPending() {
  const startup = useStartup();
  return (
    <PreviewFrame
      marks={PREVIEW_BAR_MARKS}
      testIds={PREVIEW_BAR_TEST_IDS}
      url=""
      urlPlaceholder={startup.kind === "installing" ? URL_PREPARING : undefined}
    >
      <StartupMessage startup={startup} />
    </PreviewFrame>
  );
}
