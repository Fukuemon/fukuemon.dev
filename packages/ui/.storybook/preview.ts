import { withThemeByDataAttribute } from "@storybook/addon-themes";
import type { Decorator, Preview } from "@storybook/react-vite";
import { GLOBALS_UPDATED, SET_GLOBALS } from "storybook/internal/core-events";
import { addons, useEffect } from "storybook/preview-api";

import "./preview.css";
import { installScreensPanel, screensPanelDecorator } from "./screens-panel/preview.ts";

const THEMES: Record<string, string> = { "OS の設定": "system", ライト: "light", ダーク: "dark" };

type PreviewWindow = Window & {
  __STORYBOOK_PREVIEW__?: {
    storyStoreValue?: { userGlobals?: { get: () => Record<string, unknown> } };
  };
};

/**
 * withThemeByDataAttribute は story を描くときに data-theme を書くので、inline の story が無い Docs のページ
 * （story を全て iframe で描くページ）には data-theme が付かない。globals の変更を受けて、ページにも書く。
 * 通知の中身は使わず、ツールバーで選んだ値（userGlobals）を読む。iframe で埋めた story が出す通知もこのページに届き、
 * その story の globals（「ダーク」の見本の theme など）で上書きしてしまうためである。
 */
function applyThemeGlobal() {
  const previewWindow: PreviewWindow = window;
  const userGlobals = previewWindow.__STORYBOOK_PREVIEW__?.storyStoreValue?.userGlobals?.get();
  const selected = userGlobals?.["theme"];
  const theme = THEMES[typeof selected === "string" && selected !== "" ? selected : "OS の設定"];
  if (theme) document.documentElement.dataset["theme"] = theme;
}
// iframe で埋めた story の中では、followDocsTheme が埋めた側のページに合わせる
if (addons.hasChannel() && window.parent === window.top) {
  addons.getChannel().on(SET_GLOBALS, applyThemeGlobal);
  addons.getChannel().on(GLOBALS_UPDATED, applyThemeGlobal);
}
installScreensPanel();

/**
 * Docs のページに iframe で埋めた story（Canvas の inline: false）は、ツールバーのテーマを受け取らない。
 * 埋めた側のページの data-theme を写し、ツールバーで切り替えたときも追う。
 * story が自分の globals でテーマを決めているときは写さない。
 */
const followDocsTheme: Decorator = (Story, context) => {
  useEffect(() => {
    const embedder = window.frameElement?.ownerDocument;
    // manager の直下の iframe と、テストのブラウザでは、ツールバーの globals のほうに従う
    const storyGlobals: unknown = context["storyGlobals"];
    const fixesTheme =
      typeof storyGlobals === "object" &&
      storyGlobals !== null &&
      "theme" in storyGlobals &&
      Boolean(storyGlobals.theme);
    if (!embedder || window.parent === window.top || fixesTheme) return;
    const sync = () => {
      const theme = embedder.documentElement.dataset["theme"];
      if (theme && document.documentElement.dataset["theme"] !== theme) {
        document.documentElement.dataset["theme"] = theme;
      }
    };
    sync();
    // withThemeByDataAttribute が自分の data-theme を書き戻したときも、埋めた側に合わせ直す
    const observer = new MutationObserver(sync);
    observer.observe(embedder.documentElement, { attributeFilter: ["data-theme"] });
    observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);
  return Story();
};

/** 全ての story に掛ける設定。テーマの切り替えと仕様パネルを足し、a11y の違反をテストの失敗にする。 */
const preview: Preview = {
  decorators: [
    withThemeByDataAttribute({
      themes: THEMES,
      defaultTheme: "OS の設定",
      attributeName: "data-theme",
    }),
    followDocsTheme,
    screensPanelDecorator,
  ],
  parameters: {
    // a11y のアドオンの違反を、Vitest で動かす story のテストの失敗にする
    a11y: { test: "error" },
    options: {
      storySort: {
        // packages/ui/design/catalog.md の「カタログのページ」の順
        order: [
          "はじめに",
          "トークン",
          ["色", "文字", "余白と区切りと重なり", "コードの色", "動き"],
          "コンポーネント",
          ["Base", "Case"],
          "パターン",
          "画面",
        ],
      },
    },
  },
};

export default preview;
