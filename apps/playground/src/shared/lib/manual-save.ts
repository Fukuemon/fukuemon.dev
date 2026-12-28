/**
 * 手動の保存の結末。saved はブラウザに保存できたとき、failed は一時的な失敗、over-limit は保存の上限を超えたとき、
 * unavailable はこのブラウザでは保存できないときである。
 */
export type ManualSaveResult = "saved" | "failed" | "over-limit" | "unavailable";

/** 手動の保存の結末と、保存の後にコードを実行し直すか。 */
export type ManualSave = { result: ManualSaveResult; reruns: boolean };
