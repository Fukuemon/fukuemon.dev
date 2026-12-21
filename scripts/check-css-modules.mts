#!/usr/bin/env node
/**
 * CSS Modules（*.module.css）が、デザインシステムの原則に反する書き方をしていないかを、stylelint で確認する。
 * 規則は stylelint.config.mjs にある。このスクリプトは、違反の出力の形と終了コードを check-raw-values.mts と check-utilities.mts に揃える。
 * stylelint と stylelint-declaration-strict-value を devDependencies に入れて使う。
 *
 * 使い方: node check-css-modules.mts [--doc <デザインシステムの DESIGN.md>] [ファイルかディレクトリかグロブ]...
 * - 引数のパスを省くと TARGETS を読む。
 * - --doc を渡すと、スタイルを読む前に、RULE_IDS の各 id が文書の中にコードスパン（`FOCUS-ONE`）で出るかを見る。出ない id があれば、id を出して終了コード 2 で止める。
 *
 * 見つけるもの
 * - SPACING-SCALE: margin、padding、gap、inset の値が var(--…)、0、auto 以外。0px も違反で、0 だけを書く。
 * - TEXT-MIN-SIZE: font-size と font の値が var(--…) 以外。14px 以上かは、トークンの値の側で保つ。
 * - MOTION-TOKEN: transition と animation の時間と緩急の直書き、@keyframes。
 * - FOCUS-ONE: 焦点のセレクタの中の outline、box-shadow、border。
 * - FOCUS-VISIBLE: outline の none と 0。
 * 見つけないもの: 色の値とプリミティブトークンの名前（check-raw-values.mts が見る）、動きを減らす設定の有無（MOTION-REDUCE。レビューで見る）。
 * - 行を外すときは、stylelint の /* stylelint-disable-next-line <規則名> -- <理由> *\/ を書く。理由の無い stylelint-disable は DISABLE-REASON の違反になる。外した行の数は出力に出る。
 *
 * 終了コード: 0 は見つからなかった、1 は見つかった、2 は設定（規則の option の誤りを含む）、パス、CSS の構文、引数が正しくない
 */
import { readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import stylelint from "stylelint";

/** 検査する CSS Modules の置き場。共有の CSS（base.css）は *.module.css ではないので入らない */
const TARGETS = [
  "packages/ui/src/**/*.module.css",
  "apps/web/src/**/*.module.css",
  "apps/playground/src/**/*.module.css",
];
// limit: 段階 1 では *.module.css が 0 件なので、対象が 0 個でも終了コード 0 にする。*.module.css が 1 件以上見つかったら終了コード 2 で止め、false への切り替えを強制する
const ALLOW_EMPTY_TARGETS = true;
/** デザインシステムの文書の原則の ID。stylelint.config.mjs の message の先頭の語と、SPACING_RULE を通して決まる ID に合わせる */
const RULE_IDS = [
  "SPACING-SCALE",
  "TEXT-MIN-SIZE",
  "MOTION-TOKEN",
  "FOCUS-ONE",
  "FOCUS-VISIBLE",
] as const;
const CONFIG_FILE = fileURLToPath(new URL("./stylelint.config.mjs", import.meta.url));
/** 余白と文字の大きさを 1 つで見る規則。プロパティで原則を分ける */
const STRICT_VALUE_RULE = "scale-unlimited/declaration-strict-value";
const TEXT_PROPERTY = /\((?:font-size|font):/;
/** 理由の無い stylelint-disable の警告が持つ規則名（reportDescriptionlessDisables: true で出る） */
const DESCRIPTIONLESS_DISABLE_RULE = "--report-descriptionless-disables";
/** 理由の無い stylelint-disable の ID。デザインシステムの文書の原則ではないので、RULE_IDS と --doc の照合に入れない */
const DISABLE_REASON = "DISABLE-REASON";

const ARGV_START = 2;
const EXIT_FOUND = 1;
const EXIT_ERROR = 2;

type RuleId = (typeof RULE_IDS)[number];

/**
 * CLI の起点。--doc を確認し、stylelint を走らせ、原則の ID つきの違反を標準出力に出す。
 * 設定の誤り、CSS の構文の誤り、対象が無いこと、引数の誤りは、標準エラーに出して終了コード 2 で終わる。
 */
async function main(): Promise<void> {
  const { doc, paths } = parseArgs(process.argv.slice(ARGV_START));
  if (doc !== undefined) checkDoc(doc);

  let result: stylelint.LinterResult;
  let unfiltered: stylelint.LinterResult;
  try {
    const options = {
      files: paths.length ? paths : TARGETS,
      configFile: CONFIG_FILE,
      allowEmptyInput: paths.length === 0 && ALLOW_EMPTY_TARGETS,
    };
    result = await stylelint.lint({ ...options, reportDescriptionlessDisables: true });
    unfiltered = await stylelint.lint({ ...options, ignoreDisables: true });
  } catch (error) {
    console.error(errorMessage(error));
    return process.exit(EXIT_ERROR);
  }

  const optionErrors = result.results.flatMap((r) =>
    r.invalidOptionWarnings.map((w) => `${relative(".", r.source ?? "")}: ${w.text}`),
  );
  if (optionErrors.length) {
    console.error(optionErrors.join("\n"));
    console.error("stylelint.config.mjs の規則の option が正しくない。規則は動いていない");
    return process.exit(EXIT_ERROR);
  }

  if (paths.length === 0 && ALLOW_EMPTY_TARGETS && result.results.length > 0) {
    console.error(
      `ALLOW_EMPTY_TARGETS が true のまま ${result.results.length} 個の *.module.css がある。scripts/check-css-modules.mts の ALLOW_EMPTY_TARGETS を false に戻す`,
    );
    return process.exit(EXIT_ERROR);
  }

  let found = 0;
  const failures: string[] = [];
  for (const r of result.results) {
    const file = relative(".", r.source ?? "");
    for (const w of [...r.warnings].sort((a, b) => a.line - b.line || a.column - b.column)) {
      const id = ruleIdOf(w.rule, w.text);
      if (id === undefined) {
        failures.push(`${file}:${w.line}: ${w.text}`);
        continue;
      }
      found++;
      console.log(
        `${file}:${w.line}: ${id} ${w.text.replace(`${id} `, "").replace(/\s*\([a-z0-9/-]+\)$/, "")}`,
      );
    }
  }

  if (failures.length) {
    console.error(failures.join("\n"));
    console.error(
      "原則の ID を持たない警告がある。CSS の構文の誤りか、stylelint.config.mjs の誤りである",
    );
    return process.exit(EXIT_ERROR);
  }
  const disabled = countProblems(unfiltered) - countProblems(result);
  if (disabled) console.log(`stylelint-disable で外した行: ${disabled}`);
  if (found) {
    console.log(
      `${found} か所に、画面を作るときの原則に反する CSS がある。デザインシステムの文書の、行の ID の原則に沿って直す`,
    );
    process.exit(EXIT_FOUND);
  }
  console.log(
    `${result.results.length} 個のファイルに、画面を作るときの原則に反する CSS はなかった`,
  );
}

/**
 * 外し方の警告を除いた、違反の数を数える。
 *
 * @param result - stylelint.lint() の結果
 * @returns 外し方の警告を除いた警告の数
 */
function countProblems(result: stylelint.LinterResult): number {
  return result.results.reduce(
    (sum, r) => sum + r.warnings.filter((w) => w.rule !== DESCRIPTIONLESS_DISABLE_RULE).length,
    0,
  );
}

/**
 * 引数を --doc とパスに分ける。
 *
 * @param args - コマンドラインの引数
 * @returns --doc の値とパス。値の無い --doc は、終了コード 2 で止める
 */
function parseArgs(args: readonly string[]): { doc: string | undefined; paths: string[] } {
  let doc: string | undefined;
  const paths: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (arg === "--doc") {
      doc = args[++i];
      if (doc === undefined || doc === "") {
        console.error(`${arg} の次に値が要る`);
        process.exit(EXIT_ERROR);
      }
    } else paths.push(arg);
  }
  return { doc, paths };
}

/**
 * stylelint の警告から、原則の ID を決める。
 *
 * @param rule - 警告を出した規則の名前
 * @param text - 警告の文。先頭の語が ID の規則と、STRICT_VALUE_RULE の規則がある
 * @returns 原則の ID。理由の無い stylelint-disable は DISABLE-REASON。ID を決められない警告（構文の誤り）は undefined
 */
function ruleIdOf(rule: string, text: string): RuleId | typeof DISABLE_REASON | undefined {
  if (rule === DESCRIPTIONLESS_DISABLE_RULE) return DISABLE_REASON;
  if (rule === STRICT_VALUE_RULE)
    return TEXT_PROPERTY.test(text) ? "TEXT-MIN-SIZE" : "SPACING-SCALE";
  return RULE_IDS.find((id) => text.startsWith(`${id} `));
}

/**
 * RULE_IDS の各 id が、文書の中にコードスパンで出るかを見る。読めないか、出ない id があれば、標準エラーに出して終了コード 2 で終わる。
 *
 * @param doc - デザインシステムの文書のパス
 */
function checkDoc(doc: string): void {
  let text: string;
  try {
    text = readFileSync(resolve(doc), "utf8");
  } catch (error) {
    console.error(`読めない: ${doc}\n${errorMessage(error)}`);
    return process.exit(EXIT_ERROR);
  }
  const missing = RULE_IDS.filter((id) => !text.includes(`\`${id}\``));
  if (missing.length) {
    for (const id of missing) console.error(`文書に無い原則の ID: ${id}（${doc}）`);
    console.error(
      "RULE_IDS を、デザインシステムの文書の原則の ID に合わせる。原則を消したなら、stylelint.config.mjs の規則も消す",
    );
    process.exit(EXIT_ERROR);
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

await main();
