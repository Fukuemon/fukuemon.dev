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

/**
 * iOS と iPadOS のときだけ、前のページが `pagehide` を通らずに終わったかを返し、このページが動いている間の印を置く。
 * 印は `pagehide` で消し、`pageshow` で置き直す。sessionStorage を取得できないか、読み書きが例外を投げたときは false を返し、例外を外へ出さない（apps/playground/adr/0015-memory-reload-notice.md）。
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
  const quietly = (write: () => void) => () => {
    try {
      write();
    } catch {
      // constraint: 印を書けなくても、起動と端末への入力を止めない（apps/playground/adr/0015-memory-reload-notice.md）
    }
  };
  env.events.addEventListener(
    "pagehide",
    quietly(() => storage.removeItem(name)),
  );
  env.events.addEventListener(
    "pageshow",
    quietly(() => storage.setItem(name, "1")),
  );
  return reloaded;
}
