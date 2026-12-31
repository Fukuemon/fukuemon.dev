import { Popover } from "@fukuemon/ui";
import { useState } from "react";

import styles from "./ProjectName.module.css";

/**
 * ヘッダのプロジェクトの名前。押すと、名前の下に全文を出す。
 * もう一度押すか、外を押すか、フォーカスが外へ出るか、Escape キーを押すと閉じる。Escape キーでは、フォーカスを名前へ戻す。
 */
export function ProjectName({ name }: { name: string }) {
  const [isOpen, setOpen] = useState(false);

  return (
    <Popover
      as="span"
      isOpen={isOpen}
      onOpenChange={setOpen}
      panelAs="span"
      panelProps={{
        className: styles["full"],
        "data-element": "プロジェクトの名前の全文",
        "data-focus-ring": "inset",
        "data-testid": "playground-code-project-name-full",
      }}
      rootProps={{ className: styles["root"] }}
      renderTrigger={(trigger) => (
        <button
          {...trigger}
          className={styles["name"]}
          data-element="記事のプロジェクトの名前"
          data-focus-ring="inset"
          data-kind="操作"
          data-testid="playground-code-project-name"
          // constraint: Safari はクリックしたボタンにフォーカスを移さないので、移しておく。移さないと Escape キーが届かない
          onClick={(event) => {
            event.currentTarget.focus();
            trigger.onClick(event);
          }}
          type="button"
        >
          <span className={styles["text"]}>{name}</span>
        </button>
      )}
    >
      {name}
    </Popover>
  );
}
