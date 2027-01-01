import type { ElementMark } from "@fukuemon/ui";
import { type ReactNode, Suspense } from "react";

import { useEditorFocusOrigin } from "../../../shared/code-editor/useEditorFocusOrigin";
import styles from "./Pane.module.css";

/**
 * SplitPane の領域を、ペインで埋める。ToolPane は高さを持たないので、縦の flex で広げる。
 * ペインの間は空けないので、フォーカスの輪はペインの内側に引く（apps/playground/adr/flush-panes.md）。
 * 輪は `data-focus-ring="editor-inset"` を受ける包みの ::after に、playground.css が引く。CodeMirror のエディタは位置を指定した要素に背景を塗るので、包み自身の outline はその面に隠れる（packages/ui/adr/inset-focus-ring.md）。
 * エディタの輪は、キーの操作でエディタに入ったときだけ引く。押して入ったときは、カーソルと今の行の面で示す（docs/screens/playground/playground-code.md）。
 */
export function Pane({
  fallback,
  editorFocusRing = false,
  testId,
  mark,
  className,
  children,
}: {
  fallback: ReactNode;
  /** 包みに付ける `data-testid`。読み込みを待つ間の中身にも付く。 */
  testId?: string;
  /** 包みに足すクラス名。 */
  className?: string | undefined;
  /** 包みに付ける構成要素の目印。 */
  mark?: ElementMark | undefined;
  /** 中の CodeMirror にキーの操作でフォーカスが入ったときに、ペインを輪で囲む。 */
  editorFocusRing?: boolean;
  children: ReactNode;
}) {
  const focusOrigin = useEditorFocusOrigin();
  return (
    <div
      className={[styles["root"], editorFocusRing && styles["editorFocus"], className]
        .filter(Boolean)
        .join(" ")}
      data-testid={testId}
      {...mark}
      {...(editorFocusRing ? { ...focusOrigin, "data-focus-ring": "editor-inset" } : {})}
    >
      <Suspense fallback={fallback}>{children}</Suspense>
    </div>
  );
}
