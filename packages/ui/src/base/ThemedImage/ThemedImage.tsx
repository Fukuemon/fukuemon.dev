import styles from "./ThemedImage.module.css";

/** 明暗の一方の画像。 */
export type ThemedImageSource = Readonly<{
  src: string;
  /** 画像に写っている内容を表す代わりの文。 */
  alt: string;
  /** ファイルの幅（px）。読み込む前に高さを確保する。 */
  width: number;
  /** ファイルの高さ（px）。 */
  height: number;
}>;

/** ThemedImage の props。 */
export type ThemedImageProps = Readonly<{
  /** ライトで出す画像。 */
  light: ThemedImageSource;
  /** ダークで出す画像。 */
  dark: ThemedImageSource;
}>;

/**
 * 明暗の 2 枚の画像のうち、片方を表示する。隠した側は読み上げない。JavaScript が有効なときは、読み込みもしない。
 * 大きさと枠は持たないので、置く側が親の要素から `img` に指定する。置く側は `img` の `display` を指定しない。
 *
 * どちらを出すかは、テーマ（`html` の `data-theme` と OS の設定）で決まる。
 * テーマと別の条件で選ぶ画面は、祖先の要素に次の 2 つの CSS のカスタムプロパティを組で指定する。
 *
 * - `--themed-image-light`: ライトの画像の `display`。`block` か `none`。
 * - `--themed-image-dark`: ダークの画像の `display`。`block` か `none`。
 *
 * @param props - ライトとダークの画像
 * @returns 2 つの `<img>`
 * @example
 * ```tsx
 * <ThemedImage light={dayImage} dark={nightImage} />
 * ```
 */
export function ThemedImage({ light, dark }: ThemedImageProps) {
  return (
    <>
      <img {...light} alt={light.alt} className={styles["light"]} decoding="async" loading="lazy" />
      <img {...dark} alt={dark.alt} className={styles["dark"]} decoding="async" loading="lazy" />
    </>
  );
}
