import { Notice } from "@fukuemon/ui";
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { useLayoutMode } from "../../layout/useLayoutMode";
import { SqlConsole } from "../../sql-console/SqlConsole";
import { SQL_ONLY_TRANSACTION_HINT, SQL_STOPPED_HINT } from "../messages";
import { progressLabel } from "./progress";
import { SqlResetControl } from "./SqlResetControl";
import type { SqlSession } from "./session";

/**
 * `runtimes` で `sql` だけを選んだときの、SQL のパネルだけの画面。PGlite は、開いたときに読み込み始め、読み込む間も実行のボタンを押せる。
 * 開いた直後は、SQL の入力欄にフォーカスを置く。
 */
export function SqlOnlyView({
  session,
  embedded,
  title,
  nodeDatabase,
}: {
  session: SqlSession;
  embedded: boolean;
  title?: ReactNode;
  /**
   * DB を使う node のプロジェクトの DB を開くときに true にする。DB は IndexedDB に残るので、止まったときは開き直し、
   * 開いたままのトランザクションの案内を出す。
   */
  nodeDatabase: boolean;
}) {
  const runRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const mode = useLayoutMode();
  const query = useSyncExternalStore(session.query.subscribe, session.query.getSnapshot);
  const resets = useSyncExternalStore(session.resets.subscribe, session.resets.getSnapshot);
  const running = useSyncExternalStore(session.running.subscribe, session.running.getSnapshot);
  const phase = useSyncExternalStore(session.phase.subscribe, session.phase.getSnapshot);
  const saveFailed = useSyncExternalStore(
    session.saveFailed.subscribe,
    session.saveFailed.getSnapshot,
  );
  const [resetFailed, setResetFailed] = useState(false);

  useEffect(() => {
    void session.load();
  }, [session]);

  // constraint: CodeMirror は描いた後に contenteditable を作るので、描画の後のフレームで探す
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      rootRef.current?.querySelector<HTMLElement>(".cm-content")?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div
      className={
        mode === "wide" ? "mx-auto flex w-full max-w-page min-w-0 flex-col gap-4" : "contents"
      }
      ref={rootRef}
    >
      {title}
      {session.canSave && saveFailed && (
        <Notice isAlert title="SQL を保存できませんでした" tone="warning">
          ブラウザの保存の容量が足りないか、保存できない状態です。次に SQL
          を変えたときに、もう一度保存します。
        </Notice>
      )}
      {!session.canSave && (
        <Notice title="SQL を保存できません" tone="warning">
          このブラウザでは IndexedDB を使えないので、ページを閉じると変えた SQL が消えます。
        </Notice>
      )}
      {resetFailed && (
        <Notice isAlert title="初期の状態に戻せませんでした" tone="danger">
          DB か保存した SQL を消せませんでした。もう一度「初期の状態に戻す」を押してください。
        </Notice>
      )}
      <SqlConsole
        embedded={embedded}
        actions={
          <SqlResetControl
            disabled={running}
            onReset={() => runRef.current?.focus()}
            onResult={setResetFailed}
            session={session}
          />
        }
        onChange={session.setQuery}
        onRun={session.execute}
        progress={progressLabel(phase, running)}
        resets={resets}
        running={running}
        runButtonRef={runRef}
        fileName={session.fileName}
        status={session.status}
        stoppedHint={
          nodeDatabase ? SQL_STOPPED_HINT : "次に実行すると、DB を初期の状態から作り直します。"
        }
        {...(nodeDatabase && { transactionHint: SQL_ONLY_TRANSACTION_HINT })}
        value={query}
      />
    </div>
  );
}
