import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type Browser,
  type BrowserContext,
  type FrameLocator,
  type Locator,
  type Page,
  expect,
  test,
} from "@playwright/test";
import {
  captureScreenSnapshot,
  parseElementsFromScreenMarkdown,
  readScreenHarness,
} from "@fukuemon/e2e/screens";
import {
  readVisibleElements,
  stateKeys,
  writeCapturedState,
} from "@fukuemon/e2e/screens/captured-elements";
import { listUnkernelMaterials } from "../../../../scripts/unkernel-materials.mts";
import {
  addRow,
  openSqlTab as openDatabaseTab,
  serveTabsProject,
  tabsProjectPath,
  takeOverIn,
  waitForSqlResult,
} from "../tests/fixtures/database-tabs.ts";
import { CAPTURED_ELEMENTS_DIR, PLAYGROUND_SCREENS } from "./captured-states.ts";

/**
 * 画面仕様の PNG と座標を撮る。仕様書の状態ごとに、開き方と、その状態で出ない構成要素を並べる。
 * ビルドした apps/playground を配信して撮る。Node の実行環境は unkernel のイメージを配信元から読むので、配信先に繋がる環境で流す。
 */

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));

type ViewportName = "desktop" | "mobile";

const harness = readScreenHarness(`${ROOT}agent-harness.json`);

const SNAPSHOTS_DIR = process.env["SCREENS_SNAPSHOTS_DIR"]
  ? resolve(process.env["SCREENS_SNAPSHOTS_DIR"])
  : `${ROOT}${harness.screens.snapshots_dir}`;

const VIEWPORTS = (["desktop", "mobile"] as const).map((name) => ({
  name,
  ...harness.screens.viewports[name],
}));

type Target = {
  screenId: string;
  stateId: string;
  markdown: string;
  context?: Parameters<Browser["newContext"]>[0];
  /** 撮る幅。省くと desktop と mobile の両方を撮る。 */
  viewports?: readonly ViewportName[];
  /** 開いた後に、構成要素を探す範囲を替えるとき（埋め込みの iframe の中）だけ、その範囲を返す。 */
  open: (
    page: Page,
    viewport: ViewportName,
    context: BrowserContext,
  ) => Promise<FrameLocator | undefined | void>;
  /** その状態で出る構成要素の名前。構成要素の表のうち、ここに無い要素は出ないものとして、撮影のヘルパーに渡す。省くと全て出る。 */
  present?: Partial<Record<ViewportName, readonly string[]>>;
};

const CODE = "docs/screens/playground/playground-code.md";
const dialogMarkdown = (name: string) =>
  `docs/screens/playground/playground-code-${name}-dialog.md`;

const byId = (page: Page, id: string) => page.getByTestId(`playground-code-${id}`);

const MATERIALS = listUnkernelMaterials();

/** 埋め込みの名前から、記事の Node の教材の埋め込みの ID と原稿のディレクトリを引く。 */
const articleEmbed = (name: string) => {
  const embed = MATERIALS.find((material) => material.embed?.name === name)?.embed;
  if (embed === undefined) throw new Error(`記事の Node の教材が無い: ${name}`);
  return embed;
};

type ProjectJson = {
  version: string;
  open: string;
  initialSql?: string;
  files: Record<string, string>;
};

const isPlaygroundConfig = (value: unknown): value is { open: string; initialSql?: string } =>
  typeof value === "object" &&
  value !== null &&
  "open" in value &&
  typeof value.open === "string" &&
  (!("initialSql" in value) || typeof value.initialSql === "string");

/** 記事のプロジェクトの JSON を、記事の原稿のディレクトリから組み立てる。apps/web の playground-catalog が公開する JSON と同じく、`initialSql` はファイルのパスをそのファイルの中身に置き換える。 */
const articleProject = (name: string): ProjectJson => {
  const dir = join(ROOT, articleEmbed(name).dir);
  const config: unknown = JSON.parse(readFileSync(join(dir, "playground.json"), "utf8"));
  if (!isPlaygroundConfig(config)) throw new Error(`${dir} の playground.json の形が違う`);
  const files = Object.fromEntries(
    readdirSync(dir)
      .filter((file) => file !== "playground.json")
      .map((file) => [file, readFileSync(join(dir, file), "utf8")]),
  );
  const sqlPath = config.initialSql;
  const initialSql = sqlPath === undefined ? undefined : files[sqlPath];
  if (sqlPath !== undefined && initialSql === undefined) {
    throw new Error(`${dir} の initialSql は、プロジェクトのファイルを指す: ${sqlPath}`);
  }
  return { ...config, ...(initialSql === undefined ? {} : { initialSql }), version: "1", files };
};

/** `project=<埋め込みの ID>` で開くために、プロジェクトの JSON の取得に応える。 */
const serveProject = async (
  context: BrowserContext,
  name: string,
  project: object = articleProject(name),
) => {
  await context.route(`**/playground-projects/${articleEmbed(name).embedId}.json`, (route) =>
    route.fulfill({ json: project }),
  );
};

/** `editFile` で足した行末の空白が IndexedDB の記録に入るまで待つ。保存を待つのは、保存したファイルがあるときだけ出る操作と案内を開くためである。 */
const waitSaved = async (page: Page) => {
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const records: unknown[] = [];
        for (const { name } of await indexedDB.databases()) {
          if (name === undefined) continue;
          const db = await new Promise<IDBDatabase>((resolve, reject) => {
            const request = indexedDB.open(name);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          });
          for (const store of Array.from(db.objectStoreNames)) {
            records.push(
              ...(await new Promise<unknown[]>((resolve, reject) => {
                const request = db.transaction(store).objectStore(store).getAll();
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(request.error);
              })),
            );
          }
          db.close();
        }
        // constraint: サンプルのファイルに行末の空白は無いので、編集の保存だけが当たる
        return / (\\n|")/.test(JSON.stringify(records));
      }),
    )
    .toBe(true);
};

/**
 * npm install がパッケージの取得で失敗するプロジェクト。git の依存を足す。
 * constraint: ゲストに git が無いので、registry への通信を待たずに失敗する
 */
const installFailingProject = () => {
  const project = articleProject("node-server");
  project.files["package.json"] = JSON.stringify({
    name: "install-failing",
    version: "1.0.0",
    dependencies: { "git-dependency": "github:example/git-dependency" },
  });
  return project;
};

/** 移す先に同じ名前の項目があるプロジェクト。ルートの a.js を lib に移そうとすると断られる。 */
const moveConflictProject = () => {
  const project = articleProject("node-server");
  project.open = "a.js";
  project.files["a.js"] = "console.log(1);\n";
  project.files["lib/a.js"] = "console.log(2);\n";
  return project;
};

/** プレビューのページ。中継のページの iframe の中の iframe にある。 */
const previewPage = (preview: Locator) => preview.frameLocator("iframe").frameLocator("iframe");

/** 既定のサンプルか記事の教材のサーバーが返す見出しが見えるまで待つ。本文の文字だけで待つと、エラーの文のページも撮れる。 */
const waitPreview = async (preview: Locator) => {
  await expect(
    previewPage(preview).getByRole("heading", {
      name: /^(Hello from Node|記事から開いた実行環境)$/,
    }),
  ).toBeVisible();
};

/** node-pg のプレビューに DB の行が出るまで待つ。狭い配置はプレビューを隠すので、見出しの文字を DOM で確かめる。 */
const waitSeeded = async (preview: Locator) => {
  const document = previewPage(preview);
  await expect(document.locator("h1")).toHaveText("セッションの一覧");
  await expect(document.locator("li")).toHaveCount(2);
};

/** テーブルの一覧と ER 図の、読み込み中の表示が消えるまで待つ。 */
const waitSqlLoaded = async (page: Page) => {
  await expect(
    page.getByText(/(テーブル|ER 図)を読み込んでいます/).filter({ visible: true }),
  ).toHaveCount(0);
};

/** 起動が終わり、最初のプレビューを読み込むまで待つ。狭い配置はタブの 1 つしか見せないので、ペインが DOM に出たことで見る。 */
const waitReady = async (page: Page, { hasPreview = true } = {}) => {
  await expect(byId(page, "booting")).toBeHidden();
  await expect(byId(page, "preview")).toBeAttached();
  await expect(byId(page, "preview").locator("iframe")).toBeAttached();
  await expect(byId(page, "http-list")).toBeAttached();
  if (hasPreview && (await byId(page, "preview").isVisible()))
    await waitPreview(byId(page, "preview"));
};

/** IndexedDB の書き込みの完了を止める。保存の途中と、保存の消去の途中を保つ。 */
const holdSaving = async (page: Page) => {
  await page.evaluate(() => {
    const proto: object = IDBTransaction.prototype;
    const add: unknown = Reflect.get(proto, "addEventListener");
    Reflect.set(proto, "addEventListener", function (this: IDBTransaction, ...args: unknown[]) {
      if (args[0] === "complete") return undefined;
      if (typeof add === "function") Reflect.apply(add, this, args);
      return undefined;
    });
  });
};

/** ログ、コンソール、ネットワークのうち、タブの名前のタブを開く。狭い配置では先に下のタブの「ログ」を開く。 */
const openLogTab = async (page: Page, viewport: ViewportName, name: RegExp) => {
  if (viewport === "mobile") {
    await byId(page, "mobile-tabs").getByRole("tab", { name: "ログ" }).click();
    await byId(page, "log-tabs").getByRole("tab", { name }).click();
  } else {
    await byId(page, "panel-tabs").getByRole("tab", { name }).click();
  }
};

/** SQL のペインの、タブの名前のタブを開く。狭い配置では先に下のタブの「SQL」を開く。 */
const openSqlTab = async (page: Page, viewport: ViewportName, name: RegExp) => {
  if (viewport === "mobile") {
    await byId(page, "mobile-tabs").getByRole("tab", { name: "SQL" }).click();
    await page.getByRole("tab", { name }).click();
  } else {
    await byId(page, "panel-tabs").getByRole("tab", { name }).click();
  }
};

/** ファイルを 1 文字書き換えて、保存していない変更を作る。 */
const editFile = async (page: Page) => {
  // constraint: エディタはファイルの中身が出る前にもクリックできる。出る前に打つと、中身の無いエディタが撮れる
  const lines = byId(page, "editor").locator(".cm-line");
  await expect(lines.first()).toHaveText(/\S/);
  // constraint: 編集する行がペインの高さで変わると、撮り直すたびに画像が変わる。長い行の行末は横に送られて行頭が欠けるので、先頭の空の行を押す
  await lines.filter({ hasText: /^$/ }).first().click();
  await page.keyboard.press("End");
  await page.keyboard.type(" ");
};

/** 同じ context の別のタブが後から保存し、撮るタブが保存を止めた状態を作る。 */
const saveAfterOtherTab = async (page: Page, context: BrowserContext) => {
  const other = await context.newPage();
  await other.goto("/code/");
  await page.goto("/code/");
  await waitReady(other, { hasPreview: false });
  await waitReady(page);
  await editFile(other);
  await other.keyboard.press("ControlOrMeta+s");
  await expect(byId(other, "save-toast")).toBeVisible();
  await editFile(page);
  // constraint: 別のタブと同じ中身の保存は食い違いにならないので、空白をもう 1 つ足す
  await page.keyboard.type(" ");
  await page.keyboard.press("ControlOrMeta+s");
  await expect(byId(page, "toast")).toContainText("別のタブで変更されています");
};

const openResetDialog = async (page: Page, viewport: ViewportName, context: BrowserContext) => {
  await serveProject(context, "node-pg");
  await page.goto(`/code/?runtimes=node,sql&project=${articleEmbed("node-pg").embedId}`);
  await waitReady(page, { hasPreview: false });
  await waitSeeded(byId(page, "preview"));
  // constraint: 確認のダイアログは、DB を書き換えた後か、トランザクションが開いているときだけ出る
  await openSqlTab(page, viewport, /^SQL$/);
  await byId(page, "sql-query").locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("CREATE TABLE screens_note (id int);");
  await byId(page, "sql-run").click();
  await expect(byId(page, "sql-run")).toBeEnabled();
  if (viewport === "mobile")
    await byId(page, "mobile-tabs").getByRole("tab", { name: "エディタ" }).click();
  await editFile(page);
  await waitSaved(page);
  await byId(page, "menu").click();
  await byId(page, "menu-reset").click();
  await expect(byId(page, "reset-dialog")).toBeVisible();
};

const openSampleSwitchDialog = async (page: Page) => {
  await byId(page, "sample-menu").click();
  await byId(page, "sample-item-hono").click();
  await expect(byId(page, "sample-switch-dialog")).toBeVisible();
};

const openMoveDialog = async (page: Page, viewport: ViewportName, file: string) => {
  if (viewport === "mobile") {
    // constraint: 狭い配置のファイルの一覧は、項目を選ぶと閉じる。操作のメニューは開き直した一覧に出る
    await byId(page, "file-picker").click();
    await byId(page, "files")
      .getByRole("treeitem", { name: new RegExp(`${file}$`) })
      .click();
    await byId(page, "file-picker").click();
  } else {
    await byId(page, "files")
      .getByRole("treeitem", { name: new RegExp(`${file}$`) })
      .click();
  }
  await page.getByRole("button", { name: `${file} の操作` }).click();
  await page.getByRole("menuitem", { name: "移動" }).click();
  await expect(byId(page, "file-move-dialog")).toBeVisible();
};

const absentOf = (target: Target, viewport: ViewportName) => {
  const present = target.present?.[viewport];
  if (present === undefined) return [];
  const table = parseElementsFromScreenMarkdown(readFileSync(`${ROOT}${target.markdown}`, "utf8"));
  return table.map((element) => element.name).filter((name) => !present.includes(name));
};

const TARGETS: Target[] = [
  {
    screenId: "playground-code",
    stateId: "booting",
    markdown: CODE,
    open: async (page, viewport, context) => {
      // constraint: 手元の配信元では起動が 2 秒ほどで終わり、撮る前に起動中の表示が消える。イメージの要求に応えないまま、起動中を保つ
      await context.route("**/images/node/**", () => {});
      await page.goto("/code/");
      if (viewport === "mobile")
        await byId(page, "mobile-tabs").getByRole("tab", { name: "プレビュー" }).click();
      await expect(byId(page, "booting")).toBeVisible();
    },
    present: {
      desktop: [
        "「…」メニューボタン",
        "キーの一覧",
        "「プレイグラウンド」リンク",
        "プロジェクトの名前",
        "保存の状態",
        "「実行」ボタン",
        "URL の入力欄",
        "起動の進み",
        "パネルのタブ",
        "「畳む」ボタン",
        "ステータスバー",
        "サイトロゴ",
      ],
      mobile: [
        "「プレイグラウンド」リンク",
        "プロジェクトの名前",
        "「実行」ボタン",
        "「…」メニューボタン",
        "URL の入力欄",
        "起動の進み",
        "下のタブ",
        "明るさの切り替え",
      ],
    },
  },
  {
    screenId: "playground-code",
    stateId: "ready",
    markdown: CODE,
    open: async (page, viewport) => {
      await page.goto("/code/");
      await waitReady(page);
      if (viewport === "mobile")
        await byId(page, "mobile-tabs").getByRole("tab", { name: "ログ" }).click();
      await expect(byId(page, "log-lines")).toBeVisible();
    },
    present: {
      desktop: [
        "「…」メニューボタン",
        "「保存」ボタン",
        "キーの一覧",
        "「プレイグラウンド」リンク",
        "プロジェクトの名前",
        "保存の状態",
        "「実行」ボタン",
        "ファイルの一覧",
        "ファイルのタブ",
        "パンくず",
        "エディタ",
        "「再読み込み」ボタン",
        "URL の入力欄",
        "プレビュー",
        "パネルのタブ",
        "「畳む」ボタン",
        "ログ",
        "ステータスバー",
        "サイトロゴ",
      ],
      mobile: [
        "「プレイグラウンド」リンク",
        "プロジェクトの名前",
        "「実行」ボタン",
        "「…」メニューボタン",
        "下のタブ",
        "ログの切り替え",
        "ログ",
        "明るさの切り替え",
      ],
    },
  },
  {
    screenId: "playground-code",
    stateId: "terminal",
    markdown: CODE,
    open: async (page, viewport) => {
      await page.goto("/code/");
      await waitReady(page);
      if (viewport === "mobile")
        await byId(page, "mobile-tabs").getByRole("tab", { name: "ターミナル" }).click();
      else await byId(page, "panel-tabs").getByRole("tab", { name: "ターミナル" }).click();
      await expect(byId(page, "terminal").locator(".xterm-rows")).toContainText(/\/work\s+⇒/);
    },
    present: {
      desktop: [
        "「…」メニューボタン",
        "「保存」ボタン",
        "キーの一覧",
        "「プレイグラウンド」リンク",
        "プロジェクトの名前",
        "保存の状態",
        "「実行」ボタン",
        "ファイルの一覧",
        "ファイルのタブ",
        "パンくず",
        "エディタ",
        "「再読み込み」ボタン",
        "URL の入力欄",
        "プレビュー",
        "パネルのタブ",
        "「畳む」ボタン",
        "ターミナル",
        "ステータスバー",
        "サイトロゴ",
      ],
      mobile: [
        "「プレイグラウンド」リンク",
        "プロジェクトの名前",
        "「実行」ボタン",
        "「…」メニューボタン",
        "下のタブ",
        "ターミナル",
        "明るさの切り替え",
      ],
    },
  },
  {
    screenId: "playground-code",
    stateId: "waiting-run",
    markdown: CODE,
    open: async (page, viewport) => {
      await page.goto("/code/");
      await waitReady(page);
      await editFile(page);
      await waitSaved(page);
      await page.reload();
      if (viewport === "mobile")
        await byId(page, "mobile-tabs").getByRole("tab", { name: "プレビュー" }).click();
      await expect(byId(page, "waiting-run")).toBeVisible();
    },
    present: {
      desktop: [
        "「…」メニューボタン",
        "「保存」ボタン",
        "キーの一覧",
        "「プレイグラウンド」リンク",
        "プロジェクトの名前",
        "保存の状態",
        "「実行」ボタン",
        "ファイルの一覧",
        "ファイルのタブ",
        "パンくず",
        "エディタ",
        "URL の入力欄",
        "実行待ちの案内",
        "パネルのタブ",
        "「畳む」ボタン",
        "ログ",
        "ステータスバー",
        "「差分」ボタン",
        "サイトロゴ",
      ],
      mobile: [
        "「プレイグラウンド」リンク",
        "プロジェクトの名前",
        "「実行」ボタン",
        "「…」メニューボタン",
        "URL の入力欄",
        "実行待ちの案内",
        "下のタブ",
        "明るさの切り替え",
      ],
    },
  },
  {
    screenId: "playground-code",
    stateId: "install-failed",
    markdown: CODE,
    open: async (page, viewport, context) => {
      // constraint: npm の依存の取得の失敗まで 1 分を超えることがあるので、テストの制限時間を延ばす
      test.setTimeout(360_000);
      await serveProject(context, "node-server", installFailingProject());
      await page.goto(`/code/?runtimes=node&project=${articleEmbed("node-server").embedId}`);
      const failed = byId(page, "booting").getByText("このパッケージは追加できません");
      // constraint: 狭い配置では失敗の文が選んでいないタブにあり見えないので、DOM に出たことで待つ
      if (viewport === "mobile") await expect(failed).toBeAttached({ timeout: 300_000 });
      else await expect(failed).toBeVisible({ timeout: 300_000 });
    },
    present: {
      desktop: [
        "「…」メニューボタン",
        "「保存」ボタン",
        "キーの一覧",
        "「プレイグラウンド」リンク",
        "保存の状態",
        "「実行」ボタン",
        "ファイルの一覧",
        "ファイルのタブ",
        "パンくず",
        "エディタ",
        "URL の入力欄",
        "起動の進み",
        "パネルのタブ",
        "「畳む」ボタン",
        "ログ",
        "ステータスバー",
        "サイトロゴ",
        "記事のプロジェクトの名前",
      ],
      mobile: [
        "「プレイグラウンド」リンク",
        "「保存」ボタン",
        "「実行」ボタン",
        "「…」メニューボタン",
        "ファイルを選ぶボタン",
        "ファイルのタブ",
        "エディタ",
        "下のタブ",
        "通知の件数のボタン",
        "明るさの切り替え",
        "記事のプロジェクトの名前",
      ],
    },
  },
  {
    screenId: "playground-code",
    stateId: "boot-failed",
    markdown: CODE,
    open: async (page, _viewport, context) => {
      await context.route("**/images/node/**", (route) => route.abort());
      await page.goto("/code/");
      await expect(byId(page, "editor")).toBeVisible();
    },
    present: {
      desktop: [
        "「…」メニューボタン",
        "キーの一覧",
        "「プレイグラウンド」リンク",
        "プロジェクトの名前",
        "「実行」ボタン",
        "ファイルの一覧",
        "ファイルのタブ",
        "パンくず",
        "エディタ",
        "URL の入力欄",
        "起動の進み",
        "パネルのタブ",
        "「畳む」ボタン",
        "ログ",
        "ステータスバー",
        "サイトロゴ",
      ],
      mobile: [
        "「プレイグラウンド」リンク",
        "プロジェクトの名前",
        "「実行」ボタン",
        "「…」メニューボタン",
        "ファイルを選ぶボタン",
        "ファイルのタブ",
        "エディタ",
        "下のタブ",
        "明るさの切り替え",
      ],
    },
  },
  {
    screenId: "playground-code",
    stateId: "console",
    markdown: CODE,
    open: async (page, viewport) => {
      await page.goto("/code/");
      await waitReady(page);
      await openLogTab(page, viewport, /^コンソール/);
      await expect(byId(page, "console")).toBeVisible();
    },
    present: {
      desktop: [
        "「…」メニューボタン",
        "「保存」ボタン",
        "キーの一覧",
        "「プレイグラウンド」リンク",
        "プロジェクトの名前",
        "保存の状態",
        "「実行」ボタン",
        "ファイルの一覧",
        "ファイルのタブ",
        "パンくず",
        "エディタ",
        "「再読み込み」ボタン",
        "URL の入力欄",
        "プレビュー",
        "パネルのタブ",
        "「畳む」ボタン",
        "ログレベルの絞り込み",
        "コンソール",
        "ステータスバー",
        "サイトロゴ",
      ],
      mobile: [
        "「プレイグラウンド」リンク",
        "プロジェクトの名前",
        "「実行」ボタン",
        "「…」メニューボタン",
        "下のタブ",
        "ログの切り替え",
        "ログレベルの絞り込み",
        "コンソール",
        "明るさの切り替え",
      ],
    },
  },
  {
    screenId: "playground-code",
    stateId: "network",
    markdown: CODE,
    open: async (page, viewport) => {
      await page.goto("/code/");
      await waitReady(page);
      await openLogTab(page, viewport, /^ネットワーク/);
      await expect(byId(page, "http-list")).toBeVisible();
    },
    present: {
      desktop: [
        "「…」メニューボタン",
        "「保存」ボタン",
        "キーの一覧",
        "「プレイグラウンド」リンク",
        "プロジェクトの名前",
        "保存の状態",
        "「実行」ボタン",
        "ファイルの一覧",
        "ファイルのタブ",
        "パンくず",
        "エディタ",
        "「再読み込み」ボタン",
        "URL の入力欄",
        "プレビュー",
        "パネルのタブ",
        "「畳む」ボタン",
        "HTTP のやり取りの一覧",
        "HTTP のやり取りの詳細",
        "ステータスバー",
        "サイトロゴ",
      ],
      mobile: [
        "「プレイグラウンド」リンク",
        "プロジェクトの名前",
        "「実行」ボタン",
        "「…」メニューボタン",
        "下のタブ",
        "ログの切り替え",
        "HTTP のやり取りの一覧",
        "HTTP のやり取りの詳細",
        "明るさの切り替え",
      ],
    },
  },
  {
    screenId: "playground-code",
    stateId: "sql",
    markdown: CODE,
    open: async (page, viewport, context) => {
      await serveProject(context, "node-pg");
      await page.goto(`/code/?runtimes=node,sql&project=${articleEmbed("node-pg").embedId}`);
      await waitReady(page, { hasPreview: false });
      await waitSeeded(byId(page, "preview"));
      await openSqlTab(page, viewport, /^SQL$/);
      await expect(byId(page, "sql-query")).toBeVisible();
      await waitSqlLoaded(page);
    },
    present: {
      desktop: [
        "「…」メニューボタン",
        "「保存」ボタン",
        "キーの一覧",
        "「プレイグラウンド」リンク",
        "保存の状態",
        "「実行」ボタン",
        "ファイルの一覧",
        "ファイルのタブ",
        "パンくず",
        "エディタ",
        "「再読み込み」ボタン",
        "URL の入力欄",
        "プレビュー",
        "パネルのタブ",
        "「畳む」ボタン",
        "テーブルの一覧の開閉ボタン",
        "SQL の入力欄",
        "「SQL を実行」ボタン",
        "結果の表",
        "ステータスバー",
        "サイトロゴ",
        "記事のプロジェクトの名前",
      ],
      mobile: [
        "「プレイグラウンド」リンク",
        "「実行」ボタン",
        "「…」メニューボタン",
        "下のタブ",
        "SQL の切り替え",
        "SQL の入力欄",
        "「SQL を実行」ボタン",
        "結果の表",
        "明るさの切り替え",
        "記事のプロジェクトの名前",
      ],
    },
  },
  {
    screenId: "playground-code",
    stateId: "er",
    markdown: CODE,
    open: async (page, viewport, context) => {
      await serveProject(context, "node-pg");
      await page.goto(`/code/?runtimes=node,sql&project=${articleEmbed("node-pg").embedId}`);
      await waitReady(page, { hasPreview: false });
      await waitSeeded(byId(page, "preview"));
      await openSqlTab(page, viewport, /^ER 図$/);
      await expect(byId(page, "er").getByText("sessions").first()).toBeVisible();
      await waitSqlLoaded(page);
    },
    present: {
      desktop: [
        "「…」メニューボタン",
        "「保存」ボタン",
        "キーの一覧",
        "「プレイグラウンド」リンク",
        "保存の状態",
        "「実行」ボタン",
        "ファイルの一覧",
        "ファイルのタブ",
        "パンくず",
        "エディタ",
        "「再読み込み」ボタン",
        "URL の入力欄",
        "プレビュー",
        "パネルのタブ",
        "「畳む」ボタン",
        "ER 図",
        "ステータスバー",
        "サイトロゴ",
        "記事のプロジェクトの名前",
      ],
      mobile: [
        "「プレイグラウンド」リンク",
        "「実行」ボタン",
        "「…」メニューボタン",
        "下のタブ",
        "SQL の切り替え",
        "ER 図",
        "明るさの切り替え",
        "記事のプロジェクトの名前",
      ],
    },
  },
  {
    screenId: "playground-code",
    stateId: "sql-only",
    markdown: CODE,
    open: async (page) => {
      await page.goto("/code/?runtimes=sql");
      await expect(byId(page, "sql-query")).toBeVisible();
      await waitSqlLoaded(page);
    },
    present: {
      desktop: [
        "「…」メニューボタン",
        "「保存」ボタン",
        "キーの一覧",
        "結果の表",
        "ステータスバー",
        "「プレイグラウンド」リンク",
        "プロジェクトの名前",
        "保存の状態",
        "パネルのタブ",
        "テーブルの一覧",
        "テーブルの列の開閉ボタン",
        "テーブルの名前ボタン",
        "SQL の入力欄",
        "「実行」ボタン",
        "サイトロゴ",
      ],
      mobile: [
        "「プレイグラウンド」リンク",
        "「保存」ボタン",
        "プロジェクトの名前",
        "「…」メニューボタン",
        "SQL のペインのタブ",
        "SQL の入力欄",
        "「実行」ボタン",
        "明るさの切り替え",
      ],
    },
  },
  {
    screenId: "playground-code",
    stateId: "sql-only-er",
    markdown: CODE,
    open: async (page) => {
      await page.goto("/code/?runtimes=sql");
      await page.getByRole("tab", { name: "ER 図" }).click();
      await expect(byId(page, "er")).toBeVisible();
      await expect(byId(page, "er").locator("svg").first()).toBeVisible();
      await waitSqlLoaded(page);
    },
    present: {
      desktop: [
        "「…」メニューボタン",
        "「保存」ボタン",
        "キーの一覧",
        "SQL の入力欄",
        "「実行」ボタン",
        "ステータスバー",
        "「プレイグラウンド」リンク",
        "プロジェクトの名前",
        "保存の状態",
        "パネルのタブ",
        "テーブルの一覧",
        "テーブルの列の開閉ボタン",
        "テーブルの名前ボタン",
        "ER 図",
        "サイトロゴ",
      ],
      mobile: [
        "「プレイグラウンド」リンク",
        "「実行」ボタン",
        "プロジェクトの名前",
        "「…」メニューボタン",
        "SQL のペインのタブ",
        "ER 図",
        "明るさの切り替え",
      ],
    },
  },
  {
    screenId: "playground-code",
    stateId: "embedded",
    markdown: CODE,
    open: async (page, viewport, context) => {
      await serveProject(context, "node-pg");
      // constraint: 記事は、play.fukuemon.dev のページを cross-origin isolated な親の iframe に入れる。親に同じ 2 つのヘッダを返し、iframe に isolated を許す
      await page.route("**/embed-host.html", (route) =>
        route.fulfill({
          contentType: "text/html",
          headers: {
            "Cross-Origin-Opener-Policy": "same-origin",
            "Cross-Origin-Embedder-Policy": "require-corp",
          },
          body: `<!doctype html><body style="margin:0"><iframe allow="cross-origin-isolated" style="border:0;width:100vw;height:100vh;display:block" src="/code/?runtimes=node,sql&project=${articleEmbed("node-pg").embedId}"></iframe></body>`,
        }),
      );
      await page.goto("/embed-host.html");
      const frame = page.frameLocator("iframe");
      await expect(frame.getByTestId("playground-code-toolbar")).toBeVisible();
      await expect(frame.getByTestId("playground-code-booting")).toBeHidden();
      await expect(frame.getByTestId("playground-code-editor")).toBeVisible();
      await expect(
        frame.getByTestId("playground-code-editor").locator(".cm-content"),
      ).toContainText(/\S/);
      await expect(frame.getByTestId("playground-code-run")).toBeEnabled();
      if (viewport === "desktop") {
        await expect(frame.getByTestId("playground-code-not-started")).toBeVisible();
        await expect(frame.getByTestId("playground-code-log-lines")).toBeVisible();
      }
      return frame;
    },
    present: {
      desktop: [
        "「保存」ボタン",
        "キーの一覧",
        "ステータスバー",
        "ツールバー",
        "保存の状態",
        "「実行」ボタン",
        "ファイルのタブ",
        "パンくず",
        "エディタ",
        "URL の入力欄",
        "未実行の案内",
        "パネルのタブ",
        "ログ",
        "「…」メニューボタン",
        "ファイルの一覧の開閉ボタン",
      ],
      mobile: [
        "「保存」ボタン",
        "ツールバー",
        "「実行」ボタン",
        "「…」メニューボタン",
        "ファイルを選ぶボタン",
        "ファイルのタブ",
        "エディタ",
        "下のタブ",
      ],
    },
  },
  {
    screenId: "playground-code",
    stateId: "save-help",
    markdown: CODE,
    open: async (page) => {
      await page.goto("/code/");
      await waitReady(page);
      await byId(page, "menu").click();
      await byId(page, "menu-help").click();
      await expect(byId(page, "help-text")).toBeVisible();
    },
    present: {
      desktop: [
        "「…」メニューボタン",
        "「保存」ボタン",
        "キーの一覧",
        "「プレイグラウンド」リンク",
        "プロジェクトの名前",
        "保存の状態",
        "保存の状態のヘルプの説明",
        "「実行」ボタン",
        "ファイルの一覧",
        "ファイルのタブ",
        "パンくず",
        "エディタ",
        "「再読み込み」ボタン",
        "URL の入力欄",
        "プレビュー",
        "パネルのタブ",
        "「畳む」ボタン",
        "ログ",
        "ステータスバー",
        "サイトロゴ",
      ],
      mobile: [
        "「プレイグラウンド」リンク",
        "「保存」ボタン",
        "プロジェクトの名前",
        "保存の状態のヘルプの説明",
        "「実行」ボタン",
        "「…」メニューボタン",
        "ファイルを選ぶボタン",
        "ファイルのタブ",
        "エディタ",
        "下のタブ",
        "明るさの切り替え",
      ],
    },
  },
  {
    screenId: "playground-code",
    stateId: "sample-menu",
    markdown: CODE,
    open: async (page) => {
      await page.goto("/code/");
      await waitReady(page);
      await byId(page, "sample-menu").click();
      await expect(byId(page, "sample-item-hono")).toBeVisible();
    },
    present: {
      desktop: [
        "「…」メニューボタン",
        "「保存」ボタン",
        "キーの一覧",
        "「プレイグラウンド」リンク",
        "プロジェクトの名前",
        "サンプルのメニューの項目",
        "保存の状態",
        "「実行」ボタン",
        "ファイルの一覧",
        "ファイルのタブ",
        "パンくず",
        "エディタ",
        "「再読み込み」ボタン",
        "URL の入力欄",
        "プレビュー",
        "パネルのタブ",
        "「畳む」ボタン",
        "ログ",
        "ステータスバー",
        "サイトロゴ",
      ],
      mobile: [
        "「プレイグラウンド」リンク",
        "「保存」ボタン",
        "プロジェクトの名前",
        "サンプルのメニューの項目",
        "「実行」ボタン",
        "「…」メニューボタン",
        "ファイルを選ぶボタン",
        "ファイルのタブ",
        "エディタ",
        "下のタブ",
        "明るさの切り替え",
      ],
    },
  },
  {
    screenId: "playground-code",
    stateId: "terminal-text",
    markdown: CODE,
    // constraint: desktop は触る端末の模擬で補助のキーの行が出ないので、撮らない
    viewports: ["mobile"],
    context: { hasTouch: true, isMobile: true },
    open: async (page) => {
      // constraint: /code/ は COOP で閲覧コンテキストが切り替わり、触る端末の模擬が外れて補助のキーの行が出ないことがある。出るまで開き直す
      await expect(async () => {
        await page.goto("/code/");
        await waitReady(page, { hasPreview: false });
        await byId(page, "mobile-tabs").getByRole("tab", { name: "ターミナル" }).click();
        await expect(byId(page, "terminal-key-select")).toBeVisible({ timeout: 8_000 });
        // constraint: 触る端末の模擬が外れた表示は撮らない。帯のボタンの高さは、触る端末でもそうでなくても同じになるので、メディアクエリを直接見る
        expect(await page.evaluate(() => window.matchMedia("(pointer: coarse)").matches)).toBe(
          true,
        );
      }).toPass({ timeout: 90_000 });
      await byId(page, "terminal-key-select").click();
      await expect(byId(page, "terminal-text")).toBeVisible();
    },
    present: {
      mobile: [
        "「プレイグラウンド」リンク",
        "プロジェクトの名前",
        "「実行」ボタン",
        "「…」メニューボタン",
        "下のタブ",
        "ターミナル",
        "文字の面",
        "「ターミナルに戻る」ボタン",
        "明るさの切り替え",
      ],
    },
  },
  {
    screenId: "playground-code",
    stateId: "reload-notice",
    markdown: CODE,
    open: async (page) => {
      // constraint: iOS の WebKit を名乗り、前のページが閉じずに終わった印を置いてから開く。画面は UA と vendor と sessionStorage の印で読み込み直しを見分ける
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "vendor", { get: () => "Apple Computer, Inc." });
        Object.defineProperty(navigator, "userAgent", {
          get: () => "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15",
        });
        sessionStorage.setItem("fukuemon-playground:running:node:default", "1");
      });
      await page.goto("/code/");
      await waitReady(page);
      await expect(byId(page, "booting")).toHaveCount(0);
      await expect(byId(page, "reload-notice")).toBeVisible();
    },
    present: {
      desktop: [
        "「…」メニューボタン",
        "「保存」ボタン",
        "キーの一覧",
        "「プレイグラウンド」リンク",
        "プロジェクトの名前",
        "保存の状態",
        "「実行」ボタン",
        "読み込み直しの知らせ",
        "ファイルの一覧",
        "ファイルのタブ",
        "パンくず",
        "エディタ",
        "「再読み込み」ボタン",
        "URL の入力欄",
        "プレビュー",
        "パネルのタブ",
        "「畳む」ボタン",
        "ログ",
        "ステータスバー",
        "サイトロゴ",
      ],
      mobile: [
        "「プレイグラウンド」リンク",
        "「保存」ボタン",
        "プロジェクトの名前",
        "「実行」ボタン",
        "「…」メニューボタン",
        "読み込み直しの知らせ",
        "ファイルを選ぶボタン",
        "ファイルのタブ",
        "エディタ",
        "下のタブ",
        "明るさの切り替え",
      ],
    },
  },
  {
    screenId: "playground-code",
    stateId: "project-not-found",
    markdown: CODE,
    open: async (page) => {
      await page.goto("/code/?sample=missing");
      await expect(byId(page, "not-found")).toBeVisible();
    },
    present: {
      desktop: [
        "プロジェクトが見つからないことの文",
        "「プレイグラウンドの一覧へ」リンク",
        "ページ見出し",
        "サイトヘッダー",
        "サイトロゴ",
        "ヘッダーナビ「記事」",
        "ヘッダーナビ「プレイグラウンド」",
        "明るさの切り替え",
      ],
      mobile: [
        "ページ見出し",
        "プロジェクトが見つからないことの文",
        "「プレイグラウンドの一覧へ」リンク",
      ],
    },
  },
  {
    screenId: "playground-code",
    stateId: "database-in-use",
    markdown: CODE,
    open: async (page, viewport, context) => {
      await serveTabsProject(context);
      const first = await openDatabaseTab(context);
      await addRow(first, "added-row");
      await page.goto(tabsProjectPath("sql"));
      await waitForSqlResult(page, "DB は別のタブで使っています");
      if (viewport === "mobile")
        await byId(page, "sql-tabs").getByRole("tab", { name: "結果" }).click();
      await waitSqlLoaded(page);
      await expect(byId(page, "sql-result")).toBeVisible();
    },
    present: {
      desktop: [
        "「…」メニューボタン",
        "「保存」ボタン",
        "キーの一覧",
        "結果の表",
        "このタブで使うボタン",
        "ステータスバー",
        "「プレイグラウンド」リンク",
        "記事のプロジェクトの名前",
        "保存の状態",
        "パネルのタブ",
        "テーブルの一覧",
        "SQL の入力欄",
        "「実行」ボタン",
        "サイトロゴ",
      ],
      mobile: [
        "「プレイグラウンド」リンク",
        "通知の件数のボタン",
        "記事のプロジェクトの名前",
        "「…」メニューボタン",
        "SQL のペインのタブ",
        "結果の表",
        "このタブで使うボタン",
        "「実行」ボタン",
        "明るさの切り替え",
      ],
    },
  },
  {
    screenId: "playground-code",
    stateId: "database-taken-over",
    markdown: CODE,
    open: async (page, viewport, context) => {
      await serveTabsProject(context);
      await page.goto(tabsProjectPath("sql"));
      await addRow(page, "added-row");
      const other = await openDatabaseTab(context);
      await waitForSqlResult(other, "DB は別のタブで使っています");
      if (viewport === "mobile")
        await byId(other, "sql-tabs").getByRole("tab", { name: "結果" }).click();
      await takeOverIn(other);
      await waitForSqlResult(page, "DB を別のタブに切り替えました");
      if (viewport === "mobile")
        await byId(page, "sql-tabs").getByRole("tab", { name: "結果" }).click();
      await waitSqlLoaded(page);
      await expect(byId(page, "sql-takeover")).toBeVisible();
    },
    present: {
      desktop: [
        "「…」メニューボタン",
        "「保存」ボタン",
        "キーの一覧",
        "結果の表",
        "このタブで使うボタン",
        "ステータスバー",
        "「プレイグラウンド」リンク",
        "記事のプロジェクトの名前",
        "保存の状態",
        "パネルのタブ",
        "テーブルの列の開閉ボタン",
        "テーブルの名前ボタン",
        "テーブルの一覧",
        "SQL の入力欄",
        "「実行」ボタン",
        "サイトロゴ",
      ],
      mobile: [
        "「プレイグラウンド」リンク",
        "通知の件数のボタン",
        "記事のプロジェクトの名前",
        "「…」メニューボタン",
        "SQL のペインのタブ",
        "結果の表",
        "このタブで使うボタン",
        "「実行」ボタン",
        "明るさの切り替え",
      ],
    },
  },
  {
    screenId: "playground-code",
    stateId: "other-tab-saved",
    markdown: CODE,
    open: async (page, _viewport, context) => {
      await saveAfterOtherTab(page, context);
    },
    present: {
      desktop: [
        "「…」メニューボタン",
        "「保存」ボタン",
        "キーの一覧",
        "「プレイグラウンド」リンク",
        "プロジェクトの名前",
        "「実行」ボタン",
        "ファイルの一覧",
        "ファイルのタブ",
        "パンくず",
        "「差分」ボタン",
        "エディタ",
        "「再読み込み」ボタン",
        "URL の入力欄",
        "プレビュー",
        "パネルのタブ",
        "「畳む」ボタン",
        "ログ",
        "ステータスバー",
        "サイトロゴ",
      ],
      mobile: [
        "「プレイグラウンド」リンク",
        "「保存」ボタン",
        "プロジェクトの名前",
        "「実行」ボタン",
        "「…」メニューボタン",
        "ファイルを選ぶボタン",
        "ファイルのタブ",
        "「差分」ボタン",
        "エディタ",
        "下のタブ",
        "通知の件数のボタン",
        "明るさの切り替え",
      ],
    },
  },
  {
    screenId: "playground-code-reset-dialog",
    stateId: "confirming",
    markdown: dialogMarkdown("reset"),
    open: async (page, viewport, context) => {
      await openResetDialog(page, viewport, context);
    },
  },
  {
    screenId: "playground-code-reset-dialog",
    stateId: "resetting",
    markdown: dialogMarkdown("reset"),
    open: async (page, viewport, context) => {
      await openResetDialog(page, viewport, context);
      await holdSaving(page);
      await byId(page, "reset-dialog-submit").click();
      await expect(byId(page, "reset-dialog-cancel")).toBeDisabled();
    },
  },
  {
    screenId: "playground-code-sample-switch-dialog",
    stateId: "confirming",
    markdown: dialogMarkdown("sample-switch"),
    open: async (page) => {
      await page.goto("/code/");
      await waitReady(page);
      await holdSaving(page);
      await editFile(page);
      await openSampleSwitchDialog(page);
    },
  },
  {
    screenId: "playground-code-sample-switch-dialog",
    stateId: "switching",
    markdown: dialogMarkdown("sample-switch"),
    open: async (page) => {
      // constraint: 読み込みを止めた遷移は、Playwright が完了を待ち続けて以降の操作を止める。離れる確認を出し、閉じて、切り替え中の表示を残す
      await page.addInitScript(() => {
        window.addEventListener("beforeunload", (event) => event.preventDefault());
      });
      page.on("dialog", (dialog) => void dialog.dismiss());
      await page.goto("/code/");
      await waitReady(page);
      await holdSaving(page);
      await editFile(page);
      await openSampleSwitchDialog(page);
      await byId(page, "sample-switch-dialog-submit").click();
      await expect(byId(page, "sample-switch-dialog-cancel")).toBeDisabled();
    },
  },
  {
    screenId: "playground-code-file-move-dialog",
    stateId: "selecting",
    markdown: dialogMarkdown("file-move"),
    // constraint: 狭い配置では、移すダイアログがファイルの一覧のドロワーの上に開き、見えているダイアログが 2 つになる。撮影のヘルパーは範囲を決められず止まる
    viewports: ["desktop"],
    open: async (page, viewport) => {
      await page.goto("/code/");
      await waitReady(page);
      await openMoveDialog(page, viewport, "index.ts");
    },
    present: {
      desktop: [
        "ダイアログ本体",
        "ダイアログ見出し",
        "移す先のディレクトリ一覧",
        "「やめる」ボタン",
        "「移動する」ボタン",
      ],
    },
  },
  {
    screenId: "playground-code-file-move-dialog",
    stateId: "error",
    markdown: dialogMarkdown("file-move"),
    viewports: ["desktop"],
    open: async (page, viewport, context) => {
      await serveProject(context, "node-server", moveConflictProject());
      await page.goto(`/code/?runtimes=node&project=${articleEmbed("node-server").embedId}`);
      await waitReady(page);
      await openMoveDialog(page, viewport, "a.js");
      await byId(page, "file-move-dialog").getByRole("treeitem", { name: "lib" }).click();
      await byId(page, "file-move-dialog-submit").click();
      await expect(byId(page, "file-move-dialog-error")).toBeVisible();
    },
  },
];

/** 撮る状態と幅のキー。 */
const keysOf = (screenId: string) =>
  TARGETS.filter((target) => target.screenId === screenId).flatMap((target) =>
    VIEWPORTS.filter((v) => target.viewports?.includes(v.name) ?? true).map(
      (v) => `${target.stateId}.${v.name}`,
    ),
  );

// constraint: 表との比較は PLAYGROUND_SCREENS の状態を撮るはずのキーにする。撮る状態がずれると、撮り忘れが比較で分からない
for (const screen of PLAYGROUND_SCREENS) {
  const expected = [...stateKeys(screen)].sort().join(",");
  const actual = [...keysOf(screen.screenId)].sort().join(",");
  if (expected !== actual) {
    throw new Error(
      `${screen.screenId} の撮る状態が captured-states.ts と違う: ${actual} / ${expected}`,
    );
  }
}

// constraint: 画面を一覧から消すと、上の確認はその画面を見ない
for (const { screenId } of TARGETS) {
  if (!PLAYGROUND_SCREENS.some((screen) => screen.screenId === screenId)) {
    throw new Error(`撮る画面 ${screenId} が captured-states.ts の一覧に無い`);
  }
}

test.beforeEach(() => test.slow());

for (const target of TARGETS) {
  for (const viewport of VIEWPORTS.filter((v) => target.viewports?.includes(v.name) ?? true)) {
    test(`${target.screenId} の ${target.stateId}（${viewport.name}）`, async ({ browser }) => {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        colorScheme: "light",
        ...target.context,
      });
      const page = await context.newPage();
      const capturedDir = `${ROOT}${CAPTURED_ELEMENTS_DIR}`;
      const key = `${target.stateId}.${viewport.name}`;
      // constraint: 撮れなかった状態に前の撮影の結果が残ると、表との比較が通る。撮る前に消す
      writeCapturedState(capturedDir, target.screenId, key);
      try {
        const frame = await target.open(page, viewport.name, context);
        const origin = new URL(page.url()).origin;
        // constraint: 実行環境の iframe は別 origin で、起動の途中に作り直される。触らず、この origin の画面だけを整える
        for (const ownFrame of page.frames().filter((f) => f.url().startsWith(origin))) {
          await ownFrame.evaluate(async () => {
            await document.fonts.ready;
            // constraint: 開くときのフェードを終えた形で撮る。止まらない動き（読み込みの表示、カーソルの点滅）は触らない
            for (const animation of document.getAnimations()) {
              if (animation.effect?.getComputedTiming().iterations !== Infinity) animation.finish();
            }
          });
        }
        const scope = frame
          ? {
              setViewportSize: (size: { width: number; height: number }) =>
                page.setViewportSize(size),
              screenshot: (options: { path: string; fullPage: boolean }) =>
                page.screenshot(options),
              evaluate: page.evaluate.bind(page),
              locator: (selector: string) => frame.locator(selector),
              getByRole: frame.getByRole.bind(frame),
              getByLabel: frame.getByLabel.bind(frame),
              getByPlaceholder: frame.getByPlaceholder.bind(frame),
              getByText: frame.getByText.bind(frame),
            }
          : page;
        // constraint: 触る端末の模擬は、撮る直前に画面の寸法を設定し直すと一部が外れ、ボタンが 28px になる。コンテキストを作るときの寸法のまま撮る
        if (target.context?.hasTouch) scope.setViewportSize = async () => {};
        const elements = await readVisibleElements(frame ?? page, viewport);
        await captureScreenSnapshot(scope, {
          marked: true,
          screenId: target.screenId,
          stateId: target.stateId,
          viewport,
          snapshotsDir: SNAPSHOTS_DIR,
          markdownPath: `${ROOT}${target.markdown}`,
          absent: absentOf(target, viewport.name),
        });
        writeCapturedState(capturedDir, target.screenId, key, elements);
      } finally {
        // constraint: 止めたままの通信が残ると、コンテキストを閉じる呼び出しが終わらない
        await context.unrouteAll({ behavior: "ignoreErrors" });
        await context.close();
      }
    });
  }
}
