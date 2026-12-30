import { EditorFrame, HelpButton } from "@fukuemon/ui";

import { useTyping } from "../../layout/typing";
import { SqlEditor, type SqlEditorProps } from "./SqlEditor";
import styles from "./SqlInput.module.css";
import { SQL_HINT } from "./sql-hint";
import type { ReactNode } from "react";

type SqlInputProps = Required<Pick<SqlEditorProps, "describedBy" | "editorStates">> &
  Pick<SqlEditorProps, "value" | "onChange" | "onRun" | "resets" | "pending"> & {
    fileName: string;
    /** 入力欄の高さの下限を外し、親の高さに合わせる。 */
    dense: boolean;
    /** タブの帯の「?」の左に置く操作。 */
    actions?: ReactNode;
  };

/** SQL の入力欄。タブの帯に、キーの操作のヘルプを置く。 */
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
  actions,
}: SqlInputProps) {
  const file = { id: fileName, label: fileName };
  const { typing, hideFileTabs } = useTyping();
  return (
    <EditorFrame
      files={[file]}
      minBodyHeight={dense || typing ? "none" : "default"}
      hideTabs={hideFileTabs}
      onSelect={() => {}}
      actions={
        <div className={styles["actions"]}>
          {actions}
          <HelpButton density="compact" label="SQL の入力欄の操作のヘルプ">
            {SQL_HINT}
          </HelpButton>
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
          value={value}
        />
      )}
    </EditorFrame>
  );
}
