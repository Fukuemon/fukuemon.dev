/** promise が ms のうちに終わらなければ失敗する Promise を返す。promise そのものは止めない。 */
export const withTimeout = <T>(promise: Promise<T>, ms: number) =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${ms} ms で終わらない`)), ms);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });
