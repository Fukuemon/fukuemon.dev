import type { ReactNode } from "react";

import { useLayoutMode } from "../shared/layout/useLayoutMode";
import { SiteHeader } from "../shared/page-header/SiteHeader";
import styles from "./CodeMain.module.css";

/**
 * ページの地。ペインを並べる画面は、画面の高さに収め、ペインを間を空けずに並べる（apps/playground/adr/flush-panes.md）。
 * PC の配置では、ヘッダの帯とペインで画面を埋め、単独のページは余白を取った枠で囲む。狭い配置のツールのページでは、ヘッダを地の上に置く。
 * 案内の画面は、PC の配置では地の上に記事と同じ幅の列を置き、ページを縦に送る。SQL のパネルだけの画面は、PC の配置と幅 48rem 未満では、ペインを並べる画面にする。狭い配置の案内の画面と、幅 48rem 以上の低い画面の SQL のパネルだけの画面には、題と知らせを縁から離す余白を地に取る。
 * 記事に埋め込んだ狭い配置では、地を出さず、ペインの面を枠いっぱいに置く。
 * PC の配置の単独のページは、上に記事のサイトと同じ並びのヘッダーを置く。
 */
export function CodeMain({
  embedded,
  column,
  children,
}: {
  embedded: boolean;
  column: boolean;
  children: ReactNode;
}) {
  const mode = useLayoutMode();
  const hasHeader = !embedded && mode === "wide";
  const className =
    column && mode === "wide"
      ? styles["column"]
      : column && !embedded
        ? styles["stack"]
        : mode === "wide" || embedded
          ? styles["panes"]
          : styles["ground"];
  const classes = [className];
  if (hasHeader) classes.push(styles["belowHeader"]);
  if (hasHeader && !column) classes.push(styles["framed"]);
  return (
    <>
      {hasHeader && <SiteHeader />}
      {/* constraint: 記事の `main` と重なる名前の無い領域にしないように、埋め込みの枠の `main` に名前を付ける */}
      <main aria-label={embedded ? "コードの実行環境" : undefined} className={classes.join(" ")}>
        {children}
      </main>
    </>
  );
}
