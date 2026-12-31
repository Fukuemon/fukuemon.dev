import { useFocusPaneWhenActionsLeave } from "../../shared/layout/useFocusPaneWhenActionsLeave";
import { useKeepInputFocus } from "../../shared/layout/useKeepInputFocus";
import { articleLink } from "./article-connection";

/**
 * 記事の枠の配置かボタンの置き場が替わるときに、フォーカスを枠の中に保つ。
 *
 * @param projectId - 記事の枠で開いた教材の ID。undefined のときは、入力欄のフォーカスを移し直さない
 * @param focusPane - 選んでいるペインへフォーカスを移す関数
 */
export function useArticleFrameFocus(projectId: string | undefined, focusPane: () => void): void {
  useKeepInputFocus(articleLink.connection, projectId !== undefined);
  useFocusPaneWhenActionsLeave(articleLink.connection, focusPane);
}
