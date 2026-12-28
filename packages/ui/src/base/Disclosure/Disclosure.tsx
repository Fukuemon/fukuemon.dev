import { clsx } from "clsx";
import type { ReactNode } from "react";

import styles from "./Disclosure.module.css";

/** 要約を押して中身を開閉する領域の props。開閉の状態は中で持ち、`defaultOpen` は最初の状態である。 */
export type DisclosureProps = {
  /** 閉じていても読める要約。 */
  summary: string;
  children: ReactNode;
  defaultOpen?: boolean;
  /** compact は、要約を 24px の高さと太字の 13px にし、中身の余白を詰める。要約の高さは、触る端末（pointer: coarse）では 44px にする（apps/playground/adr/dense-text-and-targets.md）。コードを動かす画面に使う（apps/playground/adr/dense-text-and-targets.md）。 */
  density?: "default" | "compact";
};

/**
 * 要約を押すと中身を開閉する枠。DADS のアコーディオンを元にする。
 * JavaScript なしでも開閉できるよう、`<details>` と `<summary>` だけで組む。
 *
 * @param props - 要約と中身、最初の開閉の状態
 * @returns 要約と中身を持つ `<details>` 要素
 * @example
 * ```tsx
 * <Disclosure summary="詳しい説明">本文</Disclosure>
 * ```
 */
export function Disclosure({
  summary,
  children,
  defaultOpen = false,
  density = "default",
}: DisclosureProps) {
  const isCompact = density === "compact";
  return (
    <details className={clsx(styles["root"], isCompact && styles["compact"])} open={defaultOpen}>
      <summary className={styles["summary"]} data-focus-ring="outer">
        <svg
          aria-hidden="true"
          className={styles["chevron"]}
          height="16"
          viewBox="0 0 16 16"
          width="16"
        >
          <path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
        {summary}
      </summary>
      <div className={styles["body"]}>{children}</div>
    </details>
  );
}
