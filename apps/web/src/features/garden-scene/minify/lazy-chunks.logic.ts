/** バンドルの出力のうち、分かれたファイルを調べるのに使う項目 */
export type BundleOutput = Readonly<{
  type: string;
  fileName: string;
  code?: string;
  isEntry?: boolean;
  facadeModuleId?: string | null;
  imports?: readonly string[];
  dynamicImports?: readonly string[];
}>;

/** 入口から分かれたファイルの、出力の中のパスと中身 */
export type LazyChunk = Readonly<{ fileName: string; code: string }>;

/**
 * 入口が動的に読み込むファイルと、そのファイルが読むファイルを返す。入口は含めない。
 * @param bundle 出力のファイル名から出力を引く表
 * @param entry 入口のモジュールのパスの末尾
 * @returns 分かれたファイル。`entry` を入口にしないバンドルのときは null
 * @example
 * ```ts
 * lazyChunksOf({}, "garden-entry.adapter.ts"); // null
 * ```
 */
export function lazyChunksOf(
  bundle: Readonly<Record<string, BundleOutput>>,
  entry: string,
): readonly LazyChunk[] | null {
  const root = Object.values(bundle).find(
    (output) => output.isEntry === true && output.facadeModuleId?.endsWith(`/${entry}`) === true,
  );
  if (!root) return null;
  const names = new Set(root.dynamicImports);
  // constraint: Set は、繰り返しの途中で足した値もたどる
  for (const name of names) {
    const output = bundle[name];
    for (const next of [...(output?.imports ?? []), ...(output?.dynamicImports ?? [])]) {
      if (next !== root.fileName) names.add(next);
    }
  }
  return [...names].flatMap((name) => {
    const output = bundle[name];
    return output?.code === undefined ? [] : [{ fileName: output.fileName, code: output.code }];
  });
}
