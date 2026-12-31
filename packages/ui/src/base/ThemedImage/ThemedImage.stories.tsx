import type { Meta, StoryObj } from "@storybook/react-vite";

import { ThemedImage } from "./ThemedImage";

const swatch = (fill: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="${fill}"/></svg>`)}`;

const meta = {
  title: "コンポーネント/Base/ThemedImage",
  component: ThemedImage,
  args: {
    light: { src: swatch("white"), alt: "昼の庭", width: 320, height: 180 },
    dark: { src: swatch("black"), alt: "夜の庭", width: 320, height: 180 },
  },
} satisfies Meta<typeof ThemedImage>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "テーマに合わせる" };
