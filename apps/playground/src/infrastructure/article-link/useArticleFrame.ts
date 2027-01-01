import { useLayoutMode, useNarrowWidth } from "../../shared/layout/useLayoutMode";
import { useStore } from "../../shared/store/useStore";
import { articleLink } from "./article-connection";

/**
 * 記事との接続と画面の大きさから、記事の枠の状態を返す。
 *
 * - `connected`: 記事と接続している。
 * - `controlled`: 記事のバーがペインを切り替える。
 * - `actionsInFrame`: 「保存」と「実行」を、枠の帯に置く。
 * - `stacked`: 枠を上下の配置にする。
 * - `statusRow`: 狭い配置で、状態の行を出すか。広い配置と上下の配置では使わない。
 * - `layout`: 配置を表す値。配置が替わると変わる。
 *
 * @param projectId - 記事の枠で開いた教材の ID。undefined のときは記事と接続しない
 */
export function useArticleFrame(projectId: string | undefined) {
  const connection = useStore(articleLink.connection);
  const mode = useLayoutMode();
  const narrowWidth = useNarrowWidth();
  const connected = projectId !== undefined && connection !== undefined;
  const controlled = connected && connection.controlsPanes;
  const actionsInFrame = controlled && connection.actionsInFrame;
  const actionsInBar = controlled && connection.actionsInBar;
  const stacked = connected && !controlled && mode !== "short";
  // constraint: 幅 48rem 未満でも、記事と接続した枠が「保存」の置き場を受ける前は、状態の行を残す。記事のバーに出すときは、バーの「保存」が状態を伝える
  const statusRow = !narrowWidth || (connected && !actionsInFrame && !actionsInBar);
  const layout = `${mode} ${narrowWidth} ${connected} ${controlled} ${stacked}`;
  return { mode, narrowWidth, connected, controlled, actionsInFrame, stacked, statusRow, layout };
}
