import { IconButton } from "@fukuemon/ui";

import { FOLDER_ICON } from "../../../shared/layout/Icons";
import styles from "./FilesToggle.module.css";

/** 記事の PC の配置で、ファイルの一覧を開閉するボタン。 */
export function FilesToggle({
  open,
  controls,
  onToggle,
}: {
  open: boolean;
  /** 開閉する一覧の領域の id。 */
  controls: string;
  onToggle: () => void;
}) {
  return (
    <span className={styles["wrap"]}>
      <IconButton
        aria-controls={controls}
        aria-expanded={open}
        data-element="ファイルの一覧の開閉ボタン"
        data-kind="操作"
        data-testid="playground-code-files-toggle"
        density="compact"
        icon={FOLDER_ICON}
        label="ファイルの一覧"
        onClick={onToggle}
      />
    </span>
  );
}
