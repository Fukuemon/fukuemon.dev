/** OPFS の永続ディスクの世代、記録、単一タブのロック（packages/node-runtime/DesignDoc.md の「OPFS ディスクの識別と破棄」）。 */

export type DiskId = { name: string; version: string };

/** IndexedDB に持つ記録。stale は、消せていない古いディスクである。 */
export type DiskRecord = DiskId & { stale: readonly DiskId[] };

export type DiskStore = {
  read: (materialId: string) => Promise<DiskRecord | undefined>;
  write: (materialId: string, record: DiskRecord) => Promise<void>;
};

export type DiskPlan = {
  disk: DiskId;
  stale: readonly DiskId[];
  /** 版が変わり、追加で入れたパッケージが消えるとき。 */
  versionChanged: boolean;
};

const generationOf = (name: string) => Number(/~(\d+)$/.exec(name)?.[1] ?? 0);

/**
 * 開くディスクと、起動の後に消すディスクを決める。restarted は、同じページでの再起動である。
 * opened は、このページで開いて、まだ記録から消す対象を引き継いでいないディスクで、失敗した起動のものを含む。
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
    return { disk: { name: record.name, version }, stale: record.stale, versionChanged };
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
  };
}

/** 起動に成功した後に、開いたディスクを記録し、古いディスクを消す。消せないディスクは、記録に残して次の起動で消し直す。 */
export async function commitDisk(
  materialId: string,
  plan: DiskPlan,
  store: DiskStore,
  remove: (disk: DiskId) => Promise<void>,
): Promise<void> {
  await store.write(materialId, { ...plan.disk, stale: plan.stale });
  const results = await Promise.allSettled(plan.stale.map(remove));
  const left = plan.stale.filter((_, index) => results[index]?.status === "rejected");
  await store.write(materialId, { ...plan.disk, stale: left });
}

/** ワーカーを越えた失敗は型が失われることがあるので、名前を cause までたどって見る。 */
export function isDiskInUse(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === "DiskInUseError" || isDiskInUse(error.cause);
}

/** 前の停止にかかった時間。DiskInUseError が出たときの記録に使う。 */
export type StopTiming = { stopMs: number; exitedMs: number };

const RETRY_INTERVAL_MS = 250;
// constraint: 起動の上限（30 秒）より短く打ち切り、失敗の理由を残す
const RETRY_LIMIT = 20;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** open が DiskInUseError で失敗する間、250 ms ごとにやり直し、停止にかかった時間と待った時間を記録する。 */
export async function openWithRetry<T>(
  open: () => Promise<T>,
  previousStop: StopTiming | undefined,
  log: (message: string) => void = console.warn,
): Promise<T> {
  const started = Date.now();
  for (let attempt = 0; ; attempt += 1) {
    try {
      const opened = await open();
      if (attempt > 0) {
        log(
          `DiskInUseError: stop=${previousStop?.stopMs ?? "-"}ms exited=${previousStop?.exitedMs ?? "-"}ms retry=${Date.now() - started}ms attempts=${attempt}`,
        );
      }
      return opened;
    } catch (error) {
      if (!isDiskInUse(error) || attempt >= RETRY_LIMIT) throw error;
      await sleep(RETRY_INTERVAL_MS);
    }
  }
}

/** Web Locks の使う範囲。 */
export type Locks = Pick<LockManager, "request">;

/**
 * 教材のディスクのロックを、待たずに取る。取れたら放す関数を返し、別のタブが持っていれば undefined を返す。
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

const settled = <T>(request: IDBRequest<T>) =>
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
  factory: IDBFactory,
  mode: IDBTransactionMode,
  operate: (store: IDBObjectStore) => IDBRequest<T>,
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

/** IndexedDB に記録を置く。形の違う記録は、無いものとして扱う。 */
export function createDiskStore(factory: IDBFactory): DiskStore {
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
