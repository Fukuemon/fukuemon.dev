import type { Store } from "@fukuemon/sql-runtime";
import { useSyncExternalStore } from "react";

/** store の今の値を読み、値が変わると描き直す。サーバーでの描画でも、同じ今の値を使う。 */
export const useStore = <T>(store: Store<T>) =>
  useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
