import { indexedDbName } from "@fukuemon/sql-runtime/worker";
import type { Store } from "@fukuemon/sql-runtime";

import { createStore } from "../../shared/store/store";

/**
 * 保存する DB を書き換えたかを、ページをまたいで localStorage に残す印。
 * written と clean の 2 つのキーを持ち、両方あるときは written を優先する。
 * どちらも無いのに DB があるときは書き換えた扱いにする。localStorage を読み書きできないときも同じである。
 */
export type DatabaseWrittenMark = {
  /** 前に開いたときに DB を書き換えた扱いか。分かるまでは true である。 */
  prior: Store<boolean>;
  /** DB に要求を送る前に呼ぶ。判定の前にページが終わっても書き換えた扱いになるように、clean を消す。 */
  beforeRequest: () => void;
  written: () => void;
  /** 送った要求を全て判定して、書き換えが無かったときに呼ぶ。 */
  unchanged: () => void;
  /** DB を消せたときに呼ぶ。 */
  reset: () => void;
  /** 印を読み直して prior を決め直す。ほかのタブが後から付けた印を受け取る。prior が決まると解決する。 */
  reread: () => Promise<void>;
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
  // constraint: 読んでから書くまでの間に、ほかのタブが written を書くことがある。キーを分けて、clean の書き込みと削除が written を失わせないようにする
  const writtenKey = `fukuemon-playground:database-written:${storageName}`;
  const cleanKey = `fukuemon-playground:database-clean:${storageName}`;
  const prior = createStore(true);
  const has = (key: string) => storage().getItem(key) !== null;
  const attempt = (operate: () => void) => {
    try {
      operate();
    } catch (error) {
      console.error("DB を書き換えた印を読み書きできない", error);
      prior.set(true);
    }
  };
  const written = () => attempt(() => storage().setItem(writtenKey, "written"));

  const read = async () => {
    try {
      if (has(writtenKey) || has(cleanKey)) {
        prior.set(has(writtenKey));
        return;
      }
    } catch (error) {
      console.error("DB を書き換えた印を読み書きできない", error);
      prior.set(true);
      return;
    }
    await Promise.resolve()
      .then(databases)
      .then((found) => {
        prior.set(found.some(({ name }) => name === indexedDbName(storageName)));
      })
      .catch((error: unknown) => {
        console.error("保存した DB の有無を調べられない", error);
        prior.set(true);
      });
  };
  void read();

  return {
    prior,
    reread: read,
    beforeRequest: () =>
      attempt(() => {
        try {
          storage().removeItem(cleanKey);
        } catch (error) {
          written();
          throw error;
        }
      }),
    written,
    unchanged: () =>
      attempt(() => {
        if (has(writtenKey)) prior.set(true);
        else if (!prior.getSnapshot()) storage().setItem(cleanKey, "clean");
      }),
    reset: () => {
      prior.set(false);
      attempt(() => {
        storage().removeItem(cleanKey);
        storage().removeItem(writtenKey);
      });
    },
  };
}
