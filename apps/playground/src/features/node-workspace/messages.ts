import type { BootFailureReason } from "@fukuemon/node-runtime";

export const SUPPORTED_BROWSERS = "デスクトップの Chrome か Edge の最新版で開いてください。";

const REASONS: Record<BootFailureReason, string> = {
  "not-isolated": "このブラウザでは、Node の実行環境を動かせません。",
  timeout: "実行環境の起動が 30 秒で終わりませんでした。",
  failed: "実行環境を起動できませんでした。",
};

/** 実行環境を起動できなかった理由と、対応するブラウザの文。端末とプレビューのペインに出す。 */
export const bootFailureMessage = (reason: BootFailureReason) =>
  `${REASONS[reason]}${SUPPORTED_BROWSERS}`;

/** ファイルの一覧の、移す先を選ぶダイアログの testid。 */
export const MOVE_DIALOG_TEST_IDS = {
  moveDialog: "playground-code-file-move-dialog",
  moveConfirm: "playground-code-file-move-dialog-submit",
  moveCancel: "playground-code-file-move-dialog-cancel",
};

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

/** ログの端末に足す、自動で実行したコマンドが 0 でない終了コードで終わったことの行。 */
export const commandFailedLine = (command: string, code: number) =>
  `${command} が終了コード ${code} で終わりました。`;

/** SQL のペインの入力欄の、最初の SQL。 */
export const SQL_PANE_QUERY = "-- Node のコードと同じ DB に、SQL を実行します\nselect now();\n";

/** SQL のパネルがトランザクションを開いたままのときに出す案内。Node のコードの接続は、上限なしで待つ (docs/adr/shared-pglite.md)。 */
export const SQL_TRANSACTION_HINT =
  "COMMIT か ROLLBACK を実行するまで、Node のコードの DB の接続は待ちます。";

/** 下のパネルのネットワークのタブの文。記録があれば件数を添える。 */
export const httpTabLabel = (count: number) =>
  count === 0 ? "ネットワーク" : `ネットワーク（${count}）`;

/** 補助のキーの「貼り付け」で、クリップボードの文字を読めなかったときの文。 */
export const pasteFailedMessage = "貼り付けられませんでした";

/** 文字の面の使い方の文。 */
export const terminalTextHint = "長押しで文字を選び、コピーできます";

/** iOS と iPadOS で、訪問者がログの端末で install のコマンドを打ったときに、端末の上に出す注意の題と本文。 */
export const INSTALL_WARNING_TITLE = "iPhone と iPad では、メモリが足りなくなることがあります";
export const INSTALL_WARNING_MESSAGE =
  "大きなパッケージをインストールすると、ブラウザがページを読み込み直し、node_modules とログの出力が消えます。保存したファイルも残らないことがあります。パソコンのブラウザでは、メモリに余裕があります。";

/** プレビューのペインの、上の帯の testid。起動を待つ間のペインと同じにする。 */
export const PREVIEW_BAR_TEST_IDS = {
  reload: "playground-code-reload",
  url: "playground-code-url",
  openTab: "playground-code-open-tab",
};
