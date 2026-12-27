import { EditorFrame, HelpButton } from "@fukuemon/ui";

import { StateBadgeGroup, type StateBadgeItem } from "../notices/StateBadgeGroup";
import { SqlEditor, type SqlEditorProps } from "./SqlEditor";
import styles from "./SqlInput.module.css";
import { SQL_HINT } from "./sql-hint";

const BAND_BUFFER_PX = 8;

/** ファイルのタブの帯のうち、タブと右端の操作を除いて状態バッジに使える幅を返す。 */
const measureEditorBandWidth = (group: HTMLElement): number | undefined => {
  const actions = group.parentElement;
  const end = actions?.parentElement;
  const bar = end?.parentElement;
  if (!actions || !end || !bar) return undefined;
  const barWidth = bar.clientWidth;
  if (barWidth <= 0) return undefined;
  const tablist = bar.querySelector<HTMLElement>('[role="tablist"]');
  let tabWidth = 0;
  if (tablist !== null) {
    for (const child of tablist.children) {
      tabWidth += Math.ceil(child.getBoundingClientRect().width);
    }
  }
  let otherActionsWidth = 0;
  for (const child of actions.children) {
    if (child !== group) otherActionsWidth += child.getBoundingClientRect().width;
  }
  const actionsGap = Number.parseFloat(getComputedStyle(actions).columnGap) || 0;
  const endPadRight = Number.parseFloat(getComputedStyle(end).paddingRight) || 0;
  return Math.max(
    0,
    barWidth - tabWidth - otherActionsWidth - actionsGap - endPadRight - BAND_BUFFER_PX,
  );
};

type SqlInputProps = Required<Pick<SqlEditorProps, "describedBy" | "editorStates">> &
  Pick<SqlEditorProps, "value" | "onChange" | "onRun" | "resets"> & {
    fileName: string;
    /** 入力欄の高さの下限を外し、親の高さに合わせる。 */
    dense: boolean;
    /** 狭い配置のとき、タブの帯の右端（? の左）に並べる状態のバッジ。 */
    badges?: readonly StateBadgeItem[] | undefined;
  };

/** SQL の入力欄。タブの帯に、キーの操作のヘルプと、狭い配置の状態のバッジを置く。 */
export function SqlInput({
  fileName,
  dense,
  badges,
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
        <div className={styles["actions"]}>
          {badges !== undefined && badges.length > 0 && (
            <StateBadgeGroup
              align="end"
              items={badges}
              measureAvailableWidth={measureEditorBandWidth}
              summaryName="sql-input-summary"
            />
          )}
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
          value={value}
        />
      )}
    </EditorFrame>
  );
}
