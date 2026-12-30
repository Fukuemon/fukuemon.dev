import { type ReactNode, useState } from "react";

import { useLayoutMode } from "../shared/layout/useLayoutMode";
import { HeaderSlotContext } from "../shared/page-header/PageHeader";
import { SiteHeader } from "../shared/page-header/SiteHeader";
import styles from "./CodeMain.module.css";

/**
 * ページの地。ペインを並べる画面は、画面の高さに収め、ペインを間を空けずに並べる（apps/playground/adr/flush-panes.md）。
 * PC の配置では、ヘッダの帯とペインで画面を埋め、単独のページは余白を取った枠で囲む。狭い配置のツールのページでは、ヘッダを地の上に置く。
 * 案内の画面は、PC の配置では地の上に記事と同じ幅の列を置き、ページを縦に送る。SQL のパネルだけの画面は、PC の配置と幅 48rem 未満では、ペインを並べる画面にする。狭い配置の案内の画面と、幅 48rem 以上の低い画面の SQL のパネルだけの画面には、題と知らせを縁から離す余白を地に取る。
 * 記事に埋め込んだ狭い配置では、地を出さず、ペインの面を枠いっぱいに置く。
 * 帯の `PageHeader` は、どの配置でも同じ置き場へ描く。PC の配置の単独のページでは置き場が `main` の外になり、ほかの配置と埋め込みでは `main` の中になる。
 * siteHeader の画面は、代わりに記事のサイトと同じ並びのヘッダーを上に置く。
 */
export function CodeMain({
  embedded,
  column,
  siteHeader = false,
  children,
}: {
  embedded: boolean;
  column: boolean;
  /** 帯を持たない画面（教材を開けないときの案内）で true にする。 */
  siteHeader?: boolean;
  children: ReactNode;
}) {
  const mode = useLayoutMode();
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const isPc = !embedded && mode === "wide";
  const hasSiteHeader = isPc && siteHeader;
  const framed = isPc && !siteHeader && !column;
  const className =
    column && mode === "wide"
      ? styles["column"]
      : column && !embedded
        ? styles["stack"]
        : mode === "wide" || embedded
          ? styles["panes"]
          : styles["ground"];
  return (
    <>
      {hasSiteHeader && <SiteHeader />}
      {/* constraint: 配置が替わってもペインと帯を作り直さないように、要素の並びは変えず、クラスと役割だけを替える */}
      {/* constraint: 枠の上の余白が body へ抜けてページが縦に伸びないように、flow-root の要素で受ける */}
      <div
        className={
          framed
            ? styles["frameArea"]
            : `${styles["contents"]} ${hasSiteHeader ? styles["belowHeader"] : ""}`
        }
      >
        {/* constraint: 記事の `main` と重なる名前の無い領域にしないように、埋め込みの枠の `main` に名前を付ける */}
        <div
          aria-label={embedded ? "コードの実行環境" : undefined}
          className={
            framed
              ? `${styles["panes"]} ${styles["framed"]}`
              : isPc
                ? styles["contents"]
                : className
          }
          role={isPc ? undefined : "main"}
        >
          {/* constraint: ページのヘッダーとして読み上げに伝えるには、PC の配置の帯を `main` の外に置く */}
          <div className={styles["contents"]} ref={setSlot} />
          <div
            className={framed ? styles["body"] : isPc ? className : styles["contents"]}
            role={isPc ? "main" : undefined}
          >
            <HeaderSlotContext value={{ slot, inMain: !isPc }}>{children}</HeaderSlotContext>
          </div>
        </div>
      </div>
    </>
  );
}
