import { type MouseEvent, type RefObject, useEffect, useRef } from "react";

type PopoverDismissOptions = {
  isOpen: boolean;
  setOpen: (isOpen: boolean) => void;
  /** 開くボタンと、開いた面を囲む要素。 */
  rootRef: RefObject<HTMLElement | null>;
  /** 開いた面。 */
  panelRef: RefObject<HTMLElement | null>;
  /** 開くボタンを探す。閉じた後にフォーカスを戻す先。 */
  findTrigger: (root: HTMLElement) => HTMLElement | null;
  /** true のときは、開くボタンが開閉を切り替えないので、ボタンの押下でも閉じる。 */
  closesOnTrigger: boolean;
};

type PopoverDismiss = {
  /** 開閉を切り替えるボタンの onClick に渡す。 */
  onTriggerClick: (event: MouseEvent) => void;
  /** 開閉を切り替えるボタンの onPointerDown に渡す。 */
  onTriggerPointerDown: () => void;
};

/**
 * 開いた面を閉じる聞き手を付ける。面の外の押下は document で、Escape キーとフォーカスの移動は root で聞く。signal を止めると外れる。
 * 開くボタンは、closesOnTrigger が false のときは面の内側として扱い、true のときは押すと閉じる。
 */
function listenForDismiss(
  root: HTMLElement,
  { panelRef, findTrigger, closesOnTrigger }: PopoverDismissOptions,
  signal: AbortSignal,
  close: () => void,
): void {
  document.addEventListener(
    "pointerdown",
    (event) => {
      const { target } = event;
      const inside = closesOnTrigger ? panelRef.current : root;
      if (!(target instanceof Node && inside?.contains(target))) close();
    },
    { signal },
  );
  // constraint: Escape は、フォーカスがボタンか面の中にあるときだけ扱う。エディタの「Esc の後の Tab」や、補完と検索を閉じる Esc を横取りしない
  root.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape" || event.isComposing) return;
      close();
      findTrigger(root)?.focus();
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
  if (!closesOnTrigger) return;
  // constraint: キーボードでボタンを押したときは pointerdown が出ないので、click でも閉じる。ボタンが開くメニューが、面の下に隠れないようにする
  root.addEventListener(
    "click",
    (event) => {
      if (event.target instanceof Node && findTrigger(root)?.contains(event.target)) close();
    },
    { signal },
  );
}

/**
 * `Popover` の面の閉じ方。
 * 開いている間、面の外を押すか、フォーカスが外へ出ると閉じる。
 * フォーカスがボタンか面の中にあるときの Escape キーでは、閉じてボタンへフォーカスを戻す。文字を変換している間の Escape キーは扱わない。
 */
export function usePopoverDismiss(options: PopoverDismissOptions): PopoverDismiss {
  const { isOpen, setOpen, rootRef, panelRef, findTrigger, closesOnTrigger } = options;
  const openAtPress = useRef<boolean | undefined>(undefined);

  useEffect(() => {
    const root = rootRef.current;
    if (!isOpen || !root) return;
    const controller = new AbortController();
    listenForDismiss(
      root,
      { isOpen, setOpen, rootRef, panelRef, findTrigger, closesOnTrigger },
      controller.signal,
      () => setOpen(false),
    );
    return () => controller.abort();
  }, [isOpen, setOpen, rootRef, panelRef, findTrigger, closesOnTrigger]);

  return {
    // constraint: WebKit は押したボタンにフォーカスを移さない。面にフォーカスがあるときにボタンを押すと、focusout で閉じた後の click で開き直すので、ポインターの click は押した時点の開閉で切り替える
    // constraint: click にならなかった押下（外で離す、右クリック）の控えが残るので、ポインターでない click（キーボード、detail が 0）は控えを使わない
    onTriggerClick: (event) => {
      setOpen(!(event.detail > 0 ? (openAtPress.current ?? isOpen) : isOpen));
      openAtPress.current = undefined;
    },
    onTriggerPointerDown: () => {
      openAtPress.current = isOpen;
    },
  };
}
