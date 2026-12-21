/**
 * CSS Modules（*.module.css）が、デザインシステムの原則に反する書き方をしていないかを見る stylelint の設定。
 * check-css-modules.mts が読む。規則の message の先頭の語が、デザインシステムの文書の原則の ID になる。
 * 余白と文字の大きさは 1 つの規則（strict-value）で見るので、check-css-modules.mts がプロパティで SPACING-SCALE と TEXT-MIN-SIZE に分ける。
 * 色の値とプリミティブトークンの名前（COLOR-TOKEN）は、check-raw-values.mts が見るので、ここには書かない。
 * 動きを減らす設定（MOTION-REDUCE）は、合う規則がないので見ない。共有の CSS の止め方をレビューで読む。
 * 焦点の規則（FOCUS-ONE、FOCUS-VISIBLE）は、共有の CSS（base.css と tokens/focus.css）に焦点の表示を 1 か所だけ書く構成を前提にする。
 * 共有の CSS は *.module.css ではないので、check-css-modules.mts の対象に入らない。
 */

/** 焦点のセレクタ。React Aria Components の data 属性に合わせている。別のライブラリを使うときは、その状態の属性を足す */
const FOCUS_SELECTOR = "/:focus|\\[data-focus/";
/** 焦点の表示を消す値 */
const OUTLINE_REMOVED = /(^|\s)(none|0(px)?)(\s|$)/;
/** 時間の直書き（200ms、0.3s、-1s） */
const RAW_TIME = /(^|[\s,])-?\d*\.?\d+m?s\b/i;
/** 緩急の直書き（cubic-bezier()、steps()、linear()、緩急のキーワード） */
const RAW_EASING =
  /(cubic-bezier|steps|linear)\(|(^|[\s,])(ease|ease-in|ease-out|ease-in-out|linear|step-start|step-end)(?=[\s,;]|$)/i;

export default {
  plugins: ["stylelint-declaration-strict-value"],
  rules: {
    "scale-unlimited/declaration-strict-value": [
      [
        "/^(margin|padding)(-(block|inline)(-(start|end))?|-top|-right|-bottom|-left)?$/",
        "/^(row-|column-)?gap$/",
        "/^inset/",
        "font-size",
        "font",
      ],
      {
        ignoreValues: ["0", "auto", "inherit", "initial", "unset"],
        ignoreFunctions: false,
        message: "var(--…) だけを書く (${property}: ${value})",
      },
    ],
    "declaration-property-value-disallowed-list": [
      {
        "/^outline(-style|-width)?$/": [OUTLINE_REMOVED],
        "/^(transition|animation)(-duration|-delay)?$/": [RAW_TIME],
        "/^(transition|animation)(-timing-function)?$/": [RAW_EASING],
      },
      {
        message: (property, value) =>
          property.startsWith("outline")
            ? `FOCUS-VISIBLE 焦点の表示を消している (${property}: ${value})`
            : `MOTION-TOKEN 時間と緩急は var(--…) だけを書く (${property}: ${value})`,
      },
    ],
    "rule-selector-property-disallowed-list": [
      { [FOCUS_SELECTOR]: ["/^outline/", "box-shadow", "/^border/"] },
      {
        message: (selector, property) =>
          `FOCUS-ONE 焦点の表示は共有の CSS に 1 か所だけ書く (${selector} の ${property})`,
      },
    ],
    "at-rule-disallowed-list": [
      ["keyframes"],
      { message: "MOTION-TOKEN @keyframes は共有の CSS に置く" },
    ],
  },
};
