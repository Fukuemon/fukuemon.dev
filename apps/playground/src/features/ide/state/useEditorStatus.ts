import { indentUnit } from "@codemirror/language";
import type { EditorState, Extension } from "@codemirror/state";
import { ViewPlugin } from "@codemirror/view";
import { createContext, use } from "react";

/** ステータスバーに出す、エディタで開いているファイルの状態。 */
export type EditorStatus = { path: string; line: number; column: number; indent: string };

/** エディタの状態をステータスバーへ渡し、開いた直後のフォーカスを 1 度だけ置く入れ物。配置を替えても残すよう、画面に 1 つ持つ。 */
export type EditorStatusStore = ReturnType<typeof createEditorStatusStore>;

/** エディタの状態の入れ物を画面に配る。provider が無いときは undefined になる。 */
export const EditorStatusContext = createContext<EditorStatusStore | undefined>(undefined);

/** ステータスバーとエディタが、画面の入れ物を読む。入れ物の外では undefined になる。 */
export function useEditorStatus(): EditorStatusStore | undefined {
  return use(EditorStatusContext);
}

function indentLabel(unit: string): string {
  return unit.startsWith("\t") ? "タブ" : `スペース: ${unit.length}`;
}

function isFocusFree(): boolean {
  const active = document.activeElement;
  return active === null || active === document.body;
}

function statusOf(path: string, state: EditorState): EditorStatus {
  const head = state.selection.main.head;
  const line = state.doc.lineAt(head);
  return {
    path,
    line: line.number,
    column: head - line.from + 1,
    indent: indentLabel(state.facet(indentUnit)),
  };
}

/** 画面に 1 つ持つエディタの状態の入れ物を作る。autoFocus を false にすると、作ったエディタにフォーカスを置かない。 */
export function createEditorStatusStore({ autoFocus = true }: { autoFocus?: boolean } = {}) {
  let snapshot: EditorStatus | undefined;
  let opened = false;
  let lastRuntime: string | undefined;
  const listeners = new Set<() => void>();
  const set = (next: EditorStatus | undefined) => {
    snapshot = next;
    for (const listener of listeners) listener();
  };

  /**
   * 作ったエディタにフォーカスを置くかを決める。ページを開いて最初に作ったエディタと、実行環境が替わって作り直したエディタに置く。
   * どちらも、フォーカスがどこにも無いときだけ置く。起動を待つ間に訪問者がメニューなどへ移したフォーカスと、実行のボタンなどに残るフォーカスは動かさない。
   * 記事の枠では autoFocus を false にし、開いた直後と起動が終わったときにフォーカスを置かない。
   */
  const claimFocus = (runtime: string) => {
    const first = !opened;
    const runtimeChanged = lastRuntime !== undefined && lastRuntime !== runtime;
    opened = true;
    lastRuntime = runtime;
    return autoFocus && (first || runtimeChanged) && isFocusFree();
  };

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => snapshot,
    /**
     * エディタに足す拡張。作ったときとカーソルや中身が動いたときに状態を書き、閉じるときに消す。
     * runtime は `runtimeKey` の値で、フォーカスを置き直すかを決めるのに使う。
     */
    reporter: (path: string, runtime: string): Extension =>
      ViewPlugin.define((view) => {
        set(statusOf(path, view.state));
        const before = { opened, lastRuntime };
        // constraint: CodeMirror の入力の領域は、描いた後のフレームでフォーカスを受けられる
        let frame = claimFocus(runtime)
          ? requestAnimationFrame(() => {
              frame = undefined;
              if (isFocusFree()) view.focus();
            })
          : undefined;
        return {
          update: (update) => {
            if (update.selectionSet || update.docChanged) set(statusOf(path, update.state));
          },
          destroy: () => {
            // フォーカスを置く前に閉じたとき（StrictMode の作り直しを含む）は、次に作るエディタが置けるよう戻す
            if (frame !== undefined) {
              cancelAnimationFrame(frame);
              ({ opened, lastRuntime } = before);
            }
            if (snapshot?.path === path) set(undefined);
          },
        };
      }),
  };
}
