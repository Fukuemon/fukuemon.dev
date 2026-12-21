import type { Meta, StoryObj } from "@storybook/react-vite";

import styles from "./Motion.stories.module.css";

/**
 * 動きの共有物を、見本で並べる。見本の動きは、hover するか、ページを開くと見える。処理中の印だけは繰り返す。
 * 動きを減らす設定にすると、動きが止まる。止めたときの形は、design/tokens.md の「レイアウト、区切り、重なり、動き」にある。
 */
function MotionTokens() {
  return (
    <div className={styles.root}>
      <section className={styles.section}>
        <h2 className={styles.title}>色の切り替え</h2>
        <button className={styles.colorSwitch} data-focus-ring="outer" type="button">
          <code className={styles.name}>--app-motion-duration-transition</code>
        </button>
      </section>
      <section className={styles.section}>
        <h2 className={styles.title}>罫と筆の線を引く</h2>
        <span aria-hidden="true" className={styles.stroke} />
        <code className={styles.name}>--app-motion-animation-stroke と --app-mask-brush</code>
        <a className={styles.link} data-focus-ring="outer" href="/">
          <span className={styles.linkRule}>background-size で引く罫</span>
        </a>
        <a className={styles.brush} data-focus-ring="outer" href="/">
          clip-path で引く筆の線
        </a>
      </section>
      <section className={styles.section}>
        <h2 className={styles.title}>出る</h2>
        <div className={styles.fadeIn}>
          <code className={styles.name}>--app-motion-animation-fade-in</code>
        </div>
      </section>
      <section className={styles.section}>
        <h2 className={styles.title}>処理中の印</h2>
        <span aria-hidden="true" className={styles.loading} />
        <code className={styles.name}>--app-motion-animation-loading</code>
        <span aria-hidden="true" className={styles.dots}>
          <span />
          <span />
          <span />
        </span>
        <code className={styles.name}>--app-motion-animation-dot</code>
      </section>
    </div>
  );
}

const meta = {
  title: "トークン/動き",
  component: MotionTokens,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof MotionTokens>;

export default meta;

export const Overview: StoryObj<typeof meta> = { name: "一覧" };
