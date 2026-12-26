import type { Store } from "./types";

/** 値の更新（`set`）が可能な `Store`。 */
export type WritableStore<T> = Store<T> & { set: (value: T) => void };

/**
 * 初期値を持つ `WritableStore` を作る。`Object.is` で同値と判定される更新では購読者へ通知しない。
 *
 * @param initial - ストアの初期値
 * @returns 購読・取得・更新ができるストア
 */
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
