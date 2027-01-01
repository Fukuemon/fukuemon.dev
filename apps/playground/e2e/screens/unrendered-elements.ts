import type { ElementKind, UnbuiltElement } from "@fukuemon/e2e/screens/elements";

/** ほかのペインを包み、幅や状態で変わるので、親にしない構成要素。 */
export const SKIPPED_PARENTS: readonly string[] = [
  "ツールバー",
  "パネルのタブ",
  "ログの切り替え",
  "SQL の切り替え",
  "サイトヘッダー",
];

const CODE = "playground-code";
const LICENSES = "playground-licenses";

/** 一覧の 1 行。`after` は、表で直前の行の構成要素の名前。 */
type Row = readonly [
  name: string,
  kind: ElementKind,
  testid: string | undefined,
  after: string | undefined,
  parent?: string,
];

const rows = (
  screenId: string,
  reason: UnbuiltElement["reason"],
  note: string,
  list: readonly Row[],
): UnbuiltElement[] =>
  list.map(([name, kind, testid, after, parent]) => ({
    screenId,
    name,
    kind,
    reason,
    note,
    ...(testid === undefined ? {} : { testid }),
    ...(after === undefined ? {} : { after }),
    ...(parent === undefined ? {} : { parent }),
  }));

const unimplemented = (screenId: string, issue: string, list: readonly Row[]) =>
  rows(screenId, "unimplemented", `未実装（${issue}）`, list);

const notCaptured = (screenId: string, note: string, list: readonly Row[]) =>
  rows(screenId, "not-captured", note, list);

const DB_RESET = "playground-code-db-reset-dialog";
const DISK_CLEAR = "playground-code-disk-clear-dialog";

const DIALOG_ELEMENTS: readonly UnbuiltElement[] = [
  ...unimplemented(DB_RESET, "#395", [
    ["ダイアログ本体", "表示", DB_RESET, undefined],
    ["ダイアログ見出し", "表示", undefined, "ダイアログ本体", "ダイアログ本体"],
    ["確認の説明と注意", "表示", undefined, "ダイアログ見出し", "ダイアログ本体"],
    ["「やめる」ボタン", "操作", `${DB_RESET}-cancel`, "確認の説明と注意", "ダイアログ本体"],
    [
      "「DB を初期の状態に戻す」ボタン",
      "操作",
      `${DB_RESET}-submit`,
      "「やめる」ボタン",
      "ダイアログ本体",
    ],
  ]),
  ...unimplemented(DISK_CLEAR, "#351", [
    ["ダイアログ本体", "表示", DISK_CLEAR, undefined],
    ["ダイアログ見出し", "表示", undefined, "ダイアログ本体", "ダイアログ本体"],
    ["確認の説明と注意", "表示", undefined, "ダイアログ見出し", "ダイアログ本体"],
    ["「やめる」ボタン", "操作", `${DISK_CLEAR}-cancel`, "確認の説明と注意", "ダイアログ本体"],
    [
      "「持続ディスクを消す」ボタン",
      "操作",
      `${DISK_CLEAR}-submit`,
      "「やめる」ボタン",
      "ダイアログ本体",
    ],
  ]),
];

const licenseLink = (name: string, id: string, after: string): Row => [
  name,
  "操作",
  `${LICENSES}-${id}`,
  after,
];

/** 表の順に並べる。`after` は、先に差し込んだ要素を指す必要がある。 */
const CODE_ELEMENTS: readonly UnbuiltElement[] = [
  ...notCaptured(CODE, "プロジェクトの名前の全文を開いた状態を撮らない", [
    ["プロジェクトの名前の全文", "表示", `${CODE}-project-name-full`, "記事のプロジェクトの名前"],
  ]),
  ...notCaptured(CODE, "SQL だけの埋め込みで、保存した SQL か DB の書き換えがある状態を撮らない", [
    ["「初期の状態に戻す」ボタン", "操作", `${CODE}-reset`, "サンプルのメニューの項目"],
  ]),
  ...notCaptured(CODE, "「取り消す」の付いた通知が出ている状態を撮らない", [
    ["「取り消す」ボタン", "操作", `${CODE}-undo`, "「初期の状態に戻す」ボタン"],
  ]),
  ...notCaptured(CODE, "「…」メニューを開いた状態を撮らない", [
    ["メニューの「保存」", "操作", `${CODE}-menu-save`, "「…」メニューボタン"],
    ["メニューの「実行環境を再起動」", "操作", `${CODE}-menu-restart`, "メニューの「保存」"],
    [
      "メニューの「キーの一覧」",
      "操作",
      `${CODE}-menu-shortcuts`,
      "メニューの「実行環境を再起動」",
    ],
    ["メニューの「保存の状態について」", "操作", `${CODE}-menu-help`, "メニューの「キーの一覧」"],
    [
      "メニューの「ライセンス」",
      "操作",
      `${CODE}-menu-licenses`,
      "メニューの「保存の状態について」",
    ],
    ["メニューの「記事」", "操作", `${CODE}-menu-articles`, "メニューの「ライセンス」"],
    ["メニューの「自動」", "操作", `${CODE}-theme-auto`, "メニューの「記事」"],
    ["メニューの「ライト」", "操作", `${CODE}-theme-light`, "メニューの「自動」"],
    ["メニューの「ダーク」", "操作", `${CODE}-theme-dark`, "メニューの「ライト」"],
    ["メニューの「初期の状態に戻す」", "操作", `${CODE}-menu-reset`, "メニューの「ダーク」"],
  ]),
  ...notCaptured(CODE, "記事から「✕」の配置を求められた状態を撮らない", [
    ["ツールバーの「✕」", "操作", `${CODE}-close-pane`, "「…」メニューボタン"],
  ]),
  ...notCaptured(CODE, "ファイルの一覧のドロワーを開いた状態を撮らない", [
    ["ファイルの一覧のドロワー", "表示", `${CODE}-file-drawer`, "ファイルを選ぶボタン"],
    [
      "ドロワーを閉じるボタン",
      "操作",
      `${CODE}-file-drawer-close`,
      "ファイルの一覧のドロワー",
      "ファイルの一覧のドロワー",
    ],
  ]),
  ...notCaptured(CODE, "面を畳んで、エラーが届いた状態を撮らない", [
    ["エラーの件数", "操作", `${CODE}-panel-errors`, "パネルのタブ"],
  ]),
  ...notCaptured(CODE, "自動の npm install を 180 秒で止めた状態を撮らない", [
    [
      "「実行環境を再起動」ボタン",
      "操作",
      `${CODE}-install-timeout-restart`,
      "起動の進み",
      "起動の進み",
    ],
  ]),
  ...notCaptured(CODE, "ターミナルでパッケージの取得に失敗した状態を撮らない", [
    ["パッケージの追加の失敗の知らせ", "表示", `${CODE}-terminal-install-offline`, "ログ"],
  ]),
  ...unimplemented(CODE, "#350", [
    ["ビルドのエラー", "表示", `${CODE}-build-error`, "パッケージの追加の失敗の知らせ"],
  ]),
  ...notCaptured(CODE, "触る端末で、文字の面を開く前の状態を撮らない", [
    ["補助のキーの行", "操作", `${CODE}-terminal-keys`, "ターミナル", "ターミナル"],
    ["「選択」ボタン", "操作", `${CODE}-terminal-key-select`, "補助のキーの行", "ターミナル"],
    ["「貼り付け」ボタン", "操作", `${CODE}-terminal-key-paste`, "「選択」ボタン", "ターミナル"],
    ["「Ctrl」ボタン", "操作", `${CODE}-terminal-key-ctrl`, "「貼り付け」ボタン", "ターミナル"],
    ["「Alt」ボタン", "操作", `${CODE}-terminal-key-alt`, "「Ctrl」ボタン", "ターミナル"],
    ["「Shift」ボタン", "操作", `${CODE}-terminal-key-shift`, "「Alt」ボタン", "ターミナル"],
  ]),
  ...notCaptured(CODE, "貼り付けの失敗を起こす状態を撮らない", [
    ["貼り付けの失敗の文", "表示", `${CODE}-terminal-paste-error`, "「Shift」ボタン", "ターミナル"],
  ]),
  ...unimplemented(CODE, "#395", [
    ["「DB を初期の状態に戻す」ボタン", "操作", `${CODE}-db-reset`, "「SQL を実行」ボタン"],
  ]),
  ...notCaptured(CODE, "行を返す SQL を実行した状態を撮らない", [
    ["結果の行数", "表示", `${CODE}-sql-count`, "結果の表", "結果の表"],
    ["1 ページの行の数", "入力", `${CODE}-sql-page-size`, "結果の行数", "結果の表"],
  ]),
  ...notCaptured(CODE, "結果が 2 ページ以上の状態を撮らない", [
    ["ページ送り", "操作", `${CODE}-sql-pager`, "1 ページの行の数", "結果の表"],
  ]),
  ...unimplemented(CODE, "#351", [
    ["シェルの説明", "表示", `${CODE}-shell-description`, "ER 図"],
    ["「持続ディスクを消す」ボタン", "操作", `${CODE}-disk-clear`, "シェルの説明"],
    ["シェル", "入力", `${CODE}-shell`, "「持続ディスクを消す」ボタン"],
  ]),
  ...notCaptured(CODE, "プロジェクトの読み込みに失敗した状態を撮らない", [
    [
      "プロジェクトを読み込めなかったことの文",
      "表示",
      `${CODE}-load-failed`,
      "プロジェクトが見つからないことの文",
    ],
    [
      "読み込み失敗の「再読み込み」ボタン",
      "操作",
      `${CODE}-load-retry`,
      "プロジェクトを読み込めなかったことの文",
      "プロジェクトを読み込めなかったことの文",
    ],
  ]),
  ...notCaptured(CODE, "画面のキーボードによる入力中の状態を撮らない", [
    ["キーの列", "操作", `${CODE}-key-bar`, "読み込み直しの知らせ"],
    ["キーの列の「実行」ボタン", "操作", `${CODE}-key-run`, "キーの列", "キーの列"],
    [
      "「キーボードを閉じる」ボタン",
      "操作",
      `${CODE}-key-dismiss`,
      "キーの列の「実行」ボタン",
      "キーの列",
    ],
  ]),
];

const LICENSES_ELEMENTS: readonly UnbuiltElement[] = [
  ...notCaptured(LICENSES, "ライセンスのページを撮らない", [
    ["ページ見出し", "表示", `${LICENSES}-heading`, undefined],
    licenseLink("「OS の NOTICE.md」リンク", "os-notice", "ページ見出し"),
    licenseLink("「OS の sbom.json」リンク", "os-sbom", "「OS の NOTICE.md」リンク"),
    licenseLink("「node_modules の NOTICE.md」リンク", "nm-notice", "「OS の sbom.json」リンク"),
    licenseLink(
      "「node_modules の sbom.json」リンク",
      "nm-sbom",
      "「node_modules の NOTICE.md」リンク",
    ),
    licenseLink(
      "「カーネルの NOTICE.md」リンク",
      "kernel-notice",
      "「node_modules の sbom.json」リンク",
    ),
    licenseLink("「カーネルの sbom.json」リンク", "kernel-sbom", "「カーネルの NOTICE.md」リンク"),
    licenseLink("「unkernel のソース」リンク", "unkernel-source", "「カーネルの sbom.json」リンク"),
    licenseLink("「Alpine のソース」リンク", "alpine-source", "「unkernel のソース」リンク"),
    licenseLink(
      "「React（Vite）」のライセンスのリンク",
      "sample-react-vite",
      "「Alpine のソース」リンク",
    ),
    licenseLink(
      "「React と Hono」のライセンスのリンク",
      "sample-react-hono",
      "「React（Vite）」のライセンスのリンク",
    ),
    licenseLink(
      "「Hono」のライセンスのリンク",
      "sample-hono",
      "「React と Hono」のライセンスのリンク",
    ),
    licenseLink(
      "「Node の HTTP サーバー」のライセンスのリンク",
      "sample-node-http",
      "「Hono」のライセンスのリンク",
    ),
    licenseLink(
      "「サンプルのライセンスの一覧」リンク",
      "samples",
      "「Node の HTTP サーバー」のライセンスのリンク",
    ),
    licenseLink("「プレイグラウンドの一覧」リンク", "list", "「サンプルのライセンスの一覧」リンク"),
    ["見つからない旨の案内", "表示", `${LICENSES}-not-found`, "「プレイグラウンドの一覧」リンク"],
    ["読み込み失敗の案内", "表示", `${LICENSES}-load-failed`, "見つからない旨の案内"],
    [
      "読み込み失敗の「再読み込み」ボタン",
      "操作",
      `${LICENSES}-retry`,
      "読み込み失敗の案内",
      "読み込み失敗の案内",
    ],
  ]),
];

/** 撮影の目印の JSON に出ない構成要素。表の並びは `after` で決め、上から順に差し込む。 */
export const UNRENDERED_ELEMENTS: readonly UnbuiltElement[] = [
  ...DIALOG_ELEMENTS,
  ...CODE_ELEMENTS,
  ...LICENSES_ELEMENTS,
];
