import { LiveRegion } from "@fukuemon/ui";
import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { errorCountLabel } from "../session/messages.logic";
import type { NodeSession } from "../session/session.adapter";
import { createSeenRecords, watchNewErrors } from "./watch-new-errors.adapter";
import { useRuntime } from "../state/useRuntimeContext";

/** 畳んでいる間に届いたエラーの件数。種類ごとに持ち、last は最後に届いた種類である。 */
type BottomErrors = {
  console: number;
  command: number;
  last: "console" | "command";
  /** 件数が増えるたびに増える。同じ文を続けて読み上げるための番号である。 */
  sequence: number;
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

/** コンソールの記録を見張る。何も描かない。 */
function ConsoleErrorWatch({ onErrors }: { onErrors: (count: number) => void }) {
  const store = useRuntime({ keepsInput: true }).runtime?.consoleEntries;
  const [seen] = useState(createSeenRecords);
  useLayoutEffect(() => store && watchNewErrors(store, seen, onErrors), [store, seen, onErrors]);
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
  useLayoutEffect(() => {
    counting.current = collapsed && collapsible;
  }, [collapsed, collapsible]);

  const add = useCallback(
    (kind: BottomErrors["last"], count: number) => {
      if (!counting.current || session.replacing.getSnapshot()) return;
      setErrors((current) => ({
        ...current,
        [kind]: current[kind] + count,
        last: kind,
        sequence: current.sequence + 1,
      }));
    },
    [session],
  );
  const addConsole = useCallback((count: number) => add("console", count), [add]);
  useEffect(() => {
    let read = session.startFailures.getSnapshot();
    return session.startFailures.subscribe(() => {
      const next = session.startFailures.getSnapshot();
      if (next > read) add("command", next - read);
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
        <ConsoleErrorWatch onErrors={addConsole} />
      </Suspense>
      <LiveRegion
        announcement={
          errorCount === 0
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
