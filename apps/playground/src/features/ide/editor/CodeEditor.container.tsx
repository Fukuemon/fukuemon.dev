import { Compartment, EditorState, type Extension, Transaction } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { use, useEffect, useLayoutEffect, useRef } from "react";

import { EmbeddedEditorContext } from "../../../shared/code-editor/carried-focus";
import {
  EditorStatesContext,
  keepState,
  restoreState,
} from "../../../shared/code-editor/editor-states";
import { codeEditorExtensions } from "../../../shared/code-editor/extensions";
import { scrollCursorLine } from "../../../shared/code-editor/keep-cursor-visible";
import { firstDiffPosition, setShowRemoved } from "../../../shared/code-editor/line-diff-extension";
import styles from "./CodeEditor.module.css";

/** エディタの中身を読み書きする口。外から中身を置き換えるときに使う。 */
export type EditorDocument = {
  read: () => string;
  /**
   * 外から読んだ中身で置き換える。この置き換えでは、input を呼ばない。
   * initial を true にすると、元に戻す履歴に入れない。開いた直後に元に戻すと、空の中身が書き戻るためである。
   */
  replace: (text: string, options?: { initial?: boolean }) => void;
  /** 入力を受け付けるかを切り替える。 */
  setEditable: (editable: boolean) => void;
};

/** エディタと、外の中身をつなぐ処理。input は訪問者の入力のたびに呼び、close はエディタを閉じるときに呼ぶ。 */
export type EditorConnection = { input: (text: string) => void; close: () => void };

/** 差分へ送るとき、上に残す行数。 */
const CONTEXT_LINES = 2;

type CodeEditorProps = {
  /** 入力欄の読み上げる名前。 */
  label: string;
  /** 入力欄の操作の案内を書いた要素の id。読み上げで、入力欄に入ったときに伝える。 */
  describedBy?: string | undefined;
  initialText: string;
  /** codeEditorExtensions に足す拡張。言語の拡張と、ページに固有の keymap を渡す。 */
  extensions?: Extension[];
  /**
   * 作ったときに 1 度だけ呼ぶ。渡すと、エディタは読み取り専用で始まり、setEditable で入力を受け付ける。
   * 渡さないときは、initialText を読み取り専用で出す。
   */
  connect?: ((document: EditorDocument) => EditorConnection) | undefined;
  /** EditorStatesContext の入れ物に状態を保つときの名前。ファイルのパスを渡す。 */
  stateKey?: string;
  /** 元のコードから消えた行を並べて出すか。extensions に lineDiffExtension を渡したときだけ効く。 */
  showRemoved?: boolean;
  /** 作ったときに入力欄へフォーカスを移し、カーソルの行まで縦だけを送る。関数は、エディタを作るときに呼ぶ。 */
  focusOnMount?: boolean | (() => boolean);
  /** true を返すと、connect が読み終える前から入力を受け付ける。保った状態に、これから読む中身があるときに使う。 */
  editableOnMount?: (() => boolean) | undefined;
  /** 入力欄にフォーカスがあるまま、画面から外すときに呼ぶ。記事の側にフォーカスがあるときは呼ばない。 */
  onRemoveFocused?: (() => void) | undefined;
};

/**
 * EditorFrame の中に置く、CodeMirror 6 のエディタ。拡張は codeEditorExtensions に、extensions を足す。
 * エディタは 1 度だけ作る。開くファイルを替えるときは、呼ぶ側が key を替えて作り直す。
 * フォーカスの表示は持たない。呼ぶ側が、切られない祖先に `data-focus-ring="editor"` を付けるか、ペインの包みに `data-focus-ring="editor-inset"` を付けて ::after に内側の輪を引く。輪をキーの操作で入ったときだけ引くときは、`useEditorFocusOrigin` を使う。
 */
export function CodeEditor({
  label,
  describedBy,
  initialText,
  extensions,
  connect,
  stateKey,
  showRemoved = false,
  focusOnMount = false,
  editableOnMount,
  onRemoveFocused,
}: CodeEditorProps) {
  const parentRef = useRef<HTMLDivElement>(null);
  const saved = use(EditorStatesContext);
  const viewRef = useRef<EditorView>(null);
  const shownRef = useRef(showRemoved);
  const initial = useRef({
    label,
    describedBy,
    initialText,
    extensions,
    connect,
    stateKey,
    saved,
    focusOnMount,
    editableOnMount,
  });
  const embeddedRef = useRef(use(EmbeddedEditorContext));
  const removeFocusedRef = useRef(onRemoveFocused);
  useLayoutEffect(() => {
    removeFocusedRef.current = onRemoveFocused;
  });
  // constraint: フォーカスは、DOM から外す前にしか読めないので、レイアウトの Effect の後始末で読む
  useLayoutEffect(() => {
    const parent = parentRef.current;
    const embedded = embeddedRef.current;
    return () => {
      // constraint: 枠では記事の側にフォーカスがあるときも activeElement が残るので呼ばない。単独の画面の hasFocus() は、窓が非アクティブなだけで false になるので見ない
      if ((!embedded || document.hasFocus()) && parent?.contains(document.activeElement))
        removeFocusedRef.current?.();
    };
  }, []);

  useEffect(() => {
    const {
      label,
      describedBy,
      initialText,
      extensions = [],
      connect,
      stateKey,
      saved,
      focusOnMount,
      editableOnMount,
    } = initial.current;
    const editable = new Compartment();
    let connection: EditorConnection | undefined;
    const editorExtensions = [
      ...codeEditorExtensions({ label, describedBy }),
      ...extensions,
      editable.of(EditorState.readOnly.of(!editableOnMount?.())),
      EditorView.updateListener.of((update) => {
        // 外から読んだ中身で置き換えたときは、input を呼ばない
        if (!update.docChanged || update.transactions.some((t) => t.isUserEvent("load"))) return;
        connection?.input(update.state.doc.toString());
      }),
      ...(stateKey === undefined ? [] : [keepState(saved, stateKey)]),
    ];
    const view = new EditorView({
      ...(parentRef.current && { parent: parentRef.current }),
      state:
        stateKey === undefined
          ? EditorState.create({ doc: initialText, extensions: editorExtensions })
          : restoreState(saved, stateKey, initialText, editorExtensions),
    });
    viewRef.current = view;
    if (typeof focusOnMount === "function" ? focusOnMount() : focusOnMount) {
      view.focus();
      scrollCursorLine(view);
    }
    connection = connect?.({
      read: () => view.state.doc.toString(),
      replace: (text, options = {}) => {
        // 同じ中身で置き換えると、カーソルが先頭へ動くので、置き換えない
        if (view.state.doc.toString() === text) return;
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: text },
          userEvent: "load",
          annotations: options.initial ? Transaction.addToHistory.of(false) : [],
        });
      },
      setEditable: (value) =>
        view.dispatch({ effects: editable.reconfigure(EditorState.readOnly.of(!value)) }),
    });
    return () => {
      connection?.close();
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ effects: setShowRemoved.of(showRemoved) });
    // constraint: 切り替えたときだけ最初の差分へ送る。作ったときに送ると、保ったスクロールの位置を失う
    if (shownRef.current === showRemoved) return;
    shownRef.current = showRemoved;
    const position = firstDiffPosition(view.state);
    if (position === undefined) return;
    view.dispatch({
      effects: EditorView.scrollIntoView(position, {
        y: "start",
        yMargin: view.defaultLineHeight * CONTEXT_LINES,
      }),
    });
  }, [showRemoved]);

  return <div className={styles["root"]} ref={parentRef} />;
}
