/**
 * メモリに持つ Storage を作る。テストで使う。
 * @param overrides 失敗させるなど、差し替える関数
 * @returns 指定しないメンバーは、メモリの値を読み書きする
 * @example
 * const storage = fakeStorage({ getItem: () => null });
 */
export function fakeStorage(overrides: Partial<Storage> = {}): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    key: (index) => [...values.keys()][index] ?? null,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
    clear: () => values.clear(),
    ...overrides,
  };
}
