import { indexedDbName } from "@fukuemon/sql-runtime/worker";
import type { Store } from "@fukuemon/sql-runtime";

import { createStore } from "../../shared/store/store";

/**
 * 保存する DB を書き換えたかを、ページをまたいで localStorage に残す印。
 * 値は written か clean で、どちらも無いのに DB があるときは書き換えた扱いにする。localStorage を読み書きできないときも同じである。
 */
export type DatabaseWrittenMark = {
  /** 前に開いたときに DB を書き換えた扱いか。分かるまでは true である。 */
  prior: Store<boolean>;
  /** DB に要求を送る前に呼ぶ。判定の前にページが終わっても書き換えた扱いになるように、clean を消す。 */
  beforeRequest: () => void;
  /** DB を初めて作ったときに呼ぶ。 */
  created: () => void;
  written: () => void;
  /** 送った要求を全て判定して、書き換えが無かったときに呼ぶ。 */
  unchanged: () => void;
  /** DB を消せたときに呼ぶ。 */
  reset: () => void;
};

/** createDatabaseWrittenMark が使うブラウザの機能。テストで差し替える。 */
export type DatabaseWrittenMarkDeps = {
  storage?: () => Pick<Storage, "getItem" | "setItem" | "removeItem">;
  databases?: () => Promise<readonly { name?: string }[]>;
};

/**
 * storageName の DB の印を読む。印が無いときは、IndexedDB に DB があるかを調べ、無ければ書き換えていない扱いにする。
 *
 * @param storageName - `createBrowserDatabase` に渡す保存の名前
 * @param deps - localStorage と IndexedDB の一覧の取得
 * @returns 開いた DB の印
 */
export function createDatabaseWrittenMark(
  storageName: string,
  {
    storage = () => globalThis.localStorage,
    databases = () => globalThis.indexedDB.databases(),
  }: DatabaseWrittenMarkDeps = {},
): DatabaseWrittenMark {
  const key = `fukuemon-playground:database-written:${storageName}`;
  const prior = createStore(true);
  let created = false;
  const read = () => storage().getItem(key);
  const attempt = (operate: () => void) => {
    try {
      operate();
    } catch (error) {
      console.error("DB を書き換えた印を読み書きできない", error);
      prior.set(true);
    }
  };
  const written = () => attempt(() => storage().setItem(key, "written"));

  attempt(() => {
    const value = read();
    if (value === "clean") prior.set(false);
    if (value !== null) return;
    void Promise.resolve()
      .then(databases)
      .then((found) => {
        // constraint: 一覧には、このページが作ったばかりの DB も入る
        if (created) return;
        prior.set(found.some(({ name }) => name === indexedDbName(storageName)));
      })
      .catch((error: unknown) => {
        console.error("保存した DB の有無を調べられない", error);
      });
  });

  return {
    prior,
    beforeRequest: () =>
      attempt(() => {
        if (read() !== "clean") return;
        try {
          storage().removeItem(key);
        } catch (error) {
          written();
          throw error;
        }
      }),
    created: () =>
      attempt(() => {
        created = true;
        if (read() !== "written") prior.set(false);
      }),
    written,
    unchanged: () =>
      attempt(() => {
        // constraint: ほかのタブが書いた written を上書きしないように、書く直前に読む
        if (read() === "written") prior.set(true);
        else if (!prior.getSnapshot()) storage().setItem(key, "clean");
      }),
    reset: () => {
      created = false;
      prior.set(false);
      attempt(() => storage().removeItem(key));
    },
  };
}
