import type { NodeRuntime } from "@fukuemon/node-runtime";
import { LiveRegion } from "@fukuemon/ui";
import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { errorCountLabel } from "../session/messages.logic";
import type { NodeSession } from "../session/session.adapter";
import { useRuntime } from "../state/useRuntimeContext";

/** 畳んでいる間に届いたエラーの件数。種類ごとに持ち、last は最後に届いた種類である。 */
type BottomErrors = {
  console: number;
  command: number;
  last: "console" | "command";
  /** 件数が増えるたびに増える。同じ文を続けて読み上げるための番号である。 */
  sequence: number;
  /** true の間は、件数を読み上げない。起動の失敗の題を読んだ回である。 */
  silent?: boolean;
};

const NO_ERRORS: BottomErrors = { console: 0, command: 0, last: "console", sequence: 0 };

const cleared = (errors: BottomErrors): BottomErrors => ({ ...errors, console: 0, command: 0 });

/** 下の面の開閉と、畳んでいる間のエラーの件数、開閉の操作。 */
export type BottomCollapse = {
  collapsed: boolean;
  errorCount: number;
  lastError: BottomErrors["last"];
  toggle: () => void;
  expand: () => void;
};

/** error の累計の store ごとの、読んだ累計。 */
type ReadTotals = WeakMap<NodeRuntime["consoleErrors"], number>;

/** store の累計を読み、前に読んだ累計からの増分を返す。読んだ累計は書き換える。 */
function takeNewErrors(store: NodeRuntime["consoleErrors"], read: ReadTotals) {
  const total = store.getSnapshot();
  const count = total - (read.get(store) ?? 0);
  read.set(store, total);
  return count;
}

/** store を購読して増分を onErrors に知らせ、購読をやめる関数を返す。 */
function watchConsoleErrors(
  store: NodeRuntime["consoleErrors"],
  read: ReadTotals,
  onErrors: (count: number) => void,
) {
  const report = () => {
    const count = takeNewErrors(store, read);
    if (count > 0) onErrors(count);
  };
  // constraint: 起動し直した store は、購読の前に受け付けた分を持つことがあるので、購読してすぐ 1 回読む
  const stop = store.subscribe(report);
  report();
  return stop;
}

/** error の累計を見張り、読んだ累計からの増分を知らせる。何も描かない。 */
function ConsoleErrorWatch({
  read,
  onErrors,
}: {
  read: ReadTotals;
  onErrors: (count: number) => void;
}) {
  const store = useRuntime({ keepsInput: true }).runtime?.consoleErrors;
  useLayoutEffect(() => {
    if (!store) return;
    return watchConsoleErrors(store, read, onErrors);
  }, [store, read, onErrors]);
  return null;
}

/**
 * 下の面の開閉と、畳んでいる間のエラーの件数を持つ。開閉はページを開いている間だけ覚える。
 * 件数は、面を開いたときと、session の errorClears が増えたときに消す。session の replacing の間のエラーは数えない。
 * watcher は、コンソールの記録を読み、件数を読み上げる要素である。呼ぶ側が、RuntimeContext の中で、配置が替わっても残る場所に置く。
 *
 * @param session - 起動のコマンドの失敗と、件数を消す操作を知らせるセッション
 * @param collapsible - 今の配置が、面を畳めるか。false の間は件数を数えず、出ている件数は残す
 * @returns 開閉の状態と操作の collapse と、置く要素の watcher
 */
export function useBottomCollapse(session: NodeSession, collapsible: boolean) {
  const [collapsed, setCollapsed] = useState(false);
  const [errors, setErrors] = useState(NO_ERRORS);
  const counting = useRef(false);
  // constraint: 見張りを Suspense で付け直しても同じ error を数え直さないよう、見張りの外で持つ
  const [readTotals] = useState<ReadTotals>(() => new WeakMap());
  useLayoutEffect(() => {
    counting.current = collapsed && collapsible;
  }, [collapsed, collapsible]);

  const add = useCallback(
    (kind: BottomErrors["last"], count: number, silent = false) => {
      if (!counting.current || session.replacing.getSnapshot()) return;
      setErrors((current) => ({
        ...current,
        [kind]: current[kind] + count,
        last: kind,
        sequence: current.sequence + 1,
        silent,
      }));
    },
    [session],
  );
  const addConsole = useCallback((count: number) => add("console", count), [add]);
  useEffect(() => {
    let read = session.startFailures.getSnapshot();
    return session.startFailures.subscribe(() => {
      const next = session.startFailures.getSnapshot();
      const failure = session.serverFailure.getSnapshot();
      // constraint: 起動の失敗の題を読む回の件数は読まない。同じ失敗が 2 回聞こえる
      const announced = failure?.kind === "exited" && failure.startFailures === next;
      if (next > read) add("command", next - read, announced);
      read = next;
    });
  }, [session, add]);
  useEffect(() => session.errorClears.subscribe(() => setErrors(cleared)), [session]);

  const expand = useCallback(() => {
    // constraint: 開いた直後に届くエラーを数えないよう、描画を待たずに止める
    counting.current = false;
    setCollapsed(false);
    setErrors(cleared);
  }, []);
  const errorCount = errors.console + errors.command;

  const watcher = (
    <>
      <Suspense fallback={null}>
        <ConsoleErrorWatch read={readTotals} onErrors={addConsole} />
      </Suspense>
      <LiveRegion
        announcement={
          errorCount === 0 || errors.silent
            ? undefined
            : { id: errors.sequence, text: errorCountLabel(errorCount), urgency: "status" }
        }
      />
    </>
  );
  const collapse: BottomCollapse = {
    collapsed,
    errorCount,
    lastError: errors.last,
    toggle: () => (collapsed ? expand() : setCollapsed(true)),
    expand,
  };
  return { collapse, watcher };
}
