import type { StorybookConfig } from "@storybook/react-vite";

/** カタログの Storybook の設定。`src` の MDX と story を並べる。 */
const config: StorybookConfig = {
  stories: ["../src/**/*.mdx", "../src/**/*.stories.@(ts|tsx)"],
  addons: [
    "@storybook/addon-docs",
    "@storybook/addon-a11y",
    "@storybook/addon-vitest",
    // preview.ts の withThemeByDataAttribute が読む theme の global とツールバーを入れる
    "@storybook/addon-themes",
    // 状態の story で、hover の見た目をマウスを乗せずに出す
    "storybook-addon-pseudo-states",
  ],
  framework: "@storybook/react-vite",
  // constraint: 生成先の index.html（3 ペインのビューアー）は原典の行を持つので、仕様パネルが読む panel.json と画像だけを配る
  staticDirs: [
    { from: "../../../apps/web/public/favicon.svg", to: "/favicon.svg" },
    { from: "../.screens-panel/panel.json", to: "/screens-panel/panel.json" },
    { from: "../.screens-panel/snapshots", to: "/screens-panel/snapshots" },
  ],
  features: {
    // Show code の source を、描画のたびに作らずビルドのときに作る。Docs の最初の描画の途中でテーマを切り替えると、
    // 描画のたびに作る source が消え、Show code が story の定義（args）を出すためである
    experimentalCodeExamples: true,
  },
};

export default config;
