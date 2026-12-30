import type { LoadPhase } from "@fukuemon/sql-runtime/worker";

/**
 * 結果の欄に出す待ちの文。PGlite を読み込んでいる間は、実行しているかによらず読み込みの文を出し、読み込んだ後は実行している間だけ実行の文を出す。
 * 待っていないときは undefined を返す。
 */
export function progressLabel(phase: LoadPhase, running: boolean): string | undefined {
  // constraint: 続けて起きる 2 つの待ちでは文を替えない。替えると、スクリーンリーダーが 2 回読み上げる（packages/ui/design/components.md の Loading）
  // constraint: idle と failed での実行は、DB の読み込みから始まる（failed は Worker を作り直す）。実行の文を先に出すと、読み込みの文に替わる
  const loading = phase.kind === "loading" || phase.kind === "seeding";
  if (loading || (running && phase.kind !== "ready")) return "DB を読み込んでいます";
  return running ? "SQL を実行しています" : undefined;
}
