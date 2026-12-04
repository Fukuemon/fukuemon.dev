import { clsx } from "clsx";
import type { ComponentPropsWithRef } from "react";

export type IconButtonProps = Omit<
  ComponentPropsWithRef<"button">,
  "aria-label" | "children" | "className" | "style"
> & {
  /** 読み上げる名前。印だけのボタンなので必ず渡す。 */
  label: string;
  /** ボタンに描く印。`aria-hidden` の SVG を渡す。 */
  icon: React.ReactNode;
  /** compact は押せる領域を 28×28px にし、触る端末（pointer: coarse）では見た目を 32px、押せる領域を 44px にする（apps/playground/adr/0009-dense-text-and-targets.md）。 コードを動かす画面の帯に置くボタンに使う（apps/playground/adr/0009-dense-text-and-targets.md）。 */
  density?: "default" | "compact";
};

/**
 * 印だけのボタン。押せる領域は 44×44px にする。density が compact のときは 28×28px にし、触る端末では見た目を 32×32px にして、押せる領域を見た目の外まで 44×44px に広げる。
 * 名前は label を `aria-label` に渡し、印には名前を持たせない。
 */
export function IconButton({
  label,
  icon,
  density = "default",
  type = "button",
  ...props
}: IconButtonProps) {
  return (
    <button
      {...props}
      aria-label={label}
      className={clsx(
        // constraint: compact はペインの帯に置き、帯の縁と隣の要素で外側の輪が欠けるので、輪を内側に引く（packages/ui/adr/0007-inset-focus-ring.md）
        "inline-grid cursor-pointer place-items-center text-text",
        density === "compact"
          ? "relative size-7 rounded-control-compact hover:bg-pane-hover focus-visible:focus-ring-inset pointer-coarse:size-8 pointer-coarse:after:absolute pointer-coarse:after:-inset-1.5"
          : "size-11 rounded-control hover:bg-surface-subtle focus-visible:focus-ring",
      )}
      type={type}
    >
      {icon}
    </button>
  );
}
