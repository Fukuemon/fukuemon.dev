import type {
  BootFailureReason,
  BootOptions,
  OpenPort,
  ScriptProcess,
  TerminalSize,
} from "./types";

/** 訪問者のプロセスが DB に接続する Unix ドメインソケット。訪問者のプロセスには、PGHOST でディレクトリを渡す (docs/adr/shared-pglite.md)。 */
export const DATABASE_SOCKET_PATH = "/tmp/.s.PGSQL.5432";

type BackendBootOptions = Pick<BootOptions, "files" | "onStage" | "onNotice"> & {
  /** プレビューのページに入れるスクリプトの中身。 */
  previewScript: string;
  /** true のときに、訪問者のプロセスに DB の接続先と、終了させない preload を渡す。 */
  database: boolean;
  /** 起動の上限を過ぎると中止になる。中止になった起動は、次の段階へ進まず、確保したものを放して失敗する。 */
  signal?: AbortSignal;
};

/** 実行環境が自分で起動するプロセス（internal）には、preload と接続先を渡さず、端末も付けない。 */
export type SpawnOptions = { terminal?: TerminalSize | undefined; internal?: boolean };

/** other は、ファイルでもディレクトリでもないもの（シンボリックリンクなど）である。 */
export type DirectoryItem = { name: string; kind: "file" | "directory" | "other" };

/** list と readFile が、パスが無いときに投げる失敗。 */
export class PathNotFoundError extends Error {
  override name = "PathNotFoundError";
}

/**
 * 作業ディレクトリのファイルの操作。パスは作業ディレクトリからの相対パスで、`""` は作業ディレクトリそのものである。
 * list と readFile は、パスが無いときに PathNotFoundError で失敗する。
 */
export type BackendFiles = {
  list: (directory: string) => Promise<readonly DirectoryItem[]>;
  readFile: (path: string) => Promise<Uint8Array>;
  writeFile: (path: string, contents: string) => Promise<void>;
  mkdir: (path: string) => Promise<void>;
  rename: (from: string, to: string) => Promise<void>;
  remove: (path: string) => Promise<void>;
  /** 作業ディレクトリの下の、作成、削除、名前の変更、中身の変更を知らせる。paths は、変わったパスである。 */
  watch: (onChange: (paths: readonly string[]) => void) => () => void;
};

/** バックエンドが起動したプロセス。`ScriptProcess` に端末サイズ変更（`resize`）を加える。 */
export type BackendProcess = ScriptProcess & { resize: (size: TerminalSize) => void };

/** 起動済みのバックエンドのインスタンス。ファイル、プロセス、ポート、プレビュー受信、スクリプト配置、破棄を持つ。 */
export type BackendInstance = {
  files: BackendFiles;
  spawn: (
    command: string,
    args: readonly string[],
    options?: SpawnOptions,
  ) => Promise<BackendProcess>;
  spawnShell: (options?: { terminal?: TerminalSize | undefined }) => Promise<BackendProcess>;
  ports: {
    /** 待ち受けているポートの全体を、変わるたびに知らせる。 */
    subscribe: (onChange: (ports: readonly OpenPort[]) => void) => () => void;
    /** port のプレビューを開いた iframe の窓を登録し、登録を解除する関数を返す。実装は、登録した窓でメッセージの送り元のポートを見分ける。 */
    attachPreview: (
      port: number,
      contentWindow: MessageEventSource,
      onLoadFailed?: () => void,
    ) => () => void;
  };
  /** プレビューのページが `postMessage` で送ったメッセージを知らせる。attachPreview で登録した窓から届いたものだけを、その窓のポートと一緒に渡す。 */
  previewMessages: {
    subscribe: (onMessage: (message: unknown, port: number) => void) => () => void;
  };
  /** 作業ディレクトリの外の、実行環境のディレクトリに name でファイルを書き、絶対パスを返す。 */
  writeScript: (name: string, contents: string) => Promise<string>;
  /** 起動の全体が時間内に完了した後に 1 度だけ呼ぶ確定の処理。ディスクの記録と知らせの発行を行う。 */
  commit?: () => Promise<void>;
  teardown: () => Promise<void>;
};

/** このブラウザで実装を起動できるか。起動できないときは、理由を持つ。 */
type BackendSupport =
  | { supported: true }
  | { supported: false; reason: Extract<BootFailureReason, "not-isolated" | "unsupported-engine"> };

/** Node の実行環境の実装。node-runtime の直下は、この型だけを通して実装を使う。 */
export type RuntimeBackend = {
  /** プレビューのスクリプトが記録を送る先の origin。省くと、ツールのページの origin である。 */
  previewTargetOrigin?: string;
  isSupported: () => Promise<BackendSupport>;
  boot: (options: BackendBootOptions) => Promise<BackendInstance>;
};
