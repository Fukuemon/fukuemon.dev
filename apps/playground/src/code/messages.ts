import type { BootFailureReason, ProcessInfo } from "@fukuemon/node-runtime";

import { BYTES_PER_MB, SAVE_LIMIT } from "./save-rules";

export const SUPPORTED_BROWSERS = "デスクトップの Chrome か Edge の最新版で開いてください。";

const REASONS: Record<BootFailureReason, string> = {
  "not-isolated": "このブラウザでは、Node の実行環境を動かせません。",
  timeout: "実行環境の起動が 30 秒で終わりませんでした。",
  failed: "実行環境を起動できませんでした。",
};

/** 実行環境を起動できなかった理由と、対応するブラウザの文。端末とプレビューのペインに出す。 */
export const bootFailureMessage = (reason: BootFailureReason) =>
  `${REASONS[reason]}${SUPPORTED_BROWSERS}`;

/** 保存の上限を超えたときの案内の本文。ページを閉じたときに残るものを、保存したファイルがあるかで書き分ける。 */
export const overLimitMessage = (hasSaved: boolean, database: boolean) =>
  `作業ディレクトリのファイルが ${SAVE_LIMIT.files} 個か ${SAVE_LIMIT.bytes / BYTES_PER_MB} MB を超えました。${database ? "SQL のタブの入力欄の SQL も保存しません。" : ""}${hasSaved ? "ページを閉じると、前に保存したときのファイルに戻ります。" : "ページを閉じると、変えたファイルが消えます。"}ファイルを減らすと、また保存します。`;

/** 「初期の状態に戻す」の確認の文。DB を使うプロジェクトでは、DB と SQL の入力欄も戻ることを書く。 */
export const resetConfirmMessage = (database: boolean) =>
  database
    ? "保存したファイルと DB と、SQL の入力欄の SQL を消し、記事の初期の状態に戻します。"
    : "保存したファイルを消し、記事の初期の状態に戻します。";

/** SQL のパネルだけを出すときの、「初期の状態に戻す」の確認の文。 */
export const SQL_ONLY_RESET_MESSAGE =
  "DB と、SQL の入力欄の SQL を消し、記事の初期の状態に戻します。";

// 2 つの待ちは続けて起きるので、文を替えない。替えると、スクリーンリーダーが 2 回読み上げる（packages/ui/design/components.md の PageLoading）
/** プロジェクトの読み込みと起動の、画面を覆う待ちの文。 */
export const BOOT_LABEL = "実行環境を起動しています";

/** 起動の進みの題。プレビューの代わりに出す。 */
export const BOOTING_TITLE = "Node の実行環境を起動しています";

/** 起動の進みの本文。初めての訪問と初期の状態に戻した後は、npm install の後に自動で実行する。 */
export const bootingMessage = (autoStart: boolean) =>
  autoStart
    ? "npm install を実行しています。終わるとプレビューを表示します。"
    : "npm install を実行しています。終わったら実行を押してください。";

export const INSTALL_FAILED_TITLE = "npm install が失敗しました";

export const INSTALL_FAILED_MESSAGE =
  "ログの出力を確かめ、ファイルを直してから「実行環境を起動し直す」を押してください。";

export const WAITING_RUN_TITLE = "実行を押すと、開発サーバーを起動します";

export const WAITING_RUN_MESSAGE = "依存のインストールは終わりました。";

export const PREVIEW_TIMEOUT_MS = 30_000;

export const PREVIEW_TIMEOUT_MESSAGE = `プレビューが 30 秒で読み込まれませんでした。${SUPPORTED_BROWSERS}`;

/** 別のタブで開くボタンの説明。プレビューのサーバーは、このブラウザの中で動くためである。 */
export const OPEN_TAB_DESCRIPTION = "このブラウザの別のタブでだけ開けます";

/** 端末のタブの文。終了したプロセスは、終了コードを添える。 */
export const processLabel = (info: ProcessInfo) =>
  info.status.kind === "exited" ? `${info.name}（終了 ${info.status.code}）` : info.name;

/** 新しいシェルの名前。2 つ目からは番号を付け、端末のタブを見分けられるようにする。 */
export function shellName(processes: readonly ProcessInfo[]): string {
  const shells = processes.filter((info) => info.kind === "shell").length;
  return shells === 0 ? "シェル" : `シェル ${shells + 1}`;
}

/** SQL のペインの入力欄の、最初の SQL。 */
export const SQL_PANE_QUERY = "-- Node のコードと同じ DB に、SQL を実行します\nselect now();\n";

/** SQL のパネルがトランザクションを開いたままのときに出す案内。Node のコードの接続は、上限なしで待つ (ルートの ADR-0020)。 */
export const SQL_TRANSACTION_HINT =
  "COMMIT か ROLLBACK を実行するまで、Node のコードの DB の接続は待ちます。";

/**
 * DB を使う node のプロジェクトを `runtimes=sql` で開いた画面で、トランザクションを開いたままのときに出す案内。
 * Node の実行環境は動いていないので、待つ接続は無い。
 */
export const SQL_ONLY_TRANSACTION_HINT =
  "COMMIT を実行するまで、変更は DB に書き込まれません。ページを閉じると、COMMIT していない変更は消えます。";

/** DB が止まったときに、SQL のペインに出す復帰の案内。 */
export const SQL_STOPPED_HINT = "次に実行すると、DB を開き直します。";

/** 下のパネルのネットワークのタブの文。記録があれば件数を添える。 */
export const httpTabLabel = (count: number) =>
  count === 0 ? "ネットワーク" : `ネットワーク（${count}）`;
