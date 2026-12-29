import { NoticeCountButton } from "@fukuemon/ui";

import styles from "./FloatingNoticeButton.module.css";

/**
 * 状態の行が無い狭い配置で、ペインの右下に浮かべる通知の件数のボタン。通知が無いときは何も見えない。
 * 件数のボタンは戻し先として 1 つだけ登録するので、StatusBarFrame と同じ画面に置かない。
 */
export function FloatingNoticeButton() {
  return (
    <div className={styles["anchor"]}>
      <div className={styles["float"]} data-toast-avoid="bottom">
        <NoticeCountButton testId="playground-code-notice-count" />
      </div>
    </div>
  );
}
