import { PageLoading, ToastProvider } from "@fukuemon/ui";
import { Suspense, use } from "react";

import { NodeLayout } from "../features/ide/layout/NodeLayout.container";
import { SqlOnlyView } from "../features/sql-client/SqlOnlyView.container";
import { useLayoutMode } from "../shared/layout/useLayoutMode";
import { NoticeSurfaces } from "../shared/notices/NoticeSurfaces";
import { noticeReturnFocusRef } from "../shared/notices/return-focus";
import { CodeMain } from "./CodeMain";
import { LoadError } from "./LoadError";
import { type ScreenLoad, createScreenOpener } from "./open";
import { bandTitle, srTitle, title } from "./Titles";

const openStandaloneScreen = createScreenOpener();
const openEmbeddedScreen = createScreenOpener({ embedded: true });

// constraint: 2 つの待ちは続けて起きるので、文を替えない。替えると、スクリーンリーダーが 2 回読み上げる（packages/ui/design/components.md の PageLoading）
/** プロジェクトの読み込みと起動の、画面を覆う待ちの文。 */
const BOOT_LABEL = "実行環境を起動しています";

function Screen({ load, embedded }: { load: ScreenLoad; embedded: boolean }) {
  const mode = useLayoutMode();
  switch (load.kind) {
    case "failed":
      return (
        <CodeMain column embedded={embedded}>
          <LoadError embedded={embedded} reason={load.reason} />
        </CodeMain>
      );
    case "sql":
      return (
        <CodeMain column={mode !== "wide"} embedded={embedded}>
          <SqlOnlyView
            embedded={embedded}
            session={load.session}
            title={!embedded && (mode === "wide" ? title : srTitle)}
            projectName={load.projectName}
            sample={load.sample}
            nodeDatabase={load.nodeDatabase}
          />
        </CodeMain>
      );
    case "node":
      return (
        <CodeMain column={false} embedded={embedded}>
          <NodeLayout
            embedded={embedded}
            panes={load.panes}
            selection={load.selection}
            session={load.session}
            title={!embedded && (mode === "wide" ? bandTitle : srTitle)}
          />
        </CodeMain>
      );
  }
}

function CodeTool({ search, embedded }: { search: string; embedded: boolean }) {
  const openScreen = embedded ? openEmbeddedScreen : openStandaloneScreen;
  return <Screen embedded={embedded} load={use(openScreen(search))} />;
}

/**
 * コードの実行環境のページ。search params の `runtimes` で、出すペインと起動する実行環境を選ぶ（apps/playground/adr/code-screen-and-runtimes.md）。
 * 埋め込みのときは、ページのヘッダの代わりにツールバーを出す。高さの低い画面では、題を出さない。
 */
export function CodePage({ search, embedded }: { search: string; embedded: boolean }) {
  return (
    <ToastProvider fallbackFocusRef={noticeReturnFocusRef}>
      <Suspense
        fallback={
          <CodeMain column={false} embedded={embedded}>
            <PageLoading label={BOOT_LABEL} />
          </CodeMain>
        }
      >
        <CodeTool embedded={embedded} search={search} />
      </Suspense>
      <NoticeSurfaces />
    </ToastProvider>
  );
}
