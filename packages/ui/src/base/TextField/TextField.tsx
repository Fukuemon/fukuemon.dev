import { clsx } from "clsx";
import { type ComponentPropsWithRef, type ReactNode, useId } from "react";

import styles from "./TextField.module.css";

/** 見出しを持つ 1 行の入力欄の props。`id`、`className`、`style` は受け付けない。 */
export type TextFieldProps = Omit<ComponentPropsWithRef<"input">, "id" | "className" | "style"> & {
  /** 欄の見出し。`<label>` で欄に結ぶ。 */
  label: string;
  /** 見出しの下に出す補足。`aria-describedby` で欄に結ぶ。 */
  description?: string;
  /** 誤りの文。渡すと欄を `aria-invalid` にし、`aria-describedby` で欄に結ぶ。`role="alert"` は付けない。 */
  error?: string;
  /** true のときは見出しを画面に出さず、読み上げにだけ渡す。欄の役割を、案内の文（placeholder）と印か、置き場で示せるときだけに使う。 */
  isLabelHidden?: boolean;
  /**
   * 欄の形。`underline` は墨の下罫だけを引き、ヘッダーのように面の上に溶け込ませる欄に使う。
   * 案内の文（placeholder）は明朝になる。hover で罫が 2px になり、フォーカスすると緑の筆の線が左から引かれる。
   * フォーカスの表示は、標準の `data-focus-ring` の代わりにこの緑の罫が担う（DesignDoc の「フォーカスの表示」の例外）。
   */
  appearance?: "boxed" | "underline";
  /** `underline` の欄の左に置く印。装飾なので読み上げから外す。 */
  leading?: ReactNode;
  /**
   * compact は、欄を 28px の高さ、値と見出しを 13px にする。欄の高さは、触る端末（pointer: coarse）では 44px にする（apps/playground/adr/dense-text-and-targets.md）。`appearance="boxed"` だけに効く。
   * コードを動かす画面の帯に置く欄（プレビューの URL、ファイルの名前）に使う（apps/playground/adr/dense-text-and-targets.md）。
   */
  density?: "default" | "compact";
};

/**
 * 1 行の文字の入力欄。見出し、補足、誤りの文を欄に結ぶ。
 * `boxed` の欄は、見た目の高さが 40px で、押せる領域は上下に 2px ずつ広げた 44px である。density が compact のときは、見た目も押せる領域も 28px にし、触る端末では 44px にする。
 *
 * @param props - 見出し、補足、誤りの文と、標準の input の属性
 * @returns 見出しと入力欄を持つ `<div>` 要素。description と error は、渡したときだけ描く
 * @example
 * ```tsx
 * <TextField label="ファイルの名前" value={name} onChange={change} error={error} />
 * ```
 */
export function TextField({
  label,
  description,
  error,
  required,
  isLabelHidden = false,
  appearance = "boxed",
  leading,
  density = "default",
  ...props
}: TextFieldProps) {
  const isCompact = density === "compact" && appearance === "boxed";
  const id = useId();
  const descriptionId = description === undefined ? undefined : `${id}-description`;
  const errorId = error === undefined ? undefined : `${id}-error`;
  const describedBy = [descriptionId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={clsx(styles["root"], isCompact && styles["compact"])}>
      <label
        className={clsx(
          styles["label"],
          isCompact && styles["labelCompact"],
          isLabelHidden && styles["labelHidden"],
        )}
        htmlFor={id}
      >
        {label}
        {required && <span className={styles["required"]}>必須</span>}
      </label>
      {description !== undefined && (
        <p className={styles["description"]} id={descriptionId}>
          {description}
        </p>
      )}
      {appearance === "boxed" ? (
        <div className={styles["field"]}>
          <input
            {...props}
            aria-describedby={describedBy}
            aria-invalid={error === undefined ? undefined : true}
            className={styles["input"]}
            id={id}
            required={required}
          />
          <span
            aria-hidden
            className={clsx(styles["face"], !isCompact && styles["stitched"])}
            data-focus-ring="peer"
          />
        </div>
      ) : (
        <div className={styles["underline"]}>
          {leading !== undefined && (
            <span aria-hidden className={styles["leading"]}>
              {leading}
            </span>
          )}
          <input
            {...props}
            aria-describedby={describedBy}
            aria-invalid={error === undefined ? undefined : true}
            className={styles["underlineInput"]}
            id={id}
            required={required}
          />
          <span aria-hidden className={styles["rule"]} />
          <span aria-hidden className={styles["focusLine"]} />
        </div>
      )}
      {error !== undefined && (
        <p className={styles["error"]} id={errorId}>
          <svg aria-hidden="true" height="16" viewBox="0 0 16 16" width="16">
            <circle cx="8" cy="8" fill="none" r="7" stroke="currentColor" strokeWidth="1.5" />
            <path d="M8 4v5M8 11v1" stroke="currentColor" strokeWidth="1.5" />
          </svg>
          {error}
        </p>
      )}
    </div>
  );
}
