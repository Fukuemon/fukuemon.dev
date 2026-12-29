import type { ManualSaveResult } from "../../shared/lib/manual-save";

/**
 * 記事が別の教材に切り替える前の判定。ready は切り替えてよい、confirm は記事が破棄の確認を出す、
 * blocked は枠が確認のダイアログを出したので切り替えないことを表す。
 */
export type SwitchDecision =
  | { result: "ready" }
  | { result: "confirm"; reason: string }
  | { result: "blocked" };

const SAVE_FAILURE_REASONS: Record<Exclude<ManualSaveResult, "saved">, string> = {
  unavailable: "このブラウザではコードを保存できません。切り替えると、変えた内容は消えます。",
  "over-limit":
    "保存の上限を超えたため、保存していません。切り替えると、保存していない変更は消えます。",
  failed: "保存できませんでした。切り替えると、保存していない変更は消えます。",
};

/**
 * 切り替える前の保存の結末と、消えるデータがあるかから、記事への答えを決める。
 *
 * @param saved - 切り替える前の保存の結末
 * @param losesData - needsSwitchConfirm の結果
 */
export const switchDecision = (saved: ManualSaveResult, losesData: boolean): SwitchDecision => {
  if (saved !== "saved") return { result: "confirm", reason: SAVE_FAILURE_REASONS[saved] };
  if (losesData) {
    return {
      result: "confirm",
      reason: "切り替えると、保存していない変更や、SQL で変えたデータは消えます。",
    };
  }
  return { result: "ready" };
};
