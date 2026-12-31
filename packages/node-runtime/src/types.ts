/**
 * 値が変わったことを知らせ、今の値を返す。画面は useSyncExternalStore で読む。getSnapshot は、値が変わるまで同じ参照を返す。
 * similarity-ignore: @fukuemon/sql-runtime の Store と同じ形。実行環境の package は、互いに依存しない (docs/adr/runtime-packages-and-bridge.md)
 */
export type Store<T> = {
  subscribe: (onChange: () => void) => () => void;
  getSnapshot: () => T;
};

/** 疑似端末の幅（列数）と高さ（行数）。 */
export type TerminalSize = { cols: number; rows: number };

/** `NodeRuntime` を起動するときの初期ファイルと通知ハンドラの設定。 */
export type BootOptions = {
  files: Readonly<Record<string, string>>;
  /** true のときに、訪問者のプロセスに DB の接続先の環境変数と、Unix ドメインソケットに接続している間はプロセスを終了させない preload を渡す。 */
  database?: boolean;
  /** 起動の段階が変わるたびに呼ぶ。段階を持たない実行環境は呼ばない。 */
  onStage?: ((stage: BootStage) => void) | undefined;
  /** 訪問者に知らせることがあるときに呼ぶ。 */
  onNotice?: ((notice: BootNotice) => void) | undefined;
};

/** disk はディスクの取得、kernel はカーネルの起動である。 */
export type BootStage = "disk" | "kernel";

/**
 * packages-reset はバージョンが変わって、packages-reset-after-failure は永続のディスクでの起動が一度も完了しないうちに記録にあるディスクを捨てて起動したとき、追加のパッケージが消えたこと。残りの 2 つは追加のパッケージが保存されないことで、
 * not-persisted はディスクが使用中のとき（別のタブか、同じページの前の実行環境が使っている）、not-persisted-browser はブラウザがディスクを開かせないときである。
 */
export type BootNotice =
  | "packages-reset"
  | "packages-reset-after-failure"
  | "not-persisted"
  | "not-persisted-browser";

/**
 * files.readAll で読まないパスと、中身を読まないファイルの大きさ。exclude は、パスの区切りの 1 つと一致する名前である。
 * limit を渡すと、読めたファイルの数か、読んだ大きさの合計が超えた時点で、読むのをやめて ReadLimitError で失敗する。
 */
export type ReadAllOptions = {
  exclude: readonly string[];
  maxBytes: number;
  limit?: { files: number; bytes: number };
};

/**
 * 作業ディレクトリの 1 つのファイル。maxBytes を超えるファイルと、テキストとして読めないファイルは、text が null である。
 * kind が other のものは、ファイルでもディレクトリでもないもの（シンボリックリンクなど）で、text は指す先の中身である。
 */
export type FileContents = {
  path: string;
  kind: "file" | "other";
  size: number;
  text: string | null;
};

/** files.readAll が、limit の数か大きさを超えたときの失敗。 */
export class ReadLimitError extends Error {
  constructor() {
    super("作業ディレクトリのファイルが、読む上限を超えた");
    this.name = "ReadLimitError";
  }
}

/** 作業ディレクトリのファイルかディレクトリ。path は作業ディレクトリからの相対パスで、区切りは `/` である。 */
export type FileEntry = { path: string; kind: "file" | "directory" };

/** 実行中のプロセスの状態。終了後は終了コードを持つ。 */
export type ProcessStatus = { kind: "running" } | { kind: "exited"; code: number };

/** プロセス一覧に表示する 1 つのプロセスの基本情報と状態。 */
export type ProcessInfo = {
  id: string;
  /** startShell で起動したプロセスは shell、start で起動したプロセスは command である。 */
  kind: "shell" | "command";
  name: string;
  status: ProcessStatus;
};

/** 蓄積済みの出力の読み出しと、新しい出力チャンクの購読を行うログ。 */
export type OutputLog = {
  read: () => string;
  subscribe: (onChunk: (chunk: string) => void) => () => void;
};

/** 起動したプロセスへの入出力、端末リサイズ、終了待機、強制終了を行うハンドル。 */
export type ProcessHandle = {
  id: string;
  output: OutputLog;
  write: (data: string) => void;
  resize: (size: TerminalSize) => void;
  kill: () => void;
  exit: Promise<number>;
  /** このプロセスの `node:http` のサーバーが、待ち受けを始めたことがあるか。`exit` が解決した後も読める。 */
  hasListened: () => boolean;
  /** このプロセスの `node:http` のサーバーが待ち受けたポート。待ち受けをやめた後も、`exit` が解決した後も残る。 */
  listenedPorts: () => readonly number[];
};

/** startScript で起動したプロセス。出力は、最初に subscribe したときから読む。 */
export type ScriptProcess = {
  output: { subscribe: (onChunk: (chunk: string) => void) => () => void };
  write: (data: string) => void;
  kill: () => void;
  exit: Promise<number>;
};

/** プロセスまたはシェルを起動するときの表示名と初期端末サイズ。 */
export type StartOptions = { name?: string; terminal?: TerminalSize };

/** 待ち受けたポート。sandbox と allow は、プレビューの iframe に付ける属性の値である。 */
export type OpenPort = {
  port: number;
  url: string;
  sandbox: string;
  allow: string;
  /** 中継のページの URL。画面は iframe でこの URL を開き、url を中継のページに渡す。url と同じ origin である。 */
  relayUrl: string;
};

/** 記録した本文。上限を超えた分は記録せず、truncated を立てる。テキストとして読めないものは、text が null である。 */
export type HttpBody = { text: string | null; size: number; truncated: boolean };

/** 記録したリクエストかレスポンスの、ヘッダと本文。omittedHeaders は、上限を超えて捨てたヘッダの数である。 */
type HttpMessageRecord = {
  headers: readonly { name: string; value: string }[];
  omittedHeaders?: number;
  body?: HttpBody;
};

/** 実行環境の中のサーバーが受けた、1 つのリクエストとレスポンス。response が無いものは、レスポンスを返す前に切れた。 */
export type HttpRecord = {
  id: string;
  /** 送った側と受けた側。id は、ブラウザが `browser`、サーバーが `port:<番号>`、待ち受けていないプロセスが `process`、訪問者が送信元のヘッダに付けた値が `header:<値>` である。 */
  from: { id: string; name: string };
  to: { id: string; name: string };
  method: string;
  url: string;
  /** 記録の行の URL が上限を超え、先頭だけを持つ。 */
  urlTruncated?: boolean;
  startedAt: number;
  durationMs: number;
  request: HttpMessageRecord;
  response?: HttpMessageRecord & { status: number };
};

/** `console.*` 記録の対象となるログレベル。 */
export type ConsoleLevel = "debug" | "log" | "info" | "warn" | "error";

/**
 * 記録した 1 つの値。呼んだ時点の値を写した木で、関数、DOM の要素のように写せない値は、名前か文字で持つ。
 * `text` は、ほかの種類に当たらない値と、上限で切った部分の印である。循環した参照は `circular` で持つ。
 * `array` の `length` は元の配列の長さで、`items` を上限で切っても変えない。
 */
export type ConsoleRecordValue =
  | { kind: "string"; value: string }
  | { kind: "number"; value: number }
  | { kind: "bigint"; value: string }
  | { kind: "boolean"; value: boolean }
  | { kind: "null" }
  | { kind: "undefined" }
  | { kind: "symbol"; description: string }
  | { kind: "function"; name: string }
  | { kind: "text"; value: string }
  | { kind: "circular" }
  | { kind: "array"; length: number; items: readonly ConsoleRecordValue[] }
  | {
      kind: "object";
      className?: string;
      entries: readonly { key: string; value: ConsoleRecordValue }[];
    }
  | {
      kind: "map";
      entries: readonly { key: ConsoleRecordValue; value: ConsoleRecordValue }[];
    }
  | { kind: "set"; items: readonly ConsoleRecordValue[] }
  | { kind: "error"; name: string; message: string; stack?: readonly string[] };

/** 記録を出した側。Node のプロセスは、`start` の `name` を持つ。プレビューは、ページを返したサーバーのポートを持つ。 */
export type ConsoleSource = { kind: "process"; name: string } | { kind: "preview"; port: number };

/** `console.*` の 1 回の呼び出しの記録。time は `Date.now()` のミリ秒である。 */
export type ConsoleRecord = {
  id: string;
  level: ConsoleLevel;
  source: ConsoleSource;
  time: number;
  args: readonly ConsoleRecordValue[];
};

/** 起動済みの Node 実行環境。ファイル・プロセス・公開ポート・HTTP とコンソールの記録・破棄を提供する。 */
export type NodeRuntime = {
  files: {
    tree: Store<readonly FileEntry[]>;
    changes: { subscribe: (onChange: (paths: readonly string[]) => void) => () => void };
    /** 同じパスのファイルかディレクトリが、実行環境にあるか。ツリーに出さない node_modules のパッケージの中身も確認する。親のディレクトリが無いときは、失敗する。 */
    exists: (path: string) => Promise<boolean>;
    read: (path: string) => Promise<string>;
    /** 作業ディレクトリのファイルを、パスの順に全て読む。exclude に当たるパスは読まない。 */
    readAll: (options: ReadAllOptions) => Promise<readonly FileContents[]>;
    write: (path: string, contents: string) => Promise<void>;
    createDirectory: (path: string) => Promise<void>;
    rename: (from: string, to: string) => Promise<void>;
    remove: (path: string) => Promise<void>;
  };
  processes: {
    list: Store<readonly ProcessInfo[]>;
    get: (id: string) => ProcessHandle | undefined;
    start: (
      command: string,
      args: readonly string[],
      options?: StartOptions,
    ) => Promise<ProcessHandle>;
    startShell: (options?: StartOptions) => Promise<ProcessHandle>;
  };
  ports: Store<readonly OpenPort[]> & {
    /**
     * port のプレビューを開いた iframe の窓を登録し、登録を解除する関数を返す。iframe を破棄するときに解除する。
     * onLoadFailed は、読み込みの知らせを受けた時に、そのページの画面の遷移の要求が失敗していれば呼ぶ。サーバーが返した 4xx と 5xx は失敗にしない。
     */
    attachPreview: (
      port: number,
      contentWindow: MessageEventSource,
      onLoadFailed?: () => void,
    ) => () => void;
  };
  /** HTTP の記録。リクエストを受けた順に並べ、古いものから捨てる。 */
  httpExchanges: Store<readonly HttpRecord[]>;
  /** コンソールの記録。届いた順に並べ、古いものから捨てる。 */
  consoleEntries: Store<readonly ConsoleRecord[]>;
  /** 受け付けた error の記録の累計。受け付けた時点で増え、consoleEntries から記録を捨てても減らない。 */
  consoleErrors: Store<number>;
  /**
   * 実行環境が使うスクリプトを、作業ディレクトリの外に name で書き、args を付けて node で起動する。
   * 起動したプロセスは processes.list に入れず、環境変数と端末も渡さない。実行環境を破棄すると止まる。
   */
  startScript: (name: string, source: string, args?: readonly string[]) => Promise<ScriptProcess>;
  dispose: () => Promise<void>;
};

/** Node 実行環境の起動に失敗した理由の分類。画面の案内の出し分けに使う。 */
export type BootFailureReason = "not-isolated" | "unsupported-engine" | "timeout" | "failed";

/** Node の実行環境の起動の失敗。reason で、画面に出す理由を分ける。 */
export class BootError extends Error {
  readonly reason: BootFailureReason;

  constructor(reason: BootFailureReason, options?: { cause?: unknown }) {
    super(`実行環境を起動できない: ${reason}`, options);
    this.name = "BootError";
    this.reason = reason;
  }
}
