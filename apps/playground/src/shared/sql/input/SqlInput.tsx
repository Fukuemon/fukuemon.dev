import { EditorFrame } from "@fukuemon/ui";

import { useTyping } from "../../layout/typing";
import { SqlEditor, type SqlEditorProps } from "./SqlEditor";
import styles from "./SqlInput.module.css";
import { SqlHelpButton } from "./SqlRunRow";
import type { ReactNode } from "react";

type SqlInputProps = Required<Pick<SqlEditorProps, "describedBy" | "editorStates">> &
  Pick<SqlEditorProps, "value" | "onChange" | "onRun" | "resets" | "pending" | "commits"> & {
    /** 入力欄のタブに出すファイルの名前。渡さないときは、タブの帯を作らない。 */
    fileName: string | undefined;
    /** 入力欄の高さの下限を外し、親の高さに合わせる。 */
    dense: boolean;
    /** タブの帯の「?」の左に置く操作。fileName を渡さないときは出さない。 */
    actions?: ReactNode;
  };

/** SQL の入力欄。fileName を渡すと、タブの帯にファイルの名前と、キーの操作のヘルプを置く。 */
export function SqlInput({
  fileName,
  dense,
  describedBy,
  value,
  onChange,
  onRun,
  editorStates,
  resets,
  pending,
  commits,
  actions,
}: SqlInputProps) {
  const name = fileName ?? "SQL";
  const file = { id: name, label: name };
  const { typing, hideFileTabs } = useTyping();
  return (
    <EditorFrame
      files={[file]}
      minBodyHeight={dense || typing ? "none" : "default"}
      hideTabs={hideFileTabs}
      withoutTabs={fileName === undefined}
      onSelect={() => {}}
      actions={
        <div className={styles["actions"]}>
          {actions}
          <SqlHelpButton />
        </div>
      }
      selectedId={file.id}
      bodyMark={{ "data-element": "SQL の入力欄", "data-kind": "入力" }}
      bodyTestId="playground-code-sql-query"
      title="SQL"
    >
      {() => (
        <SqlEditor
          describedBy={describedBy}
          onChange={onChange}
          onRun={onRun}
          editorStates={editorStates}
          resets={resets}
          pending={pending}
          commits={commits}
          value={value}
        />
      )}
    </EditorFrame>
  );
}
