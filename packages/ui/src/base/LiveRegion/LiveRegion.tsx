import { clsx } from "clsx";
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

export type LiveRegionProps = {
  /** 今読み上げる文言。無いときは、どちらの要素も空にする。 */
  announcement?: LiveAnnouncement | undefined;
};

/**
 * 画面に出さない、読み上げだけの領域。`role="alert"` と `role="status"` の要素を常に置き、文言だけを差し替える。
 * 要素を文言と一緒に出すと、読み上げソフトが変化を拾わないことがあるので、画面を開いたときから置いておく。
 * 文言は id ごとに新しい要素で入れ直すので、同じ文言を続けて渡しても読み上げる。
 */
export function LiveRegion({ announcement }: LiveRegionProps): ReactElement {
  const textOf = (urgency: LiveUrgency) =>
    announcement?.urgency === urgency ? (
      <span key={announcement.id}>{announcement.text}</span>
    ) : null;
  return (
    <div className={clsx("sr-only", styles.root)}>
      <div aria-atomic="true" role="alert">
        {textOf("alert")}
      </div>
      <output aria-atomic="true">{textOf("status")}</output>
    </div>
  );
}
