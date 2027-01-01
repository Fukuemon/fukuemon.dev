import type { DatabaseStatus, Store } from "@fukuemon/sql-runtime";

import { isHeldElsewhere } from "./database-access.logic";

/** 「このタブで使う」の進み具合。count は切り替えに成功した回数で、テーブルの一覧と ER 図の読み直しと、フォーカスの移動のきっかけにする。 */
export type TakeoverState = { phase: "idle" | "taking" | "unanswered"; count: number };

/** 「このタブで使う」の状態と実行。 */
export type Takeover = {
  state: Store<TakeoverState>;
  /** 別のタブから DB を引き継ぐ。切り替えている間に呼ぶと、同じ結果を返す。 */
  take: () => Promise<boolean>;
};

/** 引き継ぎに使う DB の操作。 */
type TakeoverSource = { status: Store<DatabaseStatus>; takeOver: () => Promise<boolean> };

const takeovers = new WeakMap<TakeoverSource, Takeover>();

function createTakeover(source: TakeoverSource): Takeover {
  let value: TakeoverState = { phase: "idle", count: 0 };
  let running: Promise<boolean> | undefined;
  const listeners = new Set<() => void>();
  const set = (next: TakeoverState) => {
    value = next;
    for (const listener of listeners) listener();
  };
  // constraint: ほかの操作でロックを取れた後に、応答が無かった文を残さない
  source.status.subscribe(() => {
    if (value.phase === "unanswered" && !isHeldElsewhere(source.status.getSnapshot())) {
      set({ ...value, phase: "idle" });
    }
  });
  return {
    state: {
      subscribe: (onChange) => {
        listeners.add(onChange);
        return () => listeners.delete(onChange);
      },
      getSnapshot: () => value,
    },
    take: () => {
      if (running) return running;
      set({ ...value, phase: "taking" });
      running = source
        .takeOver()
        .catch((error: unknown) => {
          console.error("DB を切り替えられない", error);
          return false;
        })
        .then((taken) => {
          running = undefined;
          set(
            taken ? { phase: "idle", count: value.count + 1 } : { ...value, phase: "unanswered" },
          );
          return taken;
        });
      return running;
    },
  };
}

/** source ごとに 1 つの Takeover を返す。画面のどの「このタブで使う」も、同じ状態を読む。 */
export function takeoverOf(source: TakeoverSource): Takeover {
  const found = takeovers.get(source);
  if (found) return found;
  const created = createTakeover(source);
  takeovers.set(source, created);
  return created;
}
