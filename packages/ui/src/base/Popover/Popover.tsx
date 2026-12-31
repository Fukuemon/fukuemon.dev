import { clsx } from "clsx";
import {
  type HTMLAttributes,
  type MouseEvent,
  type ReactNode,
  type Ref,
  useCallback,
  useId,
  useImperativeHandle,
  useRef,
  useState,
} from "react";

import styles from "./Popover.module.css";
import { usePopoverDismiss } from "./usePopoverDismiss";

/** 開閉を切り替えるボタンに渡す属性。`<button>` に全て付ける。 */
export type PopoverTriggerProps = {
  ref: (element: HTMLButtonElement | null) => void;
  onClick: (event: MouseEvent) => void;
  onPointerDown: () => void;
  "aria-controls": string | undefined;
  "aria-expanded": boolean;
};

/** 面を開く操作がほかにあり、開くボタンでは開閉を切り替えないときの指定。 */
export type PopoverExternalTrigger = {
  /** 面の前に置くボタン。 */
  node: ReactNode;
  /** node の中の、フォーカスを戻す先のボタンを探す。 */
  find: (root: HTMLElement) => HTMLElement | null;
};

type ElementProps = Omit<HTMLAttributes<HTMLElement>, "children" | "id"> & {
  [name: `data-${string}`]: string | undefined;
};

/** 開くボタンの指定。どちらか一方を渡す。 */
type PopoverTrigger =
  | {
      /** 開くボタンを返す。返したボタンを押すたびに開閉する。 */
      renderTrigger: (props: PopoverTriggerProps) => ReactNode;
      externalTrigger?: never;
    }
  | {
      /** ほかの操作で開くときのボタン。押すと面を閉じる。 */
      externalTrigger: PopoverExternalTrigger;
      renderTrigger?: never;
    };

/** Popover の props。開閉の状態は呼ぶ側が持つ。 */
export type PopoverProps = PopoverTrigger & {
  /** 面を出すか。 */
  isOpen: boolean;
  /** 開くか閉じるときに呼ぶ。描画のたびに変わらない関数を渡す。 */
  onOpenChange: (isOpen: boolean) => void;
  /** 開いたときに面に出す内容。 */
  children: ReactNode;
  /** ボタンと面を囲む要素と、面の要素。行の中に置くときは span にする。 */
  as?: "div" | "span";
  panelAs?: "div" | "span";
  /** ボタンと面を囲む要素の属性。 */
  rootProps?: ElementProps | undefined;
  /** 面の属性。className で、大きさと位置と字を上書きする。tabIndex を省くと -1 にする。 */
  panelProps?: ElementProps | undefined;
  /** ボタンと面を囲む要素と、開いている面の要素を受け取る。 */
  rootRef?: Ref<HTMLElement | null> | undefined;
  panelRef?: Ref<HTMLElement | null> | undefined;
};

/**
 * ボタンと、その下に開く面。面は、ボタンの右端にそろえて、幅を指定せずに開く。大きさと位置は panelProps の className で決める。
 * 開いている間、面の外を押すか、フォーカスがボタンと面の外へ出ると閉じる。
 * フォーカスがボタンか面の中にあるときに Escape キーを押すと、閉じてフォーカスをボタンに戻す。文字を変換している間の Escape キーでは閉じない。
 *
 * @param props - 開閉の状態、開くボタン、面の内容
 * @returns ボタンと、開いている間だけ面を持つ要素
 * @example
 * ```tsx
 * <Popover isOpen={isOpen} onOpenChange={setOpen} renderTrigger={(props) => <button {...props}>名前</button>}>
 *   全文
 * </Popover>
 * ```
 */
export function Popover({
  isOpen,
  onOpenChange,
  renderTrigger,
  externalTrigger,
  children,
  as = "div",
  panelAs = "div",
  rootProps,
  panelProps,
  rootRef,
  panelRef,
}: PopoverProps) {
  const panelId = useId();
  const ownRootRef = useRef<HTMLElement | null>(null);
  const ownPanelRef = useRef<HTMLElement | null>(null);
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  // constraint: span と div のどちらにも付けられるように、関数の ref で控える
  const setRoot = useCallback((element: HTMLElement | null) => {
    ownRootRef.current = element;
  }, []);
  const setPanel = useCallback((element: HTMLElement | null) => {
    ownPanelRef.current = element;
  }, []);
  useImperativeHandle<HTMLElement | null, HTMLElement | null>(rootRef, () => ownRootRef.current);
  useImperativeHandle<HTMLElement | null, HTMLElement | null>(panelRef, () => ownPanelRef.current);
  const findOwnButton = useCallback(() => button, [button]);
  const { onTriggerClick, onTriggerPointerDown } = usePopoverDismiss({
    isOpen,
    setOpen: onOpenChange,
    rootRef: ownRootRef,
    panelRef: ownPanelRef,
    findTrigger: externalTrigger?.find ?? findOwnButton,
    closesOnTrigger: externalTrigger !== undefined,
  });
  const Root: "div" | "span" = as;
  const Panel: "div" | "span" = panelAs;

  return (
    <Root {...rootProps} className={clsx(styles["root"], rootProps?.className)} ref={setRoot}>
      {renderTrigger
        ? renderTrigger({
            ref: setButton,
            onClick: onTriggerClick,
            onPointerDown: onTriggerPointerDown,
            "aria-controls": isOpen ? panelId : undefined,
            "aria-expanded": isOpen,
          })
        : externalTrigger.node}
      {isOpen && (
        <Panel
          // constraint: 面の文字を押したときに、フォーカスを面へ移す。移らないと、フォーカスが body へ移り、focusout で面が閉じ、Escape キーも届かない
          tabIndex={-1}
          {...panelProps}
          className={clsx(styles["panel"], panelProps?.className)}
          id={panelId}
          ref={setPanel}
        >
          {children}
        </Panel>
      )}
    </Root>
  );
}
