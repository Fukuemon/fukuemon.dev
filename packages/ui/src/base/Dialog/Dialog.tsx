import { type ReactNode, useEffect, useId, useLayoutEffect, useRef } from "react";

import type { ElementMark } from "../element-mark";
import { ModalLiveRegion } from "../LiveRegion/LiveRegionScope";
import styles from "./Dialog.module.css";

/** モーダルのダイアログの props。開閉の状態は呼び出す側が持つ。 */
export type DialogProps = {
  /** true の間、`showModal` で開く。 */
  isOpen: boolean;
  /** Esc のキー、閉じるボタン、背景のクリックで閉じるときに呼ぶ。isOpen を false にするのは呼び出す側である。 */
  onClose: () => void;
  /** ダイアログの題。`aria-labelledby` で名前にする。 */
  title: string;
  children: ReactNode;
  /** 下端に並べる操作のボタン。主のボタンは 1 つまでにする。 */
  footer?: ReactNode | undefined;
  /** `<dialog>` に付ける `data-testid`。 */
  testId?: string | undefined;
  /** 題の見出しと、本文の領域に付ける `data-testid`。 */
  partTestIds?: { title?: string | undefined; body?: string | undefined } | undefined;
  /** `<dialog>` に付ける構成要素の目印。 */
  mark?: ElementMark | undefined;
  /** 題の見出しと、本文の領域に付ける構成要素の目印。 */
  partMarks?: { title?: ElementMark | undefined; body?: ElementMark | undefined } | undefined;
};

/**
 * モーダルのダイアログ。`<dialog>` の `showModal` で開き、外を操作できなくする。
 * 閉じると、ブラウザが開く前にフォーカスのあった要素へフォーカスを戻す。
 *
 * @param props - 開閉の状態、題、本文、下端の操作
 * @returns `<dialog>` 要素。閉じている間も描き、isOpen に合わせて開閉する
 * @example
 * ```tsx
 * <Dialog isOpen={isOpen} onClose={close} title="保存の方法">本文</Dialog>
 * ```
 */
export function Dialog({
  isOpen,
  onClose,
  title,
  children,
  footer,
  testId,
  partTestIds,
  mark,
  partMarks,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) dialog.showModal();
    if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  // 開いたまま外されたときも閉じて、ブラウザにフォーカスを戻させる。layout の後始末は、要素が DOM から外れる前に走る
  useLayoutEffect(() => {
    const dialog = ref.current;
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- 背景のクリックはマウスの便宜で、キーボードでは Esc のキーと閉じるボタンで閉じる
    <dialog
      aria-labelledby={titleId}
      data-testid={testId}
      {...mark}
      className={styles["dialog"]}
      // Esc のキーでは、ブラウザが自分で閉じるのを止め、閉じるかを呼び出す側の isOpen に任せる
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        // 背景のクリックは、dialog 自身へのクリックとして届く
        if (event.target === event.currentTarget) onClose();
      }}
      ref={ref}
    >
      <span aria-hidden="true" className={styles["stroke"]} />
      <div className={styles["content"]}>
        <div className={styles["header"]}>
          <h2
            className={styles["title"]}
            data-testid={partTestIds?.title}
            id={titleId}
            {...partMarks?.title}
          >
            {title}
          </h2>
          <button
            aria-label="閉じる"
            className={styles["close"]}
            data-focus-ring="outer"
            onClick={onClose}
            type="button"
          >
            <svg aria-hidden="true" height="20" viewBox="0 0 20 20" width="20">
              <path d="M5 5l10 10M15 5L5 15" fill="none" stroke="currentColor" strokeWidth="2" />
            </svg>
          </button>
        </div>
        <div className={styles["body"]} data-testid={partTestIds?.body} {...partMarks?.body}>
          {children}
        </div>
        {footer !== undefined && <div className={styles["footer"]}>{footer}</div>}
      </div>
      <ModalLiveRegion isOpen={isOpen} />
    </dialog>
  );
}
