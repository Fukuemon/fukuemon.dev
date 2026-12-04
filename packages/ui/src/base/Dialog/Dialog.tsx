import { clsx } from "clsx";
import { type ReactNode, useEffect, useId, useLayoutEffect, useRef } from "react";

export type DialogProps = {
  /** true の間、`showModal` で開く。 */
  isOpen: boolean;
  /** Esc のキー、閉じるボタン、背景のクリックで閉じるときに呼ぶ。isOpen を false にするのは呼び出す側である。 */
  onClose: () => void;
  /** ダイアログの題。`aria-labelledby` で名前にする。 */
  title: string;
  children: ReactNode;
  /** 下端に並べる操作のボタン。主のボタンは 1 つまでにする。 */
  footer?: ReactNode;
  /** `<dialog>` に付ける `data-testid`。 */
  testId?: string;
};

/**
 * モーダルのダイアログ。`<dialog>` の `showModal` で開き、外を操作できなくする。
 * 閉じると、ブラウザが開く前にフォーカスのあった要素へフォーカスを戻す。
 */
export function Dialog({ isOpen, onClose, title, children, footer, testId }: DialogProps) {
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
      className={clsx(
        "m-auto w-full max-w-lg rounded-control border border-border-field bg-surface-raised p-0 text-text shadow-raised",
        "open:animate-fade-in backdrop:animate-fade-in backdrop:bg-overlay",
      )}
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
      <span aria-hidden="true" className="block h-1 animate-stroke bg-text stroke-brush" />
      <div className="flex flex-col gap-4 p-6">
        <div className="flex items-start justify-between gap-4">
          <h2 className="font-heading text-heading-sm font-semibold" id={titleId}>
            {title}
          </h2>
          <button
            aria-label="閉じる"
            className="-m-2 inline-grid size-11 shrink-0 cursor-pointer place-items-center rounded-control hover:bg-surface-raised-subtle focus-visible:focus-ring"
            onClick={onClose}
            type="button"
          >
            <svg aria-hidden="true" height="20" viewBox="0 0 20 20" width="20">
              <path d="M5 5l10 10M15 5L5 15" fill="none" stroke="currentColor" strokeWidth="2" />
            </svg>
          </button>
        </div>
        <div className="text-body">{children}</div>
        {footer !== undefined && <div className="flex justify-end gap-3">{footer}</div>}
      </div>
    </dialog>
  );
}
