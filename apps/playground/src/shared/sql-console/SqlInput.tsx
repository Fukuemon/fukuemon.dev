import { EditorFrame, HelpButton } from "@fukuemon/ui";

import type { EditorStates } from "../code-editor/editor-states";
import { SqlEditor } from "./SqlEditor";
import { SQL_HINT } from "./sql-hint";

type SqlInputProps = {
  fileName: string;
  /** 入力欄の高さの下限を外し、親の高さに合わせる。 */
  dense: boolean;
  /** キーの操作の説明を置いた要素の id。 */
  describedBy: string;
  value: string;
  onChange: (value: string) => void;
  /** Ctrl か ⌘ と Enter で呼ぶ。 */
  onRun: () => void;
  editorStates: EditorStates;
  resets: number | undefined;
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
}: SqlInputProps) {
  const file = { id: fileName, label: fileName };
  return (
    <EditorFrame
      files={[file]}
      minBodyHeight={dense ? "none" : "default"}
      onSelect={() => {}}
      actions={
        <HelpButton density="compact" label="SQL の入力欄の操作のヘルプ">
          {SQL_HINT}
        </HelpButton>
      }
      selectedId={file.id}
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
          value={value}
        />
      )}
    </EditorFrame>
  );
}
