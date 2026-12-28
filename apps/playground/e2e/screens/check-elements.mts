/**
 * 撮影が書いた目印の JSON と撮れない要素の一覧から 7 画面の構成要素を組み立て、画面仕様書の表と照らす。
 * 撮影の後に手元で実行する。CI はこのコマンドを実行せず、コミットした JSON を `check:screens:elements` で読む。
 *
 * 使い方: node apps/playground/e2e/screens/check-elements.mts
 * 終了コード: 0 は一致した、1 は食い違うか、JSON かキーが足りない（標準エラーに 1 行ずつ出す）
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseElementsFromScreenMarkdown } from "@fukuemon/e2e/screens";
import {
  buildCapturedScreen,
  checkScreenList,
  compareWithTable,
  readCapturedScreen,
  stateKeys,
} from "@fukuemon/e2e/screens/captured-elements";

import {
  CAPTURED_ELEMENTS_DIR,
  PLAYGROUND_SCREENS,
  PLAYGROUND_SPECS_DIR,
  UNRENDERED_LIST_PATH,
} from "./captured-states.ts";
import { SKIPPED_PARENTS, UNRENDERED_ELEMENTS } from "./unrendered-elements.ts";

const root = fileURLToPath(new URL("../../../../", import.meta.url));

const results = PLAYGROUND_SCREENS.map((screen) => {
  const { elements, errors } = buildCapturedScreen({
    screenId: screen.screenId,
    root: screen.root,
    keys: stateKeys(screen),
    states: readCapturedScreen(`${root}${CAPTURED_ELEMENTS_DIR}`, screen.screenId),
    unbuilt: UNRENDERED_ELEMENTS,
    skipped: SKIPPED_PARENTS,
    unbuiltListPath: UNRENDERED_LIST_PATH,
  });
  const rows = parseElementsFromScreenMarkdown(readFileSync(`${root}${screen.markdown}`, "utf8"));
  return {
    rows: rows.length,
    errors: [...errors, ...compareWithTable(screen.screenId, elements, rows)],
  };
});

const specIds = readdirSync(`${root}${PLAYGROUND_SPECS_DIR}`)
  .filter((file) => file.endsWith(".md"))
  .map((file) => file.slice(0, -".md".length));
const errors = [
  ...checkScreenList(
    PLAYGROUND_SCREENS,
    specIds,
    UNRENDERED_ELEMENTS.map(({ screenId }) => screenId),
  ),
  ...results.flatMap((result) => result.errors),
];
const total = results.reduce((sum, result) => sum + result.rows, 0);
if (errors.length > 0) {
  process.stderr.write(`${errors.join("\n")}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(
    `表の ${total} 行が一致した（目印 ${total - UNRENDERED_ELEMENTS.length}、一覧 ${UNRENDERED_ELEMENTS.length}）\n`,
  );
}
