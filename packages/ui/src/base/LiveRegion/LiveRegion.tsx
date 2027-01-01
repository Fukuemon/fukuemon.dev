import type { ReactElement } from "react";

import styles from "./LiveRegion.module.css";

/** 読み上げの緊急度。alert は出た時点で読み上げを割り込ませ、status は今の読み上げの後に読む。 */
export type LiveUrgency = "alert" | "status";

/** 読み上げる 1 件の文言。同じ文言を続けて読ませるときは、id を変える。 */
export type LiveAnnouncement = {
  id: number;
  text: string;
  urgency: LiveUrgency;
};

/** LiveRegion の props。渡した文言は画面に見せず、読み上げだけに使う。 */
export type LiveRegionProps = {
  /** 今読み上げる文言。同じ描画で複数あるときは、全てを並べる。無いときは、どちらの要素も空にする。 */
  announcement?: LiveAnnouncement | readonly LiveAnnouncement[] | undefined;
};

/**
 * 画面に出さない、読み上げだけの領域。`role="alert"` と `role="status"` の要素を常に置き、文言だけを差し替える。
 * 要素を文言と一緒に出すと、読み上げソフトが変化を拾わないことがあるので、画面を開いたときから置いておく。
 * 文言は id ごとに新しい要素で入れ直すので、同じ文言を続けて渡しても読み上げる。
 *
 * @param props - 今読み上げる文言
 * @returns `role="alert"` の要素と `<output>` を持つ `<div>` 要素。announcement が無くても描く
 * @example
 * ```tsx
 * <LiveRegion announcement={{ id: 1, text: "保存しました", urgency: "status" }} />
 * ```
 */
export function LiveRegion({ announcement }: LiveRegionProps): ReactElement {
  const all =
    announcement === undefined ? [] : "id" in announcement ? [announcement] : announcement;
  const textOf = (urgency: LiveUrgency) =>
    all
      .filter((item) => item.urgency === urgency)
      .map((item) => <span key={item.id}>{item.text}</span>);
  return (
    <div className={styles["root"]} data-sr-only>
      <div aria-atomic="true" role="alert">
        {textOf("alert")}
      </div>
      <output aria-atomic="true">{textOf("status")}</output>
    </div>
  );
}
