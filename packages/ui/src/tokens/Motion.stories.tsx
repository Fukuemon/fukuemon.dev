import type { Meta, StoryObj } from "@storybook/react-vite";

import { Breadcrumb } from "../base/Breadcrumb/Breadcrumb";
import { Button } from "../base/Button/Button";
import { Link } from "../base/Link/Link";
import { Loading } from "../base/Loading/Loading";
import { Table } from "../base/Table/Table";
import styles from "./Motion.stories.module.css";

/**
 * 動きの共有物を、見本で並べる。見本の動きは、hover、押す操作、横に送る操作をするか、ページを開くと見える。処理中の印だけは繰り返す。
 * 罫と筆の線、押す操作、処理中の印、横に送る枠の右端は、実際の部品で見せる。
 * 動きを減らす設定にすると、動きが止まる。止めたときの形は、design/tokens.md の「レイアウト、区切り、重なり、動き」にある。
 */
function MotionTokens() {
  return (
    <div className={styles["root"]}>
      <section className={styles["section"]}>
        <h2 className={styles["title"]}>色と回転の切り替え</h2>
        <button className={styles["colorSwitch"]} data-focus-ring="outer" type="button">
          <code className={styles["name"]}>--app-motion-duration-transition</code>
        </button>
        <div className={styles["rotateGroup"]}>
          <span aria-hidden="true" className={styles["chevron"]}>
            ▶
          </span>
          <code className={styles["name"]}>
            transition: transform と rotate（この枠に hover すると回る）
          </code>
        </div>
      </section>
      <section className={styles["section"]}>
        <h2 className={styles["title"]}>罫と筆の線を引く</h2>
        <span aria-hidden="true" className={styles["stroke"]} />
        <code className={styles["name"]}>--app-motion-animation-stroke と --app-mask-brush</code>
        <div className={styles["stack"]}>
          <Link href="/" isStandalone>
            Link の罫は、下線の下に引かれる
          </Link>
          <code className={styles["name"]}>background-size の切り替え（下線の下に置く罫）</code>
          <Breadcrumb
            items={[
              { label: "記事", href: "#articles" },
              { label: "今いるページ", href: "#current" },
            ]}
          />
          <code className={styles["name"]}>clip-path の切り替え（Breadcrumb のリンク）</code>
          <a
            aria-current="page"
            className={styles["brushCurrent"]}
            data-focus-ring="outer"
            href="/"
          >
            今いるページのリンク
          </a>
          <code className={styles["name"]}>今いるページの錆の筆の線（ヘッダーのナビ）</code>
        </div>
      </section>
      <section className={styles["section"]}>
        <h2 className={styles["title"]}>押す</h2>
        <div className={styles["stack"]}>
          <Button>押して離す</Button>
          <code className={styles["name"]}>
            Button を押して離すと、文字の色の墨がにじんで消える
          </code>
        </div>
      </section>
      <section className={styles["section"]}>
        <h2 className={styles["title"]}>出る</h2>
        <div className={styles["fadeIn"]}>
          <code className={styles["name"]}>--app-motion-animation-fade-in</code>
        </div>
      </section>
      <section className={styles["section"]}>
        <h2 className={styles["title"]}>処理中の印</h2>
        <Loading label="読み込み中" />
        <code className={styles["name"]}>--app-motion-animation-loading（Loading の罫）</code>
        <div className={styles["stack"]}>
          <Button isLoading>保存する</Button>
          <code className={styles["name"]}>--app-motion-animation-dot（Button の 3 つの点）</code>
        </div>
      </section>
      <section className={styles["section"]}>
        <h2 className={styles["title"]}>横に送る枠の右端</h2>
        <div className={styles["scrollBox"]}>
          <Table caption="横に送る枠の見本">
            <Table.Body>
              <Table.Row>
                <Table.Cell>
                  <span className={styles["nowrap"]}>
                    右に続きがある間だけ、右端が薄くなる。右端まで送ると、薄い色が消える。
                  </span>
                </Table.Cell>
              </Table.Row>
            </Table.Body>
          </Table>
        </div>
        <code className={styles["name"]}>--app-motion-animation-name-scroll-fade-end</code>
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
