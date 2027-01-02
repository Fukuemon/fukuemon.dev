import type { CapturedStateSpec } from "@fukuemon/e2e/screens/captured-elements";

/** 撮影が目印の JSON を書く場所。リポジトリのルートからのパス。 */
export const CAPTURED_ELEMENTS_DIR = "apps/playground/e2e/screens/captured-elements";

/** 撮る画面の一覧と照らす画面仕様書の置き場。リポジトリのルートからのパス。 */
export const PLAYGROUND_SPECS_DIR = "docs/screens/playground";

/** 撮れない構成要素の一覧を書いたファイル。リポジトリのルートからのパス。 */
export const UNRENDERED_LIST_PATH = "apps/playground/e2e/screens/unrendered-elements.ts";

/** 構成要素の表を持つ画面と、撮る状態。撮影のコードの撮る状態は、この一覧と一致させる。 */
export type PlaygroundScreen = Readonly<{
  screenId: string;
  markdown: string;
  /** ダイアログの画面で、読む範囲の起点の構成要素。 */
  root?: string;
  source: Readonly<{ route: string }> | Readonly<{ components: readonly string[] }>;
  /** 撮らない画面は空にする。 */
  states: readonly CapturedStateSpec[];
}>;

const BOTH = ["desktop", "mobile"] as const;

const both = (...stateIds: string[]): CapturedStateSpec[] =>
  stateIds.map((stateId) => ({ stateId, viewports: BOTH }));

const dialog = (
  name: string,
  component: string,
  states: readonly CapturedStateSpec[],
): PlaygroundScreen => ({
  screenId: `playground-code-${name}-dialog`,
  markdown: `docs/screens/playground/playground-code-${name}-dialog.md`,
  root: "ダイアログ本体",
  source: { components: [`apps/playground/src/${component}`] },
  states,
});

/** コードの画面とそのダイアログ、一覧、ライセンスの画面の撮る状態。画面仕様書の 1 ファイルが 1 件に当たる。 */
export const PLAYGROUND_SCREENS: readonly PlaygroundScreen[] = [
  {
    screenId: "playground-code",
    markdown: "docs/screens/playground/playground-code.md",
    source: { route: "apps/playground/src/app/CodePage.tsx" },
    states: [
      ...both(
        "booting",
        "ready",
        "terminal",
        "waiting-run",
        "install-failed",
        "boot-failed",
        "console",
        "network",
        "sql",
        "er",
        "sql-only",
        "sql-only-er",
        "embedded",
        "save-help",
        "sample-menu",
      ),
      { stateId: "terminal-text", viewports: ["mobile"] },
      ...both("reload-notice", "project-not-found", "database-in-use"),
      ...both("database-taken-over", "other-tab-saved"),
    ],
  },
  dialog("reset", "features/ide/controls/Toolbar.container.tsx", both("confirming", "resetting")),
  dialog("sample-switch", "shared/page-header/SampleMenu.tsx", both("confirming", "switching")),
  dialog("file-move", "features/ide/files/FilesPane.container.tsx", [
    { stateId: "selecting", viewports: ["desktop"] },
    { stateId: "error", viewports: ["desktop"] },
  ]),
  dialog("db-reset", "features/sql-client/SqlResetControl.container.tsx", []),
  dialog("disk-clear", "features/ide/controls/Toolbar.container.tsx", []),
  {
    screenId: "playground-licenses",
    markdown: "docs/screens/playground/playground-licenses.md",
    source: { route: "apps/playground/src/app/LicensesPage.tsx" },
    states: [],
  },
];
