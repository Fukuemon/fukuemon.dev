import { Button, HelpButton } from "@fukuemon/ui";
import type { ReactNode, Ref } from "react";

import { SQL_HINT } from "./sql-hint";
import styles from "./SqlRunRow.module.css";

type SqlRunRowProps = {
  running: boolean;
  onRun: () => void;
  runButtonRef: Ref<HTMLButtonElement> | undefined;
  runLabel: string;
  runVariant: "primary" | "secondary";
  /** 読み上げの説明を置く要素の id。入力欄が、この id で説明を参照する。 */
  hintId: string;
  actions: ReactNode;
  /** 行の右端に置く「?」。入力欄のタブの帯に置くときは渡さない。 */
  help?: ReactNode;
  /** true のときは、行の場所を空けて、行を画面と読み上げから隠す。高さを測れるように、要素は残す。 */
  hidden?: boolean;
};

/** 入力欄のキーの操作の「?」。 */
export function SqlHelpButton({ placement }: { placement?: "bottom" | "top" }) {
  return (
    <HelpButton
      density="compact"
      label="SQL の入力欄の操作のヘルプ"
      {...(placement && { placement })}
    >
      {SQL_HINT}
    </HelpButton>
  );
}

/** 入力欄のキーの操作の説明。画面に常に出さず、? で開く。読み上げでは、入力欄の説明として常に伝える。 */
export function SqlRunHint({ id }: { id: string }) {
  return (
    <span className={styles["srOnly"]} id={id}>
      {SQL_HINT}
    </span>
  );
}

/** 実行のボタンの行。右端に actions を置き、入力欄のキーの操作の説明を読み上げだけに置く。 */
export function SqlRunRow({
  running,
  onRun,
  runButtonRef,
  runLabel,
  runVariant,
  hintId,
  actions,
  help,
  hidden = false,
}: SqlRunRowProps) {
  return (
    <div
      className={hidden ? `${styles["root"]} ${styles["hidden"]}` : styles["root"]}
      data-toast-avoid={hidden ? undefined : "bottom"}
    >
      <Button
        data-element="「SQL を実行」ボタン"
        data-kind="操作"
        data-testid="playground-code-sql-run"
        isLoading={running}
        onClick={onRun}
        ref={runButtonRef}
        size="XS"
        variant={runVariant}
      >
        {runLabel}
      </Button>
      <SqlRunHint id={hintId} />
      {actions}
      {help !== undefined && <div className={styles["help"]}>{help}</div>}
    </div>
  );
}
