import { type MouseEvent, type RefObject, useEffect, useRef } from "react";

type PopoverDismissOptions = {
  isOpen: boolean;
  setOpen: (isOpen: boolean) => void;
  /** 閉じたときに呼ばれる。Escape・閉じるボタン・トリガーの押下で閉じたときは true を渡す。 */
  onClose?: ((focusedTrigger: boolean) => void) | undefined;
  /** 開くボタンと、開いた面を囲む要素。 */
  rootRef: RefObject<HTMLElement | null>;
  /** 開くボタン。閉じた後にフォーカスを戻す先。 */
  triggerRef: RefObject<HTMLElement | null>;
};

type PopoverDismiss = {
  /** 開くボタンの onClick に渡す。 */
  onTriggerClick: (event: MouseEvent) => void;
  /** 開くボタンの onPointerDown に渡す。 */
  onTriggerPointerDown: () => void;
  /** 閉じて、開くボタンへフォーカスを戻す。面の閉じるボタンに使う。 */
  closeAndFocusTrigger: () => void;
};

/** 開いた面を閉じる聞き手を付ける。面の外の押下は document で、Escape キーとフォーカスの移動は root で聞く。signal を止めると外れる。 */
function listenForDismiss(
  root: HTMLElement,
  signal: AbortSignal,
  close: () => void,
  closeAndFocus: () => void,
): void {
  document.addEventListener(
    "pointerdown",
    (event) => {
      const { target } = event;
      if (!(target instanceof Node && root.contains(target))) close();
    },
    { signal },
  );
  // constraint: Escape は、フォーカスがボタンか面の中にあるときだけ扱う。エディタの「Esc の後の Tab」や、補完と検索を閉じる Esc を横取りしない
  root.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape" && !event.isComposing) closeAndFocus();
    },
    { signal },
  );
  // constraint: フォーカスがボタンと面の外へ出たら閉じる。面が、移った先の要素（エディタの行）に重なり続けないようにする
  root.addEventListener(
    "focusout",
    (event) => {
      const { relatedTarget } = event;
      if (!(relatedTarget instanceof Node && root.contains(relatedTarget))) close();
    },
    { signal },
  );
}

/**
 * ボタンの下に開く面（`HelpButton` の説明、`AnchoredStatusBadge` の詳細）の閉じ方をそろえる。
 * 開いている間、面の外を押すか、フォーカスが外へ出ると閉じる。
 * フォーカスがボタンか面の中にあるときの Escape キーでは、閉じてボタンへフォーカスを戻す。文字を変換している間の Escape キーは扱わない。
 */
export function usePopoverDismiss({
  isOpen,
  setOpen,
  onClose,
  rootRef,
  triggerRef,
}: PopoverDismissOptions): PopoverDismiss {
  const openAtPress = useRef<boolean | undefined>(undefined);

  useEffect(() => {
    const root = rootRef.current;
    if (!isOpen || !root) return;
    const controller = new AbortController();
    listenForDismiss(
      root,
      controller.signal,
      () => {
        setOpen(false);
        onClose?.(false);
      },
      () => {
        setOpen(false);
        triggerRef.current?.focus();
        onClose?.(true);
      },
    );
    return () => controller.abort();
  }, [isOpen, setOpen, onClose, rootRef, triggerRef]);

  return {
    // constraint: WebKit は押したボタンにフォーカスを移さない。面にフォーカスがあるときにボタンを押すと、focusout で閉じた後の click で開き直すので、ポインターの click は押した時点の開閉で切り替える
    // constraint: click にならなかった押下（外で離す、右クリック）の控えが残るので、ポインターでない click（キーボード、detail が 0）は控えを使わない
    onTriggerClick: (event) => {
      const nextOpen = !(event.detail > 0 ? (openAtPress.current ?? isOpen) : isOpen);
      setOpen(nextOpen);
      if (!nextOpen) onClose?.(true);
      openAtPress.current = undefined;
    },
    onTriggerPointerDown: () => {
      openAtPress.current = isOpen;
    },
    closeAndFocusTrigger: () => {
      setOpen(false);
      triggerRef.current?.focus();
      onClose?.(true);
    },
  };
}
