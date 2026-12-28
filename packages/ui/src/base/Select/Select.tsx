import { clsx } from "clsx";
import { type ComponentPropsWithRef, useId } from "react";

import styles from "./Select.module.css";

/** 見出しを持つ選択の欄の props。`id`、`className`、`style` は受け付けない。 */
export type SelectProps = Omit<ComponentPropsWithRef<"select">, "id" | "className" | "style"> & {
  /** 欄の見出し。欄の左に置き、`<label>` で欄に結ぶ。 */
  label: string;
  /**
   * compact は、欄を 28px の高さ、値と見出しを 13px にする。欄の高さは、触る端末（pointer: coarse）では 44px にする（apps/playground/adr/dense-text-and-targets.md）。
   * コードを動かす画面のペインに置く欄に使う（apps/playground/adr/dense-text-and-targets.md）。
   */
  density?: "default" | "compact";
};

/**
 * 決まった値から 1 つを選ぶ欄。ブラウザの `<select>` を使い、見出しを左に置く。
 * コードを動かす画面のペインの面に置くので、欄の面は `surface-pane` にする（packages/ui/design/components.md）。
 *
 * @param props - 見出しと、標準の select の属性
 * @returns 見出しと `<select>` を持つ `<div>` 要素
 * @example
 * ```tsx
 * <Select label="件数" value={size} onChange={change}>
 *   <option value="10">10</option>
 * </Select>
 * ```
 */
export function Select({ label, density = "default", children, ...props }: SelectProps) {
  const isCompact = density === "compact";
  const id = useId();
  return (
    <div className={clsx(styles["root"], isCompact && styles["compact"])}>
      <label className={styles["label"]} htmlFor={id}>
        {label}
      </label>
      <select {...props} className={styles["select"]} data-focus-ring="outer" id={id}>
        {children}
      </select>
    </div>
  );
}
