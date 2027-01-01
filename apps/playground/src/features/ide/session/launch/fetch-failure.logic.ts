const ESC = "\u001B";
// constraint: npm は端末の出力で "npm error code" の語の間に色の制御文字を入れ、行の前に進行の表示の制御文字を置く
const CONTROL_SEQUENCES = new RegExp(`${ESC}\\[[\\d;?]*[ -/]*[@-~]`, "gu");
// constraint: git の依存は、ゲストに git が無いので、通信のエラーではなく spawn の失敗になる
const FAILURES = [
  ["source", /npm error (?:code ECONNREFUSED|syscall spawn git\b)/u],
  ["registry", /npm error code E(?:429|500|502|503|504|CONNRESET)\b/u],
] as const;
// constraint: 区切れて届く出力で、失敗の行と制御文字の全体が収まる長さにする
const TAIL_LENGTH = 200;

/** パッケージの取得の失敗。source は registry にないもの（git や URL の指定）、registry は registry に届かないことである。 */
export type FetchFailure = (typeof FAILURES)[number][0];

/** npm の出力にあるパッケージの取得の失敗。無ければ undefined。 */
export const readFetchFailure = (output: string): FetchFailure | undefined => {
  const text = output.replace(CONTROL_SEQUENCES, "");
  return FAILURES.find(([, pattern]) => pattern.test(text))?.[0];
};

/** 区切って届く出力を順に読み、パッケージの取得の失敗が新しく現れたら、その種類を返す関数を作る。 */
export function createFetchFailureReader(): (chunk: string) => FetchFailure | undefined {
  let tail = "";
  return (chunk) => {
    const text = tail + chunk;
    const failure = readFetchFailure(text);
    // constraint: 見つけた後は残さない。残すと、次の出力で同じ失敗をもう一度数える
    tail = failure ? "" : text.slice(-TAIL_LENGTH);
    return failure;
  };
}
