import { type ReactNode, useEffect, useRef } from "react";

import { Button } from "../../base/Button/Button";
import { Dialog } from "../../base/Dialog/Dialog";
import type { ElementMark } from "../../base/element-mark";

/** 失う操作の前の確認のダイアログの props。開閉の状態は呼ぶ側が持つ。 */
export type ConfirmDialogProps = {
  /** true の間、ダイアログを開く。 */
  isOpen: boolean;
  /** ダイアログの題。失うものの名前を入れる。 */
  title: string;
  /** 本文。失うものの名前と、戻せないことを書く。 */
  children: ReactNode;
  /** 確定のボタンの文。「削除する」のように、失う操作の動詞にする。 */
  confirmLabel: string;
  /** 確定のボタンを押したときに呼ぶ。閉じるのは呼ぶ側が isOpen を false にしたときである。 */
  onConfirm: () => void;
  /** やめるのボタン、Esc のキー、閉じるボタン、背景のクリックで呼ぶ。確定の処理中は呼ばない。 */
  onCancel: () => void;
  /** true の間、確定のボタンを読み込み中にし、やめる操作を受け付けない。 */
  isConfirming?: boolean;
  /** ダイアログ、確定のボタン、やめるのボタンの `data-testid`。題と本文の領域は、渡したときだけ付ける。 */
  testIds?:
    | {
        dialog: string;
        confirm: string;
        cancel: string;
        title?: string | undefined;
        body?: string | undefined;
      }
    | undefined;
  /** ダイアログ、確定・やめるボタン、題、本文の構成要素の目印。 */
  marks?:
    | {
        dialog?: ElementMark | undefined;
        confirm?: ElementMark | undefined;
        cancel?: ElementMark | undefined;
        title?: ElementMark | undefined;
        body?: ElementMark | undefined;
      }
    | undefined;
};

/**
 * データを失う操作を確定する前の確認。Dialog と Button を組み、確定のボタンを danger にする。
 * 開くと、やめるのボタンにフォーカスを当てる。Enter のキーを続けて押しても、誤って確定しないためである。
 *
 * @param props - 開閉の状態、題、本文と、確定とやめる操作
 * @returns やめると確定のボタンを下端に持つ Dialog の要素。閉じている間も `<dialog>` を描く
 * @example
 * ```tsx
 * <ConfirmDialog
 *   isOpen={isOpen}
 *   title="メモを削除しますか"
 *   confirmLabel="削除する"
 *   onConfirm={remove}
 *   onCancel={close}
 * >
 *   削除したメモは戻せません。
 * </ConfirmDialog>
 * ```
 */
export function ConfirmDialog({
  isOpen,
  title,
  children,
  confirmLabel,
  onConfirm,
  onCancel,
  isConfirming = false,
  testIds,
  marks,
}: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  // 子の Dialog の effect が showModal で開いた後に動くので、開いたときの既定のフォーカスを上書きできる
  useEffect(() => {
    if (isOpen) cancelRef.current?.focus();
  }, [isOpen]);

  const cancel = () => {
    if (!isConfirming) onCancel();
  };

  return (
    <Dialog
      footer={
        <>
          <Button
            data-testid={testIds?.cancel}
            {...marks?.cancel}
            disabled={isConfirming}
            onClick={cancel}
            ref={cancelRef}
            variant="secondary"
          >
            やめる
          </Button>
          <Button
            data-testid={testIds?.confirm}
            {...marks?.confirm}
            isLoading={isConfirming}
            onClick={onConfirm}
            variant="danger"
          >
            {confirmLabel}
          </Button>
        </>
      }
      isOpen={isOpen}
      mark={marks?.dialog}
      onClose={cancel}
      partMarks={{ title: marks?.title, body: marks?.body }}
      partTestIds={{ title: testIds?.title, body: testIds?.body }}
      testId={testIds?.dialog}
      title={title}
    >
      {children}
    </Dialog>
  );
}
