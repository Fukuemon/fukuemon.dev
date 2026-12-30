import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import { unified } from "@astrojs/markdown-remark";
import expressiveCode, { ExpressiveCodeTheme, pluginFramesTexts } from "astro-expressive-code";
import { toVsCodeTheme } from "@fukuemon/ui/code-theme";
import { rehypeJaLinebreak } from "./src/shared/rehype/rehype-ja-linebreak";
import { rehypeMermaid } from "./src/shared/rehype/rehype-mermaid";
import { playgroundIsolationHeaders } from "./src/features/playground-catalog/isolation-headers.adapter";
import { rehypePlayground } from "./src/features/playground-catalog/rehype-playground.adapter";
import { rehypeScrollBox } from "./src/shared/rehype/rehype-scroll-box";
import { headersOrigins, siteOriginCss } from "./src/shared/build-origins";
import { resolveOrigins } from "./src/shared/origins";

// サイトの UI の文言は、ですます調の日本語にする (context/conventions.md)
pluginFramesTexts.overrideTexts(undefined, {
  copyButtonTooltip: "クリップボードにコピーします",
  copyButtonCopied: "コピーしました",
});
import { preloadFont } from "./src/shared/fonts/preload-font";
import { deferFontFaces } from "./src/shared/fonts/defer-font-faces";
import { rehashCss } from "./src/shared/fonts/rehash-css";
import { subsetFonts } from "./src/shared/fonts/subset-fonts";
import { inkGateVirtualModule } from "./src/features/ink-gate/ink-gate-fragment.adapter";
import { glslMinifyPlugin } from "./src/features/garden-scene/minify/glsl-minify-plugin.adapter";
import { threeTrimPlugin } from "./src/features/garden-scene/minify/three-trim-plugin.adapter";
import { lazyChunksPlugin } from "./src/features/garden-scene/minify/lazy-chunks-plugin.adapter";

const origins = resolveOrigins(process.env);
const rewrittenCss = new Set<string>();

// constraint: entry を省くと墨の絵のバンドルにも当たり、three が見つからずビルドが失敗する(2026-12-26 に three-trim-plugin.adapter.ts で確認)
const gardenTrim = () => threeTrimPlugin({ entry: "garden-entry.adapter.ts" });
const gardenLazyChunks = lazyChunksPlugin("garden-entry.adapter.ts");

export default defineConfig({
  site: origins.site,
  vite: {
    // 墨の絵と署名のファイルは、ビルドでは worker の形でバンドルし、開発のサーバーでは通常の module として配る。仮想モジュールは、どちらのプラグインにも渡す
    plugins: [siteOriginCss(origins), inkGateVirtualModule(), glslMinifyPlugin()],
    // constraint: 庭の鯉と砂を別のファイルに分けるには es にする。既定の iife は、動的 import を分けられない
    worker: {
      format: "es",
      plugins: () => [
        inkGateVirtualModule(),
        glslMinifyPlugin(),
        gardenTrim(),
        gardenLazyChunks.collect(),
      ],
    },
    // 小さいフォントのスライスを base64 で CSS に埋めさせない。
    // 埋めると、そのページで使わないスライスまで、描画を止める CSS と一緒に配ることになる
    build: { assetsInlineLimit: (file) => (/\.woff2?$/.test(file) ? false : undefined) },
  },
  markdown: {
    // デフォルトの Sätteri は rehype のプラグインを動かさないので、unified の処理に替える。
    // rehypePlayground と rehypeMermaid は Expressive Code より前に動き、素の <pre><code> のままフェンスを拾う
    processor: unified({
      rehypePlugins: [
        [rehypePlayground, { origin: origins.playground }],
        rehypeMermaid,
        rehypeScrollBox,
        rehypeJaLinebreak,
      ],
    }),
  },
  integrations: [
    subsetFonts("Zen Old Mincho", { rewritten: rewrittenCss }),
    // 等幅の和文は分割を作り直さず、使う字の無い分割の @font-face だけを削除する（packages/ui/DesignDoc.md の「書体、色、影、コンポーネントの形」）
    subsetFonts("BIZ UDGothic", { rebuild: false, rewritten: rewrittenCss }),
    // constraint: 等幅の和文の @font-face をレンダリングを妨げる CSS に置くと、記事の LCP が 2.5 秒を超えるので、ページの読み込みの後に足す(2026-12-29 に Lighthouse の mobile で確認)
    deferFontFaces("BIZ UDGothic", { rewritten: rewrittenCss }),
    rehashCss(rewrittenCss),
    preloadFont("Zen Old Mincho", "zen-old-mincho-latin-600-normal"),
    playgroundIsolationHeaders(),
    headersOrigins(origins),
    gardenLazyChunks.emit(),
    react(),
    expressiveCode({
      themes: [
        new ExpressiveCodeTheme(toVsCodeTheme("light")),
        new ExpressiveCodeTheme(toVsCodeTheme("dark")),
      ],
      // トークンの側で全ての色が 4.5:1 を満たすので、自動の補正で色を変えさせない
      minSyntaxHighlightingColorContrast: 0,
      styleOverrides: {
        borderColor: "var(--app-color-border)",
        borderWidth: "1px",
        borderRadius: "0",
        // constraint: 文字の大きさのトークンは複合の値なので、この設定には数値で書く。値は text-code（16px、行高 170%）と text-caption（14px）に合わせる
        codeFontFamily: "var(--app-text-font-mono)",
        codeFontSize: "1rem",
        codeLineHeight: "1.7",
        uiFontFamily: "var(--app-text-font-sans)",
        uiFontSize: "0.875rem",
        focusBorder: "var(--app-color-focus)",
        frames: {
          frameBoxShadowCssValue: "none",
          editorTabBarBackground: "var(--app-color-code-surface)",
          editorTabBarBorderBottomColor: "var(--app-color-border)",
          editorActiveTabBackground: "var(--app-color-code-surface)",
          editorActiveTabForeground: "var(--app-color-code-text)",
          editorActiveTabBorderColor: "var(--app-color-border)",
          editorActiveTabIndicatorTopColor: "var(--app-color-primary)",
          editorActiveTabIndicatorHeight: "2px",
          terminalTitlebarBackground: "var(--app-color-code-surface)",
          terminalTitlebarBorderBottomColor: "var(--app-color-border)",
          terminalTitlebarForeground: "var(--app-color-code-text)",
          terminalTitlebarDotsForeground: "var(--app-color-border-field)",
          terminalTitlebarDotsOpacity: "1",
          // packages/ui の IconButton と同じく、面と枠を持たず、hover とフォーカスのときだけ面を付ける
          inlineButtonBackground: "var(--app-color-surface-subtle)",
          inlineButtonBackgroundIdleOpacity: "0",
          inlineButtonBackgroundHoverOrFocusOpacity: "1",
          inlineButtonBackgroundActiveOpacity: "1",
          inlineButtonBorderOpacity: "0",
          inlineButtonForeground: "var(--app-color-text)",
          tooltipSuccessBackground: "var(--app-color-surface-raised)",
          tooltipSuccessForeground: "var(--app-color-text)",
        },
      },
    }),
  ],
});
