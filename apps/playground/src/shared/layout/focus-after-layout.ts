import { EDITOR_AREA_TEST_ID, focusRegion } from "./focus-editor-area";
import { focusShownPane } from "./focus-shown-pane";

/** 替わった後の配置と、選んでいるもの。 */
export type FocusAfterLayout = {
  /** ペインを 1 つずつ出す配置か。 */
  narrow: boolean;
  /** 選んでいるのがエディタか。 */
  onEditor: boolean;
};

const selectedTab = (testId: string) =>
  document.querySelector<HTMLElement>(
    `[data-testid="${testId}"] [role="tab"][aria-selected="true"]`,
  );

/** SQL だけの画面の SQL の入力欄を囲む領域。DB を使う Node の教材では、エディタの領域を先に選ぶ。 */
const editorArea = () =>
  document.querySelector<HTMLElement>(`[data-testid="${EDITOR_AREA_TEST_ID}"] section`) ??
  document.querySelector('[data-testid="playground-code-sql-query"]')?.closest("section");

/**
 * 配置が替わって操作が消えた後の移し先へフォーカスを移す。
 * ペインを 1 つずつ出す配置では選んでいるペインの面、ほかは選んでいるエディタの領域か下のパネルの選んでいるタブである。
 */
export function focusAfterLayout({ narrow, onEditor }: FocusAfterLayout) {
  if (narrow) focusShownPane();
  else if (onEditor) focusRegion(editorArea());
  else {
    const tab =
      selectedTab("playground-code-sql-switch") ?? selectedTab("playground-code-panel-tabs");
    tab?.focus();
  }
}
