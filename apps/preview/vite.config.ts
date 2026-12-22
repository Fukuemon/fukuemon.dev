import { defineConfig } from "vite";

/**
 * ブラウザで動くスクリプトを、ほかのファイルを読まない 1 つの IIFE にして dist/ に出す。
 * `--mode` は、`relay`、`sw`、`ws-shim` のどれかである。
 */
export default defineConfig(({ mode }) => ({
  build: {
    outDir: "dist",
    emptyOutDir: mode === "relay",
    lib: {
      entry: `src/client/${mode}.main.ts`,
      formats: ["iife"],
      name: "preview",
      fileName: () => `${mode}.js`,
    },
  },
}));
