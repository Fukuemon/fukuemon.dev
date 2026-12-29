import { Dialog } from "@fukuemon/ui";

import styles from "./ShortcutsDialog.module.css";

/** 使っている端末の表記で、画面ごとのキーを返す。 */
const rows = (screen: "node" | "sql", apple: boolean) => {
  const mod = apple ? "Command" : "Ctrl";
  const help = ["キーの一覧を開く（入力欄とターミナルの外）", "?"];
  const leaveEditor = [
    "エディタの外へ移る",
    "Esc の後に Tab（候補が出ているときの Esc は、候補を閉じるだけ）",
  ];
  if (screen === "sql") {
    return [
      ["保存", `${mod}+S`],
      ["SQL を実行（SQL の入力欄）", `${mod}+Enter`],
      help,
      leaveEditor,
    ];
  }
  return [
    [apple ? "保存" : "保存（ターミナルの外）", `${mod}+S`],
    ["実行", `${mod}+Enter`],
    help,
    leaveEditor,
    ["ターミナルの外へ移る", `${apple ? "Shift+Option+M" : "Ctrl+M"} の後に Tab`],
  ];
};

/** 「キーの一覧」のダイアログ。 */
export function ShortcutsDialog({
  isOpen,
  onClose,
  screen,
}: {
  isOpen: boolean;
  onClose: () => void;
  screen: "node" | "sql";
}) {
  const apple = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? "");
  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      testId="playground-code-shortcuts-dialog"
      title="キーの一覧"
    >
      <dl className={styles["list"]}>
        {rows(screen, apple).map(([action, key]) => (
          <div className={styles["row"]} key={action}>
            <dt>{action}</dt>
            <dd className={styles["key"]}>{key}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
