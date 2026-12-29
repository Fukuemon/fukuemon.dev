import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import type { Extension } from "@codemirror/state";
import { ViewPlugin } from "@codemirror/view";
import type { NodeRuntime } from "@fukuemon/node-runtime";
import { use } from "react";

import {
  type DiffReport,
  lineDiffExtension,
} from "../../../shared/code-editor/line-diff-extension";
import { shortcutKeymap } from "../../../shared/code-editor/shortcut-keymap";
import { ShortcutActionsContext } from "../../../shared/lib/useShortcuts";

import { CodeEditor } from "./CodeEditor.container";
import { syncFile } from "./file-sync.adapter";
import { languageOf } from "../state/language.logic";

// constraint: 起動のきっかけは click と訪問者の入力だけにする。pointerdown はスマホでの縦スクロールで反応し、focus は枠を開いた直後の frame.focus() で反応するため使わない
const clickToInteract = (onInteract: () => void): Extension =>
  ViewPlugin.define((view) => {
    const handleClick = () => onInteract();
    view.scrollDOM.addEventListener("click", handleClick);
    return {
      destroy: () => {
        view.scrollDOM.removeEventListener("click", handleClick);
      },
    };
  });

function languageExtension(path: string): Extension[] {
  const language = languageOf(path);
  if (language === undefined) return [];
  if (language.kind === "json") return [json()];
  return [javascript({ jsx: language.jsx, typescript: language.typescript })];
}

type FileEditorProps = {
  path: string;
  /** 渡すと、実行環境のファイルを読み、入力を書き込む。渡さないときは、initialText を読み取り専用で出す。 */
  files?: NodeRuntime["files"] | undefined;
  initialText: string;
  /** 入力欄の操作の案内を書いた要素の id。 */
  describedBy?: string | undefined;
  /** カーソルの位置をステータスバーへ渡す拡張（`EditorStatusStore` の reporter）。作ったときに 1 度だけ読む。 */
  reporter?: Extension | undefined;
  /** エディタの中を押したとき（click）か訪問者が文字を入力したときに呼ぶ。記事の枠で起動のきっかけに使う。 */
  onInteract?: (() => void) | undefined;
  /** EditorStatesContext に状態を保つときの名前。省くと path を使う。 */
  stateKey?: string | undefined;
  /** 渡すと、baseText との差分を左端に出し、差分が決まるたびに呼ぶ。作ったときに 1 度だけ読む。 */
  onDiff?: ((report: DiffReport) => void) | undefined;
  /** 差分の元のコード。元のコードに無いファイルは undefined。 */
  baseText?: string | undefined;
  /** 消えた行を並べて出すか。 */
  showRemoved?: boolean;
  /** 作ったときに入力欄へフォーカスを移す。 */
  focusOnMount?: boolean | (() => boolean);
  /** true を返すと、ファイルを読み終える前から入力を受け付ける。 */
  editableOnMount?: (() => boolean) | undefined;
  /** 入力欄にフォーカスがあるまま、画面から外すときに呼ぶ。 */
  onRemoveFocused?: (() => void) | undefined;
};

/** 1 つのファイルを開くエディタ。開くファイルを替えるときは、呼ぶ側が key を替える。 */
export function FileEditor({
  path,
  files,
  initialText,
  describedBy,
  reporter,
  onInteract,
  stateKey,
  onDiff,
  baseText,
  showRemoved = false,
  focusOnMount = false,
  editableOnMount,
  onRemoveFocused,
}: FileEditorProps) {
  const shortcuts = use(ShortcutActionsContext);
  return (
    <CodeEditor
      connect={
        files &&
        ((document) => {
          const connection = syncFile(files, path, document);
          if (!onInteract) return connection;
          return {
            input: (text) => {
              onInteract();
              connection.input(text);
            },
            close: connection.close,
          };
        })
      }
      initialText={files ? "" : initialText}
      describedBy={describedBy}
      label={path}
      stateKey={stateKey ?? path}
      showRemoved={showRemoved}
      focusOnMount={focusOnMount}
      editableOnMount={editableOnMount}
      onRemoveFocused={onRemoveFocused}
      extensions={[
        ...languageExtension(path),
        shortcutKeymap(shortcuts),
        ...(reporter ? [reporter] : []),
        ...(onInteract ? [clickToInteract(onInteract)] : []),
        ...(onDiff ? [lineDiffExtension(baseText, onDiff)] : []),
      ]}
    />
  );
}
