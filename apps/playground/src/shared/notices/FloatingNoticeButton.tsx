import { NoticeCountButton } from "@fukuemon/ui";
import { useRef } from "react";

import { useTyping } from "../layout/typing";
import styles from "./FloatingNoticeButton.module.css";
import { useFloatAboveRows } from "./useFloatAboveRows";

/**
 * 状態の行が無い狭い配置で、ペインの右下に浮かべる通知の件数のボタン。通知が無いときは何も見えない。
 * 下端に操作の行があるときは、その行の上に上げる。
 * 画面のキーボードで入力している間は隠し、ターミナルの下に足した余白も戻す。
 * 件数のボタンは戻し先として 1 つだけ登録するので、StatusBarFrame と同じ画面に置かない。
 */
export function FloatingNoticeButton() {
  const anchorRef = useRef<HTMLDivElement>(null);
  const floatRef = useRef<HTMLDivElement>(null);
  useFloatAboveRows(anchorRef, floatRef);
  const { typing } = useTyping();
  return (
    <div className={styles["anchor"]} data-bar-overlay hidden={typing} ref={anchorRef}>
      {/* constraint: NoticeCountButton は画面仕様の目印を受け取らないので、大きさが同じ外側の要素に付ける。状態の行の中のボタンと区別するため、要素 ID は別にする */}
      <div
        className={styles["float"]}
        data-element="通知の件数のボタン"
        data-kind="操作"
        data-testid="playground-code-notice-float"
        data-toast-avoid="bottom"
        ref={floatRef}
      >
        <NoticeCountButton isFloating testId="playground-code-notice-count" />
      </div>
    </div>
  );
}
