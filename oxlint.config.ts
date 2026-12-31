import { existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { defineConfig, type OxlintOverride } from "oxlint";
import { DEFAULT_LAYERS, DEFAULT_ROLES } from "./lint/fvsa-rule.mjs";

const FEATURES_DIR = "apps/web/src/features";
const ISLAND_EXT = ["tsx", "jsx"];

type Restriction = {
  name?: string;
  group?: string[];
  regex?: string;
  message: string;
};

const RULE_1 = "コンテンツの参照は infrastructure/ の公開関数を通す (context/codebase.md 規約 1)";
const RULE_3 =
  "island は Astro を import しない。素の props だけを受ける (context/codebase.md 規約 3)";

const noAstroContent: Restriction[] = [{ name: "astro:content", message: RULE_1 }];
const noAstroInIsland: Restriction[] = [{ name: "astro", message: RULE_3 }];
const noAstroFileInIsland: Restriction[] = [
  { group: ["*.astro", "**/*.astro", "astro:*", "astro:*/**", "astro/**"], message: RULE_3 },
];
const noPagesLayouts: Restriction[] = [
  {
    group: ["**/pages/**", "~/pages/**", "**/layouts/**", "~/layouts/**"],
    message:
      "features と infrastructure / domain / shared は pages / layouts を参照しない (context/codebase.md 規約 5)",
  },
];

function restrict(paths: Restriction[], patterns: Restriction[]): OxlintOverride["rules"] {
  return { "no-restricted-imports": ["error", { paths, patterns }] };
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function islandFiles(dir: string): string[] {
  return ISLAND_EXT.map((ext) => `${dir}/**/*.${ext}`);
}

// overrides は同じ規則を後勝ちで上書きし、前の entry と合流しない。
// そのため entry ごとに、そのファイル群に要る禁止を全て書く (context/conventions.md)
function featureOverrides(): OxlintOverride[] {
  // 実行したディレクトリによらず、設定ファイルの隣から読む。
  // features/ の親が無いときは、パスがずれたとみなして失敗させ、禁止が消えたまま通らないようにする
  const root = join(import.meta.dirname, FEATURES_DIR);
  if (!existsSync(dirname(root)))
    throw new Error(`${dirname(FEATURES_DIR)} が無い。FEATURES_DIR を直す`);
  const features = existsSync(root)
    ? readdirSync(root, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
    : [];
  return features.flatMap((feature) => {
    const others = features.filter((f) => f !== feature);
    // Oxlint の regex は先読みを持たないので、自分以外の feature を 1 つずつ並べる
    const otherFeatures: Restriction[] = others.map((other) => ({
      regex: `^(~/features/|(\\.\\./)+(features/)?)${escapeRegex(other)}(/|$)`,
      message:
        "feature どうしは参照しない。2 つ以上の feature が使うものは種類の合う層へ移す (context/codebase.md 規約 5)",
    }));
    const dir = `${FEATURES_DIR}/${feature}`;
    const base = [...noPagesLayouts, ...otherFeatures];
    const island = [...noAstroFileInIsland, ...base];
    return [
      {
        files: [`${dir}/**`],
        rules: restrict(noAstroContent, base),
      },
      {
        files: islandFiles(dir),
        rules: restrict([...noAstroContent, ...noAstroInIsland], island),
      },
    ];
  });
}

const noFeaturesFromLayers: Restriction[] = [
  {
    group: ["**/features/**", "~/features/**"],
    message: "infrastructure、domain、shared は features を参照しない (context/codebase.md 規約 5)",
  },
];

const noPackagesToApps: Restriction[] = [
  {
    group: ["**/apps/**", "@fukuemon/web*", "@fukuemon/playground", "@fukuemon/playground/**"],
    message: "packages から apps への逆依存は禁止 (context/codebase.md 規約 4)",
  },
];

const noUnkernelImport: Restriction[] = [
  {
    regex: "^unkernel(/|$)",
    message:
      "unkernel の直接の import は packages/node-runtime/src/unkernel/index.ts と packages/node-runtime/src/unkernel/kernel.ts に限る (packages/node-runtime/DesignDoc.md)",
  },
];

const noAppCodeFromE2e: Restriction[] = [
  {
    group: [
      "~/*",
      "~/**",
      "**/src/**",
      "**/apps/**",
      "@fukuemon/web",
      "@fukuemon/web/**",
      "@fukuemon/playground",
      "@fukuemon/playground/**",
    ],
    message: "E2E はアプリのコードを import しない。配信した URL だけを開く (context/codebase.md)",
  },
];

const FVSA_ROOTS = ["apps/web/src", "apps/playground/src"];
const FVSA_ALIASES = { "~/": "apps/web/src/" };
const FVSA_ROLES = [
  ...DEFAULT_ROLES.map((role) =>
    role.name === "logic" ? { ...role, forbidRoles: [...role.forbidRoles, "adapter"] } : role,
  ),
  {
    name: "adapter",
    pattern: "*.adapter.ts",
    forbidRoles: ["view", "container", "hook"],
    forbidLayers: [],
    forbidPackages: ["react", "react-dom"],
  },
  { name: "astro", pattern: "*.astro", forbidRoles: [], forbidLayers: [], forbidPackages: [] },
];

const PLAYGROUND_LOWER_LAYERS = ["infrastructure", "domain", "shared"];
const PLAYGROUND_LAYERS = [
  {
    name: "ide-layout",
    dir: "features/ide/layout",
    allow: ["ide", "ide-state", "ide-session", ...PLAYGROUND_LOWER_LAYERS],
  },
  {
    name: "ide-state",
    dir: "features/ide/state",
    allow: ["ide-session", ...PLAYGROUND_LOWER_LAYERS],
  },
  { name: "ide-session", dir: "features/ide/session", allow: PLAYGROUND_LOWER_LAYERS },
  {
    name: "ide",
    dir: "features/ide",
    slices: true,
    allow: ["ide-state", "ide-session", ...PLAYGROUND_LOWER_LAYERS],
  },
  ...DEFAULT_LAYERS,
];

const IDE_SESSION_TEST_FILES = [
  "apps/playground/src/features/ide/session/launch/install-warning.adapter.test.ts",
  "apps/playground/src/features/ide/session/launch/runtime-launch.adapter.test.tsx",
  "apps/playground/src/features/ide/session/session.adapter.test.ts",
];

const PLAYGROUND_SESSION_TEST_LAYERS = PLAYGROUND_LAYERS.map((layer) =>
  layer.name === "ide-session" ? { ...layer, allow: ["ide", "ide-state", ...layer.allow] } : layer,
);

function fvsaRules(
  compositionRoot: string[],
  layers?: typeof DEFAULT_LAYERS,
): OxlintOverride["rules"] {
  const options = { roots: FVSA_ROOTS, aliases: FVSA_ALIASES, compositionRoot };
  const layerOptions = layers ? { ...options, layers } : options;
  return {
    "fvsa/layer-dependencies": ["error", layerOptions],
    "fvsa/role-files": ["error", { ...options, roles: FVSA_ROLES, requireRoles: true }],
  };
}

const ARTICLE_SOURCES = "apps/web/src/content";

// jsx-a11y の規則は、既定では警告で、lint を失敗させない。全てエラーにする (context/conventions.md の Check Exclusions)
const JSX_A11Y_RULES = [
  "jsx-a11y/alt-text",
  "jsx-a11y/anchor-ambiguous-text",
  "jsx-a11y/anchor-has-content",
  "jsx-a11y/anchor-is-valid",
  "jsx-a11y/aria-activedescendant-has-tabindex",
  "jsx-a11y/aria-props",
  "jsx-a11y/aria-proptypes",
  "jsx-a11y/aria-role",
  "jsx-a11y/aria-unsupported-elements",
  "jsx-a11y/autocomplete-valid",
  "jsx-a11y/click-events-have-key-events",
  "jsx-a11y/control-has-associated-label",
  "jsx-a11y/heading-has-content",
  "jsx-a11y/html-has-lang",
  "jsx-a11y/iframe-has-title",
  "jsx-a11y/img-redundant-alt",
  "jsx-a11y/interactive-supports-focus",
  "jsx-a11y/label-has-associated-control",
  "jsx-a11y/lang",
  "jsx-a11y/media-has-caption",
  "jsx-a11y/mouse-events-have-key-events",
  "jsx-a11y/no-access-key",
  "jsx-a11y/no-aria-hidden-on-focusable",
  "jsx-a11y/no-autofocus",
  "jsx-a11y/no-distracting-elements",
  "jsx-a11y/no-interactive-element-to-noninteractive-role",
  "jsx-a11y/no-noninteractive-element-interactions",
  "jsx-a11y/no-noninteractive-element-to-interactive-role",
  "jsx-a11y/no-redundant-roles",
  "jsx-a11y/no-static-element-interactions",
  "jsx-a11y/prefer-tag-over-role",
  "jsx-a11y/role-has-required-aria-props",
  "jsx-a11y/role-supports-aria-props",
  "jsx-a11y/scope",
  "jsx-a11y/tabindex-no-positive",
];

const NO_UNSAFE_RULES = [
  "typescript/no-unsafe-argument",
  "typescript/no-unsafe-assignment",
  "typescript/no-unsafe-call",
  "typescript/no-unsafe-member-access",
  "typescript/no-unsafe-return",
];

const TYPE_STYLE_RULES = [
  "typescript/no-non-null-assertion",
  "typescript/consistent-type-assertions",
  "typescript/no-floating-promises",
  "typescript/switch-exhaustiveness-check",
  "typescript/consistent-type-imports",
  "typescript/only-throw-error",
];

// constraint: テスト、Storybook、設定、固定のデータ、記事のサンプル、vendor、型の宣言の数値は、値そのものを読ませる (context/conventions/checks.md)
const MAGIC_NUMBER_EXCLUDED = [
  "**/*.{test,spec,e2e}.*",
  "**/__tests__/**",
  "**/test-utils/**",
  "**/e2e/**",
  "**/*.stories.*",
  "**/.storybook/**",
  "**/*.config.*",
  "**/fixtures/**",
  "**/fixtures.{ts,tsx}",
  `${ARTICLE_SOURCES}/articles/**/playground/**`,
  "**/vendor/**",
  "**/*.d.ts",
  "materials/samples/**",
];

// constraint: 座標、3D、墨絵、OGP の描画の数値は、形を決める値の並びで、名前を付けても意味が増えない (context/conventions/checks.md)
const DRAWING_FILES = [
  "apps/web/src/features/ink-gate/**",
  "apps/web/src/features/garden-scene/**",
  "apps/web/src/domain/layout.ts",
  "apps/web/src/features/og-image/og-image.logic.ts",
  "scripts/build-art.mjs",
];

// constraint: ファイルの置き方を読み込む側が決め、default export が要る (context/conventions/checks.md)
const DEFAULT_EXPORT_REQUIRED = [
  "**/*.stories.*",
  "**/.storybook/*",
  "**/*.config.*",
  "apps/preview/src/index.ts",
  "apps/runtime-images/src/index.ts",
  "**/oxlint-plugin.mjs",
  "lint/design-system-rule.mjs",
  `${ARTICLE_SOURCES}/articles/**/playground/**`,
];

// constraint: 例外の型、継承かコンストラクタが要るテスト、vendor の型の宣言、CodeMirror の印と部品の継承だけを、ファイルごとに許す (context/conventions/checks.md)
const CLASS_FILES = [
  "apps/playground/src/shared/code-editor/line-diff-parts.ts",
  "packages/content-model/src/graph.ts",
  "packages/content-model/src/series.ts",
  "packages/e2e/lint/find-duplicate-mocks.ts",
  "packages/node-runtime/src/backend.ts",
  "packages/node-runtime/src/types.ts",
  "packages/go-runtime/src/worker/vendor/wasm_exec.d.ts",
  "apps/preview/src/client/ws-shim.test.ts",
  "packages/node-runtime/src/console-value.test.ts",
  "packages/node-runtime/src/preview-console.test.ts",
];

export default defineConfig({
  plugins: ["eslint", "typescript", "unicorn", "oxc", "react", "jsx-a11y", "import"],
  ignorePatterns: ["packages/go-runtime/src/worker/vendor/wasm_exec.js"],
  rules: {
    "typescript/no-non-null-assertion": "error",
    "typescript/switch-exhaustiveness-check": "error",
    "typescript/consistent-type-imports": "error",
    "typescript/only-throw-error": "error",
    "typescript/consistent-type-definitions": ["error", "type"],
    "import/no-default-export": "error",
    "eslint/max-classes-per-file": ["error", 0],
    "eslint/no-magic-numbers": [
      "error",
      {
        ignore: [0, 1, -1],
        ignoreArrayIndexes: true,
        ignoreDefaultValues: true,
        enforceConst: true,
      },
    ],
    "fvsa/no-export-all": "error",
    // constraint: テストも型アサーションを使わず、型の注釈、satisfies、型述語で型を決める
    "typescript/consistent-type-assertions": ["error", { assertionStyle: "never" }],
    // constraint: node:test の describe と it が返す Promise は、テストランナーが待つ
    "typescript/no-floating-promises": [
      "error",
      {
        allowForKnownSafeCalls: [
          { from: "package", package: "node:test", name: ["describe", "it", "test"] },
        ],
      },
    ],
    "import/no-cycle": "error",
    "react/rules-of-hooks": "error",
    "react/exhaustive-deps": "error",
    "react/jsx-key": "error",
    "react/no-array-index-key": "error",
    "react/no-unstable-nested-components": "error",
    "react/set-state-in-effect": "error",
    "react/static-components": "error",
    "react/purity": "error",
    "react/immutability": "error",
    "react/refs": "error",
    ...Object.fromEntries(JSX_A11Y_RULES.map((rule) => [rule, "error"])),
    // 横か縦にスクロールする領域は、キーボードでスクロールできるよう tabIndex={0} を付ける (WCAG 2.1.1)。role="region" か role="log" を書いた要素だけを許す。role を書かない要素（section、story の ol）は行ごとに抑制する
    "jsx-a11y/no-noninteractive-tabindex": ["error", { roles: ["tabpanel", "region", "log"] }],
  },
  overrides: [
    {
      // constraint: 型の情報で any を追う規則は、型注釈を持つファイルに当てる (context/conventions/checks.md)
      files: ["**/*.{ts,mts,tsx,astro}"],
      rules: Object.fromEntries(NO_UNSAFE_RULES.map((rule) => [rule, "error"])),
    },
    {
      // constraint: 記事のサンプルは、読者が読むコードなので、型の書き方の規則を当てない (context/conventions/checks.md)
      files: [`${ARTICLE_SOURCES}/articles/**/playground/**`],
      rules: Object.fromEntries(TYPE_STYLE_RULES.map((rule) => [rule, "off"])),
    },
    {
      files: ["apps/web/src/pages/**"],
      rules: restrict(noAstroContent, []),
    },
    {
      files: ["apps/web/src/layouts/**"],
      rules: restrict(noAstroContent, [
        {
          group: ["**/pages/**", "~/pages/**"],
          message: "layouts は pages を参照しない (context/codebase.md 規約 5)",
        },
      ]),
    },
    {
      files: ["apps/web/src/infrastructure/**"],
      rules: restrict([], [...noFeaturesFromLayers, ...noPagesLayouts]),
    },
    {
      files: ["apps/web/src/domain/**", "apps/web/src/shared/**"],
      rules: restrict(noAstroContent, [...noFeaturesFromLayers, ...noPagesLayouts]),
    },
    {
      files: islandFiles("apps/web/src/shared"),
      rules: restrict(
        [...noAstroContent, ...noAstroInIsland],
        [...noAstroFileInIsland, ...noFeaturesFromLayers, ...noPagesLayouts],
      ),
    },
    // feature のディレクトリの外にある features/ の直下のファイルにも、規約 1、3、5 を当てる
    {
      files: [`${FEATURES_DIR}/**`],
      rules: restrict(noAstroContent, noPagesLayouts),
    },
    {
      files: islandFiles(FEATURES_DIR),
      rules: restrict(
        [...noAstroContent, ...noAstroInIsland],
        [...noAstroFileInIsland, ...noPagesLayouts],
      ),
    },
    ...featureOverrides(),
    {
      files: ["apps/web/src/**"],
      rules: fvsaRules(["pages", "layouts", "content.config.ts"]),
    },
    {
      files: ["apps/playground/src/**"],
      rules: fvsaRules(["app"], PLAYGROUND_LAYERS),
    },
    {
      // constraint: この 3 つのパスのテストにだけ、ide-session から上の層（ide と ide-state）への import を許す (context/conventions/code-layers.md)
      files: IDE_SESSION_TEST_FILES,
      rules: fvsaRules(["app"], PLAYGROUND_SESSION_TEST_LAYERS),
    },
    {
      files: [`${ARTICLE_SOURCES}/**`],
      rules: { "fvsa/layer-dependencies": "off", "fvsa/role-files": "off" },
    },
    {
      files: ["packages/**"],
      rules: restrict([], noPackagesToApps),
    },
    {
      files: ["apps/web/e2e/**"],
      rules: restrict([], noAppCodeFromE2e),
    },
    {
      // constraint: 製品のコードで unkernel を直接 import する場所を 2 ファイルに限る。テストとテスト用の偽物は除く (packages/node-runtime/DesignDoc.md)
      files: ["packages/node-runtime/src/**"],
      excludeFiles: [
        "packages/node-runtime/src/unkernel/index.ts",
        "packages/node-runtime/src/unkernel/kernel.ts",
        "packages/node-runtime/src/**/*.test.ts",
        "packages/node-runtime/src/test/**",
      ],
      rules: restrict([], [...noPackagesToApps, ...noUnkernelImport]),
    },
    {
      // guest/ は実行環境の中の Node で動き、ブラウザのコードと分ける (packages/node-runtime/DesignDoc.md)
      files: ["packages/node-runtime/src/guest/**"],
      rules: restrict(
        [],
        [
          ...noPackagesToApps,
          ...noUnkernelImport,
          {
            regex: "^\\.\\./",
            message:
              "guest/ は、node-runtime/ の直下と unkernel/ を import しない (packages/node-runtime/DesignDoc.md)",
          },
        ],
      ),
    },
    {
      // decorator の useEffect は Storybook の hook で、React の hook の規則が当たらない (context/conventions.md)
      files: ["packages/ui/.storybook/**"],
      rules: { "react/rules-of-hooks": "off", "react/exhaustive-deps": "off" },
    },
    {
      files: [...MAGIC_NUMBER_EXCLUDED, ...DRAWING_FILES],
      rules: { "eslint/no-magic-numbers": "off" },
    },
    {
      files: DEFAULT_EXPORT_REQUIRED,
      rules: { "import/no-default-export": "off" },
    },
    {
      files: CLASS_FILES,
      rules: { "eslint/max-classes-per-file": "off" },
    },
    {
      // constraint: 型の宣言のファイルは、宣言のマージに interface を使う
      files: ["**/*.d.ts"],
      rules: { "typescript/consistent-type-definitions": "off" },
    },
    {
      files: [
        "packages/ui/src/**/*.{ts,tsx,js,jsx}",
        "apps/web/src/**/*.{ts,tsx,js,jsx}",
        "apps/playground/src/**/*.{ts,tsx,js,jsx}",
      ],
      rules: {
        "design-system/no-raw-values": ["error", { basePrefixes: ["--base-", "--app-dark-"] }],
      },
    },
    {
      files: ["apps/web/src/**/*.{ts,tsx,js,jsx}", "apps/playground/src/**/*.{ts,tsx,js,jsx}"],
      rules: {
        "design-system/no-conditional-overlay": [
          "error",
          {
            sources: ["@fukuemon/ui"],
            overlays: ["Dialog", "ConfirmDialog", "FileDrawer"],
            openProp: "isOpen",
          },
        ],
        "design-system/required-parts": [
          "error",
          { sources: ["@fukuemon/ui"], parts: { ToastProvider: ["ToastViewport"] } },
        ],
      },
    },
    {
      // constraint: トークン定義とトップの庭の場面の色の表はトークン対象外 (context/conventions/styling.md)
      files: [
        "packages/ui/src/tokens/**",
        "apps/web/src/features/garden-scene/ink/scene-colors.logic.ts",
        "apps/web/src/features/garden-scene/ink/scene-colors.logic.test.ts",
      ],
      rules: { "design-system/no-raw-values": "off" },
    },
  ],
  jsPlugins: ["./lint/oxlint-plugin.mjs", "./lint/design-system-rule.mjs"],
});
