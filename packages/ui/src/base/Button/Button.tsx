import type { ComponentPropsWithRef, MouseEvent } from "react";
import styles from "./Button.module.css";
import { buttonClassName, type ButtonStyleOptions } from "./button-class-name";

export type { ButtonShape, ButtonSize, ButtonVariant } from "./button-class-name";

/** ボタンの props。`className` と `style` は受け付けず、見た目は variant などの props で選ぶ。 */
export type ButtonProps = Omit<ComponentPropsWithRef<"button">, "className" | "style"> &
  ButtonStyleOptions & {
    /** true の間は子の文を隠して 3 つの点の印を重ね、クリックを無視する。子の文はボタンの名前として残す。 */
    isLoading?: boolean;
  };

/**
 * 操作のボタン。type のデフォルトは button である。
 * disabled は `aria-disabled` で表し、フォーカスを受けたまま、クリックと送信を止める。押せない理由を、近くの文で伝えられるようにするためである。
 * オンとオフを切り替えるボタンは、secondary に `aria-pressed` を渡す。true の間は面と字の色を反転する。
 *
 * @param props - 見た目の指定、読み込み中かどうかと、標準の button の属性
 * @returns `<button>` 要素
 * @example
 * ```tsx
 * <Button variant="primary" isLoading={isSaving} onClick={save}>保存する</Button>
 * ```
 */
export function Button({
  variant = "primary",
  size = "M",
  shape,
  isLoading = false,
  children,
  onClick,
  type = "button",
  disabled = false,
  ...props
}: ButtonProps) {
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (disabled || isLoading) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
  };

  return (
    <button
      {...props}
      aria-busy={isLoading || undefined}
      aria-disabled={disabled || undefined}
      className={buttonClassName({ variant, size, ...(shape && { shape }) })}
      data-focus-ring="outer"
      onClick={handleClick}
      type={type}
    >
      <span className={isLoading ? styles["hidden"] : undefined}>{children}</span>
      {isLoading && (
        <span aria-hidden className={styles["dots"]}>
          <span />
          <span />
          <span />
        </span>
      )}
    </button>
  );
}
