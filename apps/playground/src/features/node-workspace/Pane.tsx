import { type ReactNode, Suspense } from "react";

import { useEditorFocusOrigin } from "../../shared/code-editor/useEditorFocusOrigin";

/**
 * SplitPane の領域を、ペインで埋める。ToolPane は高さを持たないので、縦の flex で広げる。
 * ペインの間は空けないので、フォーカスの輪はペインの内側に引く（apps/playground/adr/flush-panes.md）。
 * 輪は包みの ::after に引く。CodeMirror のエディタは位置を指定した要素に背景を塗るので、包み自身の outline はその面に隠れる（packages/ui/adr/inset-focus-ring.md）。
 * エディタの輪は、キーの操作でエディタに入ったときだけ引く。押して入ったときは、カーソルと今の行の面で示す（apps/playground/DesignDoc.md）。
 */
export function Pane({
  fallback,
  editorFocusRing = false,
  testId,
  children,
}: {
  fallback: ReactNode;
  /** 包みに付ける `data-testid`。読み込みを待つ間の中身にも付く。 */
  testId?: string;
  /** 中の CodeMirror にキーの操作でフォーカスが入ったときに、ペインを輪で囲む。 */
  editorFocusRing?: boolean;
  children: ReactNode;
}) {
  const focusOrigin = useEditorFocusOrigin();
  return (
    <div
      className={
        editorFocusRing
          ? "relative flex size-full flex-col data-[editor-focus=keyboard]:has-[.cm-focused]:after:pointer-events-none data-[editor-focus=keyboard]:has-[.cm-focused]:after:absolute data-[editor-focus=keyboard]:has-[.cm-focused]:after:inset-0 data-[editor-focus=keyboard]:has-[.cm-focused]:after:z-10 data-[editor-focus=keyboard]:has-[.cm-focused]:after:focus-ring-inset [&>section]:flex-1"
          : "flex size-full flex-col [&>section]:flex-1"
      }
      data-testid={testId}
      {...(editorFocusRing ? focusOrigin : {})}
    >
      <Suspense fallback={fallback}>{children}</Suspense>
    </div>
  );
}
