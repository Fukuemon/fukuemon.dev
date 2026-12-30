import type { NodeRuntime } from "@fukuemon/node-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { nodeDefaultProject } from "../../../domain/project/defaults";
import {
  RuntimeContext,
  SelectionContext,
  useDatabase,
  useRuntime,
  useSelection,
  useSqlEditorHistory,
  useSqlQuery,
} from "./useRuntimeContext";
import { initialSelection } from "./selection.logic";
import { createStore } from "../../../shared/store/store";
import type { RuntimeResult, Startup } from "../session/session-state.logic";
import {
  fakeShellTerminal,
  fakeRuntime,
  fakeRuntimeFiles,
  fakeWorkerSqlDatabase,
} from "../session/fake-session.adapter";

// React の use は、status が fulfilled の Promise を、待たずに読む
const settled = (result: RuntimeResult) =>
  Object.assign(Promise.resolve(result), { status: "fulfilled", value: result });

function RuntimeProbe() {
  const { runtime, reason } = useRuntime();
  return <p>{runtime ? "running" : reason}</p>;
}

function SelectionProbe() {
  return <p>{useSelection().selection.activeFile}</p>;
}

const renderRuntime = (result: RuntimeResult) =>
  renderToStaticMarkup(
    <RuntimeContext
      value={{
        project: nodeDefaultProject,
        runtime: settled(result),
        sqlQuery: createStore(""),
        setSqlQuery: () => undefined,
        sqlEditorStates: new Map(),
        sqlResets: createStore(0),
        startup: createStore<Startup>({ kind: "started" }),
        installWarning: { shown: createStore(false), read: () => undefined },
      }}
    >
      <RuntimeProbe />
    </RuntimeContext>,
  );

describe("useRuntime", () => {
  it("起動した実行環境を返す", () => {
    expect(
      renderRuntime({
        kind: "running",
        runtime: fakeRuntime(),
        log: createStore([]),
        terminal: fakeShellTerminal(),
      }),
    ).toBe("<p>running</p>");
  });

  it("editorFiles があればそれを返し、省略時は runtime.files を返す", () => {
    const runtimeFiles = fakeRuntimeFiles();
    const customEditorFiles = fakeRuntimeFiles();
    const runtime = fakeRuntime({ files: runtimeFiles });
    function FilesProbe({ expected }: { expected: NodeRuntime["files"] }) {
      const { editorFiles } = useRuntime();
      return <p>{String(editorFiles === expected)}</p>;
    }
    const render = (result: RuntimeResult, expected: NodeRuntime["files"]) =>
      renderToStaticMarkup(
        <RuntimeContext
          value={{
            project: nodeDefaultProject,
            runtime: settled(result),
            sqlQuery: createStore(""),
            setSqlQuery: () => undefined,
            sqlEditorStates: new Map(),
            sqlResets: createStore(0),
            startup: createStore<Startup>({ kind: "started" }),
            installWarning: { shown: createStore(false), read: () => undefined },
          }}
        >
          <FilesProbe expected={expected} />
        </RuntimeContext>,
      );

    expect(
      render(
        {
          kind: "running",
          runtime,
          editorFiles: customEditorFiles,
          log: createStore([]),
          terminal: fakeShellTerminal(),
        },
        customEditorFiles,
      ),
    ).toBe("<p>true</p>");
    expect(
      render(
        { kind: "running", runtime, log: createStore([]), terminal: fakeShellTerminal() },
        runtimeFiles,
      ),
    ).toBe("<p>true</p>");
  });

  it("起動できなかったときは、理由を返す", () => {
    expect(renderRuntime({ kind: "unavailable", reason: "timeout" })).toBe("<p>timeout</p>");
  });

  it("単独のページで idle の結果を受けたときは、例外を投げる", () => {
    expect(() => renderRuntime({ kind: "idle" })).toThrow(
      "起動していない実行環境を useRuntime で読んだ",
    );
  });

  it("embedded が真のときは起動の Promise を待たず、workspace から状態を読む", () => {
    const files = fakeRuntimeFiles();
    const editorFiles = fakeRuntimeFiles();
    const log = createStore([]);
    const terminal = fakeShellTerminal();
    const start = async (): Promise<RuntimeResult> => ({ kind: "idle" });
    function EmbeddedProbe() {
      const state = useRuntime();
      return (
        <p>
          {String(state.embedded)}:{String(state.files === files)}:
          {String(state.editorFiles === editorFiles)}:
          {String(state.log === log && state.terminal === terminal)}:{String(state.start === start)}
          :{state.reason ?? "ok"}
        </p>
      );
    }
    const html = renderToStaticMarkup(
      <RuntimeContext
        value={{
          project: nodeDefaultProject,
          embedded: true,
          runtime: new Promise<RuntimeResult>(() => undefined),
          workspace: createStore({ files, editorFiles, log, terminal, reason: "not-isolated" }),
          start,
          sqlQuery: createStore(""),
          setSqlQuery: () => undefined,
          sqlEditorStates: new Map(),
          sqlResets: createStore(0),
          startup: createStore<Startup>({ kind: "idle" }),
          installWarning: { shown: createStore(false), read: () => undefined },
        }}
      >
        <EmbeddedProbe />
      </RuntimeContext>,
    );
    expect(html).toBe("<p>true:true:true:true:true:not-isolated</p>");
  });

  it("provider の外では、誤りにする", () => {
    expect(() => renderToStaticMarkup(<RuntimeProbe />)).toThrow("RuntimeContext");
  });
});

describe("useDatabase", () => {
  const database = fakeWorkerSqlDatabase();
  function DatabaseProbe() {
    const value = useDatabase();
    return <p>{value === undefined ? "none" : String(value === database)}</p>;
  }

  it.each([
    ["DB を使うプロジェクトでは、ページの PGlite", database, "<p>true</p>"],
    ["DB を使わないプロジェクトでは、undefined", undefined, "<p>none</p>"],
  ])("%sを返す", (_, given, expected) => {
    const html = renderToStaticMarkup(
      <RuntimeContext
        value={{
          project: nodeDefaultProject,
          runtime: settled({ kind: "unavailable", reason: "timeout" }),
          sqlQuery: createStore(""),
          setSqlQuery: () => undefined,
          sqlEditorStates: new Map(),
          sqlResets: createStore(0),
          startup: createStore<Startup>({ kind: "started" }),
          installWarning: { shown: createStore(false), read: () => undefined },
          ...(given && { database: given }),
        }}
      >
        <DatabaseProbe />
      </RuntimeContext>,
    );
    expect(html).toBe(expected);
  });

  it("provider の外では、誤りにする", () => {
    expect(() => renderToStaticMarkup(<DatabaseProbe />)).toThrow("RuntimeContext");
  });
});

describe("useSqlQuery", () => {
  const setSqlQuery = () => undefined;
  function QueryProbe() {
    const [query, set] = useSqlQuery();
    return (
      <p>
        {query} {set === setSqlQuery ? "same" : "other"}
      </p>
    );
  }

  it("provider の SQL の store の値と、setSqlQuery を返す", () => {
    const result: RuntimeResult = { kind: "unavailable", reason: "timeout" };
    const html = renderToStaticMarkup(
      <RuntimeContext
        value={{
          project: nodeDefaultProject,
          runtime: settled(result),
          sqlQuery: createStore("select 1;"),
          setSqlQuery,
          sqlEditorStates: new Map(),
          sqlResets: createStore(0),
          startup: createStore<Startup>({ kind: "started" }),
          installWarning: { shown: createStore(false), read: () => undefined },
        }}
      >
        <QueryProbe />
      </RuntimeContext>,
    );
    expect(html).toBe("<p>select 1; same</p>");
  });

  it("provider の外では、誤りにする", () => {
    expect(() => renderToStaticMarkup(<QueryProbe />)).toThrow("RuntimeContext");
  });
});

describe("useSqlEditorHistory", () => {
  it("provider の SQL の入力欄の履歴の入れ物と、戻した回数を返す", () => {
    const states = new Map();
    let got: ReturnType<typeof useSqlEditorHistory> | undefined;
    function StatesProbe() {
      got = useSqlEditorHistory();
      return null;
    }
    renderToStaticMarkup(
      <RuntimeContext
        value={{
          project: nodeDefaultProject,
          runtime: settled({ kind: "unavailable", reason: "timeout" }),
          sqlQuery: createStore(""),
          setSqlQuery: () => undefined,
          sqlEditorStates: states,
          sqlResets: createStore(2),
          startup: createStore<Startup>({ kind: "started" }),
          installWarning: { shown: createStore(false), read: () => undefined },
        }}
      >
        <StatesProbe />
      </RuntimeContext>,
    );
    expect(got).toStrictEqual({ editorStates: states, resets: 2, onSqlRun: undefined });
    expect(got?.editorStates).toBe(states);
  });

  it("provider の外では、誤りにする", () => {
    function OutsideProbe() {
      useSqlEditorHistory();
      return null;
    }
    expect(() => renderToStaticMarkup(<OutsideProbe />)).toThrow("RuntimeContext");
  });
});

describe("useSelection", () => {
  it("選択の状態を返す", () => {
    const html = renderToStaticMarkup(
      <SelectionContext
        value={{ selection: initialSelection("index.js"), dispatch: () => undefined }}
      >
        <SelectionProbe />
      </SelectionContext>,
    );
    expect(html).toBe("<p>index.js</p>");
  });

  it("provider の外では、誤りにする", () => {
    expect(() => renderToStaticMarkup(<SelectionProbe />)).toThrow("SelectionContext");
  });
});
