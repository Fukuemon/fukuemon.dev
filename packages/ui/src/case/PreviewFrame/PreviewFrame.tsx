import { type ReactNode, useState } from "react";

import { IconButton } from "../../base/IconButton/IconButton";
import { TextField } from "../../base/TextField/TextField";
import { ToolPane, type ToolPaneState } from "../ToolPane/ToolPane";
import styles from "./PreviewFrame.module.css";

// constraint: IME の変換中の keydown の keyCode は 229 になる(出典: https://w3c.github.io/uievents/#determine-keydown-keyup-keyCode)
const IME_PROCESSING_KEY_CODE = 229;

export type PreviewFrameProps = {
  title?: string | undefined;
  /** プレビューが開いている URL。欄に出す。 */
  url: string;
  /** 渡すと、再読み込みのボタンを出す。 */
  onReload?: (() => void) | undefined;
  /**
   * 渡すと、欄を書き換えられるようにし、Enter キーで欄の文字を渡して呼ぶ。
   * 呼んだ後は、開けたかどうかにかかわらず、欄に `url` を出し直す。Escape キーと、ページの中でフォーカスが欄から外れたときも、打ちかけの文字を捨てて `url` を出し直す。欄と開いているページが食い違わないためである。
   */
  onNavigate?: ((input: string) => void) | undefined;
  /** 渡すと、別のタブで開くボタンを出す。 */
  onOpenTab?: (() => void) | undefined;
  /** 別のタブで開くボタンの説明。ボタンの `title` と、読み上げの説明に出す。 */
  openTabDescription?: string | undefined;
  /** 渡すと、iframe の代わりに、待っている間の空の中身、読み込み中、エラーのどれかを出す。 */
  state?: Extract<ToolPaneState, { kind: "pending" | "loading" | "error" }> | undefined;
  /** 再読み込みのボタン、URL の欄、別のタブで開くボタン、iframe を置く領域の `data-testid`。 */
  testIds?:
    | { reload: string; url: string; openTab?: string | undefined; frame?: string | undefined }
    | undefined;
  /** プレビューの iframe。`title` を付けて渡す。 */
  children: ReactNode;
};

/**
 * プレビューの URL の欄と、iframe を置く枠。帯には、再読み込み、URL の欄、別のタブで開くの順に並べる。
 * iframe は呼ぶ側が作る。sandbox の属性と、cross-origin isolation の下で読めるかは、プレビューを出す実行環境ごとに違うためである（docs/adr/cross-origin-isolation-scope.md）。
 */
export function PreviewFrame({
  title = "プレビュー",
  url,
  onReload,
  onNavigate,
  onOpenTab,
  openTabDescription,
  state,
  testIds,
  children,
}: PreviewFrameProps) {
  const [draft, setDraft] = useState<string>();
  const [shownUrl, setShownUrl] = useState(url);
  if (shownUrl !== url) {
    setShownUrl(url);
    setDraft(undefined);
  }

  return (
    <ToolPane
      state={state ?? { kind: "ready" }}
      title={title}
      toolbar={
        <div className={styles["toolbar"]}>
          {onReload !== undefined && (
            <IconButton
              data-testid={testIds?.reload}
              icon={
                <svg aria-hidden="true" height="16" viewBox="0 0 20 20" width="16">
                  <path
                    d="M16 10a6 6 0 1 1-2-4.5M16 3v4h-4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                </svg>
              }
              density="compact"
              label="再読み込み"
              onClick={onReload}
            />
          )}
          <div className={styles["url"]}>
            <TextField
              data-testid={testIds?.url}
              density="compact"
              isLabelHidden
              label="プレビューの URL"
              onBlur={(event) => {
                // constraint: ウィンドウを切り替えても blur が届く。そのときは欄にフォーカスが残るので、打ちかけを捨てない
                if (event.currentTarget !== document.activeElement) setDraft(undefined);
              }}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                // constraint: IME の変換を確定する Enter では開かない。Safari は変換を確定する Enter を、isComposing を外し keyCode を 229 にして送る
                if (event.nativeEvent.isComposing || event.keyCode === IME_PROCESSING_KEY_CODE)
                  return;
                if (event.key === "Enter") onNavigate?.(draft ?? url);
                if (event.key === "Enter" || event.key === "Escape") setDraft(undefined);
              }}
              readOnly={onNavigate === undefined}
              value={draft ?? url}
            />
          </div>
          {onOpenTab !== undefined && (
            <IconButton
              data-testid={testIds?.openTab}
              icon={
                <svg aria-hidden="true" height="16" viewBox="0 0 20 20" width="16">
                  <path
                    d="M11 3h6v6M17 3l-8 8M14 12v4H4V6h4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                </svg>
              }
              density="compact"
              label="別のタブで開く"
              onClick={onOpenTab}
              title={openTabDescription}
            />
          )}
        </div>
      }
    >
      <div className={styles["frame"]} data-testid={testIds?.frame}>
        {children}
      </div>
    </ToolPane>
  );
}
