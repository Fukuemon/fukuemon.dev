import type { Store } from "@fukuemon/sql-runtime";

/** 値を書き換えられる Store。createStore が作るものは、同じ値の set を購読者に知らせない。 */
export type WritableStore<T> = Store<T> & { set: (value: T) => void };

/** 値を 1 つ持つ Store を作る。`Object.is` で同じ値の set は、購読者に知らせない。 */
export function createStore<T>(initial: T): WritableStore<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    subscribe: (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    getSnapshot: () => value,
    set: (next) => {
      if (Object.is(next, value)) return;
      value = next;
      for (const listener of listeners) listener();
    },
  };
}
