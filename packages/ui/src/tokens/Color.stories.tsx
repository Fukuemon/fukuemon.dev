import type { Meta, StoryObj } from "@storybook/react-vite";

import styles from "./Color.stories.module.css";

const GROUPS: { title: string; tokens: string[] }[] = [
  {
    title: "面",
    tokens: [
      "surface",
      "surface-subtle",
      "surface-raised",
      "surface-raised-subtle",
      "surface-card",
      "surface-glass",
      "surface-glass-solid",
      "surface-disabled",
      "overlay",
    ],
  },
  { title: "文字", tokens: ["text", "text-secondary", "text-disabled", "text-inverse"] },
  { title: "枠", tokens: ["border", "border-field"] },
  {
    title: "操作",
    tokens: [
      "primary",
      "primary-hover",
      "primary-surface",
      "link",
      "link-visited",
      "link-external",
      "current-page",
    ],
  },
  { title: "フォーカス", tokens: ["focus"] },
  {
    title: "状態",
    tokens: [
      "danger",
      "danger-surface",
      "warning",
      "warning-surface",
      "success",
      "success-surface",
      "info",
      "info-surface",
    ],
  },
  {
    title: "差分",
    tokens: ["add", "change", "remove"].flatMap((kind) => [`diff-${kind}`, `diff-${kind}-surface`]),
  },
  {
    title: "区別",
    tokens: [1, 2, 3, 4, 5, 6].map((n) => `categorical-${n}`),
  },
  {
    title: "Toast",
    tokens: [
      "toast-surface",
      "toast-border",
      "toast-text",
      "toast-danger",
      "toast-warning",
      "toast-success",
      "toast-info",
      "toast-action",
    ],
  },
];

/** セマンティックトークンの色を、種類ごとに見本と名前で並べる。 */
function ColorTokens() {
  return (
    <div className={styles["root"]}>
      {GROUPS.map((group) => (
        <section key={group.title} className={styles["group"]}>
          <h2 className={styles["title"]}>{group.title}</h2>
          <ul className={styles["tokens"]}>
            {group.tokens.map((token) => (
              <li key={token} className={styles["token"]}>
                <span
                  aria-hidden="true"
                  className={styles["swatch"]}
                  style={{ backgroundColor: `var(--app-color-${token})` }}
                />
                <code className={styles["name"]}>{token}</code>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

const meta = {
  title: "トークン/色",
  component: ColorTokens,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof ColorTokens>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Light: Story = { name: "ライト", globals: { theme: "ライト" } };

export const Dark: Story = { name: "ダーク", globals: { theme: "ダーク" } };
