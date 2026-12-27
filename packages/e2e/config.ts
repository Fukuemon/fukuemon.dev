import { createServer } from "node:net";
import { defineConfig, type PlaywrightTestConfig } from "@playwright/test";

async function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, () => {
      const address = server.address();
      server.close(() => {
        if (address && typeof address === "object") resolve(address.port);
        else reject(new Error("空きポートを取得できなかった"));
      });
    });
  });
}

/** worker は config を読み直すので、最初に決めたポートを環境変数に残して同じポートを使わせる。 */
function resolvePort(): number {
  const port = Number(process.env["PREVIEW_PORT"]);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PREVIEW_PORT が不正: ${process.env["PREVIEW_PORT"]}`);
  }
  return port;
}

/**
 * アプリを配信するポートを返す。`PREVIEW_PORT` が無ければ空きポートを選んで `PREVIEW_PORT` に残す。
 * `BASE_URL` を渡したときは配信を立てないので、ポートを決めずに 0 を返す。
 *
 * @returns 配信に使うポート番号（1〜65535）。`BASE_URL` 指定時は 0
 * @throws {Error} `PREVIEW_PORT` が 1〜65535 の整数でないとき
 * @example
 * const port = await previewPort();
 */
export async function previewPort(): Promise<number> {
  if (!process.env["BASE_URL"] && process.env["PREVIEW_PORT"] === undefined) {
    process.env["PREVIEW_PORT"] = String(await findFreePort());
  }
  return process.env["BASE_URL"] ? 0 : resolvePort();
}

/**
 * エビデンスを撮るときの config を返す。E2E の config に録画、字幕、操作ごとの一時停止の設定を足す。
 * 撮るアプリの URL には E2E の config の baseURL を使う。改修前と比べるときは、改修前のアプリの URL を渡してもう 1 回撮る。
 * 環境変数 `VARIANT` で撮るバージョンの名前を指定し、字幕、出力先ディレクトリ名、エビデンスのファイル名に使う。デフォルトは「改修後」で、改修前のアプリを撮るときは `VARIANT=改修前` を渡す。
 * Playwright は元の録画を `<evidenceDir>/.playwright/<VARIANT>` に、その一覧の JSON を `<evidenceDir>/.playwright/<VARIANT>.json` に書き出す。スキルの `scripts/collect.mts` がその JSON を読み、`<evidenceDir>/<テストの名前>/` にまとめる。
 * 字幕は `fixtures/caption.ts` のバナーで出す。操作の名前（`Click getByTestId(...)`）は人が読む文ではないため消す。押す要素の囲みと、操作した位置の丸は残す。
 *
 * @param base - アプリの E2E の config
 * @param evidenceDir - 出力を置くディレクトリ。config のファイルからの相対パスで渡す
 * @returns 録画とメタデータを重ねた Playwright の設定
 * @example
 * export default captureConfig(baseConfig, "tests/evidence");
 */
export function captureConfig(base: PlaywrightTestConfig, evidenceDir: string) {
  const VARIANT = process.env["VARIANT"] ?? "改修後";
  return defineConfig(base, {
    outputDir: `${evidenceDir}/.playwright/${VARIANT}`,
    reporter: [
      ["list"],
      ["html", { open: "never", outputFolder: `${evidenceDir}/report/${VARIANT}` }],
      ["json", { outputFile: `${evidenceDir}/.playwright/${VARIANT}.json` }],
    ],
    // E2E の config の metadata は丸ごと置き換わるので、重ねて残す
    metadata: { ...base.metadata, capture: true, variant: VARIANT },
    use: {
      video: {
        mode: "on",
        size: { width: 1600, height: 900 },
        show: {
          actions: {
            duration: 1500,
            style: {
              title: "display: none",
              point:
                "width: 24px; height: 24px; border-radius: 50%; background: rgba(255, 152, 0, .6)",
              highlight: "outline: 3px solid #ff9800",
            },
          },
        },
      },
    },
  });
}
