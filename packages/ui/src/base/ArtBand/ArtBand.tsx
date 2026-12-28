import { clsx } from "clsx";

import kasumi from "../../art/kasumi.svg?raw";
import kasumiMotion from "../../art/kasumi-motion.svg?raw";
import moonPine from "../../art/moon-pine.svg?raw";
import moonPineMotion from "../../art/moon-pine-motion.svg?raw";
import seigaiha from "../../art/seigaiha.svg?raw";
import styles from "./ArtBand.module.css";

/** 図柄。霞、青海波、月と松。 */
export type ArtMotif = "kasumi" | "seigaiha" | "moonPine";

/** 図柄の広げ方。`ArtBandProps` の `layout` で選ぶ。 */
export type ArtBandLayout = "fill" | "band";

/** ArtBand の props。帯は読み上げから外し、子の要素を受け取らない。 */
export type ArtBandProps = {
  /** 図柄。サイトのページには置かず、カタログで見せる（apps/web/adr/ink-background-as-css-mask.md）。トップは水墨の門の絵と立体の庭で、ArtBand を使わない（apps/web/adr/sumi-gate-and-garden.md）。 */
  motif: ArtMotif;
  /**
   * `fill` は、`relative` を持つ親の全体に広げる。
   * `band` は 120 px の帯にし、上端を地の色へなじませる。
   */
  layout?: ArtBandLayout;
};

// 動きの層は、読み込んだ直後の 1 回だけ濃度を上げて出る。位置は動かさず、WCAG 2.2.2 の 5 秒より短くする
const MOTIFS: Record<
  ArtMotif,
  { plate: string; motion?: { svg: string; className: string | undefined } }
> = {
  kasumi: {
    plate: kasumi,
    motion: {
      svg: kasumiMotion,
      className: styles["kasumi"],
    },
  },
  seigaiha: { plate: seigaiha },
  moonPine: {
    plate: moonPine,
    motion: {
      svg: moonPineMotion,
      className: styles["moonPine"],
    },
  },
};

/**
 * 版画風の挿絵の帯。挿絵は装飾なので、読み上げに渡さない。
 * 子の要素を受け取らない。文字を重ねるときは、帯の外に霞と文字を重ねる。
 * 記事の本文とコードを動かす画面には置かない。
 *
 * @param props - 図柄と広げ方
 * @returns 図柄の SVG を入れた、`aria-hidden` の `<div>` 要素
 * @example
 * ```tsx
 * <ArtBand motif="kasumi" layout="band" />
 * ```
 */
export function ArtBand({ motif, layout = "band" }: ArtBandProps) {
  const { plate, motion } = MOTIFS[motif];
  return (
    <div
      aria-hidden="true"
      className={clsx(styles["root"], layout === "fill" ? styles["fill"] : styles["band"])}
      data-motif={motif}
    >
      {/* SVG は生成器が書いたリポジトリの中のファイルで、外から渡る値を含まない */}
      <div className={styles["layer"]} dangerouslySetInnerHTML={{ __html: plate }} />
      {motion && (
        <div
          className={clsx(styles["layer"], styles["motion"], motion.className)}
          dangerouslySetInnerHTML={{ __html: motion.svg }}
        />
      )}
    </div>
  );
}
