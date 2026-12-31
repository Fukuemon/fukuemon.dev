const ESC = "\u001B";
// constraint: npm は端末の出力で "npm error code" の語の間に色の制御文字を入れ、行の前に進行の表示の制御文字を置く
const CONTROL_SEQUENCES = new RegExp(`${ESC}\\[[\\d;?]*[ -/]*[@-~]`, "gu");
const FETCH_FAILURE = "npm error code EAI_AGAIN";
// constraint: 区切れて届く出力で、FETCH_FAILURE と制御文字の全体が収まる長さにする
const TAIL_LENGTH = 200;

/** npm の出力に、パッケージを取得できなかった失敗があるか。 */
export const isFetchFailure = (output: string) =>
  output.replace(CONTROL_SEQUENCES, "").includes(FETCH_FAILURE);

/** 区切って届く出力を順に読み、パッケージの取得の失敗が新しく現れたら true を返す関数を作る。 */
export function createFetchFailureReader(): (chunk: string) => boolean {
  let tail = "";
  return (chunk) => {
    const text = tail + chunk;
    const failed = isFetchFailure(text);
    // constraint: 見つけた後は残さない。残すと、次の出力で同じ失敗をもう一度数える
    tail = failed ? "" : text.slice(-TAIL_LENGTH);
    return failed;
  };
}
