/** 知らせの配置のブラウザのテストで使う、偽物のセッションで画面を描く道具。 */
import "../playground.css";

import { type ToastApi, ToastProvider, useToast } from "@fukuemon/ui";
import { act, render } from "@testing-library/react";
import { useLayoutEffect } from "react";

import { nodeDefaultProject } from "../domain/project/defaults";
import {
  fakeNodeSession,
  fakeRuntime,
  fakeShellTerminal,
} from "../features/ide/session/fake-session.adapter";
import { NodeLayout } from "../features/ide/layout/NodeLayout.container";
import type { FetchFailure } from "../features/ide/session/launch/fetch-failure.logic";
import type { NodeSession } from "../features/ide/session/session.adapter";
import type {
  ReloadNotice,
  Startup,
  WorkspaceState,
} from "../features/ide/session/session-state.logic";
import { fakeSqlSession } from "../features/sql-client/fake-session.adapter";
import type { SqlSession } from "../features/sql-client/session.adapter";
import { SqlOnlyView } from "../features/sql-client/SqlOnlyView.container";
import { parseRuntimes } from "../domain/runtime/runtimes";
import { currentLayoutMode } from "../shared/layout/useLayoutMode";
import { NoticeSurfaces } from "../shared/notices/NoticeSurfaces";
import { noticeReturnFocusRef } from "../shared/notices/return-focus";
import type { ShownResult } from "../shared/sql/useSqlRun";
import { createStore } from "../shared/store/store";
import { CodeMain } from "./CodeMain";
import { srTitle } from "./Titles";

/** ターミナルに出しておく出力。端末が埋まり、入力の行が下端に来る量にする。 */
const TERMINAL_OUTPUT = `${Array.from({ length: 60 }, (_, line) => `added package ${line}`).join("\r\n")}\r\n$ `;

const INT4_OID = 23;

/**
 * 端末が出力で埋まり、起動済みの偽物の NodeSession を作る。overrides に runtime があり workspace が無いときは、workspace は runtime の結果が running か unavailable になると追従する。
 *
 * @param overrides - 差し替えるメンバー
 * @returns 偽物のセッション
 */
export const nodeSession = (overrides: Partial<NodeSession> = {}): NodeSession => {
  const runtime = fakeRuntime();
  const log = createStore([]);
  const terminal = fakeShellTerminal({
    output: { read: () => TERMINAL_OUTPUT, subscribe: () => () => {} },
  });
  const workspace = createStore<WorkspaceState>({
    runtime,
    files: runtime.files,
    editorFiles: runtime.files,
    log,
    terminal,
  });
  if (overrides.runtime && !overrides.workspace) {
    const sync = () => {
      void overrides.runtime?.getSnapshot().then((result) => {
        if (result.kind === "running") {
          workspace.set({
            runtime: result.runtime,
            files: result.runtime.files,
            editorFiles: result.editorFiles ?? result.runtime.files,
            log: result.log,
            terminal: result.terminal,
          });
        } else if (result.kind === "unavailable") {
          workspace.set({ log, terminal, reason: result.reason });
        }
      });
    };
    sync();
    overrides.runtime.subscribe(sync);
  }
  return fakeNodeSession({
    project: nodeDefaultProject,
    runtime: createStore(Promise.resolve({ kind: "running" as const, runtime, log, terminal })),
    workspace,
    startup: createStore<Startup>({ kind: "started" }),
    terminalFetchFailureKind: createStore<FetchFailure | undefined>("source"),
    ...overrides,
  });
};

/** 同時に出せる知らせを全部出す Node のセッション。 */
export const noisyNodeSession = (overrides: Partial<NodeSession> = {}) =>
  nodeSession({
    hasSaved: createStore(true),
    reloadNotice: createStore<ReloadNotice | undefined>("restored"),
    versionChanged: createStore(true),
    restartWarning: createStore("read-failed" as const),
    commandFailed: createStore(true),
    startup: createStore<Startup>({ kind: "install-failed" }),
    ...overrides,
  });

function ToastBridge({ onToast }: { onToast: (api: ToastApi) => void }) {
  const api = useToast();
  useLayoutEffect(() => {
    onToast(api);
  }, [api, onToast]);
  return null;
}

/**
 * ToastProvider の中に、Node の画面の配置と NoticeSurfaces を並べて描く。
 *
 * @param options - セッション、埋め込みの枠か、狭い画面の題を使うか、SQL のペインを足すか、ToastApi を受け取る関数
 * @returns 描き終わると解決する Promise
 */
export const renderNode = async ({
  session,
  embedded = false,
  sql = false,
  onToast,
  projectId,
  runtimes = "?runtimes=node",
}: {
  session: NodeSession;
  embedded?: boolean;
  /** URL の `runtimes` の指定。 */
  runtimes?: string;
  /** DB を使うプロジェクトの SQL のペインを足す。 */
  sql?: boolean;
  onToast?: ((api: ToastApi) => void) | undefined;
  /** 記事の枠の教材の ID。あるときだけ記事と接続する。 */
  projectId?: string;
}) =>
  // constraint: ペインは実行環境の Promise を待って中断するので、await しない act では passive effect が流れない
  act(async () =>
    render(
      <ToastProvider fallbackFocusRef={noticeReturnFocusRef}>
        {onToast !== undefined && <ToastBridge onToast={onToast} />}
        <CodeMain column={false} embedded={embedded}>
          <NodeLayout
            embedded={embedded}
            panes={{ node: true, sql }}
            projectId={projectId}
            selection={parseRuntimes(runtimes)}
            session={session}
            title={!embedded && srTitle}
          />
        </CodeMain>
        <NoticeSurfaces />
      </ToastProvider>,
    ),
  );

/** 切り詰めた結果と、止まった DB と、開いたままのトランザクションを出す SQL のセッション。 */
export const noisySqlSession = (overrides: Partial<SqlSession> = {}) =>
  fakeSqlSession({
    saveFailed: createStore(true),
    databaseChanged: createStore(true),
    shown: createStore<ShownResult | undefined>({
      id: 1,
      response: {
        ms: 3,
        inTransaction: true,
        results: [
          {
            fields: ["id"],
            fieldTypes: [INT4_OID],
            rows: [["a"], ["b"]],
            affectedRows: 0,
            truncated: true,
            totalRows: 5000,
          },
        ],
      },
    }),
    inTransaction: createStore(true),
    status: createStore({ kind: "stopped", reason: "Web Worker が異常終了しました" } as const),
    ...overrides,
  });

/**
 * ToastProvider の中に、SQL だけの画面と NoticeSurfaces を並べて描く。
 *
 * @param options - セッションと、埋め込みの枠か
 * @returns 描き終わると解決する Promise
 */
export const renderSql = async ({
  session,
  embedded,
  projectId,
}: {
  session: SqlSession;
  embedded: boolean;
  /** 記事の枠の教材の ID。あるときだけ記事と接続する。 */
  projectId?: string;
}) =>
  // constraint: ペインは実行環境の Promise を待って中断するので、await しない act では passive effect が流れない
  act(async () =>
    render(
      <ToastProvider fallbackFocusRef={noticeReturnFocusRef}>
        <CodeMain
          column={currentLayoutMode() === "short" && window.matchMedia("(width >= 48rem)").matches}
          embedded={embedded}
        >
          <SqlOnlyView
            embedded={embedded}
            nodeDatabase
            projectName="postgresql"
            projectId={projectId}
            session={session}
          />
        </CodeMain>
        <NoticeSurfaces />
      </ToastProvider>,
    ),
  );
