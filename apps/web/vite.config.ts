import { defineConfig } from "vite-plus";

/**
 * vp run のタスクだけを置く。Astro の build を vp build で置き換えない (docs/adr/vite-plus-scope.md)。
 * 入口は package.json の build で、vp を外すときはそこへコマンドを戻す。
 */
export default defineConfig({
  run: {
    tasks: {
      "build:site": {
        command: "astro build",
        cache: {
          // constraint: Vite Task は cache.env に無い環境変数をタスクへ渡さず、キャッシュ指紋にも入れない
          env: ["PUBLIC_SITE_ORIGIN", "PUBLIC_PLAYGROUND_ORIGIN", "SITE_DEPLOY_TARGET"],
          // .astro/ と dist/ は astro build が書くので、入力に含めると毎回外れる
          input: [{ auto: true }, "!.astro/**", "!dist/**"],
          // 自動の記録は dist/_astro/ を拾わず、dist/ を消した後のキャッシュヒットで資産が欠ける
          output: ["dist/**"],
        },
      },
    },
  },
});
