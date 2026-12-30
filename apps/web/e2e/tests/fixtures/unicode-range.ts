/** text の文字のうち、CSS の unicode-range の値のどの範囲にも入らないものを返す。`U+4??` の `?` は下端で 0、上端で F と読む */
export const uncoveredChars = (text: string, unicodeRange: string) => {
  const ranges = unicodeRange.split(",").map((part) => {
    const [low = "", high] = part.trim().replace(/^U\+/i, "").split("-");
    return {
      low: parseInt(low.replaceAll("?", "0"), 16),
      high: parseInt(high ?? low.replaceAll("?", "F"), 16),
    };
  });
  return [...text].filter((char) => {
    const code = char.codePointAt(0) ?? 0;
    return !ranges.some(({ low, high }) => code >= low && code <= high);
  });
};
