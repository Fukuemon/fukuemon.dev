/** Service Worker の状態を読む型。 */
type Worker = {
  state: string;
  addEventListener: (type: "statechange", listener: () => void) => void;
};

/** `register` の結果のうち、有効化の待ちに使う部分。 */
export type Registration = {
  installing: Worker | null;
  waiting: Worker | null;
  active: Worker | null;
};

/**
 * 登録した Service Worker が有効になるまで待つ。
 *
 * @param registration `navigator.serviceWorker.register` の結果
 * @returns 有効になったら解決する Promise。インストールに失敗したときは reject する
 * @remarks 中継のページは Service Worker のスコープの外にあるので、`navigator.serviceWorker.ready` は使えない
 * @example
 * await waitForActivation(await navigator.serviceWorker.register("/__uk/sw.js"));
 */
export function waitForActivation(registration: Registration): Promise<void> {
  if (registration.active !== null) return Promise.resolve();
  const worker = registration.installing ?? registration.waiting;
  if (worker === null) return Promise.reject(new Error("Service Worker が無い"));
  return new Promise((resolve, reject) => {
    const check = () => {
      if (worker.state === "activated") resolve();
      if (worker.state === "redundant") reject(new Error("Service Worker を有効にできない"));
    };
    worker.addEventListener("statechange", check);
    check();
  });
}
