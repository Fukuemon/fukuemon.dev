import {
  type ReactNode,
  type Ref,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import type { ElementMark } from "../../base/element-mark";
import { IconButton } from "../../base/IconButton/IconButton";
import { TextField } from "../../base/TextField/TextField";
import { ToolPane, type ToolPaneState } from "../ToolPane/ToolPane";
import styles from "./PreviewFrame.module.css";

// constraint: IME の変換中の keydown の keyCode は 229 になる(出典: https://w3c.github.io/uievents/#determine-keydown-keyup-keyCode)
const IME_PROCESSING_KEY_CODE = 229;

/** PreviewFrame の props。onNavigate を省くと URL の欄は読み取り専用になり、onReload を省くと再読み込みのボタンを出さない。 */
export type PreviewFrameProps = {
  title?: string | undefined;
  /** プレビューが開いている URL。欄に出す。 */
  url: string;
  /** `url` が空のときに、欄に薄い色で出す文。 */
  urlPlaceholder?: string | undefined;
  /** 渡すと、再読み込みのボタンを出す。キーボードの操作で押してボタンが消えるときは、フォーカスを URL の欄に移す。 */
  onReload?: (() => void) | undefined;
  /**
   * 渡すと、欄を書き換えられるようにし、Enter キーで欄の文字を渡して呼ぶ。
   * 呼んだ後は、開けたかどうかにかかわらず、欄に `url` を出し直す。Escape キーと、ページの中でフォーカスが欄から外れたときも、打ちかけの文字を捨てて `url` を出し直す。欄と開いているページが食い違わないためである。
   */
  onNavigate?: ((input: string) => void) | undefined;
  /** URL の欄。枠の外の操作から、欄へフォーカスを移すときに渡す。 */
  urlRef?: Ref<HTMLInputElement | null> | undefined;
  /** 渡すと、iframe の代わりに、待っている間の空の中身、読み込み中、エラーのどれかを出す。 */
  state?: Extract<ToolPaneState, { kind: "pending" | "loading" | "error" }> | undefined;
  /** 再読み込みのボタン、URL の欄、iframe を置く領域の `data-testid`。 */
  testIds?: { reload: string; url: string; frame?: string | undefined } | undefined;
  /** 再読み込みのボタン、URL の欄、iframe を置く領域の構成要素の目印。 */
  marks?:
    | {
        reload?: ElementMark | undefined;
        url?: ElementMark | undefined;
        frame?: ElementMark | undefined;
      }
    | undefined;
  /** プレビューの iframe。`title` を付けて渡す。 */
  children: ReactNode;
};

/**
 * プレビューの URL の欄と、iframe を置く枠。帯には、再読み込み、URL の欄の順に並べる。
 * iframe は呼ぶ側が作る。sandbox の属性と、cross-origin isolation の下で読めるかは、プレビューを出す実行環境ごとに違うためである（docs/adr/cross-origin-isolation-scope.md）。
 *
 * state の読み込み中とエラーの知らせは、起動の案内と同じく、枠の中央に置く。
 *
 * @param props - 開いている URL、操作と、iframe
 * @returns プレビューの領域の `<section>` 要素。state を渡したときは children を描かない
 * @example
 * ```tsx
 * <PreviewFrame url={url} onReload={reload}>
 *   <iframe src={url} title="プレビュー" />
 * </PreviewFrame>
 * ```
 */
export function PreviewFrame({
  title = "プレビュー",
  url,
  urlPlaceholder,
  onReload,
  onNavigate,
  urlRef,
  state,
  testIds,
  marks,
  children,
}: PreviewFrameProps) {
  const [draft, setDraft] = useState<string>();
  const [shownUrl, setShownUrl] = useState(url);
  if (shownUrl !== url) {
    setShownUrl(url);
    setDraft(undefined);
  }
  const urlInput = useRef<HTMLInputElement>(null);
  useImperativeHandle<HTMLInputElement | null, HTMLInputElement | null>(
    urlRef,
    () => urlInput.current,
  );
  /** キーボードの操作で再読み込みを押した直後の描画の間だけ true である。 */
  const pressedByKeyboard = useRef(false);
  useLayoutEffect(() => {
    if (!pressedByKeyboard.current) return;
    pressedByKeyboard.current = false;
    // constraint: フォーカスのあるボタンが消えると、フォーカスが文書の先頭に戻る
    if (onReload === undefined) urlInput.current?.focus();
  });

  return (
    <ToolPane
      isStatusCentered
      state={state ?? { kind: "ready" }}
      title={title}
      toolbar={
        <div className={styles["toolbar"]}>
          {onReload !== undefined && (
            <IconButton
              data-testid={testIds?.reload}
              {...marks?.reload}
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
              onClick={(event) => {
                // constraint: マウスで押したボタンから移すと、欄にフォーカスの罫が出て見た目が変わる
                pressedByKeyboard.current = event.currentTarget.matches(":focus-visible");
                onReload();
              }}
            />
          )}
          <div className={styles["url"]}>
            <TextField
              autoCapitalize="off"
              autoCorrect="off"
              data-testid={testIds?.url}
              {...marks?.url}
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
              placeholder={urlPlaceholder}
              readOnly={onNavigate === undefined}
              ref={urlInput}
              spellCheck={false}
              value={draft ?? url}
            />
          </div>
        </div>
      }
    >
      <div className={styles["frame"]} data-testid={testIds?.frame} {...marks?.frame}>
        {children}
      </div>
    </ToolPane>
  );
}
