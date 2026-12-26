import { type DeviceInfo, isAppleTouchDevice } from "@fukuemon/ui/ios-viewport";

/** 読み込み直しを見分ける印が使う、ブラウザの部品。テストでは偽のものを渡す。 */
export type ReloadMarkEnv = {
  /** iOS と iPadOS を見分ける情報。navigator が無い環境では undefined を返す。 */
  device: () => DeviceInfo | undefined;
  /** タブの sessionStorage。ブラウザの設定で使えないときは、取得で例外を投げる。 */
  storage: () => Storage;
  /** `pagehide` と `pageshow` を受け取る対象。 */
  events: Pick<EventTarget, "addEventListener">;
};

const browserEnv = (): ReloadMarkEnv => ({
  device: () => globalThis.navigator,
  storage: () => globalThis.sessionStorage,
  events: globalThis,
});

/** 印の sessionStorage のキー。訪問者のファイルの保存のキーごとに分ける。 */
export const reloadMarkName = (workspaceKey: string) =>
  `fukuemon-playground:running:${workspaceKey}`;

const quietly = (write: () => void) => () => {
  try {
    write();
  } catch {
    // constraint: 印を書けなくても、起動と端末への入力を止めない（apps/playground/adr/memory-reload-notice.md）
  }
};

const attachPageListeners = (env: ReloadMarkEnv, storage: Storage, name: string) => {
  env.events.addEventListener(
    "pagehide",
    quietly(() => storage.removeItem(name)),
  );
  env.events.addEventListener(
    "pageshow",
    quietly(() => storage.setItem(name, "1")),
  );
};

/**
 * iOS と iPadOS のときだけ、前のページが `pagehide` を通らずに終わったかを読んで印を消す。
 * 記事の埋め込みでは、開いたときにこの関数で読んで消し、実際に起動を始めるときに placeReloadMark で印を置く。
 */
export function consumeReloadMark(
  workspaceKey: string,
  env: ReloadMarkEnv = browserEnv(),
): boolean {
  const device = env.device();
  if (!device || !isAppleTouchDevice(device)) return false;
  const name = reloadMarkName(workspaceKey);
  try {
    const storage = env.storage();
    const reloaded = storage.getItem(name) !== null;
    if (reloaded) storage.removeItem(name);
    return reloaded;
  } catch {
    return false;
  }
}

/**
 * iOS と iPadOS のときだけ、このページが動いている間の印を置き、`pagehide` で消し、`pageshow` で置き直す。
 * sessionStorage を取得できないか、書き込みが例外を投げても外へ出さない。
 */
export function placeReloadMark(workspaceKey: string, env: ReloadMarkEnv = browserEnv()): void {
  const device = env.device();
  if (!device || !isAppleTouchDevice(device)) return;
  const name = reloadMarkName(workspaceKey);
  let storage: Storage;
  try {
    storage = env.storage();
    storage.setItem(name, "1");
  } catch {
    return;
  }
  attachPageListeners(env, storage, name);
}

/**
 * iOS と iPadOS のときだけ、前のページが `pagehide` を通らずに終わったかを返し、このページが動いている間の印を置く。
 * 印は `pagehide` で消し、`pageshow` で置き直す。sessionStorage を取得できないか、読み書きが例外を投げたときは false を返し、例外を外へ出さない（apps/playground/adr/memory-reload-notice.md）。
 * 読む、置く、受け取りを足す、を続けて行う。間を空けると、最初の `pageshow` で置いた自分の印を読んでしまうためである。
 */
export function watchReloadMark(workspaceKey: string, env: ReloadMarkEnv = browserEnv()): boolean {
  const device = env.device();
  if (!device || !isAppleTouchDevice(device)) return false;
  const name = reloadMarkName(workspaceKey);
  let storage: Storage;
  let reloaded: boolean;
  try {
    storage = env.storage();
    reloaded = storage.getItem(name) !== null;
    storage.setItem(name, "1");
  } catch {
    return false;
  }
  attachPageListeners(env, storage, name);
  return reloaded;
}
