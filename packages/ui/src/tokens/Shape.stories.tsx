import type { Meta, StoryObj } from "@storybook/react-vite";
import { clsx } from "clsx";

import { glassSurfaceClassName } from "../base/GlassSurface/glass-surface-class-name";
import styles from "./Shape.stories.module.css";

/**
 * 区切りと重なりとフォーカスの表示を、見本で並べる。余白は `--app-space-*` の段を使う。
 * 区切りは罫線と余白で示す。操作できる要素と重なる面の角は `--app-radius-control` で丸め、重なる面は 1px の枠と `--app-shadow-raised` の影で示す。
 * ボタン、枠のある入力欄、ボタングループのボタンは、枠線の内側にステッチ（破線）を引く。
 */
function ShapeTokens() {
  return (
    <div className={styles["root"]}>
      <section className={styles["section"]}>
        <h2 className={styles["title"]}>区切り</h2>
        <ul className={styles["dividers"]}>
          <li className={styles["item"]}>
            <span aria-hidden="true" className={styles["rule"]} />
            <code className={styles["name"]}>border-top: 1px solid var(--app-color-border)</code>
          </li>
          <li className={styles["item"]}>
            <span aria-hidden="true" className={styles["ruleStrong"]} />
            <code className={styles["name"]}>border-top: 2px solid var(--app-color-text)</code>
          </li>
        </ul>
      </section>
      <section className={styles["section"]}>
        <h2 className={styles["title"]}>重なり</h2>
        <ul className={styles["layers"]}>
          <li className={styles["itemCenter"]}>
            <span aria-hidden="true" className={styles["raised"]} />
            <code className={styles["name"]}>
              border: 1px solid var(--app-color-border-field); box-shadow: var(--app-shadow-raised)
            </code>
          </li>
          <li className={styles["itemCenter"]}>
            <span aria-hidden="true" className={styles["card"]} data-testid="shape-card" />
            <code className={styles["name"]}>
              border-radius: var(--app-radius-card); background-color:
              var(--app-color-surface-card); box-shadow: var(--app-shadow-card)
            </code>
          </li>
          <li className={styles["itemCenter"]}>
            <span
              aria-hidden="true"
              className={clsx(styles["floating"], glassSurfaceClassName({ shape: "menu" }))}
            />
            <code className={styles["name"]}>
              backdrop-filter: blur(var(--app-blur-glass)); box-shadow:
              var(--app-shadow-glass-inset), var(--app-shadow-floating)
            </code>
          </li>
        </ul>
      </section>
      <section className={styles["section"]}>
        <h2 className={styles["title"]}>角</h2>
        <ul className={styles["corners"]}>
          <li className={styles["itemCenter"]}>
            <span aria-hidden="true" className={styles["corner"]} />
            <code className={styles["name"]}>border-radius: var(--app-radius-control)</code>
          </li>
          <li className={styles["itemCenter"]}>
            <span aria-hidden="true" className={clsx(styles["corner"], styles["stitch"])} />
            <code className={styles["name"]}>stitch</code>
          </li>
          <li className={styles["itemCenter"]}>
            <span
              aria-hidden="true"
              className={clsx(styles["cornerPrimary"], styles["stitch"], styles["stitchCurrent"])}
            />
            <code className={styles["name"]}>stitch stitch-current</code>
          </li>
          <li className={styles["itemCenter"]}>
            <span
              aria-hidden="true"
              className={clsx(styles["cornerGlass"], glassSurfaceClassName({ shape: "pill" }))}
            />
            <code className={styles["name"]}>border-radius: var(--app-radius-pill)</code>
          </li>
          <li className={styles["itemCenter"]}>
            <span
              aria-hidden="true"
              className={clsx(styles["cornerGlass"], glassSurfaceClassName({ shape: "menu" }))}
            />
            <code className={styles["name"]}>border-radius: var(--app-radius-menu)</code>
          </li>
          <li className={styles["itemCenter"]}>
            <span
              aria-hidden="true"
              className={clsx(
                glassSurfaceClassName({ shape: "bar" }),
                styles["cornerGlass"],
                styles["cornerSheet"],
              )}
            />
            <code className={styles["name"]}>border-radius: var(--app-radius-sheet)</code>
          </li>
          <li className={styles["itemCenter"]}>
            <span
              aria-hidden="true"
              className={clsx(
                glassSurfaceClassName({ shape: "bar" }),
                styles["cornerGlass"],
                styles["cornerSheetMobile"],
              )}
            />
            <code className={styles["name"]}>
              border-start-*-radius: var(--app-radius-sheet-mobile)
            </code>
          </li>
        </ul>
      </section>
      <section className={styles["section"]}>
        <h2 className={styles["title"]}>ボタングループ</h2>
        <div className={styles["bandGroup"]}>
          <div className={styles["band"]}>
            {["自動", "春", "夏", "秋", "冬"].map((label) => (
              <button
                aria-pressed={label === "秋"}
                className={styles["bandButton"]}
                data-focus-ring="outer"
                key={label}
                type="button"
              >
                {label}
              </button>
            ))}
          </div>
          <code className={styles["name"]}>
            band は親要素に付け、子要素の枠線、ステッチ、選択中の反転を描く
          </code>
        </div>
      </section>
      <section className={styles["section"]}>
        <h2 className={styles["title"]}>フォーカス</h2>
        <button
          type="button"
          className={clsx(styles["focusDemo"], styles["stitch"], styles["stitchCurrent"])}
          data-focus-ring="outer"
          id="focus-demo"
        >
          フォーカスの表示
        </button>
      </section>
    </div>
  );
}

const meta = {
  title: "トークン/余白と区切りと重なり",
  component: ShapeTokens,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof ShapeTokens>;

export default meta;

export const Overview: StoryObj<typeof meta> = {
  name: "一覧",
  parameters: { pseudo: { focusVisible: ["#focus-demo"] } },
};

/** 選択中を aria-current で示すボタングループ。トップの庭の中の移動のボタンと同じ属性である。 */
export const BandCurrent: StoryObj<typeof meta> = {
  name: "ボタングループ（aria-current）",
  render: () => (
    <div className={styles["frame"]}>
      <div className={styles["band"]}>
        {["自動", "朝", "昼"].map((label) => (
          <button
            aria-current={label === "昼" ? "true" : "false"}
            className={styles["bandButton"]}
            data-focus-ring="outer"
            key={label}
            type="button"
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  ),
};
