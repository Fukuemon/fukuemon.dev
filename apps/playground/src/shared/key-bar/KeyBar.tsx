import { EditorView } from "@codemirror/view";
import { type EditorKey, EditorKeyBar } from "@fukuemon/ui";
import type { ComponentProps } from "react";

import { applyEditorKey } from "../code-editor/apply-editor-key";
import { focusShownPane } from "../layout/focus-shown-pane";
import { RunButton } from "../page-header/RunButton";
import { SaveButton } from "../page-header/SaveButton";
import { useStore } from "../store/useStore";
import { keyBarRunStore } from "./key-bar-store";
import { isWritable, KEY_BAR_TEST_ID, KEY_RUN_TEST_ID, useKeyBarTarget } from "./useKeyBarTarget";

/**
 * コードと SQL の入力欄のキーの列。出す条件は useKeyBarTarget にある。
 * 「実行」は、書き込む先の入力欄に当たる持ち主が useKeyBarRun で渡した操作を呼ぶ。save を省くと「保存」を出さない。
 */
export function KeyBar({
  enabled,
  embedded,
  save,
}: {
  enabled: boolean;
  /** 記事の枠の中で true にする。 */
  embedded: boolean;
  save?: ComponentProps<typeof SaveButton> | undefined;
}) {
  const input = useKeyBarTarget(enabled, !embedded);
  const runs = useStore(keyBarRunStore);
  if (!input) return null;
  const run = runs[input.slot];
  const onKey = (key: EditorKey) => {
    // constraint: 閉じたファイルの入力欄は外れ、切り替えた先のペインの入力欄は隠れている。見えない書き換えは、気づかないまま保存される
    if (!isWritable(input.element)) return;
    const view = EditorView.findFromDOM(input.element);
    if (view) applyEditorKey(view, key);
  };
  return (
    <EditorKeyBar
      actions={
        <>
          {save && <SaveButton {...save} compact />}
          {run && (
            <RunButton
              compact
              data-testid={KEY_RUN_TEST_ID}
              disabled={run.disabled}
              isLoading={run.loading}
              onClick={run.run}
            />
          )}
        </>
      }
      onDismiss={() => {
        const active = document.activeElement;
        if (!(active instanceof HTMLElement)) return;
        // constraint: 列にフォーカスがあるのは、Tab の移動か読み上げの操作で押したとき。指で押したときは入力欄にあり、外すとキーボードが閉じる
        if (active.closest(`[data-testid="${KEY_BAR_TEST_ID}"]`)) focusShownPane();
        else active.blur();
      }}
      onKey={onKey}
      testIds={{ bar: KEY_BAR_TEST_ID, dismiss: "playground-code-key-dismiss" }}
    />
  );
}
