/** DB の準備が終わるまで待つ上限（ms）。 */
// constraint: CI では読み込みのたびに DB を作るので、準備が expect の既定の 5 秒を超えることがある
export const DATABASE_READY_TIMEOUT_MS = 20_000;
