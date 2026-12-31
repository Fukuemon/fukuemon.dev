import { describe, expect, it } from "vitest";
import { WORK_FIXTURES } from "./works-fixtures.logic";
import {
  countSentences,
  hasGardenGapAfter,
  parseWorks,
  workSchema,
  works,
  worksSchema,
  zoomsOf,
} from "./works.logic";

const RASTER = { src: "/a.png", alt: "画面", width: 10, height: 10 };
const SINGLE = { kind: "single", ...RASTER };

describe("zoomsOf", () => {
  it("大きく見る画像を持つ作品だけを、ID と題と明暗の組にする", () => {
    expect(
      zoomsOf(works).map(({ id, title, zoom }) => [id, title, zoom.light.width, zoom.dark.width]),
    ).toStrictEqual([["depwalk", "depwalk", 2686, 2686]]);
  });
});

describe("countSentences", () => {
  it.each([
    ["", 0],
    ["   ", 0],
    ["句点の無い 1 文", 1],
    ["1 文目です。", 1],
    ["1 文目です。2 文目です。", 2],
    ["First sentence. Second sentence!", 2],
    ["Next.js と Node.js で作ったブログです。", 1],
    ["Web 標準だけで作ったツールです。Node.js 24 と Vue.js で動きます。", 2],
    ["応答を 1.5 秒から 0.3 秒に縮めた CLI です。", 1],
    ["1 文目です。2 文目です。3 文目です。", 3],
  ])("%j の文の数は %i である", (text, expected) => {
    expect(countSentences(text)).toBe(expected);
  });
});

describe("worksSchema と検証用データ", () => {
  it("本番の公開作品データは、決めた順の 4 件で、作品ごとの画像の形が決まっている", () => {
    expect(
      works.map((work) => [work.title, work.images?.map((image) => image.kind)]),
    ).toStrictEqual([
      ["fukuemon.dev", ["tone", "tone"]],
      ["depwalk", ["tone"]],
      ["訪問看護施設の業務改善", ["single", "single"]],
      ["agent-harness", ["diagram"]],
    ]);
  });

  it("検証用データの 1 枚の画像は、schema を通した後も 1 枚の形を保つ", () => {
    expect(parseWorks(WORK_FIXTURES.three)[0]?.images?.map((image) => image.kind)).toStrictEqual([
      "single",
    ]);
  });

  it("画像、リンク、使った技術の無い作品を通す", () => {
    expect(
      workSchema.safeParse({ id: "plain", title: "題", description: "説明です。" }).success,
    ).toBe(true);
  });

  it("状態を示す語と、画像の下の説明を持つ作品を通す", () => {
    const first = WORK_FIXTURES.three[0];
    expect(
      parseWorks([{ ...first, status: "試作中", images: [{ ...SINGLE, caption: "見本" }] }]),
    ).toMatchObject([{ status: "試作中", images: [{ caption: "見本" }] }]);
  });

  it("状態を示す語が空の作品を拒否する", () => {
    const first = WORK_FIXTURES.three[0];
    expect(workSchema.safeParse({ ...first, status: " " }).success).toBe(false);
  });

  it.each([
    ["空の画像の一覧", []],
    ["画像の下の説明が空", [{ ...SINGLE, caption: "" }]],
    ["代わりの文が空", [{ ...SINGLE, alt: "" }]],
    ["寸法が 0", [{ ...SINGLE, width: 0 }]],
    ["暗い側の無い明暗の組", [{ kind: "tone", light: RASTER }]],
    ["SVG でない図", [{ kind: "diagram", svg: "/a.svg", alt: "図" }]],
    [
      "大きく見る画像が 2 枚",
      Array.from({ length: 2 }, () => ({
        kind: "tone",
        light: RASTER,
        dark: RASTER,
        zoom: { light: RASTER, dark: RASTER },
      })),
    ],
  ])("%sの作品を拒否する", (_name, images) => {
    const first = WORK_FIXTURES.three[0];
    expect(workSchema.safeParse({ ...first, images }).success).toBe(false);
  });

  it.each([
    ["empty", WORK_FIXTURES.empty, 0],
    ["three", WORK_FIXTURES.three, 3],
    ["ten", WORK_FIXTURES.ten, 10],
  ] as const)("検証用データ %s は schema を通り、%i 件を持つ", (_name, fixture, count) => {
    expect(parseWorks(fixture)).toHaveLength(count);
  });

  it("タイトルが空の作品を拒否する", () => {
    const first = WORK_FIXTURES.three[0];
    expect(workSchema.safeParse({ ...first, title: "  " }).success).toBe(false);
  });

  it("説明が 3 文以上の作品を拒否する", () => {
    const first = WORK_FIXTURES.three[0];
    expect(
      worksSchema.safeParse([{ ...first, description: "1 文目です。2 文目です。3 文目です。" }])
        .success,
    ).toBe(false);
  });

  it("説明が空の作品を拒否する", () => {
    const first = WORK_FIXTURES.three[0];
    expect(worksSchema.safeParse([{ ...first, description: "" }]).success).toBe(false);
  });

  it.each([
    "Next.js と Node.js で作ったブログです。",
    "Web 標準だけで作ったツールです。Node.js 24 と Vue.js で動きます。",
    "応答を 1.5 秒から 0.3 秒に縮めた CLI です。",
  ])("技術名や小数を含む 1〜2 文の説明 %j を通す", (description) => {
    const first = WORK_FIXTURES.three[0];
    expect(workSchema.safeParse({ ...first, description }).success).toBe(true);
  });

  it("バックスラッシュを含む相対風のリンクを拒否する", () => {
    const first = WORK_FIXTURES.three[0];
    expect(worksSchema.safeParse([{ ...first, href: "/\\evil.example" }]).success).toBe(false);
  });

  it("トップへのルート相対パス / を通す", () => {
    const first = WORK_FIXTURES.three[0];
    expect(worksSchema.safeParse([{ ...first, href: "/" }]).success).toBe(true);
  });

  it("リンクが https 以外の危険なスキームの作品を拒否する", () => {
    const first = WORK_FIXTURES.three[0];
    expect(worksSchema.safeParse([{ ...first, href: "javascript:alert(1)" }]).success).toBe(false);
  });

  it("使った技術が 0 件の作品を拒否する", () => {
    const first = WORK_FIXTURES.three[0];
    expect(worksSchema.safeParse([{ ...first, technologies: [] }]).success).toBe(false);
  });

  it("ID が重複する作品一覧を拒否する", () => {
    const first = WORK_FIXTURES.three[0];
    expect(worksSchema.safeParse([first, first]).success).toBe(false);
  });
});

describe("hasGardenGapAfter", () => {
  it("3 件のときは、どの作品の後ろにも間を置かない", () => {
    expect([0, 1, 2].map((index) => hasGardenGapAfter(index, 3))).toStrictEqual([
      false,
      false,
      false,
    ]);
  });

  it("ちょうど 4 件のときは、4 件目が末尾なので後ろに間を置かない", () => {
    expect(hasGardenGapAfter(3, 4)).toBe(false);
  });

  it("10 件のときは、4 件目と 7 件目の後ろだけに間を置く", () => {
    expect(Array.from({ length: 10 }, (_, index) => hasGardenGapAfter(index, 10))).toStrictEqual([
      false,
      false,
      false,
      true,
      false,
      false,
      true,
      false,
      false,
      false,
    ]);
  });
});
