import { type FocusAfterLayout, focusAfterLayout } from "../../shared/layout/focus-after-layout";
import { useKeepControlFocus } from "../../shared/layout/useKeepControlFocus";
import { useFocusPaneWhenActionsLeave } from "../../shared/layout/useFocusPaneWhenActionsLeave";
import { useKeepInputFocus } from "../../shared/layout/useKeepInputFocus";
import { articleLink } from "./article-connection";

/**
 * 記事の枠の配置かボタンの置き場が替わるときに、フォーカスを枠の中に保つ。
 *
 * @param projectId - 記事の枠で開いた教材の ID。undefined のときは、入力欄と消える操作のフォーカスを移し直さない
 * @param focusPane - 選んでいるペインへフォーカスを移す関数
 * @param frame - 今の配置を表す値と、替わった後の移し先
 */
export function useArticleFrameFocus(
  projectId: string | undefined,
  focusPane: () => void,
  { layout, ...after }: FocusAfterLayout & { layout: string },
): void {
  useKeepInputFocus(articleLink.connection, projectId !== undefined);
  useKeepControlFocus(projectId !== undefined, layout, () => focusAfterLayout(after));
  useFocusPaneWhenActionsLeave(articleLink.connection, focusPane);
}
