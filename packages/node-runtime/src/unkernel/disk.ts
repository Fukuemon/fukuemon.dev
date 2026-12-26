/** OPFS の永続ディスクの世代、記録、単一タブのロック（packages/node-runtime/DesignDoc.md の「OPFS ディスクの識別と破棄」）。 */

/** OPFS 上の永続ディスクを識別する名前とイメージのバージョン。 */
export type DiskId = { name: string; version: string };

/** IndexedDB に持つ記録。stale は、消せていない古いディスクである。 */
export type DiskRecord = DiskId & { stale: readonly DiskId[] };

/** 教材ごとのディスク記録を永続化するストアのインターフェース。 */
export type DiskStore = {
  read: (materialId: string) => Promise<DiskRecord | undefined>;
  write: (materialId: string, record: DiskRecord) => Promise<void>;
};

/** `planDisk` が決めた、今回開くディスクと起動後に削除する古いディスクの計画。 */
export type DiskPlan = {
  disk: DiskId;
  stale: readonly DiskId[];
  /** バージョンが変わり、追加で入れたパッケージが消えるとき。 */
  versionChanged: boolean;
  /** バージョンが同じ記録のディスクを開かず、次の世代を開くとき。 */
  replaced: boolean;
};

const generationOf = (name: string) => Number(/~(\d+)$/.exec(name)?.[1] ?? 0);

/**
 * 開くディスクと、起動の後に消すディスクを決める。restarted は、同じページでの再起動である。
 * opened は、このページで開いて、まだ記録から消す対象を引き継いでいないディスクで、失敗した起動のものを含む。
 *
 * @param materialId - 教材の ID
 * @param version - イメージのバージョン（`<osId>.<nmId>`）
 * @param record - IndexedDB に保存済みの記録。未保存なら undefined
 * @param restarted - 同じページでの再起動か
 * @param opened - このページで既に開いたディスク一覧
 * @returns 今回開くディスク、削除対象の古いディスク、通知フラグを含む計画
 */
export function planDisk(
  materialId: string,
  version: string,
  record: DiskRecord | undefined,
  restarted: boolean,
  opened: readonly DiskId[] = [],
): DiskPlan {
  const versionChanged = record !== undefined && record.version !== version;
  if (record !== undefined && !versionChanged && !restarted) {
    return {
      disk: { name: record.name, version },
      stale: record.stale,
      versionChanged,
      replaced: false,
    };
  }
  const used = [
    ...(record === undefined
      ? []
      : [...record.stale, { name: record.name, version: record.version }]),
    ...opened,
  ];
  const generation = Math.max(0, ...used.map(({ name }) => generationOf(name))) + 1;
  return {
    disk: { name: `node-${materialId}~${generation}`, version },
    stale: [...new Map(used.map((disk) => [disk.name, disk])).values()],
    versionChanged,
    replaced: record !== undefined && !versionChanged,
  };
}

/** 起動の確定で、ディスクの記録と古いディスクの削除を待つ上限。 */
export const COMMIT_TIMEOUT_MS = 5_000;

/**
 * 起動に成功した後に、開いたディスクを記録し、古いディスクを消す。消せないディスクは、記録に残して次の起動で消し直す。
 * timeoutMs を超えたときは失敗にし、その後に前の段階が終わっても次の段階（古いディスクの削除や 2 回目の記録）へ進まない。
 *
 * @param materialId - 教材の ID
 * @param plan - `planDisk` が決めたディスク計画
 * @param store - 記録の保存先ストア
 * @param remove - 古いディスクを 1 つ削除する関数
 * @param timeoutMs - 確定処理の待ち上限（ms）。省くと `COMMIT_TIMEOUT_MS`（5000）
 */
export async function commitDisk(
  materialId: string,
  plan: DiskPlan,
  store: DiskStore,
  remove: (disk: DiskId) => Promise<void>,
  timeoutMs = COMMIT_TIMEOUT_MS,
): Promise<void> {
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error("ディスクの記録が時間内に終わらない");
      abort.abort(error);
      reject(error);
    }, timeoutMs);
  });
  const run = (async () => {
    await store.write(materialId, { ...plan.disk, stale: plan.stale });
    abort.signal.throwIfAborted();
    const results = await Promise.allSettled(plan.stale.map(remove));
    abort.signal.throwIfAborted();
    const left = plan.stale.filter((_, index) => results[index]?.status === "rejected");
    await store.write(materialId, { ...plan.disk, stale: left });
  })();
  // constraint: 時間切れの後に abort の例外で拒否しても、未処理の拒否にしない
  void run.catch(() => undefined);
  try {
    await Promise.race([run, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * unkernel は、ディスクを開けないときも起動し、理由を notice に入れる。使用中の理由は、この文面で見分ける。
 *
 * @param notice - unkernel のデータディスクに付いた通知文
 * @returns 別のタブや Worker が使用中であることを示す文面なら true
 */
export const isDiskInUseNotice = (notice: string | undefined) =>
  /open elsewhere|open in another tab or worker/.test(notice ?? "");

/** 前の停止にかかった時間。ディスクが使用中だったときの記録に使う。 */
export type StopTiming = { stopMs: number; exitedMs: number };

const RETRY_LIMIT = 2;
// constraint: 使用中の起動は 1 回に約 5 秒かかる。起動の上限（30 秒）の半分を超える再試行は始めない
const RETRY_BUDGET_MS = 15_000;

type OpenedKernel = {
  dataDisk?: { persistent: boolean; notice?: string | undefined } | undefined;
  stop: () => Promise<unknown>;
  exited: Promise<unknown>;
};

/**
 * カーネルを止め、ディスクを閉じるまで待つ。
 *
 * @param kernel - `stop` と `exited` を持つカーネル
 */
export async function shutdownKernel(kernel: Pick<OpenedKernel, "stop" | "exited">) {
  // constraint: exited の前はディスクを開いている。stop が失敗したときは exited が解決しないことがあるので、待たない
  await kernel
    .stop()
    .then(() => kernel.exited)
    .catch(() => undefined);
}

const inUse = ({ dataDisk }: OpenedKernel) =>
  dataDisk?.persistent === false && isDiskInUseNotice(dataDisk.notice);

/**
 * データディスクが使用中のカーネルは、止めてから起動し直す。前の 1 回と同じ時間がかかると上限を超えるときは、起動し直さず、
 * ディスクが永続でないカーネルをそのまま返す。使用中だったときは、停止にかかった時間と起動し直しにかけた時間を記録する。
 *
 * @param open - カーネルを起動する関数
 * @param previousStop - 直前の停止にかかった時間。初回は undefined
 * @param options - 中断の信号とログ出力先
 * @returns 起動したカーネル
 */
export async function openWithRetry<T extends OpenedKernel>(
  open: () => Promise<T>,
  previousStop: StopTiming | undefined,
  { signal, log = console.warn }: RetryOptions = {},
): Promise<T> {
  const started = Date.now();
  let attemptStarted = started;
  let kernel = await open();
  if (!inUse(kernel)) return kernel;
  let attempts = 0;
  try {
    while (attempts < RETRY_LIMIT && inUse(kernel)) {
      const now = Date.now();
      if (now - started + (now - attemptStarted) > RETRY_BUDGET_MS) break;
      await shutdownKernel(kernel);
      signal?.throwIfAborted();
      attempts += 1;
      attemptStarted = Date.now();
      kernel = await open();
    }
    return kernel;
  } finally {
    log(
      `disk in use: stop=${previousStop?.stopMs ?? "-"}ms exited=${previousStop?.exitedMs ?? "-"}ms retry=${Date.now() - started}ms attempts=${attempts}`,
    );
  }
}

type RetryOptions = { signal?: AbortSignal | undefined; log?: (message: string) => void };

/** Web Locks の使う範囲。`navigator.locks` を渡せる。 */
export type Locks = {
  request: (
    name: string,
    options: { ifAvailable: boolean },
    callback: (lock: object | null) => Promise<void> | undefined,
  ) => Promise<unknown>;
};

/**
 * 教材のディスクのロックを、待たずに取る。取れたら放す関数を返し、別のタブが持っていれば undefined を返す。
 *
 * @param materialId - 教材の ID
 * @param locks - Web Locks API 互換のロック実装
 * @returns ロックを解放する関数。他タブが保持中なら undefined
 */
export function acquireDiskLock(
  materialId: string,
  locks: Locks,
): Promise<(() => void) | undefined> {
  return new Promise((resolve, reject) => {
    void locks
      .request(`fukuemon-node-disk:${materialId}`, { ifAvailable: true }, (lock) => {
        if (lock === null) {
          resolve(undefined);
          return undefined;
        }
        return new Promise<void>((release) => resolve(release));
      })
      .catch(reject);
  });
}

const DATABASE = "fukuemon-node-disks";
const STORE = "disks";

/** IndexedDB の要求の、使う範囲。 */
type DiskRequest<T> = {
  readonly result: T;
  readonly error: DOMException | null;
  addEventListener: (type: "success" | "error" | "upgradeneeded", listener: () => void) => void;
};

type DiskObjectStore = {
  get: (key: string) => DiskRequest<unknown>;
  put: (value: DiskRecord, key: string) => DiskRequest<unknown>;
};

type DiskDatabase = {
  createObjectStore: (name: string) => unknown;
  transaction: (
    name: string,
    mode: IDBTransactionMode,
  ) => { objectStore: (name: string) => DiskObjectStore };
  close: () => void;
};

/** IndexedDB の使う範囲。`indexedDB` を渡せる。 */
export type DiskDatabaseFactory = {
  open: (name: string, version: number) => DiskRequest<DiskDatabase>;
};

const settled = <T>(request: DiskRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () => reject(request.error ?? new Error("IndexedDB")));
  });

const isDiskId = (value: unknown): value is DiskId =>
  typeof value === "object" &&
  value !== null &&
  "name" in value &&
  typeof value.name === "string" &&
  "version" in value &&
  typeof value.version === "string";

const isDiskRecord = (value: unknown): value is DiskRecord =>
  isDiskId(value) && "stale" in value && Array.isArray(value.stale) && value.stale.every(isDiskId);

async function runInStore<T>(
  factory: DiskDatabaseFactory,
  mode: IDBTransactionMode,
  operate: (store: DiskObjectStore) => DiskRequest<T>,
) {
  const opening = factory.open(DATABASE, 1);
  opening.addEventListener("upgradeneeded", () => opening.result.createObjectStore(STORE));
  const database = await settled(opening);
  try {
    return await settled(operate(database.transaction(STORE, mode).objectStore(STORE)));
  } finally {
    database.close();
  }
}

/**
 * IndexedDB に記録を置く。形の違う記録は、無いものとして扱う。
 *
 * @param factory - IndexedDB の `open` を持つファクトリ
 * @returns 教材ごとのディスク記録を読み書きする `DiskStore`
 */
export function createDiskStore(factory: DiskDatabaseFactory): DiskStore {
  return {
    read: async (materialId) => {
      const value: unknown = await runInStore(factory, "readonly", (store) =>
        store.get(materialId),
      );
      return isDiskRecord(value) ? value : undefined;
    },
    write: async (materialId, record) => {
      await runInStore(factory, "readwrite", (store) => store.put(record, materialId));
    },
  };
}
