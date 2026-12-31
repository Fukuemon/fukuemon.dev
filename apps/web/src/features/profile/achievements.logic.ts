/** 一覧ごとに、たたまずに出す件数 */
const SHOWN_COUNT = 4;

/** 登壇と運営、執筆の 1 件。`href` の無いものは、題を文字だけで出す */
export type Achievement = Readonly<{
  date: string;
  /** 登壇と運営では種類、執筆では媒体の名前 */
  kind: string;
  title: string;
  href?: string;
  note?: string;
}>;

/** 1 件が一覧の何件目かを持つ 1 件 */
export type NumberedAchievement = Achievement & Readonly<{ index: number }>;

/**
 * 新しい順の一覧を、出す分とたたむ分に分け、通しの 0 始まりの番号を付ける。
 *
 * @param items - 新しい順の一覧
 * @returns 先頭の 4 件の `shown` と、残りの `folded`
 * @example
 * splitAchievements([]) // => { shown: [], folded: [] }
 */
export function splitAchievements(items: readonly Achievement[]): Readonly<{
  shown: readonly NumberedAchievement[];
  folded: readonly NumberedAchievement[];
}> {
  const numbered = items.map((item, index) => ({ ...item, index }));
  return { shown: numbered.slice(0, SHOWN_COUNT), folded: numbered.slice(SHOWN_COUNT) };
}

/** 登壇と運営の一覧。新しい順に並べる */
export const talks: readonly Achievement[] = [
  {
    date: "2025/12/13",
    kind: "運営スタッフ",
    title: "Go Workshop Conference 2025 IN KOBE",
  },
  {
    date: "2025/07/25",
    kind: "登壇",
    title: "メモ整理が苦手な者による頑張らないObsidian活用術",
    href: "https://speakerdeck.com/optim/20250725-obsidian-fukuura",
    note: "イベント「Obsidianのすべて 知識・思考・AI時代を支えるノート術」",
  },
];

/** 執筆の一覧。新しい順に並べる */
export const writings: readonly Achievement[] = [
  {
    date: "2026/12/23",
    kind: "OPTiM TECH BLOG",
    title: "Playwright の E2E テストの整備を通して気づいた、ハーネスエンジニアリングの大切さ",
    href: "https://tech-blog.optim.co.jp/entry/2026/12/23/100000",
  },
  {
    date: "2025/12/25",
    kind: "OPTiM TECH BLOG",
    title: "今日からはじめる知識管理：頑張らないObsidian活用術",
    href: "https://tech-blog.optim.co.jp/entry/2025/12/25/100000",
  },
  {
    date: "2024/12/01",
    kind: "Qiita",
    title: "GDG Greater Kwansai の紹介",
    href: "https://qiita.com/fukuemon0709/items/cd8e6de4e1269458dcd3",
  },
  {
    date: "2024/09/30",
    kind: "Zenn",
    title:
      "OpenAPIの仕様書から指定したPostman のコレクションを自動更新するDockerイメージを作ったので紹介します",
    href: "https://zenn.dev/fukuemon/articles/1a918a5ade7cf7",
  },
];
