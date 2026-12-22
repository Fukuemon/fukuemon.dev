import type { Meta, StoryObj } from "@storybook/react-vite";

import { ArtBand, type ArtMotif } from "./ArtBand";
import styles from "./ArtBand.stories.module.css";

const meta = {
  title: "コンポーネント/Base/ArtBand",
  component: ArtBand,
  args: { motif: "kasumi" },
} satisfies Meta<typeof ArtBand>;

export default meta;

type Story = StoryObj<typeof meta>;

/** 版画風の挿絵は、記事の一覧の冒頭だけに置く（apps/web/adr/sumi-gate-and-garden.md）。 */
function ListHead({ motif, title }: { motif: ArtMotif; title: string }) {
  return (
    <div className={styles["head"]}>
      <h1 className={styles["title"]}>{title}</h1>
      <ArtBand layout="band" motif={motif} />
      <ul className={styles["items"]}>
        <li>記事の題 1</li>
        <li>記事の題 2</li>
      </ul>
    </div>
  );
}

export const Seigaiha: Story = {
  name: "青海波（記事の一覧の冒頭）",
  args: { motif: "seigaiha", layout: "band" },
  render: (args) => <ListHead motif={args.motif} title="記事" />,
};

export const Kasumi: Story = {
  name: "霞の山並み（記事の一覧の冒頭）",
  args: { motif: "kasumi", layout: "band" },
  render: (args) => <ListHead motif={args.motif} title="記事" />,
};

export const MoonPine: Story = {
  name: "月と松（記事の一覧の冒頭）",
  args: { motif: "moonPine", layout: "band" },
  render: (args) => <ListHead motif={args.motif} title="記事" />,
};
