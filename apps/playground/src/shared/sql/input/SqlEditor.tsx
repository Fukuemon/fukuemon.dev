import { sql } from "@codemirror/lang-sql";
import { EditorState, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { use, useEffect, useLayoutEffect, useRef } from "react";

import { CarriedSqlFocusContext, EmbeddedEditorContext } from "../../code-editor/carried-focus";
import { type EditorStates, restoreState } from "../../code-editor/editor-states";
import { codeEditorExtensions } from "../../code-editor/extensions";
import { scrollCursorLine } from "../../code-editor/keep-cursor-visible";
import styles from "./SqlEditor.module.css";

const STATE_KEY = "query";
const PENDING_STATE_KEY = "pending-query";

/** SQL の入力欄の props。入力欄の値は呼ぶ側が持つ。 */
export type SqlEditorProps = {
  value: string;
  onChange: (value: string) => void;
  /** Ctrl か ⌘ と Enter のキーで呼ぶ。 */
  onRun: () => void;
  /** 操作の案内を書いた要素の id。 */
  describedBy?: string;
  /** 配置が替わって入力欄を作り直しても、元に戻す履歴とカーソルを残すための入れ物。 */
  editorStates?: EditorStates;
  /** 初期の状態に戻した回数。増えたときは、value が変わらなくても元に戻す履歴を消す。 */
  resets?: number | undefined;
  /** 確認を出さない戻しの確定待ちの間は true である。確定した回数を増やさずに終わると、始まる前の状態に戻す。 */
  pending?: boolean | undefined;
  /** 確認を出さない戻しの確定に成功した回数。確定待ちの終わりが確定か取り消しかを見分ける。 */
  commits?: number | undefined;
};

/**
 * SQL の入力欄。CodeMirror 6 を描く。value は、外から変わったときだけ入力欄に写す。
 * 配置が替わって、フォーカスを持つまま作り直すと、次の入力欄にフォーカスを移し、カーソルの行まで縦だけを送る。
 * 戻した回数が増えたときは、元に戻す履歴も消し、戻す前の SQL を元に戻す操作で出さない。
 * ほかのとき（テーブルの名前を押して文を足したとき）は、変更として写し、元に戻す操作で取り消せるようにする。
 */
export function SqlEditor({
  value,
  onChange,
  onRun,
  describedBy,
  editorStates,
  resets = 0,
  pending = false,
  commits = 0,
}: SqlEditorProps) {
  const parentRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView>(null);
  const handlers = useRef({ onChange, onRun });
  // 入力欄は 1 度だけ作る。value の変化は、下の Effect で写す
  const initialValue = useRef(value);
  const initialDescribedBy = useRef(describedBy);
  const statesRef = useRef(editorStates);
  const resetsRef = useRef(resets);
  const initialPending = useRef(pending);
  const commitsRef = useRef(commits);
  // constraint: 確定待ちの間だけ、始まる前の確定した回数を持つ。戻した回数は確定の途中に増えるので、確定の途中に作った入力欄では比べられない
  const pendingFrom = useRef<number | undefined>(pending ? commits : undefined);
  const stateKeyRef = useRef(pending ? PENDING_STATE_KEY : STATE_KEY);
  const extensionsRef = useRef<Extension[]>([]);
  const carriedRef = useRef(use(CarriedSqlFocusContext));
  const embeddedRef = useRef(use(EmbeddedEditorContext));

  useEffect(() => {
    handlers.current = { onChange, onRun };
  });

  // constraint: フォーカスは、DOM から外す前にしか読めないので、レイアウトの Effect の後始末で読む
  useLayoutEffect(() => {
    const parent = parentRef.current;
    const carried = carriedRef.current;
    const embedded = embeddedRef.current;
    return () => {
      // constraint: 枠では記事の側にフォーカスがあるときも activeElement が残るので引き継がない。単独の画面の hasFocus() は、窓が非アクティブなだけで false になるので見ない
      if ((!embedded || document.hasFocus()) && parent?.contains(document.activeElement))
        carried?.set(true);
    };
  }, []);

  useEffect(() => {
    const extensions = [
      ...codeEditorExtensions({
        label: "SQL",
        describedBy: initialDescribedBy.current,
        onRun: () => handlers.current.onRun(),
      }),
      sql(),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) handlers.current.onChange(update.state.doc.toString());
      }),
      EditorView.updateListener.of((update) => {
        statesRef.current?.set(stateKeyRef.current, update.state);
      }),
    ];
    extensionsRef.current = extensions;
    const view = new EditorView({
      ...(parentRef.current && { parent: parentRef.current }),
      state: restoreState(
        statesRef.current,
        initialPending.current ? PENDING_STATE_KEY : STATE_KEY,
        initialValue.current,
        extensions,
      ),
    });
    viewRef.current = view;
    const carried = carriedRef.current;
    // constraint: 使った印はここで下ろす。残すと、後で作る入力欄がフォーカスを奪う
    if (carried?.get()) {
      carried.set(false);
      view.focus();
      scrollCursorLine(view);
    }
    return () => {
      // constraint: 引き継ぎは、同じ描画で作る入力欄にだけ使う。マイクロタスクは、同じ描画の Effect の後に動く
      queueMicrotask(() => carried?.set(false));
      view.destroy();
    };
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    if (pending && pendingFrom.current === undefined) {
      pendingFrom.current = commitsRef.current;
      stateKeyRef.current = PENDING_STATE_KEY;
      view.setState(EditorState.create({ doc: value, extensions: extensionsRef.current }));
      statesRef.current?.set(PENDING_STATE_KEY, view.state);
    }
    let isReset = false;
    if (!pending && pendingFrom.current !== undefined) {
      const committed = pendingFrom.current !== commits;
      pendingFrom.current = undefined;
      stateKeyRef.current = STATE_KEY;
      // constraint: 確定したときは入力中の状態を引き継いで、カーソルを保つ。取り消したときは、始まる前の状態に戻す
      if (committed) statesRef.current?.set(STATE_KEY, view.state);
      else {
        view.setState(restoreState(statesRef.current, STATE_KEY, value, extensionsRef.current));
      }
      statesRef.current?.delete(PENDING_STATE_KEY);
    } else if (!pending) {
      isReset = resetsRef.current !== resets;
    }
    resetsRef.current = resets;
    commitsRef.current = commits;
    const current = view.state.doc.toString();
    if (!isReset && current === value) return;
    if (isReset) {
      view.setState(EditorState.create({ doc: value, extensions: extensionsRef.current }));
    } else {
      let from = 0;
      while (from < current.length && current[from] === value[from]) from += 1;
      view.dispatch({
        changes: { from, to: current.length, insert: value.slice(from) },
        selection: { anchor: value.length },
        scrollIntoView: true,
      });
    }
    statesRef.current?.set(stateKeyRef.current, view.state);
  }, [value, resets, pending, commits]);

  return <div className={styles["root"]} ref={parentRef} />;
}
