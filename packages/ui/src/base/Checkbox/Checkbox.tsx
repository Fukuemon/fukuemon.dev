import { type ComponentPropsWithRef } from "react";

import styles from "./Checkbox.module.css";

/** 見出しを持つチェックボックスの props。`id`、`type`、`children`、`className`、`style` は受け付けない。 */
export type CheckboxProps = Omit<
  ComponentPropsWithRef<"input">,
  "id" | "className" | "style" | "type" | "children"
> & {
  /** チェックボックスの見出し。`<label>` で結ぶので、文字を押しても切り替わる。 */
  label: string;
};

/**
 * 選ぶか選ばないかの 2 択のチェックボックス。ブラウザの `<input type="checkbox">` を使う。
 * 無効のときはブラウザの `disabled` で表し、フォーカスを受けない。
 * 見出しを含む行全体が押せる領域で、高さは 44px である。
 *
 * @param props - 見出しと、標準の input の属性
 * @returns チェックボックスと見出しを包む `<label>` 要素
 * @example
 * ```tsx
 * <Checkbox label="下書きを含める" checked={includesDraft} onChange={toggle} />
 * ```
 */
export function Checkbox({ label, ...props }: CheckboxProps) {
  return (
    <label className={styles["root"]}>
      <span className={styles["box"]}>
        <input {...props} className={styles["input"]} data-focus-ring="outer" type="checkbox" />
        <svg
          aria-hidden="true"
          className={styles["mark"]}
          height="20"
          viewBox="0 0 20 20"
          width="20"
        >
          <path d="M5 10.5l3.5 3.5L15 6.5" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      </span>
      {label}
    </label>
  );
}
