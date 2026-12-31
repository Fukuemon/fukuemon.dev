import { clsx } from "clsx";
import type { ReactNode } from "react";

import type { ElementMark } from "../../base/element-mark";
import { type TabItem, Tabs } from "../../base/Tabs/Tabs";
import { type CodeThemeName, type VsCodeTheme, toVsCodeTheme } from "../../tokens/code-theme";
import { ToolPane, type ToolPaneState } from "../ToolPane/ToolPane";
import styles from "./EditorFrame.module.css";

/** 開いたファイルの 1 つ。 */
export type EditorFile = Pick<TabItem, "id" | "label">;

/** ファイルのタブとエディタのエンジンを置く枠の props。選んでいるファイルは呼ぶ側が持つ。 */
export type EditorFrameProps = {
  title?: string | undefined;
  files: readonly EditorFile[];
  selectedId?: string | undefined;
  onSelect: (id: string) => void;
  /** 渡すと、ファイルのタブに閉じるボタンを付ける。 */
  onClose?: ((id: string) => void) | undefined;
  /** 渡すと、エディタの下の帯に出す（カーソルの位置、言語）。 */
  status?: ReactNode | undefined;
  /** ファイルのタブの並びの右に置く操作（「差分」ボタン、操作の説明の `HelpButton`）。keepActions を渡さないときは、タブがあるときだけ出す。 */
  actions?: ReactNode | undefined;
  /** true のときは、開いたファイルが無くても帯を残し、actions を置く。state を渡したときは出さない。 */
  keepActions?: boolean | undefined;
  /** ファイルのタブの並びの左に置く操作。ファイルが無いときも、帯を残して出す。state を渡している間は出さない。 */
  start?: ReactNode | undefined;
  /** true のときは、ファイルのタブの帯を隠す。エンジンは作り直さない。低い画面で入力している間に使う。 */
  hideTabs?: boolean | undefined;
  /**
   * true のときは、ファイルのタブの並びを作らず、選んだファイルのエンジンだけを置く。
   * タブの一覧、タブのパネル、ファイルの名前は、読み上げの情報にも出ない。start と actions は出さない。
   */
  withoutTabs?: boolean | undefined;
  /** エンジンに渡すコードの色のテーマ。どちらにするかは呼ぶ側が決める。 */
  themeName?: CodeThemeName | undefined;
  /** 渡すと、エンジンの代わりに、待っている間の空の中身、読み込み中、エラーのどれかを出す。 */
  state?: Extract<ToolPaneState, { kind: "pending" | "loading" | "error" }> | undefined;
  /**
   * none のときは、エンジンを置く領域に最小の高さ（192px）を付けず、枠を置く側が決めた高さに合わせる。
   * 入力欄を低くして、結果の欄と縦に並べるときに使う。
   */
  minBodyHeight?: "default" | "none" | undefined;
  /** 開いたファイルが無いときに、エンジンの代わりに出す案内。 */
  emptyMessage?: string | undefined;
  /** ファイルのタブの並びに付ける `data-testid`。 */
  tabsTestId?: string | undefined;
  /** エンジンを置く領域に付ける `data-testid`。 */
  bodyTestId?: string | undefined;
  /** ファイルのタブの並びに付ける構成要素の目印。 */
  tabsMark?: ElementMark | undefined;
  /** エンジンを置く領域に付ける構成要素の目印。 */
  bodyMark?: ElementMark | undefined;
  /** 選んだファイルを開くエンジン。themeName から作った VS Code の形式のテーマを受け取る。 */
  children: (theme: VsCodeTheme, file: EditorFile) => ReactNode;
};

/**
 * ファイルのタブと、エディタのエンジンを置く枠。エンジンは持たず、ペインの面と等幅の文字の中に children を描く。
 * CSS の変数を読めるエンジンは面の色をそのまま継ぎ、色の値を求めるエンジンは children が受け取るテーマを使う（packages/ui/adr/code-colors-from-tokens.md）。
 *
 * @param props - ファイルのタブ、選んでいるファイルと、エンジンを描く関数
 * @returns エディタの領域の `<section>` 要素。state を渡したときと files が空のときは、タブとエンジンを描かない
 * @example
 * ```tsx
 * <EditorFrame files={[{ id: "server.js", label: "server.js" }]} onSelect={select}>
 *   {(theme, file) => <Editor theme={theme} path={file.id} />}
 * </EditorFrame>
 * ```
 */
export function EditorFrame({
  title = "エディタ",
  files,
  selectedId,
  onSelect,
  onClose,
  status,
  actions,
  keepActions = false,
  start,
  hideTabs = false,
  withoutTabs = false,
  themeName = "light",
  state,
  minBodyHeight = "default",
  emptyMessage = "ファイルを選ぶと、ここに開きます。",
  tabsTestId,
  bodyTestId,
  tabsMark,
  bodyMark,
  children,
}: EditorFrameProps) {
  const selected = files.find((file) => file.id === selectedId) ?? files[0];
  const hasStart = start !== undefined && start !== null && start !== false;
  const bare = selected === undefined && state === undefined && (keepActions || hasStart);
  const paneState: ToolPaneState =
    state ??
    (selected === undefined && !bare
      ? { kind: "empty", message: emptyMessage }
      : { kind: "ready" });
  const theme = toVsCodeTheme(themeName);
  const renderBody = (file: EditorFile, shown: boolean) => (
    // constraint: スクロールはエンジンが持つ。枠でもスクロールさせると、スクロールバーが 2 重になる
    <div
      data-testid={bodyTestId}
      {...bodyMark}
      className={clsx(styles["body"], minBodyHeight === "none" && styles["bodyShort"])}
    >
      {shown && children(theme, file)}
    </div>
  );

  return (
    <ToolPane footer={status} state={paneState} title={title}>
      {bare && (
        <>
          <div className={styles["emptyBar"]} hidden={hideTabs}>
            {start}
            {keepActions && <div className={styles["emptyActions"]}>{actions}</div>}
          </div>
          <p className={styles["empty"]}>{emptyMessage}</p>
        </>
      )}
      {selected !== undefined && withoutTabs && renderBody(selected, true)}
      {selected !== undefined && !withoutTabs && (
        <Tabs
          items={files.map((file) => ({
            id: file.id,
            label: file.label,
            closable: onClose !== undefined,
            content: renderBody(file, file.id === selected.id),
          }))}
          band="subtle"
          density="compact"
          end={actions}
          hideBar={hideTabs}
          start={start}
          label="開いたファイル"
          labelFont="code"
          onClose={onClose}
          onSelect={onSelect}
          panel="flush"
          selectedId={selected.id}
          mark={tabsMark}
          testId={tabsTestId}
        />
      )}
    </ToolPane>
  );
}
