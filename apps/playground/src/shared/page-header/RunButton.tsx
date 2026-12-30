import { Button, type ButtonProps } from "@fukuemon/ui";

import styles from "./RunButton.module.css";

/** ヘッダと記事の帯の「実行」の名前。 */
export const RUN_LABEL = "実行";

/** ヘッダの「実行」。丸い形に再生の印を付ける。幅 374px 以下では印だけを見せ、名前は「実行」のままにする。 */
export function RunButton({
  narrow,
  ...props
}: Omit<ButtonProps, "children" | "size" | "variant"> & {
  /** 狭い配置のときは true にする。幅 48rem 未満では低くし、それ以上では大きくする。 */
  narrow: boolean;
}) {
  return (
    <span className={styles["root"]} data-narrow={narrow || undefined}>
      <Button
        data-element="「実行」ボタン"
        data-kind="操作"
        data-testid="playground-code-run"
        {...props}
        size="XS"
      >
        <span className={styles["content"]}>
          <svg aria-hidden="true" height="18" viewBox="0 0 24 24" width="18">
            <path d="M8 5.2v13.6l11-6.8z" fill="currentColor" />
          </svg>
          <span className={styles["label"]}>{RUN_LABEL}</span>
        </span>
      </Button>
    </span>
  );
}
